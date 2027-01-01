/// <reference types="node" />
import { test as base, expect, chromium, type BrowserContext, type Page } from '@playwright/test'
import { createServer, type Server } from 'node:http'
import { mkdtemp, rm, stat } from 'node:fs/promises'
import { resolve, sep, extname } from 'node:path'
import { tmpdir } from 'node:os'
import { readFile } from 'node:fs/promises'

type Fixtures = { context: BrowserContext; page: Page; extensionId: string; demoUrl: string; workerErrors: string[] }
export const test = base.extend<Fixtures>({
  context: async ({ demoUrl }, provide) => {
    void demoUrl
    const dist = resolve('dist')
    try { await stat(resolve(dist, 'manifest.json')) } catch { throw new Error('Built extension missing at extension/dist. Run npm run build before E2E tests.') }
    const userDir = await mkdtemp(resolve(tmpdir(), 'phishguard-e2e-'))
    let context: BrowserContext | undefined
    try {
      context = await chromium.launchPersistentContext(userDir, { channel: 'chromium', headless: !process.env.PW_HEADED, args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`] })
      await provide(context)
    } finally {
      await context?.close()
      await rm(userDir, { recursive: true, force: true })
    }
  },
  workerErrors: async ({ context }, provide) => {
    const errors: string[] = []
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker')
    worker.on('console', message => {
      if (message.type() === 'error') errors.push(message.text())
    })
    await provide(errors)
  },
  extensionId: async ({ context }, provide) => {
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker')
    const id = new URL(worker.url()).host
    await provide(id)
  },
  demoUrl: async ({ browserName }, provide) => {
    void browserName
    const root = resolve('..', 'demo-assets')
    const server: Server = createServer(async (req, res) => {
      try {
        const pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname)
        const file = resolve(root, `.${pathname}`)
        if (!file.startsWith(root + sep)) { res.writeHead(403).end(); return }
        const body = await readFile(file)
        res.setHeader('Content-Type', extname(file) === '.html' ? 'text/html' : 'application/octet-stream')
        res.end(body)
      } catch { res.writeHead(404).end() }
    })
    try {
      await new Promise<void>(resolveListen => server.listen(0, '127.0.0.1', resolveListen))
      const address = server.address()
      if (!address || typeof address === 'string') throw new Error('Could not start local demo server')
      await provide(`http://127.0.0.1:${address.port}`)
    } finally {
      if (server.listening) await new Promise<void>((ok, fail) => server.close(error => error ? fail(error) : ok()))
    }
  },
  page: async ({ context }, provide) => { const page = await context.newPage(); await provide(page) },
})
export { expect }
