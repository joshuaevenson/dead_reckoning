/** Schedule reviews and route typed actions to the formation or courier attached to each post. */
import { z } from 'zod'
import { setCourse } from '../engine/movement.js'
import type { Models } from '../model.js'
import { colleagues, escalation, perspective, player, prompt, type Actor, type Campaign, type Officer } from './common.js'
import { leafActor } from './leaf.js'
import { deliver, fileMail, fix, letterBody, reply, send } from './mail.js'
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

/** Enclose each side's starting dispositions with its own chart only. */
function dispositions(game: Campaign, general: Actor) {
  const officers = colleagues(game, general).filter(actor => actor.role === 'officer')
  return Object.fromEntries(officers.map(actor => [actor.person.name, fix(game, actor)]))
}

/** Staff write their first dispatches from their private briefs. */
export async function openingMail(game: Campaign, models: Models) {
  const general = player(game)
  const chart = dispositions(game, general)
  const occasions = {
    admiral: 'Opening orders to the general about the threat and the purpose of the expedition.',
    chart: 'The opening chart and friendly dispositions are enclosed with your letter.',
    chief: 'Your first assessment of the choices facing the general.',
  }
  const staff = ['admiral', 'chart', 'chief'] as const
  general.inbox = await Promise.all(staff.map(async role => {
    const actor = colleagues(game, general).find(person => person.role === role)!
    const { body } = await models.generate('character', prompt(game.prompts, 'correspondence', role), {
      occasion: occasions[role],
      ...perspective(game, actor),
      to: game.player,
      dispositions: role === 'admiral' ? undefined : chart,
    }, letterBody)
    const letter = {
      ...(role === 'chart' ? {
        type: 'chart' as const,
        chart,
      } : { type: 'letter' as const }),
      from: actor.person.name,
      to: game.player,
      written: 0,
      received: 0,
      body,
    }
    // Keep a sender's copy separate from annotations the aide may add later.
    actor.history.push({ ...letter })
    return letter
  }))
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
  fileMail(actor)
  const available = colleagues(game, actor).filter(other => other.role === 'officer' &&
    !actor.pending.some(order => order.to === other.person.name)).map(other => other.person.name)
  const orders = prompt(game.prompts, 'correspondence', 'commander', 'escalation')
  const result = await models.generate('character', orders, {
    ...perspective(game, actor),
    incoming,
    available,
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
  const actions = await leafActor(officer, perspective(game, officer), fix(game, officer), game.prompts, models)
  for (const action of actions) {
    switch (action.type) {
      case 'course':
        setCourse(game.world.universe, game.world.formations[officer.person.name]!, action.command)
        break
      case 'report':
        reply(game, officer, action.body)
        break
      case 'escalate':
        await escalate(game, officer, action.request, models)
        break
    }
  }
}

/** Review at intervals before delivery, so a newly arrived letter always waits. */
export async function runActors(game: Campaign, models: Models) {
  if (game.world.hour % 0.5 === 0) {
    const actors = Object.values(game.actors)
    const officers = actors.filter(actor => actor.role === 'officer')
    await Promise.all(officers.map(officer => reviewFormation(game, officer, models)))
    for (const actor of actors) {
      if (!actor.inbox.length || actor.role === 'human' || actor.role === 'officer') continue
      if (actor.role === 'commander') {
        if (game.world.hour % 4 === 0) await command(game, actor, models)
        continue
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
  }
  deliver(game)
}
