import type { SlotImage } from './generateStore'
import { desk, fileBytes, imageUrl } from './production'
import { live } from './workstation'

export const maxChatAttachments = 6

export async function uploadChatImage(file: File, label: string): Promise<SlotImage> {
  const url = live
    ? imageUrl(await desk('upload', { bytes: await fileBytes(file), name: label }))
    : URL.createObjectURL(file)
  const probe = new Image()
  probe.src = url
  await probe.decode()
  return { hue: 0, seed: 0, ratio: probe.naturalWidth / probe.naturalHeight, label, from: 'upload', strength: 1, tags: [], url }
}
