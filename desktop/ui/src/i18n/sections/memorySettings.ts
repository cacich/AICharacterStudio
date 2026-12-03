import { defineSection } from '../section'

const gb = (bytes: number) => (bytes / 2 ** 30).toFixed(1) + ' GB'

export const text = defineSection({
  'zh-TW': {
    tab: '記憶體',
    usage: '模型記憶體',
    usageHint: 'ComfyUI 生成完會把模型留在記憶體，下一張才不必重新載入。不生成時可以先釋放。',
    stopped: 'ComfyUI 目前沒有執行，沒有佔用記憶體。',
    process: (committed: number, working: number) => `ComfyUI 佔用 ${gb(committed)}，實際在 RAM 裡 ${gb(working)}`,
    vram: (used: number, total: number) => `顯示記憶體 ${gb(used)} / ${gb(total)}`,
    free: '立即釋放', freeing: '釋放中…', freed: '已請 ComfyUI 卸下模型；正在生成時會等這張完成。', refresh: '重新整理',
    idle: '閒置自動釋放', idleHint: '沒有任務超過這段時間就卸下模型。釋放後的下一張要重新從硬碟載入模型，會多等幾秒到幾十秒。',
    off: '不釋放', minutes: (n: number) => `${n} 分鐘`,
  },
  'zh-CN': {
    tab: '内存',
    usage: '模型内存',
    usageHint: 'ComfyUI 生成后会把模型留在内存，下一张才不必重新加载。不生成时可以先释放。',
    stopped: 'ComfyUI 目前没有运行，没有占用内存。',
    process: (committed: number, working: number) => `ComfyUI 占用 ${gb(committed)}，实际在 RAM 中 ${gb(working)}`,
    vram: (used: number, total: number) => `显存 ${gb(used)} / ${gb(total)}`,
    free: '立即释放', freeing: '释放中…', freed: '已请 ComfyUI 卸载模型；正在生成时会等这张完成。', refresh: '刷新',
    idle: '闲置自动释放', idleHint: '没有任务超过这段时间就卸载模型。释放后的下一张需要重新从硬盘加载模型，会多等几秒到几十秒。',
    off: '不释放', minutes: (n: number) => `${n} 分钟`,
  },
  en: {
    tab: 'Memory',
    usage: 'Model memory',
    usageHint: 'ComfyUI keeps models in memory after generating so the next image starts faster. Release them when you are not generating.',
    stopped: 'ComfyUI is not running and uses no memory.',
    process: (committed: number, working: number) => `ComfyUI uses ${gb(committed)}, ${gb(working)} of it in RAM`,
    vram: (used: number, total: number) => `VRAM ${gb(used)} / ${gb(total)}`,
    free: 'Release now', freeing: 'Releasing…', freed: 'ComfyUI will unload its models; a running image finishes first.', refresh: 'Refresh',
    idle: 'Release when idle', idleHint: 'Unload models after no task has run for this long. The next image then reloads the model from disk, adding a few seconds to a minute.',
    off: 'Never', minutes: (n: number) => `${n} min`,
  },
  ja: {
    tab: 'メモリ',
    usage: 'モデルのメモリ',
    usageHint: 'ComfyUI は生成後もモデルをメモリに残し、次の生成を速くします。生成しないときは解放できます。',
    stopped: 'ComfyUI は実行されておらず、メモリを使用していません。',
    process: (committed: number, working: number) => `ComfyUI の使用量 ${gb(committed)}（RAM 上 ${gb(working)}）`,
    vram: (used: number, total: number) => `VRAM ${gb(used)} / ${gb(total)}`,
    free: '今すぐ解放', freeing: '解放中…', freed: 'ComfyUI にモデルの解放を依頼しました。生成中の場合は完了後に解放されます。', refresh: '更新',
    idle: 'アイドル時に解放', idleHint: 'タスクがこの時間実行されないとモデルを解放します。解放後の次の生成ではモデルを再読み込みするため、数秒から数十秒長くかかります。',
    off: '解放しない', minutes: (n: number) => `${n} 分`,
  },
})
