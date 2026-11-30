/**
 * 各助手可選的模型與推理強度：助手連線設定、角色的 AI 填寫與試產比對共用。
 * 模型可以自己輸入，這裡只是常用選項；推理強度依助手與模型而不同，空陣列表示不能調整。
 */
export function modelChoices(id: string | undefined, via: 'cli' | 'api' = 'cli'): string[] {
  switch (id) {
    case 'codex': return ['gpt-6.2-astra', 'gpt-6.2-sol']
    case 'claude': return via === 'cli' ? ['sonnet', 'opus', 'haiku', 'claude-opus-5-5'] : ['claude-opus-5-5', 'claude-sonnet-4-6']
    case 'gemini': return via === 'cli'
      ? ['gemini-4-neon', 'gemini-4-carbon', 'gemini-4-hydrogen', 'gemini-pro-orchestrator-neon', 'gemini-pro-orchestrator']
      : ['gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-pro-preview', 'gemini-2.5-flash']
    default: return []
  }
}

export function effortChoices(id: string | undefined, model: string, via: 'cli' | 'api' = 'cli'): string[] {
  if (id === 'gemini') {
    if (via === 'cli') {
      const m = model.trim().toLowerCase()
      if (/orchestrator|-(low|medium|high|xhigh|max)$/.test(m)) return []
      return !m || m === 'gemini-4-neon' || m === 'gemini-4-hydrogen'
        ? ['low', 'medium', 'high', 'xhigh']
        : ['low', 'medium', 'high']
    }
    if (!/^gemini-(2\.5-|3)/.test(model)) return []
    if (model.startsWith('gemini-3-pro')) return ['low', 'high']
    return ['low', 'medium', 'high']
  }
  const levels = ['low', 'medium', 'high']
  if (id === 'codex') levels.push('xhigh')
  if (id === 'claude') levels.push('max')
  return levels
}
