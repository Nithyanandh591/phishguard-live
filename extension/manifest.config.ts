import { defineManifest } from '@crxjs/vite-plugin'

export default defineManifest({
  manifest_version: 3,
  name: 'PhishGuard Live',
  version: '0.1.0',
  action: { default_popup: 'index.html' },
  options_ui: { page: 'options.html', open_in_tab: true },
  content_scripts: [{
    matches: ['http://*/*', 'https://*/*'],
    js: ['src/page/content.ts'],
    run_at: 'document_idle',
    all_frames: false,
  }],
  background: { service_worker: 'src/background.ts', type: 'module' },
  permissions: ['storage', 'offscreen', 'webNavigation'],
  host_permissions: ['<all_urls>'],
  content_security_policy: {
    extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self'",
  },
})
