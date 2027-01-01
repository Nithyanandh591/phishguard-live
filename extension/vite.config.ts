import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { crx } from '@crxjs/vite-plugin'
import { viteStaticCopy } from 'vite-plugin-static-copy'
import manifest from './manifest.config.ts'

export default defineConfig({
  plugins: [
    react(),
    crx({ manifest }),
    viteStaticCopy({
      targets: [{
        src: 'node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.{mjs,wasm}',
        dest: 'ort',
      }],
    }),
    {
      name: 'remove-duplicate-ort-wasm',
      generateBundle(_options, bundle) {
        for (const [fileName, output] of Object.entries(bundle)) {
          if (output.type === 'asset' && /^assets\/ort-wasm-simd-threaded-[^/]+\.wasm$/.test(fileName)) {
            delete bundle[fileName]
          }
        }
      },
    },
  ],
  resolve: {
    alias: {
      '@shared': fileURLToPath(new URL('../shared', import.meta.url)),
    },
  },
  test: {
    exclude: ['e2e/**', '**/node_modules/**'],
    environment: 'node',
    pool: 'threads',
    maxWorkers: 1,
    fileParallelism: false,
  },
  build: {
    rollupOptions: {
      input: {
        popup: resolve(fileURLToPath(new URL('.', import.meta.url)), 'index.html'),
        options: resolve(fileURLToPath(new URL('.', import.meta.url)), 'options.html'),
        warning: resolve(fileURLToPath(new URL('.', import.meta.url)), 'warning.html'),
        offscreen: resolve(fileURLToPath(new URL('.', import.meta.url)), 'offscreen.html'),
      },
    },
  },
})
