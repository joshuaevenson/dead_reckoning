/** Dated enclosures, correspondence and the general's private papers. */
import { z } from 'zod'
import { command } from '../engine/world.js'
import { observation } from '../engine/visibility.js'

export const dossier = z.object({
  commander: z.string(),
  strength: z.string(),
  interests: z.string(),
  source: z.string(),
})

// Omitted readings were withheld or never measured. A measured zero is evidence.
export const evidence = z.object({
  port: z.string(),
  source: z.string(),
  since: z.number(),
  observed: z.number(),
  passages: z.int().nonnegative().optional(),
  tankers: z.int().nonnegative().optional(),
  fuelPercent: z.number().min(0).max(100).optional(),
})

export const sighting = z.object({
  observed: z.number(),
  ships: z.int().positive(),
  sectors: z.array(z.string()),
})

export const fieldFix = observation.extend({
  earlierContact: sighting.optional(),
  evidence: evidence.optional(),
  unit: z.string().optional(),
  course: command,
})

export const assessment = z.object({
  mission: z.string().max(80).nullable(),
  focus: z.string().nullable(),
  situation: z.string().max(150),
  decision: z.string().max(90).nullable(),
  inquiry: z.string().max(100).nullable(),
  advice: z.array(z.object({
    from: z.string(),
    recommendation: z.string().max(80),
  })).max(2),
})

const envelope = z.object({
  from: z.string(),
  to: z.string(),
  written: z.number(),
  received: z.number(),
  reviewed: z.number().optional(),
  acknowledges: z.union([z.number(), z.array(z.number())]).optional(),
  body: z.string(),
  assessment: assessment.optional(),
})

export const letter = z.discriminatedUnion('type', [
  envelope.extend({ type: z.literal('letter') }),
  envelope.extend({
    type: z.literal('intelligence'),
    dossier,
    records: z.array(evidence),
  }),
  envelope.extend({
    type: z.literal('chart'),
    chart: z.record(z.string(), fieldFix),
  }),
  envelope.extend({
    type: z.literal('report'),
    fix: fieldFix,
  }),
  envelope.extend({
    type: z.literal('port'),
    port: z.string(),
    owner: z.string(),
  }),
])

export const dispatch = z.object({
  to: z.string(),
  written: z.number(),
  body: z.string(),
})

export const specialists = ['intelligence', 'chart', 'quartermaster', 'gunnery'] as const
export const meeting = z.object({
  hour: z.number(),
  question: z.string(),
  opinions: z.array(z.object({
    role: z.enum([...specialists, 'chief']),
    name: z.string(),
    recommendation: z.string(),
  })),
})

// Letters stay in the archive. A draft needs its own copy of replaceable minutes or answers.
const draftSource = z.discriminatedUnion('type', [
  z.object({ type: z.literal('desk') }),
  z.object({
    type: z.literal('letter'),
    index: z.int().nonnegative(),
  }),
  z.object({
    type: z.literal('meeting'),
    meeting,
  }),
  z.object({
    type: z.literal('answer'),
    text: z.string(),
  }),
])

export const draft = dispatch.extend({ source: draftSource })

export type Letter = z.infer<typeof letter>
export type Evidence = z.infer<typeof evidence>
export type Fix = z.infer<typeof fieldFix>
export type Meeting = z.infer<typeof meeting>
export type DraftSource = z.infer<typeof draftSource>
