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
import { messages } from './i18n'
import { live } from './data/workstation'
import { initialize, type BootStep } from './data/catalog'
import { report } from './data/errorDetails'
window.addEventListener('studio-error',e=>report((e as CustomEvent).detail))
window.addEventListener('unhandledrejection',e=>report(String(e.reason)))
const app=createApp(App)
app.config.errorHandler=(error)=>{report(String(error));console.error(error)}

/** index.html 的啟動畫面：只切換狀態與文字，不覆蓋整個 #app */
const boot = document.getElementById('boot')
const bootPart = (name: string) => boot?.querySelector<HTMLElement>(`[data-boot="${name}"]`) ?? null
const RETRY_DELAY = 8000
let retryTimer = 0

/* ---------- 載入的每一步：顯示正在載入什麼、做完哪些、整體進度 ---------- */
type Step = 'bundle' | BootStep
type StepState = 'pending' | 'active' | 'done' | 'failed'
/** 各步驟佔整體進度的比重（合計 100）；紀錄最多，佔最大一段 */
const WEIGHT: Record<Step, number> = { bundle: 15, connect: 10, records: 30, state: 10, loras: 10, references: 10, workflows: 10, prepare: 5 }
const STEPS = Object.keys(WEIGHT) as Step[]
const steps = new Map<Step, { state: StepState; count?: number }>()

function resetSteps() {
  // 這段程式能跑，代表介面程式已經載完
  for (const step of STEPS) steps.set(step, { state: step === 'bundle' ? 'done' : 'pending' })
}

function setStep(step: Step, state: StepState, count?: number) {
  steps.set(step, { state, count })
  paintSteps()
}

function paintSteps() {
  if (!boot) return
  const text = catalogText.value
  let done = 0
  let current: Step | null = null
  for (const step of STEPS) {
    const { state, count } = steps.get(step)!
    if (state === 'done') done += WEIGHT[step]
    if (state === 'active' && !current) current = step
    const row = boot.querySelector<HTMLElement>(`[data-step="${step}"]`)
    if (!row) continue
    row.dataset.state = state
    const label = row.querySelector('span'), detail = row.querySelector('em')
    if (label) label.textContent = text.steps[step]
    if (detail) detail.textContent = state === 'done' && count !== undefined ? text.stepCount(count) : ''
  }
  boot.dataset.progress = 'steps'
  boot.style.setProperty('--boot-pct', `${done}%`)
  const bar = bootPart('progress'), pct = bootPart('pct'), status = bootPart('status')
  bar?.setAttribute('aria-valuenow', String(done))
  if (pct) pct.textContent = `${done}%`
  if (status && boot.dataset.state === 'loading') status.textContent = current ? text.stepNow(text.steps[current]) : text.loading
}

/** 品牌名跟著介面語言；非繁中字典是非同步載入，載好之前先沿用 index.html 的字樣 */
function showBrand() {
  const brand = bootPart('brand')
  if (brand) brand.textContent = messages.value.brand
}

function showLoading() {
  if (!boot) return
  boot.dataset.state = 'loading'
  showBrand()
  resetSteps()
  paintSteps()
}

function showFailure(error: unknown) {
  if (!boot) return
  const text = catalogText.value
  boot.dataset.state = 'failed'
  showBrand()
  // 卡在哪一步就標出哪一步
  for (const [step, value] of steps) if (value.state === 'active') steps.set(step, { state: 'failed' })
  paintSteps()
  const status = bootPart('status'), hint = bootPart('hint'), detail = bootPart('error')
  const retry = bootPart('retry') as HTMLButtonElement | null, label = bootPart('retry-label')
  if (status) status.textContent = text.failed
  if (hint) hint.textContent = text.failedHint
  if (detail) detail.textContent = String(error)
  if (label) label.textContent = text.retry
  if (retry) {
    retry.disabled = false
    retry.onclick = reconnect
  }
}

/** 按「重新連線」或 8 秒自動重試：回到載入畫面，從第一步重新走一次進度 */
function reconnect() {
  clearTimeout(retryTimer)
  void start()
}

async function start() {
  if (live) {
    showLoading()
    try {
      await initialize((step, done, count) => setStep(step, done ? 'done' : 'active', count))
      // 讓「準備介面」那一格畫出來再掛載（掛載是同步的，會直接換掉啟動畫面）
      await new Promise(requestAnimationFrame)
    } catch (error) {
      showFailure(error)
      retryTimer = window.setTimeout(reconnect, RETRY_DELAY)
      return
    }
  }
  app.mount('#app')
}
void start()
