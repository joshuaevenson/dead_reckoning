import {
  briefing, courierCount, deadline, defaultControllers, depots, officers, requiredHold, sides,
  type Corps, type Game, type Headquarters, type Order, type Report, type Side, type Unit,
} from './model.js'
import { chart, distance, portAt, route, sector, type Point, type Port } from './theater.js'
import { plan } from './staff.js'
import { interpret, takeMail } from './actors.js'

const tick = 0.25
const home = (u: Unit) => chart[depots[u.side]]
const inPort = (u: Unit) => portAt(u.position) === depots[u.side]
const refitting = (u: Unit) => inPort(u) && u.retiring
const packetTime = (p: Point, base: Point) => Math.max(tick, Math.ceil(distance(p, base)) * tick)
const clamp = (n: number, max: number) => Math.max(0, Math.min(n, max))

function headquarters(side: Side): Headquarters {
  return { side, orders: [], history: [], notes: {} }
}

function unit(side: Side, id: Corps, start: Port): Unit {
  const target = side === 'blue' && id === 'I' ? 'Ceres' : start
  return {
    side, corps: id, position: { ...chart[start] },
    mission: { corps: id, target, intent: 'secure', forced: false, direct: false },
    legs: route(chart[start], target), cohesion: 100, supply: 48, retiring: false,
    engaged: false, acknowledged: 0, lastReport: null,
  }
}

export function newGame(controllers = defaultControllers()): Game {
  const game: Game = {
    hour: 0, result: null, occupation: { blue: 0, red: 0 },
    hq: { blue: headquarters('blue'), red: headquarters('red') },
    units: [
      unit('blue', 'I', 'Iris'), unit('blue', 'II', 'Juno'),
      unit('blue', 'III', 'Vesta'), unit('blue', 'R', 'Vesta'),
      unit('red', 'I', 'Pallas'), unit('red', 'II', 'Titan'),
      unit('red', 'III', 'Rhea'), unit('red', 'R', 'Titan'),
    ],
    mail: [], controllers,
  }
  for (const u of game.units) observe(game, u, 'Opening disposition.', true)
  reviewHeadquarters(game)
  return game
}

export function issue(game: Game, side: Side, order: Order): string {
  if (game.result) throw new Error('The campaign has ended.')
  const { pending } = briefing(game, side)
  if (pending.length >= courierCount) throw new Error('All packets are away. Wait for an acknowledgement.')
  if (pending.some(p => p.corps === order.corps)) throw new Error('A packet to this corps is still outstanding.')
  const u = game.units.find(u => u.side === side && u.corps === order.corps)!
  const orders = game.hq[side].orders
  const dispatch = { ...order, id: orders.length + 1, sent: game.hour }
  orders.push(dispatch)
  game.mail.push({ type: 'order', side, order: dispatch, arrives: game.hour + packetTime(u.position, home(u)) })
  return `Packet #${dispatch.id} sent to ${officers[side][order.corps]}. Awaiting reply.`
}

function reviewHeadquarters(game: Game) {
  for (const side of sides) {
    const controller = game.controllers[side]
    if (controller.type === 'human' || game.hour % controller.interval !== 0) continue
    const last = game.hq[side].history.at(-1)
    if (!last || (last.reviewed ?? last.received) <= game.hour - controller.interval) continue
    const view = briefing(game, side)
    for (const order of plan(view).slice(0, courierCount - view.pending.length)) issue(game, side, order)
  }
}

function reviewMail(game: Game, messages: Map<Unit, string>) {
  for (const packet of takeMail(game.mail, game.hour)) {
    const { side } = packet
    if (packet.type === 'report') {
      game.hq[side].history.push({ ...packet.report, reviewed: game.hour })
      continue
    }
    const { order } = packet
    const u = game.units.find(u => u.side === side && u.corps === order.corps)!
    const action = interpret(u, order)
    u.acknowledged = order.id
    if (action.type === 'decline') {
      messages.set(u, `#${order.id} declined. ${action.reason}`)
    } else {
      u.mission = action.mission
      u.legs = route(u.position, u.mission.target, u.mission.direct)
      messages.set(u, `#${order.id} read. Will ${u.mission.intent} at ${u.mission.target}.`)
    }
  }
  reviewHeadquarters(game)
}

function retire(u: Unit) {
  u.retiring = true
  u.engaged = false
  u.mission = { corps: u.corps, intent: 'return', target: depots[u.side], forced: false, direct: false }
  u.legs = route(u.position, u.mission.target)
}

function march(u: Unit) {
  let remaining = tick
  while (remaining > 0 && u.legs.length) {
    const { to, speed } = u.legs[0]!
    const end = chart[to]
    const speedNow = speed * (u.mission.forced ? 1.5 : 1)
    const duration = distance(u.position, end) / speedNow
    if (duration <= remaining) {
      u.position = { ...end }
      u.legs.shift()
      remaining -= duration
    } else {
      u.position.x += (end.x - u.position.x) * remaining / duration
      u.position.y += (end.y - u.position.y) * remaining / duration
      remaining = 0
    }
  }
}

function enemies(game: Game, u: Unit, radius: number) {
  return game.units.filter(e => e.side !== u.side && distance(e.position, u.position) <= radius)
}

function observe(game: Game, u: Unit, message: string, opening = false) {
  const scout = u.mission.intent === 'scout'
  const seen = enemies(game, u, scout ? 5 : 2)
  const sectors = new Set(seen.map(e => sector(e.position)))
  const strength = scout ? `${seen.length} enemy formation${seen.length === 1 ? '' : 's'}` :
    seen.length === 1 ? 'a hostile column' : 'multiple hostile columns'
  const contact = seen.length ? `${strength} near ${[...sectors].join(' / ')}` : ''
  const status = refitting(u) ? 'refitting' : u.retiring ? 'retiring' : u.engaged ? 'engaged'
    : u.legs.length ? 'marching' : 'holding'
  const last = u.lastReport
  if (!message && last?.contact === contact && last.status === status && game.hour - last.observed < 4) return
  const report: Report = {
    observed: game.hour, received: game.hour + (opening ? 0 : packetTime(u.position, home(u))),
    corps: u.corps, position: { ...u.position }, status, contact,
    heldHours: portAt(u.position) === 'Ceres' ? game.occupation[u.side] : null,
    cohesion: Math.round(u.cohesion), supply: Math.round(u.supply),
    message, acknowledged: u.acknowledged, target: u.mission.target, intent: u.mission.intent,
  }
  u.lastReport = report
  if (opening) game.hq[u.side].history.push(report)
  else game.mail.push({ type: 'report', side: u.side, report })
}

function fightAndSupply(game: Game, messages: Map<Unit, string>) {
  // Fix the contact groups before resolving damage so array order grants no initiative.
  const fighting = game.units.filter(u => !u.retiring && u.mission.intent === 'secure')
  const nearby = (u: Unit) => fighting.filter(e => distance(e.position, u.position) <= 0.6)
  for (const u of game.units) {
    const group = nearby(u)
    const hostile = group.filter(e => e.side !== u.side).length
    const friendly = group.length - hostile
    u.engaged = fighting.includes(u) && hostile > 0
    if (u.engaged) {
      u.cohesion = clamp(u.cohesion - tick * 5 * hostile / friendly, 100)
    } else if (!u.legs.length) {
      u.cohesion = clamp(u.cohesion + tick * (inPort(u) ? 8 : 1), 100)
    }
    if (inPort(u)) {
      u.supply = clamp(u.supply + tick * 6, 48)
      if (u.retiring && u.cohesion >= 95 && u.supply >= 44) {
        u.retiring = false
        messages.set(u, 'Refit complete. Available for orders.')
      }
    } else u.supply = clamp(u.supply - tick * (u.engaged ? 1.5 : 1), 48)
  }
  for (const u of game.units) {
    if (u.retiring) continue
    const breaking = u.cohesion <= (u.corps === 'I' ? 18 : 28)
    const screened = u.mission.intent === 'scout' && enemies(game, u, 1.2).length > 0
    if (breaking || screened || (u.supply <= 10 && !inPort(u))) {
      retire(u)
      const why = breaking ? 'Line breaking' : screened ? 'Enemy screen closing' : 'Stores low'
      messages.set(u, [messages.get(u), `${why}. Withdrawing to refit.`].filter(Boolean).join(' '))
    }
  }
}

function score(game: Game) {
  const occupiers = new Set(game.units.filter(u => u.mission.intent === 'secure' &&
    !u.engaged && portAt(u.position) === 'Ceres').map(u => u.side))
  const contested = game.units.some(u => u.engaged && distance(u.position, chart.Ceres) <= 0.6)
  for (const side of sides) {
    game.occupation[side] = !contested && occupiers.size === 1 && occupiers.has(side)
      ? game.occupation[side] + tick : 0
    if (game.occupation[side] >= requiredHold) game.result = side
  }
  if (!game.result && game.hour >= deadline) game.result = 'draw'
}

export function advance(game: Game, hours: number) {
  if (!Number.isInteger(hours / tick) || hours < 0) throw new Error('Use multiples of 0.25 hours.')
  const end = game.hour + hours
  while (game.hour < end && !game.result) {
    game.hour += tick
    const messages = new Map<Unit, string>()
    for (const u of game.units) {
      if (!u.engaged || u.mission.intent !== 'secure') {
        if (u.legs.length && u.mission.forced) {
          u.supply = clamp(u.supply - tick, 48)
          u.cohesion = clamp(u.cohesion - tick * 2, 100)
        }
        march(u)
      }
    }
    fightAndSupply(game, messages)
    score(game)
    if (!game.result) reviewMail(game, messages)
    for (const u of game.units) observe(game, u, messages.get(u) ?? '')
  }
}
