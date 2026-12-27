/** Luna reads mail in character. Jev handles local decisions between dispatches. */
import { z } from 'zod'
import { setCourse } from '../engine/movement.js'
import type { Models } from '../model.js'
import { colleagues, escalation, mission, perspective, player, type Actor, type Campaign, type Fix } from './common.js'
import { deliver, fileMail, fix, letterBody, reply, send } from './mail.js'
import { escalate } from './system.js'

const response = letterBody.extend({
  memory: z.string(),
  escalation,
})
const fieldResponse = response.extend({ plan: z.array(mission) })
const instructions = z.object({
  memory: z.string(),
  letters: z.array(letterBody.extend({ to: z.string() })),
  escalation,
})

/** Enclose each side's starting dispositions with its own chart only. */
function dispositions(game: Campaign, general: Actor) {
  const officers = colleagues(game, general).filter(actor => actor.role === 'officer')
  return Object.fromEntries(officers.map(actor => [actor.person.name, fix(game, actor)]))
}

/** Staff write their first dispatches from Terra's separate briefs. */
export async function openingMail(game: Campaign, models: Models) {
  const general = player(game)
  const chart = dispositions(game, general)
  const staff = ['admiral', 'chart', 'chief'] as const
  general.inbox = await Promise.all(staff.map(async role => {
    const actor = colleagues(game, general).find(person => person.role === role)!
    const { body } = await models.generate('luna', game.prompts.voice + ' ' + game.prompts[role], {
      ...perspective(game, actor),
      to: game.player,
      dispositions: role === 'admiral' ? undefined : chart,
    }, letterBody)
    return {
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
  const result = await models.generate('luna', game.prompts.voice + ' ' + game.prompts.commander, {
    ...perspective(game, actor),
    incoming,
    available,
    pending: actor.pending,
    couriers: game.couriers - actor.pending.length,
  }, instructions)
  actor.memory = result.memory
  for (const letter of result.letters) {
    if (!available.includes(letter.to) || !letter.body.trim() || actor.pending.length === game.couriers) continue
    send(game, actor, letter.to, letter.body)
    available.splice(available.indexOf(letter.to), 1)
  }
  await escalate(game, actor, result.escalation, models)
}

/** Read a batch of mail or write a requested field report. Only a field officer can issue a course. */
async function compose(game: Campaign, actor: Actor, models: Models, observation?: Fix) {
  if (actor.role === 'human') throw new Error('The player writes their own correspondence.')
  const state = {
    ...perspective(game, actor),
    incoming: actor.inbox,
    observation,
    plan: actor.plan,
    recentActions: actor.log,
  }
  const prompt = game.prompts.voice + ' ' + game.prompts[actor.role]
  const result: z.infer<typeof response> & { plan?: Actor['plan'] } = await models.generate(
    'luna', prompt, state, observation ? fieldResponse : response,
  )
  if (result.plan?.length) {
    if (result.plan.some(item => !Object.hasOwn(game.world.universe.locations, item.destination))) {
      throw new Error('An officer proposed an uncharted destination.')
    }
    actor.plan = result.plan
  }
  actor.memory = result.memory
  await escalate(game, actor, result.escalation, models)
  return result.body
}

/** Ask Jev for an action only on changed local conditions, new orders or a watch in battle. */
async function watch(game: Campaign, actor: Actor, models: Models) {
  const observation = fix(game, actor)
  const { engaged, location, strength, sectors, supply, closeContact, factions } = observation
  const signal = JSON.stringify([location, engaged, strength, sectors, factions, closeContact, Math.floor(supply / 12)])
  const mail = actor.inbox.length > 0
  if (!mail && signal === actor.lastSignal && game.world.hour % (engaged ? 1 : 4)) return
  const answer = mail ? await compose(game, actor, models, observation) : undefined
  const previousSignal = actor.lastSignal
  actor.lastSignal = signal
  const criteria: Record<string, string> = {
    continue: 'Maintain course or remain on station',
    withdraw: 'Disengage and return to the depot',
  }
  for (const [index, task] of actor.plan.entries()) criteria['task' + index] = JSON.stringify(task)
  const choice = await models.decide({
    officer: actor.person,
    memory: actor.memory,
    circumstances: actor.circumstances,
    recentActions: actor.log,
    previousSignal,
    observation,
    home: actor.home,
    ordersReceived: mail,
  }, {
    action: {
      type: 'choice',
      instructions: game.prompts.troops,
      criteria,
    },
    report: {
      type: 'noul',
      instructions: 'A significant development since the last report warrants notifying headquarters now.',
    },
  })
  const action = String(choice.action)
  if (action !== 'continue') {
    const formation = game.world.formations[actor.person.name]!
    if (action === 'withdraw') {
      setCourse(game.world.universe, formation, {
        type: 'withdraw',
        destination: actor.home,
        direct: false,
        forced: false,
      })
    } else {
      const { condition, ...course } = actor.plan[Number(action.slice(4))]!
      setCourse(game.world.universe, formation, course)
    }
  }
  actor.log = [...actor.log.slice(-5), {
    hour: game.world.hour,
    location,
    action,
    course: game.world.formations[actor.person.name]!.course,
    strength,
    engaged,
  }]
  if (answer !== undefined || Number(choice.report) >= 0.7) {
    reply(game, actor, answer ?? await compose(game, actor, models, fix(game, actor)))
  }
}

/** Review at intervals before delivery, so a newly arrived letter always waits. */
export async function runActors(game: Campaign, models: Models) {
  if (game.world.hour % 0.5 === 0) {
    const actors = Object.values(game.actors)
    await Promise.all(actors.filter(actor => actor.role === 'officer').map(actor => watch(game, actor, models)))
    for (const actor of actors) {
      if (!actor.inbox.length || actor.role === 'human' || actor.role === 'officer') continue
      if (actor.role === 'commander') {
        if (game.world.hour % 4 === 0) await command(game, actor, models)
      } else reply(game, actor, await compose(game, actor, models))
    }
  }
  deliver(game)
}
