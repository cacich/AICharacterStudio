import { postAction } from './http'
// Both interfaces share the notification transport. SQLite revisions also cover workers and CLI writes.
export type Domains = readonly string[]
const changes = new EventTarget()
const channel = new BroadcastChannel('studio-catalog-changes-v1')
function deliver(domains: Domains, refreshedLocally = false) {
  changes.dispatchEvent(new CustomEvent('change', { detail: {domains, refreshedLocally} }))
}
channel.onmessage = event => { if (Array.isArray(event.data)) deliver(event.data) }
export function onCatalogChange(listener: (domains: Domains, refreshedLocally: boolean) => void) {
  const handle = (event: Event) => {
    const { domains, refreshedLocally } = (event as CustomEvent).detail
    listener(domains, refreshedLocally)
  }
  changes.addEventListener('change', handle)
  return () => changes.removeEventListener('change', handle)
}
const writes: Record<string, string[]> = {
  cull:['image'], review:['image'], import:['image'], character:['character'], promote:['image'],
  moveImages:['image','character','job'], moveOutputs:['image','character','job'],
  deleteImages:['image','job'], removeCharacter:['character','image','job','snapshot','model','meta.sessions'],
  snapshot:['snapshot','diagnostics'], cleanSnapshot:['diagnostics'], workflow:['workflow'],
  workflowEdit:['workflow'], workflowSave:['workflow'], workflowStripLoras:['workflow'], workRecord:['character'], register:['lora','loraFiles'], checkpointModel:['model','loraFiles'],
  registerCheckpoint:['model','loraFiles'], installReferenceLora:['loraFiles','lora'], deleteLora:['loraFiles','meta.lora','lora'],
  saveArtwork:['artFiles'], referenceGalleryImport:['reference'], pickReference:['reference'], upload:['reference'],
  slot:['reference'], preview:['meta.lora','job'], removeSession:['meta.sessions'],
  enqueue:['job'], retry:['job'], cancel:['job'], queueRound:['job'], evaluation:['evaluation'], template:['template'],
  characterTestCompare:['meta.characterTest'],
}
export function published(op: string, data: Record<string,unknown> = {}, refreshedLocally = false) {
  const key = op === 'desktop' ? String(data.op) : op
  let domains = writes[key]
  if (key === 'import' && data.referenceType) domains = ['reference']
  if (key === 'slot' || key === 'upload') domains = ['pose','outfit'].includes(String(data.slot)) ? ['reference'] : ['image']
  if (key === 'meta') domains = ['meta.' + data.kind, ...(data.kind === 'lora' && (data.patch as any)?.organized ? ['lora'] : [])]
  if (key === 'characterTest' && data.action !== 'get') domains = ['meta.characterTest','image','job']
  if (domains) {
    channel.postMessage(domains)
    setTimeout(() => deliver(domains, refreshedLocally), 0)
  }
}

export function monitorCatalog(onJobs: (active: number, hasVersions: boolean) => void, connection?: (open:boolean) => void) {
  let closed = false, reading = false, again = false, lastFiles = 0
  let socket: WebSocket, retry = 0, disconnected = false
  const known: Record<string,string | number> = {}
  let frames = 0
  function accept(versions:Record<string,string | number>) {
    const changed = Object.keys(versions).filter(key => known[key] !== versions[key])
    Object.assign(known,versions)
    if (!closed && changed.length) deliver(changed)
  }
  async function probe() {
    if (closed) return
    if (reading) { again = true; return }
    reading = true
    try {
      const frameAtStart = frames
      const files = Date.now() - lastFiles >= 15000
      const versions = await postAction<Record<string,string | number>>('desktop', {op:'catalogVersions', files})
      // A newer heartbeat can arrive while the filesystem probe is in flight.
      if (frames !== frameAtStart) for (const key of Object.keys(versions)) {
        if (typeof versions[key] === 'number') delete versions[key]
      }
      accept(versions)
      if (files) lastFiles = Date.now()
    } catch (err) { console.error(err) }
    finally { reading = false; if (again) { again = false; void probe() } }
  }
  function connect() {
    if (closed) return
    socket = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/events')
    socket.onopen = () => {
      connection?.(true)
      if (disconnected) { disconnected = false; deliver(['*', ...Object.keys(known)]) }
      void probe()
    }
    socket.onmessage = event => {
      const frame = JSON.parse(event.data)
      if (frame.versions) { frames++; accept(frame.versions) }
      onJobs(Number(frame.active) || 0, Boolean(frame.versions))
    }
    socket.onclose = () => { disconnected = true; connection?.(false); if (!closed) retry = window.setTimeout(connect, 2000) }
  }
  function resume() { if (!document.hidden) void probe() }
  connect()
  void probe()
  const timer = window.setInterval(probe, 8000)
  window.addEventListener('focus', resume)
  document.addEventListener('visibilitychange', resume)
  return () => {
    closed = true; clearTimeout(retry); clearInterval(timer); socket.close()
    window.removeEventListener('focus', resume); document.removeEventListener('visibilitychange', resume)
  }
}
