/** Two providers, three roles. Credentials live only in these transport closures. */
import { stringify } from 'yaml'
import { z } from 'zod'

const writers = {
  system: 'gpt-6.1-terra',
  character: 'gpt-6-luna',
}

export type Question =
  | { type: 'choice', instructions: string, criteria: Record<string, string> }
  | { type: 'noul', instructions: string }
  | { type: 'score', instructions: string, criteria: string[] }

export interface Models {
  generate<T extends z.ZodType>(role: keyof typeof writers, instructions: string, state: unknown, schema: T): Promise<z.output<T>>
  decide(state: unknown, questions: Record<string, Question>): Promise<Record<string, string | number>>
}

/** Never echo request headers, private prompts or provider error bodies. */
async function post(signal: AbortSignal, url: string, key: string, body: { model: string, [field: string]: unknown }) {
  const start = performance.now()
  try {
    const response = await fetch(url, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(120_000)]),
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + key,
      },
      body: JSON.stringify(body),
    })
    if (!response.ok) throw new Error(new URL(url).hostname + ' returned HTTP ' + response.status + '. Check your keys, access and quota.')
    return await response.json()
  } finally {
    if (process.env.DR_TIMINGS === '1') console.error(body.model, Math.round(performance.now() - start) + 'ms')
  }
}

/** Validate generated structures and every selected option before returning to the game. */
export function connect(openai: string, jev: string, signal = new AbortController().signal): Models {
  return {
    async generate(role, instructions, state, schema) {
      const { $schema, ...shape } = z.toJSONSchema(schema)
      const result = await post(signal, 'https://api.openai.com/v1/responses', openai, {
        model: writers[role],
        reasoning: { effort: role === 'character' ? 'none' : 'low' },
        store: false,
        instructions,
        input: role === 'character' ? stringify(state, {
          aliasDuplicateObjects: false,
          lineWidth: 0,
        }) : JSON.stringify(state),
        text: {
          format: {
            type: 'json_schema',
            name: role,
            strict: true,
            schema: shape,
          },
        },
      })
      const message = result.output.find((item: { type: string }) => item.type === 'message')
      const text = message?.content.find((item: { type: string }) => item.type === 'output_text')?.text
      if (!text) throw new Error(role + ' returned no message.')
      return schema.parse(JSON.parse(text))
    },
    async decide(state, questions) {
      const result = await post(signal, 'https://api.typesafe.ai/v1/systemone', jev, {
        model: 'jev-latest',
        state,
        questions,
      })
      const values: Record<string, string | number> = {}
      for (const [name, question] of Object.entries(questions)) {
        const value = result.answers?.[name]?.[question.type]
        const valid = question.type === 'choice' ? typeof value === 'string' && Object.hasOwn(question.criteria, value)
          : question.type === 'score' ? Number.isFinite(value) && value >= 0 && value <= question.criteria.length - 1
          : Number.isFinite(value) && value >= 0 && value <= 1
        if (!valid) throw new Error('Jev returned an invalid answer for ' + name)
        values[name] = value
      }
      return values
    },
  }
}
