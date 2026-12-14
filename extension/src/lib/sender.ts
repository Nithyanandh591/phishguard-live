// True only for messages from this extension's own pages or service worker.
// Content scripts share the extension id but run with the web page's origin,
// so they are rejected here.
export function isExtensionSender(sender: chrome.runtime.MessageSender): boolean {
  if (sender.id !== chrome.runtime.id) return false
  const base = chrome.runtime.getURL('') // "chrome-extension://<id>/"
  const origin = base.replace(/\/$/, '') // "chrome-extension://<id>"
  return sender.origin === origin || sender.url?.startsWith(base) === true
}

export function isContentScriptSender(sender: chrome.runtime.MessageSender): boolean {
  return sender.id === chrome.runtime.id && typeof sender.tab?.id === 'number' &&
    typeof sender.url === 'string' && !sender.url.startsWith(chrome.runtime.getURL(''))
}
