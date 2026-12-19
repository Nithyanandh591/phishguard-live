# PhishGuard Live

PhishGuard Live is a browser extension prototype that checks URL signals before allowing a navigation to continue. It combines URL features, a local ONNX score, local rules, and a local blocklist, then displays a warning page when its current policy flags a destination.

## Windows setup

Install a current Node.js LTS release with npm, then from the repository root:

```powershell
cd extension
npm ci
npm run build
```

In Chrome or another Chromium browser, open the extensions page, enable Developer mode, choose **Load unpacked**, and select `extension/dist`.

## Tests and checks

Run these from `extension`:

```powershell
npm test
npm run lint
npm run build
```

Tests exercise URL canonicalization and feature extraction, contract parity, inference messaging, storage, and warning-page behavior. The build uses the checked-in dummy model.

## Branching rules

Work on a short-lived feature or chore branch, never directly on `main`. Start from an updated `main`, make small conventional commits, and do not push or merge without coordination. Keep `shared/`, `docs/contracts.md`, and `ml-training/` unchanged unless both contract owners approve a separate change.

## Architecture

```mermaid
flowchart LR
  Browser[Browser navigation] --> Hook[MV3 service worker navigation hook]
  Hook --> Pipeline[URL pipeline]
  Pipeline --> Canonicalize[Canonicalize and extract features]
  Pipeline --> Rules[Local rules and blocklist]
  Pipeline --> Offscreen[Offscreen document]
  Offscreen --> Model[ONNX Runtime Web and local model]
  Pipeline --> Session[Session verdict storage]
  Pipeline --> Decision{Warn or block?}
  Decision -->|Yes| Warning[Local warning page]
  Decision -->|No| Continue[Navigation continues]
  Session --> Popup[Popup status and diagnostics]
  Warning --> Bypass[Temporary user bypass]
  Bypass --> Hook
```

## Performance

Measured medians on the dummy model, in milliseconds: canonicalization 0.15; feature extraction 0.3; inference 4.6 (119 for the first call); each storage read 1 to 5. The full allowed URL path is about 15 ms. These are prototype measurements and will vary by machine and browser.

## Limitations

- MV3 cannot pause a navigation while analysis runs. The destination request starts first, and a warning page replaces it after the check completes.
- This is browser-only and does not inspect or intercept phone calls.
- The checked-in model is a neutral dummy model until the real model lands; its score is not a meaningful phishing prediction.
- Voice detection is a later phase and is disabled in the current shared configuration.
- The current checks are a prototype and do not guarantee that every phishing page will be detected.
- The Top-Sites Guard allows listed popular domains past URL-level Bloom and model checks. Malicious or compromised content hosted on those domains may still pass URL-level checks and relies on page-level checks for detection.
- In-page warning banners can be suppressed or removed by a hostile page. A toolbar badge is planned as a more trusted notification channel.
- Page checks do not scan password forms inside iframes.
- Page-check risk weights are currently hand-set and have not been tuned against a labelled dataset.
- Top-site hits skip URL-level checks (Bloom filter and model), so abuse of a popular host is caught only by the page checks. Shorteners, paste sites and user-content hosts are excluded from the list (tools/top-sites-exclusions.json).
- Pipeline stage order is an implementation choice and is not defined in docs/contracts.md.

## Roadmap

1. Integrate and validate the production URL model and blocklist artifacts.
2. Improve page-level signals and popup settings/history workflows.
3. Measure latency and detection quality against representative held-out data.
4. Plan the separately scoped voice detection phase.
