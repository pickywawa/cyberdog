import { resolve } from 'node:path'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'electron-vite'
import { editionOptions } from './build-tools/mas-edition'
import { sharedCommonJs } from './build-tools/vite-shared-cjs'

const shared = resolve(__dirname, 'src/shared')
/** the regular edition, or the Mac App Store one (CYBERDOG_EDITION=mas) */
const edition = editionOptions()

export default defineConfig({
  main: {
    define: edition.define,
    plugins: edition.plugins,
    resolve: { alias: { '@shared': shared } },
    build: {
      minify: edition.minify,
      // dependencies stay in node_modules (native modules such as node-pty and ssh2's crypto)
      externalizeDeps: true,
      rollupOptions: { input: { index: resolve(__dirname, 'src/main/index.ts') } },
    },
  },
  preload: {
    define: edition.define,
    resolve: { alias: { '@shared': shared } },
    build: {
      minify: edition.minify,
      externalizeDeps: true,
      rollupOptions: { input: { index: resolve(__dirname, 'src/preload/index.ts') } },
    },
  },
  renderer: {
    root: resolve(__dirname, 'src/renderer'),
    resolve: { alias: { '@shared': shared, '@renderer': resolve(__dirname, 'src/renderer/src') } },
    define: edition.define,
    plugins: [...edition.plugins, sharedCommonJs(shared), vue()],
    build: {
      minify: edition.minify,
      rollupOptions: { input: { index: resolve(__dirname, 'src/renderer/index.html') } },
    },
  },
})
