/** Send original words by courier and expose only the attachments carried with them. */
import { z } from 'zod'
import { collectArrivals, deliveryHour } from '../engine/communication.js'
import type { Transfer } from '../engine/territory.js'
import { observeFormation } from '../engine/visibility.js'
import type { Models } from '../model.js'
import { colleagues, prompt, type Actor, type Campaign, type Fix, type Letter, type Officer } from './common.js'
import type { Evidence } from './intelligence.js'
import { applyEffect } from './system.js'

export const letterBody = z.object({ body: z.string() })

/** Freeze the observations and course at the time of writing. */
export function fix(game: Campaign, actor: Actor, opening = false): Fix {
  const formation = game.world.formations[actor.person.name]!
  return {
    ...observeFormation(game.world, formation, opening),
    ...(actor.role === 'officer' && actor.unit ? { unit: actor.unit } : {}),
    course: { ...formation.course },
  }
}

/** Freeze friendly dispositions once, before any formation can move. */
export function dispositions(game: Campaign, general: Actor) {
  const officers = colleagues(game, general).filter(actor => actor.role === 'officer')
  return Object.fromEntries(officers.map(actor => [actor.person.name, fix(game, actor, true)]))
}

/** Plot each artifact by observation time. A delayed chart cannot displace a newer field fix. */
export function artifacts(letters: Letter[], fleet: string, opening: Record<string, Fix> = {}) {
  const latest = { ...opening }
  let intelligence: Extract<Letter, { type: 'intelligence' }> | undefined
  const evidence = new Map<string, Evidence>()
  /** Keep the latest dated reading from each source, even after the patrol leaves. */
  function file(record: Evidence) {
    const key = record.port + '/' + record.source
    if ((evidence.get(key)?.observed ?? -Infinity) < record.observed) evidence.set(key, record)
  }
  const ports: Record<string, { written: number, ours: boolean }> = {}
  for (const letter of letters) {
    if (letter.type === 'intelligence') {
      intelligence = letter
      for (const record of letter.records) file(record)
    }
    if (letter.type === 'port' && (ports[letter.port]?.written ?? -1) <= letter.written) {
      ports[letter.port] = {
        written: letter.written,
        ours: letter.owner === fleet,
      }
    }
    if (letter.type === 'report' || letter.type === 'chart') {
      const fixes = letter.type === 'chart' ? letter.chart : { [letter.from]: letter.fix }
      for (const [name, report] of Object.entries(fixes)) {
        if (report.evidence) file(report.evidence)
        if (!latest[name] || latest[name].observed < report.observed) latest[name] = report
      }
    }
  }
  return {
    latest,
    ports,
    dossier: intelligence?.dossier,
    evidence: [...evidence.values()].sort((a, b) => b.observed - a.observed),
  }
}

/** Field posts enclose local readings. A chart exchange carries only fixes known at dispatch. */
function enclosure(game: Campaign, sender: Actor, recipient: Actor) {
  if (sender.role === 'officer') return {
    type: 'report' as const,
    fix: fix(game, sender),
  }
  if (sender.role === 'chart' || recipient.role === 'chart') {
    const mail = sender.role === 'chart' ? [...sender.history, ...sender.inbox] : sender.history
    return {
      type: 'chart' as const,
      chart: artifacts(mail, sender.fleet, game.openingChart).latest,
    }
  }
  return { type: 'letter' as const }
}

/** Route mail using actual positions without revealing transit times to the sender. */
function post(game: Campaign, letter: Letter) {
  const { formations, universe } = game.world
  const origin = letter.type === 'port' ? universe.locations[letter.port]!
    : formations[letter.from]?.position ?? universe.locations[game.actors[letter.from]!.home]!
  const destination = formations[letter.to]?.position ?? universe.locations[game.actors[letter.to]!.home]!
  letter.received = deliveryHour(letter.written, origin, destination)
  game.packets.push({
    recipient: letter.to,
    arrives: letter.received,
    payload: letter,
  })
  return returnHour(letter)
}

/** Estimate a vessel's round trip using the distance at dispatch. */
function returnHour(letter: Letter) {
  return letter.received + (letter.received - letter.written)
}

/** Account for field vessels already in flight when resuming an older campaign. */
export function restoreCouriers(game: Campaign) {
  for (const { payload } of game.packets) {
    const sender = game.actors[payload.from]
    if (sender?.role !== 'officer' || payload.acknowledges !== undefined) continue
    const back = returnHour(payload)
    if (payload.type === 'report') sender.reportCourierBack = Math.max(sender.reportCourierBack ?? 0, back)
    if (payload.type === 'letter') sender.liaisonCourierBack = Math.max(sender.liaisonCourierBack ?? 0, back)
  }
}

/** Both human and simulated headquarters commit a vessel until the reply is read. */
export function send(game: Campaign, sender: Actor, to: string, body: string) {
  const recipient = colleagues(game, sender).find(actor => actor.person.name === to)
  if (!recipient || recipient.role === 'aide' || !body.trim()) throw new Error('Choose a recipient and write a letter.')
  if (sender.pending.length >= game.couriers) throw new Error('All couriers are away. Read replies to release them.')
  const order = {
    to,
    body,
    written: game.world.hour,
  }
  post(game, {
    ...enclosure(game, sender, recipient),
    from: sender.person.name,
    received: 0,
    ...order,
  })
  sender.pending.push(order)
  if (sender.role === 'human') game.sent.push(order)
}

/** Send an officer’s note by messenger without requisitioning a general’s courier. */
export function liaise(game: Campaign, sender: Officer, to: string, body: string) {
  sender.liaisonCourierBack = post(game, {
    type: 'letter',
    from: sender.person.name,
    to,
    written: game.world.hour,
    received: 0,
    body,
  })
}

/** Send field observations with reports and acknowledge only actual incoming orders. */
export function reply(game: Campaign, sender: Actor, body: string, observation?: Fix) {
  const general = colleagues(game, sender).find(actor => actor.role === 'human' || actor.role === 'commander')!
  const orders = sender.inbox.filter(letter => letter.from === general.person.name).map(letter => letter.written)
  const attachment = observation ? {
    type: 'report' as const,
    fix: observation,
  } : enclosure(game, sender, general)
  const back = post(game, {
    ...attachment,
    from: sender.person.name,
    to: general.person.name,
    written: game.world.hour,
    received: 0,
    body,
    ...(orders.length ? { acknowledges: orders } : {}),
  })
  if (sender.role === 'officer' && attachment.type === 'report') {
    sender.lastReport = attachment.fix
    // Acknowledgements ride back with the general's messenger.
    if (!orders.length) sender.reportCourierBack = back
  }
  fileMail(sender)
}

/** Let a port inform the occupying and displaced fleets only. */
export async function reportTransfers(game: Campaign, changes: Transfer[], models: Models) {
  const dispatches: Promise<Letter>[] = []
  for (const change of changes) {
    for (const actor of Object.values(game.actors)) {
      if (actor.role !== 'human' && actor.role !== 'commander') continue
      if (actor.fleet !== change.owner && actor.fleet !== change.previous) continue
      dispatches.push(portLetter(game, change, actor.person.name, models))
    }
  }
  for (const letter of await Promise.all(dispatches)) post(game, letter)
}

/** Write both fleets' accounts independently, retaining the order of transfers on the wire. */
async function portLetter(game: Campaign, change: Transfer, to: string, models: Models): Promise<Letter> {
  const { body } = await models.generate('character', prompt(game.prompts, 'correspondence', 'port'), {
    change,
    to,
  }, letterBody)
  return {
    type: 'port',
    from: change.port + ' · Port command',
    to,
    port: change.port,
    owner: change.owner,
    written: change.hour,
    received: 0,
    body,
  }
}

/** Apply consequences on arrival, keeping private adjudication data out of mailboxes. */
export function deliver(game: Campaign) {
  for (const packet of collectArrivals(game.packets, game.world.hour)) {
    const actor = game.actors[packet.recipient]!
    const { effect, ...letter } = packet.payload
    if (effect) applyEffect(game, actor, effect)
    if (actor.role === 'human') game.incoming.push(letter)
    else actor.inbox.push(letter)
  }
}

/** File a reviewed batch and return any acknowledged couriers to the sender. */
export function fileMail(actor: Actor, count = actor.inbox.length) {
  for (const letter of actor.inbox.splice(0, count)) {
    actor.history.push(letter)
    // Earlier saves have one timestamp. Each acknowledged order returns exactly one vessel.
    const times = letter.acknowledges
    if (times === undefined) continue
    for (const written of Array.isArray(times) ? times : [times]) {
      const index = actor.pending.findIndex(order => order.to === letter.from && order.written === written)
      if (index >= 0) actor.pending.splice(index, 1)
    }
  }
}
