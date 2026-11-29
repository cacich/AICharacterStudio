import { catalogText } from './i18n/sections/catalog'
import { createApp } from 'vue'

import '@fontsource/noto-sans-tc/400.css'
import '@fontsource/noto-sans-tc/500.css'
import '@fontsource/noto-sans-tc/700.css'
import '@fontsource/noto-sans-tc/900.css'
import '@fontsource/chakra-petch/500.css'
import '@fontsource/chakra-petch/600.css'
import '@fontsource/chakra-petch/700.css'

import './style.css'
import './composables/useSettings'
import App from './App.vue'
import { live } from './data/workstation'
import { initialize } from './data/catalog'
import { report } from './data/errorDetails'
window.addEventListener('studio-error',e=>report((e as CustomEvent).detail))
window.addEventListener('unhandledrejection',e=>report(String(e.reason)))
const app=createApp(App)
app.config.errorHandler=(error)=>{report(String(error));console.error(error)}
async function start() {
  if (live) {
    const root = document.querySelector('#app')!
    root.textContent = catalogText.value.loading
    try {
      await initialize()
    } catch (error) {
      root.textContent = catalogText.value.failed + String(error)
      const retry = document.createElement('button')
      retry.textContent = catalogText.value.retry
      const timer = window.setTimeout(reconnect, 8000)
      function reconnect() {
        clearTimeout(timer)
        retry.disabled = true
        void start()
      }
      retry.onclick = reconnect
      root.append(retry)
      return
    }
  }
  app.mount('#app')
}
void start()
