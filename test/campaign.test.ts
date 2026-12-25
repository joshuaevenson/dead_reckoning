import { test } from 'node:test'
import assert from 'node:assert/strict'
import { advance, issue, newGame } from '../src/game.js'
import { briefing, type Corps, type Order } from '../src/model.js'
import { chart, distance, portAt, route, travelHours } from '../src/theater.js'
import { begin, catchUp, decode } from '../src/session.js'
import { plan } from '../src/staff.js'
import { review } from '../src/table.js'

const secure = (corps: Corps): Order => ({ corps, intent: 'secure', target: 'Ceres', direct: false, forced: false })

test('orders travel before execution and acknowledgement travels back', () => {
  const game = newGame()
  const second = game.units.find(u => u.side === 'blue' && u.corps === 'II')!
  issue(game, 'blue', secure('II'))
  advance(game, 1.5)
  // Courier reaches Juno exactly at the cutoff. Moreau is still holding.
  assert.equal(second.mission.target, 'Juno')
  advance(game, 0.5)
  assert.equal(second.mission.target, 'Ceres')
  assert.equal(briefing(game, 'blue').latest.II?.target, 'Juno')
  assert.throws(() => issue(game, 'blue', secure('II')), /outstanding/)
  advance(game, 1.5)
  assert.equal(briefing(game, 'blue').pending.length, 1)
  advance(game, 0.5)
  assert.equal(briefing(game, 'blue').pending.length, 0)
  const reply = briefing(game, 'blue').latest.II!
  assert.equal(reply.target, 'Ceres')
  assert.deepEqual([reply.observed, reply.received, reply.reviewed], [2, 3.5, 4])
  assert.match(review(briefing(game, 'blue'), 3.5), /1 dispatch reviewed/)
})

test('several orders await a single review and survive saving while unread', () => {
  const session = begin(0)
  issue(session.game, 'blue', secure('III'))
  issue(session.game, 'blue', secure('R'))
  advance(session.game, 0.25)
  const { game } = decode(JSON.stringify(session))
  const officers = game.units.filter(u => u.side === 'blue' && ['III', 'R'].includes(u.corps))
  assert.deepEqual(officers.map(u => u.acknowledged), [0, 0])
  advance(game, 0.25)
  assert.deepEqual(officers.map(u => u.acknowledged), [1, 2])
  assert.equal(briefing(game, 'blue').pending.length, 2)
  advance(game, 0.5)
  assert.equal(briefing(game, 'blue').pending.length, 0)
  assert.equal(briefing(game, 'red').history.some(r => r.acknowledged === 2 && r.corps === 'R'), false)
})

test('either headquarters can be human or run by the same local staff', () => {
  const game = newGame({ blue: { type: 'staff', interval: 6 }, red: { type: 'human' } })
  assert.ok(briefing(game, 'blue').orders.length > 0)
  assert.equal(briefing(game, 'red').orders.length, 0)
  issue(game, 'red', secure('R'))
  advance(game, 1)
  assert.equal(briefing(game, 'red').latest.R?.target, 'Ceres')
  assert.equal(briefing(game, 'blue').latest.R?.target, 'Vesta')
})

test('version one saves retain incoming orders and reports across the mailbox migration', () => {
  const session = begin(0)
  issue(session.game, 'blue', secure('II'))
  advance(session.game, 0.5)
  const { mail, controllers, ...world } = session.game
  const legacy = { ...world,
    mail: mail.flatMap(m => m.type === 'report' ? [{ side: m.side, report: m.report }] : []),
    couriers: mail.flatMap(m => m.type === 'order' ? [{ side: m.side, order: m.order, arrives: m.arrives }] : []),
  }
  assert.ok(legacy.mail.length && legacy.couriers.length)
  const restored = decode(JSON.stringify({ ...session, game: legacy, version: 1 }))
  assert.deepEqual(restored.game.controllers, controllers)
  advance(restored.game, 4)
  advance(session.game, 4)
  assert.deepEqual(restored.game, session.game)
})

test('packets are finite and recover on reply', () => {
  const game = newGame()
  for (const id of ['I', 'II', 'R'] as const) issue(game, 'blue', secure(id))
  assert.throws(() => issue(game, 'blue', secure('III')), /packets/)
  advance(game, 1)
  issue(game, 'blue', secure('III'))
})

test('no hidden state, opponent dispatches or pending observations reach either staff', () => {
  const game = newGame()
  const red = briefing(game, 'red')
  const blue = briefing(game, 'blue')
  game.units[0]!.position.x += 1
  game.units[4]!.position.y += 1
  assert.deepEqual(briefing(game, 'blue'), blue)
  assert.deepEqual(plan(briefing(game, 'red')), plan(red))
  assert.deepEqual(briefing(game, 'red'), red)
  assert.equal(blue.orders.length, 0)
  assert.ok(red.orders.length > 0)
  assert.ok(!('units' in red) && !('mail' in blue))
})

test('contact stays off the command table until the scouting packet arrives', () => {
  const game = newGame()
  advance(game, 6)
  assert.ok(game.mail.some(m => m.type === 'report' && m.side === 'blue' && m.report.contact))
  assert.ok(!briefing(game, 'blue').history.some(r => r.contact))
  advance(game, 3)
  assert.ok(briefing(game, 'blue').latest.I?.contact)
})

test('late stale reports stay in the dispatch log without overwriting a newer fix', () => {
  const game = newGame()
  const opening = game.hq.blue.history[0]!
  advance(game, 10)
  game.hq.blue.history.push({ ...opening, received: 10 })
  const view = briefing(game, 'blue')
  assert.equal(view.history.at(-1)?.observed, 0)
  assert.ok(view.latest.I!.observed > 0)
})

test('corridors save time, a forced march trades stores and cohesion for distance', () => {
  const fast = route(chart.Vesta, 'Ceres')
  const direct = route(chart.Vesta, 'Ceres', true)
  assert.equal(fast.length, 2)
  assert.equal(direct.length, 1)
  assert.ok(travelHours(chart.Vesta, fast, false) < travelHours(chart.Vesta, direct, false))
  const march = (forced: boolean) => {
    const game = newGame()
    issue(game, 'blue', { ...secure('R'), forced })
    advance(game, 4)
    return game.units.find(u => u.side === 'blue' && u.corps === 'R')!
  }
  const normal = march(false)
  const forced = march(true)
  assert.ok(distance(forced.position, chart.Vesta) > distance(normal.position, chart.Vesta))
  assert.ok(forced.supply < normal.supply && forced.cohesion < normal.cohesion)
})

test('columns colliding between ports stop and fight over time', () => {
  const game = newGame()
  const a = game.units[0]!
  const b = game.units[4]!
  a.position = { x: 5, y: 6 }
  b.position = { x: 6, y: 6 }
  a.legs = route(a.position, 'Titan', true)
  b.legs = route(b.position, 'Vesta', true)
  advance(game, 0.75)
  assert.ok(a.engaged && b.engaged)
  assert.equal(portAt(a.position), undefined)
  const fix = { ...a.position }
  advance(game, 1)
  assert.deepEqual(a.position, fix)
  assert.ok(a.cohesion < 100 && b.cohesion < 100)
})

test('scouts screen at range and withdraw when the enemy closes', () => {
  const game = newGame()
  issue(game, 'blue', { ...secure('I'), intent: 'scout' })
  advance(game, 10)
  const reports = briefing(game, 'blue').history.filter(r => r.corps === 'I')
  assert.ok(reports.some(r => /enemy formation/.test(r.contact)))
  assert.ok(reports.some(r => r.status === 'retiring'))
  assert.ok(!reports.some(r => r.status === 'engaged'))
})

test('staggering the reserve sustains occupation when an early concentration cannot', () => {
  function play(delay: number) {
    const game = newGame()
    issue(game, 'blue', secure('II'))
    issue(game, 'blue', secure('III'))
    advance(game, delay)
    issue(game, 'blue', secure('R'))
    advance(game, 72)
    return game
  }
  const early = play(0)
  assert.ok(early.hq.blue.history.some(r => r.message.includes('Stores low')))
  assert.ok(early.hq.blue.history.some(r => r.message.includes('Refit complete')))
  assert.equal(early.result, 'red')
  const late = play(12)
  assert.equal(late.result, 'blue')
  assert.equal(late.occupation.blue, 18)
  assert.throws(() => issue(late, 'blue', secure('II')), /ended/)
})

test('closing for multiple watches preserves orders, notes, the clock and the outcome', () => {
  const session = begin(0)
  session.game.hq.blue.notes.I = 'Held the crossing'
  issue(session.game, 'blue', secure('II'))
  const expected = structuredClone(session.game)
  advance(expected, 16)
  let saved = session
  for (let i = 1; i <= 4; i++) {
    saved = decode(JSON.stringify(saved))
    catchUp(saved, i * 4 * 3_600_000 + 123)
  }
  assert.deepEqual(saved.game, expected)
  assert.equal(saved.clock, 16 * 3_600_000)
  saved.paused = true
  catchUp(saved, 24 * 3_600_000)
  assert.deepEqual(saved.game, expected)
  assert.throws(() => decode('{}'), /Unrecognized/)
  assert.throws(() => advance(saved.game, 0.1), /multiples/)
})
