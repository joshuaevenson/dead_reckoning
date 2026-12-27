/** Vocabulary shared by human and automated actors. Inboxes are plain saveable data. */
import { z } from 'zod'
import type { Observation } from '../engine/visibility.js'
import type { Point } from '../engine/world.js'

const identifier = z.string().regex(/^[A-Za-z0-9_-]+$/)
const headquarters = z.object({
  id: identifier,
  name: z.string(),
  location: identifier,
  couriers: z.int().positive(),
})

export const actorDefinition = z.discriminatedUnion('type', [
  headquarters.extend({
    type: z.literal('human'),
    mandate: z.string().optional(),
  }),
  headquarters.extend({
    type: z.literal('ai'),
    systemPrompt: z.string(),
    planningHours: z.int().positive(),
  }),
  z.object({
    type: z.literal('advisor'),
    id: identifier,
    headquarters: identifier,
    specialty: z.enum(['intelligence', 'chiefOfStaff', 'supply']),
    systemPrompt: z.string(),
  }),
  z.object({
    type: z.literal('leaf'),
    id: identifier,
    name: z.string(),
    headquarters: identifier,
    callsign: identifier,
    systemPrompt: z.string(),
    start: identifier,
    destination: identifier.optional(),
    supply: z.number().min(0).max(48).default(48),
    cohesion: z.number().min(0).max(100).default(100),
    reserve: z.boolean().default(false),
    availableAfterHours: z.number().nonnegative().default(0),
    withdrawAtCohesion: z.number().min(0).max(100).default(28),
  }),
])

export type Definition = z.infer<typeof actorDefinition>
export type Headquarters = Extract<Definition, { type: 'human' | 'ai' }>
export type Leaf = Extract<Definition, { type: 'leaf' }>
export type Advisor = Extract<Definition, { type: 'advisor' }>

export interface Order {
  text?: string
  corps: string
  intent: 'secure' | 'scout' | 'return'
  target: string
  forced: boolean
  direct: boolean
}

export interface Dispatch extends Order {
  id: number
  sent: number
}

export interface Report {
  staff?: Record<string, string>
  corps: string
  observed: number
  received: number
  reviewed: number
  position: Point
  status: 'refitting' | 'retiring' | 'engaged' | 'marching' | 'holding'
  cohesion: number
  supply: number
  contact: string
  message: string
  acknowledged: number
  target: string
  intent: Order['intent']
}

export interface PortNotice {
  type: 'port'
  port: string
  outcome: 'taken' | 'lost'
  observed: number
  received: number
  reviewed: number
}

export type Message =
  | PortNotice
  | {
      type: 'order'
      order: Dispatch
    }
  | {
      type: 'report'
      report: Report
    }
  | {
      type: 'observation'
      observation: Observation
    }
  | {
      type: 'advice'
      author: string
      text: string
    }

export interface Actor<T = Message> {
  receive(message: T): void
  run(): void
}

/** Bind a saved inbox to a decision function. Delivery alone never triggers a decision. */
export function createActor<T = Message>(inbox: T[], decide: (batch: T[]) => void): Actor<T> {
  return {
    /** Queue unread mail for this post. */
    receive(message) {
      inbox.push(message)
    },
    /** Review a snapshot so replies cannot trigger recursive decisions. */
    run() {
      if (inbox.length) decide(inbox.splice(0))
    },
  }
}

export interface HeadquartersState {
  readCount?: number
  transfers: PortNotice[]
  notebook: Record<string, string>
  nextNote: number
  definition: Headquarters
  inbox: Message[]
  history: Report[]
  orders: Dispatch[]
  notes: Record<string, string>
  advice: Record<string, string>
}

export interface LeafState {
  definition: Leaf
  inbox: Message[]
  mission: Order
  acknowledged: number
  retiring: boolean
  notice?: string
  lastReport: Report | null
}

/** Find the freshest observation per formation even when packets arrive out of order. */
export function latestReports(history: Report[]) {
  const latest: Record<string, Report> = Object.create(null)
  for (const report of history) {
    const previous = latest[report.corps]
    if (!previous || previous.observed <= report.observed) latest[report.corps] = report
  }
  return latest
}

/** Orders consume a courier until the corresponding acknowledgement is reviewed. */
export function outstandingOrders(headquarters: HeadquartersState) {
  const latest = latestReports(headquarters.history)
  return headquarters.orders.filter(order => order.id > (latest[order.corps]?.acknowledged ?? 0))
}
