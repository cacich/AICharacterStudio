export const splitTags = (value: string) =>
  value
    .split(/[,，\r\n]/)
    .map((tag) => tag.trim())
    .filter(Boolean)

export const joinTags = (tags: string[]) => tags.join(', ')

export function replaceTrigger(text: string, from: string, to: string) {
  if (!from || !to) return text
  return text.split(/([,，\r\n]+)/).map((part, i) =>
    i % 2 === 0 && part.trim().toLowerCase() === from.trim().toLowerCase()
      ? part.replace(part.trim(), () => to) : part
  ).join('')
}
