# Architecture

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

## URL message flow

1. The MV3 service worker receives a top-level navigation through `webNavigation.onBeforeNavigate`.
2. The navigation hook sends the URL to the pipeline, which canonicalizes it and checks local allow/block data.
3. The pipeline checks the bundled top-sites list using an exact hostname match. A match returns an allow verdict before feature extraction, Bloom-filter checks, and model inference. Page-level checks still run separately.
4. For other URLs, the pipeline extracts features and asks the offscreen document for ONNX inference when needed. It combines the model score with rule signals and returns a URL verdict.
5. The worker stores that verdict in `chrome.storage.session` for the tab. For a warn or block verdict it updates the tab to the local warning page; an allowed navigation continues.

MV3 does not let the extension pause the original request while this work runs. Therefore, the warning page replaces the destination after the request starts.
