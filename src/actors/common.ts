/** Serializable actors and correspondence. Model clients and credentials never enter a game. */
import { z } from 'zod'
import { command, world } from '../engine/world.js'
import { assessment, dispatch, draft, evidence, fieldFix, letter, meeting, sighting, specialists } from './records.js'

export const person = z.object({
  name: z.string(),
  personality: z.string(),
  knowledge: z.string(),
})
export const authority = z.object({
  port: z.string(),
  government: z.string(),
  official: person,
})

export const mission = command.extend({
  condition: z.string(),
})
export const escalation = z.object({
  request: z.string(),
  target: z.string(),
  rule: z.string(),
}).nullable()
export const mechanic = z.object({
  name: z.string(),
  appliesTo: z.string(),
  question: z.string(),
  recipient: z.string(),
  delayHours: z.number(),
  outcomes: z.array(z.object({
    description: z.string(),
    circumstance: z.string(),
    effect: z.enum(['none', 'cohesion', 'supply']),
    amount: z.number(),
  })),
})
export const prompts = z.object({
  world: z.string(),
  system: z.string(),
  setup: z.string(),
  assembly: z.string(),
  customs: z.string(),
  expand: z.string(),
  correspondence: z.string(),
  escalation: z.string(),
  admiral: z.string(),
  chart: z.string(),
  chief: z.string(),
  intelligence: z.string(),
  quartermaster: z.string(),
  gunnery: z.string(),
  council: z.string(),
  aide: z.string(),
  dictation: z.string(),
  officer: z.string(),
  commander: z.string(),
  troops: z.string(),
  reporting: z.string(),
  port: z.string(),
})

type Prompts = z.infer<typeof prompts>

/** Pair public background with the role and only the sections relevant to this occasion. */
export function prompt(text: Prompts, ...sections: (keyof Prompts)[]) {
  return [text.world, ...sections.map(section => text[section])].join('\n\n')
}

export type Rule = z.infer<typeof mechanic>

const post = z.object({
  person,
  fleet: z.string(),
  home: z.string(),
  inbox: z.array(letter),
  history: z.array(letter),
  memory: z.string(),
  circumstances: z.array(z.string()),
  pending: z.array(dispatch),
})

const officer = post.extend({
  role: z.literal('officer'),
  unit: z.string().optional(),
  reportCourierBack: z.number().optional(),
  liaisonCourierBack: z.number().optional(),
  plan: z.array(mission),
  log: z.array(z.object({
    hour: z.number(),
    location: z.string().nullable(),
    action: z.string(),
    course: command,
    enemyFormations: z.int().nonnegative(),
    engaged: z.boolean(),
  })),
  inspection: evidence.optional(),
  closePass: sighting.optional(),
  lastSignal: z.string().optional(),
  lastReport: fieldFix.optional(),
})

const actor = z.discriminatedUnion('role', [
  officer,
  post.extend({ role: z.enum(['human', 'commander', 'admiral', 'aide', 'chief', ...specialists]) }),
])

// A private physical consequence travels only inside the packet, never in filed correspondence.
const packet = z.object({
  recipient: z.string(),
  arrives: z.number(),
  payload: letter.and(z.object({ effect: mechanic.shape.outcomes.element.optional() })),
})

export const campaign = z.object({
  name: z.string(),
  world,
  prompts,
  actors: z.record(z.string(), actor),
  player: z.string(),
  authorities: z.array(authority),
  circulars: z.array(evidence),
  packets: z.array(packet),
  openingPending: z.boolean(),
  openingChart: z.record(z.string(), fieldFix),
  incoming: z.array(letter),
  sent: z.array(dispatch),
  drafts: z.array(draft).optional(),
  couriers: z.int().positive(),
  rules: z.array(mechanic.extend({
    fleet: z.string(),
    author: z.string(),
  })),
  assessment: assessment.optional(),
  reminders: z.array(z.string()),
  pinned: z.string(),
  conversation: z.array(z.string()),
  meeting: meeting.optional(),
  notes: z.array(z.string()),
})

export type Campaign = z.infer<typeof campaign>
export type Actor = z.infer<typeof actor>
export type Officer = z.infer<typeof officer>
export type Role = Actor['role']

/** Address only posts in this actor's own chain of command. */
export function colleagues(game: Campaign, actor: Actor) {
  return Object.values(game.actors).filter(other => other.fleet === actor.fleet && other !== actor)
}

/** The human headquarters and its aide share a desk, not the simulation's hidden state. */
export function player(game: Campaign) {
  return game.actors[game.player]!
}

/** Give an actor only public geography, its own memory and messages it has actually read. */
export function perspective(game: Campaign, actor: Actor) {
  return {
    person: actor.person,
    fleet: actor.fleet,
    home: actor.home,
    chart: game.world.universe,
    hour: game.world.hour,
    memory: actor.memory,
    circumstances: actor.circumstances,
    correspondence: actor.history.slice(-6),
    capabilities: game.rules.filter(rule => rule.author === actor.person.name).map(rule => ({
      name: rule.name,
      appliesTo: rule.appliesTo,
    })),
  }
}
