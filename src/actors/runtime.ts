/** Schedule reviews and route typed actions to the formation or courier attached to each post. */
import { z } from 'zod'
import { demonstration } from '../engine/stations.js'
import { setCourse } from '../engine/movement.js'
import type { Models } from '../model.js'
import { colleagues, escalation, perspective, player, prompt, type Actor, type Campaign, type Officer } from './common.js'
import { dossier, reconnoiter, receivedAt } from './intelligence.js'
import { leafActor } from './leaf.js'
import { deliver, dispositions, fileMail, fix, liaise, letterBody, reply, send } from './mail.js'
import { escalate } from './system.js'

const response = letterBody.extend({
  memory: z.string(),
  escalation,
})
const commandResponse = z.object({
  memory: z.string(),
  letters: z.array(letterBody.extend({ to: z.string() })),
  escalation,
})

/** Staff write their first dispatches from their private briefs. */
export async function openingMail(game: Campaign, models: Models) {
  const general = player(game)
  const staff = colleagues(game, general)
  const admiral = staff.find(actor => actor.role === 'admiral')!
  const intelligence = staff.find(actor => actor.role === 'intelligence')!
  const records = receivedAt(game, general.home)
  const [orders, packet] = await Promise.all([
    models.generate('character', prompt(game.prompts, 'correspondence', 'admiral'), {
      ...perspective(game, admiral),
      to: game.player,
      occasion: 'Opening orders. State the political purpose, what must be defended and why. Leave tactics to the general.',
    }, letterBody),
    models.generate('character', prompt(game.prompts, 'correspondence', 'intelligence'), {
      ...perspective(game, intelligence),
      to: game.player,
      occasion: 'Opening intelligence packet. Give the single most important uncertainty and a way to investigate it. The dossier and port records are enclosed separately.',
      records,
    }, letterBody.extend({ dossier })),
  ])
  game.incoming = [{
    type: 'letter',
    from: admiral.person.name,
    to: game.player,
    written: 0,
    received: 0,
    body: orders.body,
  }, {
    type: 'intelligence',
    from: intelligence.person.name,
    to: game.player,
    written: 0,
    received: 0,
    ...packet,
    records,
  }]
  // Commit all sender copies together, before the aide adds any private notes.
  for (const letter of game.incoming) game.actors[letter.from]!.history.push({ ...letter })
  for (const enemy of Object.values(game.actors).filter(actor => actor.role === 'commander')) {
    enemy.history.push({
      type: 'chart',
      chart: dispositions(game, enemy),
      from: enemy.fleet,
      to: enemy.person.name,
      written: 0,
      received: 0,
      body: enemy.person.knowledge,
    })
  }
}

/** Batch the general's incoming mail and constrain outgoing orders to available couriers. */
async function command(game: Campaign, actor: Actor, models: Models) {
  const incoming = actor.inbox.slice()
  const view = perspective(game, actor)
  fileMail(actor)
  const available = colleagues(game, actor).filter(other => other.role === 'officer' &&
    !actor.pending.some(order => order.to === other.person.name)).map(other => other.person.name)
  const orders = prompt(game.prompts, 'correspondence', 'commander', 'escalation')
  const result = await models.generate('character', orders, {
    ...view,
    incoming,
    available,
    commercialRecords: receivedAt(game, actor.home),
    pending: actor.pending,
    couriers: game.couriers - actor.pending.length,
  }, commandResponse)
  actor.memory = result.memory
  for (const letter of result.letters) {
    if (!available.includes(letter.to) || !letter.body.trim() || actor.pending.length === game.couriers) continue
    send(game, actor, letter.to, letter.body)
    available.splice(available.indexOf(letter.to), 1)
  }
  await escalate(game, actor, result.escalation, models)
}

/** Only the runtime can bind a leaf decision to its own formation and reporting chain. */
async function reviewFormation(game: Campaign, officer: Officer, models: Models) {
  const fleet = colleagues(game, officer)
  const headquarters = fleet.find(actor => actor.role === 'human' || actor.role === 'commander')!
  const peers = game.world.hour < (officer.liaisonCourierBack ?? 0) ? []
    : fleet.filter(actor => actor.role === 'officer').map(actor => actor.person.name)
  const observation = fix(game, officer)
  await reconnoiter(game, officer, observation, models)
  const actions = await leafActor(officer, perspective(game, officer), observation, headquarters.person.name, peers, game.prompts, models)
  for (const action of actions) {
    switch (action.type) {
      case 'demonstration':
        demonstration(game.world, game.world.formations[officer.person.name]!, action.action)
        break
      case 'course':
        setCourse(game.world.universe, game.world.formations[officer.person.name]!, action.command)
        break
      case 'liaison':
        liaise(game, officer, action.to, action.body)
        break
      case 'report':
        delete officer.closePass
        action.fix.supply = game.world.formations[officer.person.name]!.supply
        reply(game, officer, action.body, action.fix)
        break
      case 'escalate':
        await escalate(game, officer, action.request, models)
        break
    }
  }
  fileMail(officer)
}

/** Each post reviews only the mail it had at the beginning of this watch. */
async function review(game: Campaign, actor: Actor, models: Models) {
  if (actor.role === 'officer') return reviewFormation(game, actor, models)
  if (!actor.inbox.length || actor.role === 'human') return
  if (actor.role === 'commander') {
    if (game.world.hour % 4 === 0) await command(game, actor, models)
    return
  }
  const instructions = prompt(game.prompts, 'correspondence', actor.role, 'escalation')
  const result = await models.generate('character', instructions, {
    ...perspective(game, actor),
    incoming: actor.inbox,
  }, response)
  actor.memory = result.memory
  await escalate(game, actor, result.escalation, models)
  reply(game, actor, result.body)
}

/** Run independent mailboxes concurrently, then deliver the next batch. */
export async function runActors(game: Campaign, models: Models) {
  if (game.world.hour % 0.5 === 0) {
    await Promise.all(Object.values(game.actors).map(actor => review(game, actor, models)))
  }
  deliver(game)
}
