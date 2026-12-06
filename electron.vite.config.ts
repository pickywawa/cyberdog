import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'

const shared = resolve(__dirname, 'src/shared')

export default defineConfig({
  main: {
    resolve: { alias: { '@shared': shared } },
    build: {
      // dependencies stay in node_modules (native modules such as node-pty and ssh2's crypto)
      externalizeDeps: true,
      rollupOptions: { input: { index: resolve(__dirname, 'src/main/index.js') } },
    },
  },
  preload: {
    resolve: { alias: { '@shared': shared } },
    build: {
      externalizeDeps: true,
      rollupOptions: { input: { index: resolve(__dirname, 'src/preload/index.ts') } },
    },
  },
})
