import { reactive } from 'vue'
import { desk, fileBytes } from './production'
import { live } from './workstation'
import { notifyTask } from './taskNotify'
import { text as notifyText } from '../i18n/sections/notify'

/**
 * 試產對照的資料：原作圖、每一輪試產與 AI 比對結果。
 * 正式模式存在後端（desktop_meta characterTest），離開頁面或重新整理後讀回；預覽模式存在記憶體。
 */
export type TestView = 'portrait' | 'front' | 'angle'
export type TestField = 'core' | 'negative' | 'hair' | 'eyes' | 'face' | 'body' | 'outfit' | 'items'
export type ConcernVerdict = 'confirmed' | 'partly' | 'rejected' | 'unknown'
export type ReferenceSource = 'Official' | 'Others'

export interface TestIssue { field: TestField; problem: string; change?: string; suggestion: string; concerns?: number[] }
export interface TestConcern { text: string; verdict: ConcernVerdict; finding: string }
export interface TestCompare {
  score: number | null
  summary: string
  issues: TestIssue[]
  concerns?: TestConcern[]
  at?: number
  references?: string[]
}
export interface TestRound {
  id: string
  seed: number
  jobs: string[]
  views: TestView[]
  prompt: string
  negative: string
  fields?: Partial<Record<TestField, string>>
  changes?: { field: TestField; text: string }[]
  at: number
  compare: TestCompare | null
  comparing: { at: number; concerns: string[] } | null
  compareError: string | null
  applied: number[]
}
export interface TestReference { id: string; name: string; width: number; height: number; source: string; generated?: boolean; url?: string }
export interface TestState { references: TestReference[]; rounds: TestRound[] }
export interface QueuePayload {
  prompt: string
  negative: string
  fields: Record<TestField, string>
  newSeed: boolean
  applied?: { round: string; issues: number[] }
  changes?: { field: TestField; text: string }[]
}

export const VIEWS: TestView[] = ['portrait', 'front', 'angle']
export const MAX_REFS = 4
/** 會進到試產提示詞的欄位；髮型、眼睛、臉型只是描述，不影響試產 */
export const RENDER_FIELDS: TestField[] = ['core', 'negative', 'body', 'outfit', 'items']

/* ---------- 預覽模式：記憶體裡的假資料 ---------- */
const mock = reactive(new Map<string, TestState>())
const uid = () => Math.random().toString(16).slice(2, 10)
function mockState(character: string, portrait?: TestReference) {
  if (!mock.has(character)) mock.set(character, { references: portrait ? [portrait] : [], rounds: [] })
  return mock.get(character)!
}
const copy = (state: TestState): TestState => JSON.parse(JSON.stringify(state))
/** 預覽模式每張試產圖要多久完成 */
export const MOCK_RENDER_MS = 900

export async function loadTest(character: string, portrait?: TestReference): Promise<TestState> {
  if (!live) return copy(mockState(character, portrait))
  return await desk('characterTest', { character, action: 'get' }) as TestState
}

export async function queueTest(character: string, payload: QueuePayload): Promise<TestState> {
  if (live) return await desk('characterTest', { character, action: 'queue', ...payload }) as TestState
  const state = mockState(character)
  const last = state.rounds[state.rounds.length - 1]
  if (payload.applied) markMock(state, payload.applied.round, payload.applied.issues)
  state.rounds.push({
    id: uid(), seed: last && !payload.newSeed ? last.seed : Math.floor(Math.random() * 1e12),
    jobs: VIEWS.map((view) => `mock-${view}-${uid()}`), views: [...VIEWS], prompt: payload.prompt, negative: payload.negative,
    fields: payload.fields, changes: payload.changes ?? [], at: Date.now(), compare: null, comparing: null, compareError: null, applied: [],
  })
  return copy(state)
}

function markMock(state: TestState, round: string, issues: number[]) {
  const r = state.rounds.find((x) => x.id === round)
  if (r) r.applied = [...new Set([...r.applied, ...issues])].sort((a, b) => a - b)
}

export async function markApplied(character: string, round: string, issues: number[]): Promise<TestState> {
  if (live) return await desk('characterTest', { character, action: 'applied', round, issues }) as TestState
  const state = mockState(character)
  markMock(state, round, issues)
  return copy(state)
}

export async function setReferences(character: string, ids: string[], pool: TestReference[] = []): Promise<TestState> {
  if (live) return await desk('characterTest', { character, action: 'references', ids }) as TestState
  const state = mockState(character)
  const known = [...state.references, ...pool]
  state.references = ids.map((id) => known.find((r) => r.id === id)).filter((r): r is TestReference => !!r).slice(0, MAX_REFS)
  return copy(state)
}

/** 新的原作圖存成角色的訓練素材，再加入比對 */
export async function addReference(character: string, file: File, source: ReferenceSource): Promise<{ state: TestState; existing: boolean }> {
  if (live) {
    const result = await desk('characterTest', { character, action: 'addReference', name: file.name, bytes: await fileBytes(file), source }) as { state: TestState; existing: boolean }
    return result
  }
  const state = mockState(character)
  if (state.references.length >= MAX_REFS) throw new Error(`原作圖最多 ${MAX_REFS} 張`)
  const url = URL.createObjectURL(file)
  const probe = new Image()
  probe.src = url
  await probe.decode().catch(() => undefined)
  state.references.push({ id: uid(), name: file.name, width: probe.naturalWidth || 3, height: probe.naturalHeight || 4, source, url })
  return { state: copy(state), existing: false }
}

export interface ComparePayload {
  round: string
  assistant: unknown
  concerns: string[]
  labels: Record<TestView, string>
  language: string
}

/** 比對完成或失敗時發出通知（離開分頁也會跳） */
export async function compareTest(character: string, payload: ComparePayload, name = ''): Promise<TestState> {
  const t = notifyText.value.ai
  try {
    const state = await runCompare(character, payload)
    const at = state.rounds.findIndex((r) => r.id === payload.round)
    const round = state.rounds[at]
    if (round?.compare) {
      notifyTask({ keys: [`compare:${payload.round}:${round.compare.at ?? Date.now()}`], kind: 'ai', ok: true, title: t.compareDone, body: t.compareBody(name, at + 1, round.compare.score), href: `#/characters/${character}` })
    } else if (round?.compareError) {
      notifyTask({ keys: [`compare:${payload.round}:error`], kind: 'ai', ok: false, title: t.compareFailed, body: `${name} · ${round.compareError}`, href: `#/characters/${character}` })
    }
    return state
  } catch (e) {
    notifyTask({ keys: [`compare:${payload.round}:${Date.now()}`], kind: 'ai', ok: false, title: t.compareFailed, body: `${name} · ${e instanceof Error ? e.message : String(e)}`, href: `#/characters/${character}` })
    throw e
  }
}

async function runCompare(character: string, payload: ComparePayload): Promise<TestState> {
  if (live) {
    const { language, ...rest } = payload
    return await desk('characterTestCompare', { character, ...rest, context: { language } }) as TestState
  }
  const state = mockState(character)
  const round = state.rounds.find((r) => r.id === payload.round)
  if (!round) throw new Error('找不到這一輪試產')
  round.comparing = { at: Date.now(), concerns: payload.concerns }
  round.compareError = null
  // 和正式模式一樣：結果寫回這一輪，離開分頁再回來也看得到
  await new Promise((resolve) => setTimeout(resolve, 1600))
  const fields = round.fields ?? {}
  round.comparing = null
  round.applied = []
  round.compare = {
    score: 74,
    summary: '預覽模式的示意比對：髮色與服裝大致吻合，耳飾在全身圖消失、瞳色偏藍。',
    concerns: payload.concerns.map((text, i) => ({
      text,
      verdict: (['confirmed', 'partly', 'rejected'] as const)[i % 3],
      finding: i % 3 === 2 ? '試產圖這裡和原作一致，不需要修改。' : '三張試產圖都看得到這個差異。',
    })),
    issues: [
      { field: 'core', problem: '瞳色偏藍，缺少粉色瞳孔。', change: '加入粉色瞳孔、移除藍色瞳色', suggestion: (fields.core ?? '').replace(/,?\s*green eyes/i, '') + ', pink irises, soft pink eyes', concerns: payload.concerns.length ? [0] : [] },
      { field: 'items', problem: '全身圖沒有畫出耳飾。', change: '補上全身圖也要看得到的耳飾', suggestion: ((fields.items ?? '') + ' Both earrings stay clearly visible in full-body views.').trim(), concerns: [] },
      { field: 'hair', problem: '描述沒有提到髮尾的漸層。', change: '補上髮尾漸層', suggestion: ((fields.hair ?? '') + ' 髮尾帶淡紫色漸層。').trim(), concerns: [] },
    ],
  }
  return copy(state)
}
