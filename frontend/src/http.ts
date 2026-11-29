export class StudioRequestError extends Error {
  constructor(message: string, readonly status: number) { super(message) }
}

export async function read<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init)
  if (!response.ok) throw new StudioRequestError(await response.text(), response.status)
  return response.json()
}

export async function postAction<T>(op: string, payload: Record<string, unknown>): Promise<T> {
  const response = await read<{result:T}>('/api/' + op, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  return response.result
}
