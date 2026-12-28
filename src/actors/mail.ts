/** Send original words by courier and expose only the attachments carried with them. */
import { z } from 'zod'
import { collectArrivals, deliveryHour } from '../engine/communication.js'
import type { Transfer } from '../engine/territory.js'
import { observeFormation } from '../engine/visibility.js'
import type { Models } from '../model.js'
import { colleagues, prompt, type Actor, type Campaign, type Letter } from './common.js'
import { applyEffect } from './system.js'

export const letterBody = z.object({ body: z.string() })

/** Freeze the observations and course at the time of writing. */
export function fix(game: Campaign, actor: Actor) {
  const formation = game.world.formations[actor.person.name]!
  return {
    ...observeFormation(game.world, formation),
    course: formation.course,
  }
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
}

/** Both human and simulated headquarters commit a vessel until the reply is read. */
export function send(game: Campaign, sender: Actor, to: string, body: string) {
  const recipient = colleagues(game, sender).find(actor => actor.person.name === to)
  if (!recipient || recipient.role === 'aide' || !body.trim()) throw new Error('Choose a recipient and write a letter.')
  if (sender.pending.length >= game.couriers) throw new Error('All couriers are away. Read replies to release them.')
  if (sender.pending.some(order => order.to === to)) throw new Error('A courier to ' + to + ' is still away.')
  const order = {
    to,
    body,
    written: game.world.hour,
  }
  post(game, {
    type: 'letter',
    from: sender.person.name,
    received: 0,
    ...order,
  })
  sender.pending.push(order)
  if (sender.role === 'human') game.sent.push(order)
}

/** Send field observations with reports and acknowledge only actual incoming orders. */
export function reply(game: Campaign, sender: Actor, body: string) {
  const general = colleagues(game, sender).find(actor => actor.role === 'human' || actor.role === 'commander')!
  const order = sender.inbox.find(letter => letter.from === general.person.name)
  const message = {
    from: sender.person.name,
    to: general.person.name,
    written: game.world.hour,
    received: 0,
    body,
    ...(order ? { acknowledges: order.written } : {}),
  }
  if (sender.role === 'officer') {
    post(game, {
      ...message,
      type: 'report',
      fix: fix(game, sender),
    })
  } else {
    post(game, {
      ...message,
      type: 'letter',
    })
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
    actor.pending = actor.pending.filter(order => order.to !== letter.from || order.written !== letter.acknowledges)
  }
}
