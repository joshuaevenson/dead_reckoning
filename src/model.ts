/** Optional Chat Completions transport. Only explicitly configured sessions contact a model. */
import type { Model } from './actors/assistant.js'

/** Keep the endpoint and credentials outside campaign files and redact transport failures. */
export function configuredModel(): Model | undefined {
  const { DR_AI_URL: url, DR_AI_MODEL: model, DR_AI_KEY: key } = process.env
  if (!url || !model) return undefined
  return async (instructions, request) => {
    try {
      const response = await fetch(url, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(30000),
        headers: {
          'Content-Type': 'application/json',
          ...(key ? { Authorization: 'Bearer ' + key } : {}),
        },
        body: JSON.stringify({
          model,
          messages: [
            {
              role: 'system',
              content: instructions,
            },
            {
              role: 'user',
              content: request,
            },
          ],
        }),
      })
      if (!response.ok) throw new Error()
      const content = (await response.json()).choices[0].message.content
      if (typeof content !== 'string' || !content.trim()) throw new Error()
      return content.replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f]/g, '').trim()
    } catch {
      throw new Error('The model did not answer. Check the assistant settings. No order was sent.')
    }
  }
}
