export const loraPath = (name: string) => name.replaceAll('\\', '/')
export function loraFileKey(name: string, base?: string) {
  let path = loraPath(name).toLowerCase().replace(/^(?:\.\/)+/, '')
  if (path && base === 'krea2-turbo') {
    if (!path.includes('/')) path = 'k2/' + path
    if (!path.endsWith('.safetensors')) path += '.safetensors'
  }
  return path
}
export const loraStem = (name: string) => (loraPath(name).split('/').pop() || '').replace(/\.safetensors$/i, '')
export const loraKey = (name: string) => loraPath(name).toLowerCase().replace(/^k2\//, '').replace(/\.safetensors$/, '')

/** 去掉資料夾、副檔名與檔名前的中文分類（參考圖作者常把「m87_lora_v1」改成「电影质感m87_lora_v1」） */
export function plainLoraName(name: string) {
  const stem = loraStem(name).toLowerCase()
  return stem.replace(/^[^\u0000-\u007f]+(?=[a-z0-9])/, '') || stem
}

