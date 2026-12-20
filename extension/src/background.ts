import {
  getSettings,
  getLatestPageVerdict,
  getLatestUrlVerdict,
  removeLatestPageVerdict,
  removeLatestUrlVerdict,
  setLatestPageVerdict,
  setTemporaryBypass,
} from "./lib/storage";
import { infer } from "./lib/inferenceClient";
import { isContentScriptSender, isExtensionSender } from "./lib/sender";
import { setPipelineBloom, setStartupReady } from "./lib/pipeline";
import { loadBlocklist } from "./lib/bloom";
import { loadTopSites } from "./lib/topSites";
import { getAllTimingStats } from "./lib/timing";
import { forgetNavigation, handleNavigation } from "./lib/navigationHandler";
import {
  getHttpUrlHost,
  isProceedAnywayMessage,
  parsePageVerdict,
  type ProceedAnywayResponse,
  type Verdict,
} from "./lib/messages";
import { canonicalizeUrl } from "./lib/canonicalize";
import { combineVerdicts } from "./lib/combined";
import config from "@shared/config.json";

console.log("PhishGuard Live service worker started");

const BYPASS_DURATION_MS = 5 * 60 * 1000;

const MAX_URL_LENGTH = 2048;

const blocklistLoad = loadBlocklist()
  .then(setPipelineBloom)
  .catch((error: unknown) => {
    console.warn(
      'PhishGuard blocklist failed to load; continuing with an empty blocklist.',
      error,
    )
  })

const topSitesLoad = loadTopSites().catch((error: unknown) => {
  console.warn('PhishGuard top sites failed to load; continuing without them.', error)
})
const STARTUP_READINESS_TIMEOUT_MS = 3000

let startupDone = false

const loads = Promise.all([blocklistLoad, topSitesLoad]).then(() => {
  startupDone = true
})

setStartupReady(
  Promise.race([
    loads,
    new Promise<void>((resolve) =>
      setTimeout(() => {
        if (!startupDone) {
          console.warn(
            `PhishGuard startup data not ready after ${STARTUP_READINESS_TIMEOUT_MS} ms; continuing with what has loaded.`,
          )
        }
        resolve()
      }, STARTUP_READINESS_TIMEOUT_MS),
    ),
  ]),
)

async function handleProceedAnyway(
  message: unknown,
): Promise<ProceedAnywayResponse> {
  if (!isProceedAnywayMessage(message)) return { ok: false };
  const host = getHttpUrlHost(message.url);
  if (!host || host !== message.host) return { ok: false };
  return {
    ok: await setTemporaryBypass(host, Date.now() + BYPASS_DURATION_MS),
  };
}

async function verdictFromScore(score: number): Promise<Verdict> {
  const { sensitivity } = await getSettings();
  const t = config.sensitivity[sensitivity];

  if (score >= t.block) return "block";
  if (score >= t.warn) return "warn";
  return "allow";
}
async function handlePageVerdict(
  message: unknown,
  sender: chrome.runtime.MessageSender,
): Promise<{ ok: boolean }> {
  const verdict = parsePageVerdict(message);
  if (!verdict) return { ok: false };

  const tabId = sender.tab?.id;
  const tabUrl = sender.tab?.url;
  if (tabId === undefined || !tabUrl || tabUrl.length > MAX_URL_LENGTH)
    return { ok: false };
  if (sender.frameId !== 0) return { ok: false }; // top frame only, not iframes

  // Drop results from a page the tab has already left.
  const tab = await chrome.tabs.get(tabId).catch(() => undefined);
  if (!tab?.url || tab.url !== tabUrl) return { ok: false };

  return {
    ok: await setLatestPageVerdict(tabId, {
      type: "PAGE_VERDICT",
      version: 1,
      verdict: await verdictFromScore(verdict.score),
      score: verdict.score,
      reasons: verdict.reasons,
      timestamp: Date.now(),
      url: tabUrl,
    }),
  };
}

const pageVerdictQueues = new Map<number, Promise<unknown>>()

chrome.runtime.onMessage.addListener(
  (message: unknown, sender, sendResponse) => {
    if (
      typeof message === "object" &&
      message !== null &&
      "type" in message &&
      message.type === "PAGE_VERDICT"
    ) {
      if (!isContentScriptSender(sender)) {
        sendResponse({ ok: false, error: "unauthorized message" });
        return false;
      }

      const tabId = sender.tab?.id
      const previous = (tabId !== undefined ? pageVerdictQueues.get(tabId) : undefined) ?? Promise.resolve()
      const next = previous
        .then(() => handlePageVerdict(message, sender))
        .catch(() => ({ ok: false }))
      if (tabId !== undefined) pageVerdictQueues.set(tabId, next)
      void next.then(sendResponse)
      return true
    }
    if (!isExtensionSender(sender)) {
      sendResponse({ ok: false, error: "unauthorized message" });
      return false;
    }
    if (
      typeof message === "object" &&
      message !== null &&
      "type" in message &&
      message.type === "GET_TIMINGS"
    ) {
      sendResponse(getAllTimingStats());
      return false;
    }
    if (
      typeof message === "object" &&
      message !== null &&
      "type" in message &&
      message.type === "TEST_INFER"
    ) {
      void infer(new Float32Array(20).fill(1)).then(sendResponse);
      return true;
    }
    if (!isProceedAnywayMessage(message)) return false;
    void handleProceedAnyway(message)
      .then(sendResponse)
      .catch(() => sendResponse({ ok: false } satisfies ProceedAnywayResponse));
    return true;
  },
);

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === 'complete') {
    void refreshBadge(tabId)
  }
})

chrome.webNavigation.onBeforeNavigate.addListener((details) => {
  void handleNavigation(details).finally(() => {
    if (details.frameId === 0) {
      void refreshBadge(details.tabId);
    }
  });
});

chrome.webNavigation.onHistoryStateUpdated.addListener((details) => {
  if (details.frameId === 0) {
    void refreshBadge(details.tabId)
  }
})

chrome.tabs.onRemoved.addListener((tabId) => {
  pageVerdictQueues.delete(tabId);
  forgetNavigation(tabId);
  void removeLatestUrlVerdict(tabId);
  void removeLatestPageVerdict(tabId);
});

function getBadgeDestination(tabUrl: string | undefined): string | null {
  if (!tabUrl) return null

  try {
    const parsed = new URL(tabUrl)

    if (
      parsed.protocol === "chrome-extension:" &&
      parsed.pathname.endsWith("/warning.html")
    ) {
      const destination = parsed.searchParams.get("url")
      if (!destination) return null
      const canonical = canonicalizeUrl(destination)
      return canonical.valid ? canonical.canonical : null
    }

    const canonical = canonicalizeUrl(tabUrl)
    return canonical.valid ? canonical.canonical : null
  } catch {
    return null
  }
}

const badgeRefreshQueues = new Map<number, Promise<void>>()
function refreshBadge(tabId: number): Promise<void> {
  const previous = badgeRefreshQueues.get(tabId) ?? Promise.resolve()

  const current = previous
    .catch(() => undefined)
    .then(() => updateBadge(tabId))

  badgeRefreshQueues.set(tabId, current)

  return current.finally(() => {
    if (badgeRefreshQueues.get(tabId) === current) {
      badgeRefreshQueues.delete(tabId)
    }
  })
}

async function updateBadge(tabId: number): Promise<void> {
  try {
    const tab = await chrome.tabs.get(tabId)
    const [url, page] = await Promise.all([
      getLatestUrlVerdict(tabId),
      getLatestPageVerdict(tabId),
    ])

    // Ignore a page verdict belonging to a page the tab has already left.
    const currentDestination = getBadgeDestination(tab.url)
    const urlValid =
      url !== null &&
      typeof url.url === "string" &&
      currentDestination !== null &&
      canonicalizeUrl(url.url).valid &&
      canonicalizeUrl(url.url).canonical === currentDestination

    const pageValid =
      page !== null &&
      typeof page.url === "string" &&
      currentDestination !== null &&
      canonicalizeUrl(page.url).valid &&
      canonicalizeUrl(page.url).canonical === currentDestination
    const combined = combineVerdicts(urlValid ? url : null, pageValid ? page : null)
    const verdict = combined?.verdict ?? 'allow'

    if (verdict === 'allow') {
      await chrome.action.setBadgeText({ tabId, text: '' })
      return
    }

    await chrome.action.setBadgeText({ tabId, text: '!' })
    await chrome.action.setBadgeBackgroundColor({
      tabId,
      color: verdict === 'block' ? '#C62828' : '#E69500',
    })
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error)

    if (!/No tab with id/i.test(message)) {
      console.warn("PhishGuard badge refresh failed.", error)
    }
  }
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'session') return

  for (const key of Object.keys(changes)) {
    const match = /^(?:urlVerdict|pageVerdict):(\d+)$/.exec(key)
    if (match) void refreshBadge(Number(match[1]))
  }
})
