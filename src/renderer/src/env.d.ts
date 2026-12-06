/// <reference types="vite/client" />
import type { CyberdogApi } from '@shared/ipc/api'

declare global {
  /** the Mac App Store edition: a constant of the build (CYBERDOG_EDITION=mas), its dead branches left out */
  const __MAS__: boolean

  interface Window {
    /** The bridge to the main process (src/preload/index.ts). */
    api: CyberdogApi
  }
}

declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<object, object, unknown>
  export default component
}

declare module '*.ico' {
  const url: string
  export default url
}

export {}
