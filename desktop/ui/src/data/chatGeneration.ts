/** Match complete affirmative commands. Mentions in questions or explanations stay in chat. */
const numbers = '(?:\\d+|[一二兩三四五六七八九]?十[一二三四五六七八九]?|[一二兩三四五六七八九])'
const digits = '零一二三四五六七八九'
function countOf(value: string) {
  if (/^\d+$/.test(value)) return Number(value)
  const [tens, ones] = value.replace('兩', '二').split('十')
  if (ones === undefined) return digits.indexOf(tens)
  return (tens ? digits.indexOf(tens) : 1) * 10 + (ones ? digits.indexOf(ones) : 0)
}

const prefix = '(?:好[,、 ]*)?(?:請|请)?(?:幫我|帮我)?'
const plan = '(?:(?:照|按|用|依照)(?:這|这|該|该|目前|剛剛|刚刚|上面|此)(?:個|个|一)?(?:版|方案|配方)(?:方案)?[, ]*)?'
const action = '(?:開始|开始|直接)?(?:批量|批次)?(?:生成|出圖|出图|產圖|产图)'
const review = '(?:完成後|完成后|生成後|生成后|並|并|然後|然后)(?:請|请)?(?:幫我|帮我|一起)?(?:比較|比较|看圖|看图|看結果找問題|看结果找问题|看結果|看结果|分析|檢討|找問題|找问题)(?:原圖|原图|結果|结果|圖片|图片|成品|差異|差异|一下)?'
const command = new RegExp('^'+prefix+' *'+plan+action+' *('+numbers+')? *(?:張|张)?(?:圖|图|圖片|图片)?(?:[, ]*('+review+'))?$','u')

export function generationCommand(message: string) {
  const text = message.normalize('NFKC').trim().replace(/[。!]+$/, '').trim()
  const quick = /^(?:這個方向批量|这个方向批量|批量|批次)\s*(\d+)\s*[張张]$/u.exec(text)
  if (quick) return {count:Number(quick[1]), review:''}
  const match = command.exec(text)
  if (match) return {count:match[1] ? countOf(match[1]) : 1, review:match[2] || ''}
  const english = /^(?:please )?(?:generate|render)(?: (\d+|one))?(?: images?)?$/i.exec(text)
  return english ? {count:Number(english[1] === 'one' ? 1 : english[1] || 1), review:''} : null
}
