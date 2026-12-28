/** Serializable actors and correspondence. Model clients and credentials never enter a game. */
import { z } from 'zod'
import type { Packet } from '../engine/communication.js'
import type { Command, World } from '../engine/world.js'
import type { Observation } from '../engine/visibility.js'

export const person = z.object({
  name: z.string(),
  personality: z.string(),
  knowledge: z.string(),
})
export const mission = z.object({
  type: z.enum(['deploy', 'reconnoiter', 'withdraw']),
  destination: z.string(),
  forced: z.boolean(),
  direct: z.boolean(),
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
  expand: z.string(),
  correspondence: z.string(),
  escalation: z.string(),
  admiral: z.string(),
  chart: z.string(),
  chief: z.string(),
  aide: z.string(),
  officer: z.string(),
  commander: z.string(),
  troops: z.string(),
  port: z.string(),
})

type Prompts = z.infer<typeof prompts>

/** Pair public background with the role and only the sections relevant to this occasion. */
export function prompt(text: Prompts, ...sections: (keyof Prompts)[]) {
  return [text.world, ...sections.map(section => text[section])].join('\n\n')
}

export type Rule = z.infer<typeof mechanic>
export type Role = 'human' | 'commander' | 'officer' | 'admiral' | 'chart' | 'chief' | 'aide'
export interface Fix extends Observation {
  course: Command
}

export const assessment = z.object({
  situation: z.string().max(150),
  decision: z.string().max(90).nullable(),
  advice: z.array(z.object({
    from: z.string(),
    recommendation: z.string().max(80),
  })).max(2),
})

/** Dated artifacts travel inside the same envelope as the sender's words. */
export type Artifact =
  | { type: 'chart', chart: Record<string, Fix> }
  | { type: 'report', fix: Fix }
  | { type: 'port', port: string, owner: string }

export type Letter = {
  from: string
  to: string
  written: number
  received: number
  acknowledges?: number
  body: string
  context?: string
  notes?: string[]
  assessment?: z.infer<typeof assessment>
} & ({ type: 'letter' } | Artifact)

export interface Dispatch {
  to: string
  written: number
  body: string
}

interface Post {
  person: z.infer<typeof person>
  fleet: string
  home: string
  inbox: Letter[]
  history: Letter[]
  memory: string
  circumstances: string[]
  pending: Dispatch[]
}

export interface Officer extends Post {
  role: 'officer'
  plan: z.infer<typeof mission>[]
  log: {
    hour: number
    location: string | null
    action: string
    course: Command
    enemyFormations: number
    engaged: boolean
  }[]
  lastSignal?: string
  lastReport?: Fix
}

export type Actor = Officer | (Post & { role: Exclude<Role, 'officer'> })

export interface Campaign {
  name: string
  world: World
  prompts: Prompts
  actors: Record<string, Actor>
  player: string
  packets: Packet<Letter & { effect?: Rule['outcomes'][number] }>[]
  openingPending: boolean
  openingChart: Record<string, Fix>
  standardComplements?: boolean
  incoming: Letter[]
  sent: Dispatch[]
  couriers: number
  rules: (Rule & { fleet: string })[]
  assessment?: z.infer<typeof assessment>
  notes: string[]
  reminders: string[]
  pinned: string
  conversation: string[]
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
    capabilities: game.rules.filter(rule => rule.fleet === actor.fleet).map(rule => ({
      name: rule.name,
      appliesTo: rule.appliesTo,
    })),
  }
}

/** Address only posts in this actor's own chain of command. */
export function colleagues(game: Campaign, actor: Actor) {
  return Object.values(game.actors).filter(other => other.fleet === actor.fleet && other !== actor)
}

/** The human headquarters and its aide share a desk, not the simulation's hidden state. */
export function player(game: Campaign) {
  return game.actors[game.player]!
}
