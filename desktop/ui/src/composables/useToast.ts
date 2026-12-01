/**
 * 各功能頁底部的回饋訊息（.rtoast）：顯示一小段時間後自己消失，新的訊息會取代舊的並重新計時。
 * 用法：const { toast, notify } = useToast()，樣板放 <p v-if="toast" class="rtoast" role="status">。
 */
import { onBeforeUnmount, ref } from 'vue'

export function useToast(ms = 1900) {
  const toast = ref('')
  let timer = 0

  function notify(text: string) {
    toast.value = text
    window.clearTimeout(timer)
    timer = window.setTimeout(() => (toast.value = ''), ms)
  }

  onBeforeUnmount(() => window.clearTimeout(timer))
  return { toast, notify }
}
