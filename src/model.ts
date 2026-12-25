import type { Leg, Point, Port } from './theater.js'

export const sides = ['blue', 'red'] as const
export type Side = typeof sides[number]
export const corps = ['I', 'II', 'III', 'R'] as const
export type Corps = typeof corps[number]
export const depots = { blue: 'Vesta', red: 'Titan' } as const
export const officers = {
  blue: { I: 'Voss', II: 'Moreau', III: 'Keller', R: 'Renard' },
  red: { I: 'Holt', II: 'Dara', III: 'Pike', R: 'Jin' },
}
export type Intent = 'secure' | 'scout' | 'return'
export type Order = { corps: Corps, intent: Intent, target: Port, forced: boolean, direct: boolean }
export type Dispatch = Order & { id: number, sent: number }
export type Status = 'marching' | 'holding' | 'engaged' | 'retiring' | 'refitting'
export type Report = {
  corps: Corps
  observed: number
  received: number
  reviewed?: number
  position: Point
  status: Status
  cohesion: number
  supply: number
  contact: string
  heldHours: number | null
  message: string
  acknowledged: number
  target: Port
  intent: Intent
}
// Each side has a headquarters and a leaf officer for each corps.
// The message type determines which post can receive it.
export type Message =
  | { type: 'order', side: Side, arrives: number, order: Dispatch }
  | { type: 'report', side: Side, report: Report }

export type Headquarters = {
  side: Side
  history: Report[]
  orders: Dispatch[]
  notes: Partial<Record<Corps, string>>
}
export type Controller = { type: 'human' } | { type: 'staff', interval: number }
export const defaultControllers = (): Record<Side, Controller> => ({
  blue: { type: 'human' },
  red: { type: 'staff', interval: 6 },
})
export type Unit = {
  side: Side
  corps: Corps
  position: Point
  mission: Order
  legs: Leg[]
  cohesion: number
  supply: number
  retiring: boolean
  engaged: boolean
  acknowledged: number
  lastReport: Report | null
}
export type Game = {
  hour: number
  units: Unit[]
  hq: Record<Side, Headquarters>
  controllers: Record<Side, Controller>
  mail: Message[]
  occupation: Record<Side, number>
  result: Side | 'draw' | null
}
export const deadline = 72
export const requiredHold = 18
export const courierCount = 3

// This is the entire input to both a terminal/web client and the opponent.
export type Briefing = Headquarters & {
  hour: number
  result: Game['result']
  latest: Partial<Record<Corps, Report>>
  pending: Dispatch[]
}
export function briefing(game: Game, side: Side): Briefing {
  const hq = game.hq[side]
  const latest: Briefing['latest'] = {}
  for (const report of hq.history) {
    if (report.observed >= (latest[report.corps]?.observed ?? -1)) latest[report.corps] = report
  }
  const pending = hq.orders.filter(o => o.id > (latest[o.corps]?.acknowledged ?? 0))
  return structuredClone({ ...hq, hour: game.hour, result: game.result, latest, pending })
}
