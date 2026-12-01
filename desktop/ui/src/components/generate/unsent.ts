/**
 * 還沒送出的輸入文字，依對話分開記。
 * 輸入框所在的畫面離開圖片生成就會卸載，文字放在這裡，回來時才還在。
 * 只留在這個分頁的記憶體，重新整理就清掉；附加的圖片不記。
 */
import { computed, reactive } from 'vue'

const texts = reactive<Record<string, string>>({})

/** 給輸入框用的 v-model：讀寫 key() 那場對話還沒送出的文字 */
export function unsentText(key: () => string) {
  return computed({
    get: () => texts[key()] ?? '',
    set: (value: string) => {
      if (value) texts[key()] = value
      else delete texts[key()]
    },
  })
}

export function clearUnsent(key: string) {
  delete texts[key]
}
