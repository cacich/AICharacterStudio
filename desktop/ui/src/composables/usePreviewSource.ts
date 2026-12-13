import { ref, watch } from 'vue'

/** 連續換圖時先顯示當張縮圖，停下來才讀取原圖。關閉或切換即取消等待。 */
export function usePreviewSource(original: () => string | undefined, thumbnail: () => string | undefined) {
  const source = ref<string>()
  let lastChange = -Infinity
  watch(original, (url, _, cleanup) => {
    const now = performance.now()
    const preview = thumbnail()
    if (url && preview && preview !== url && now - lastChange < 120) {
      source.value = undefined
      const timer = window.setTimeout(() => { source.value = url }, 85)
      cleanup(() => clearTimeout(timer))
    } else source.value = url
    lastChange = now
  }, { immediate: true })
  return source
}
