// The interface: Vue 3 + Pinia. Each feature registers what it adds to the shell, then the data is loaded.
import '@xterm/xterm/css/xterm.css'
import './styles/app.css'
import './styles/workspace.css'
import './styles/shell.css'
import { createPinia } from 'pinia'
import { createApp } from 'vue'
import App from './App.vue'
import { registerFeatures } from './features'
import { i18nPlugin } from './i18n'
import { api } from './services/api'
import { startApplication } from './startup'

document.body.classList.add(api.platform === 'darwin' ? 'mac' : 'other')
// a file dropped outside a drop zone must not make the window navigate to it
addEventListener('dragover', event => event.preventDefault())
addEventListener('drop', event => event.preventDefault())

const app = createApp(App).use(createPinia()).use(i18nPlugin)
registerFeatures()
app.mount('#app')
void startApplication()
