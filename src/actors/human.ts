/** The aide works from the same sealed correspondence and known chart as the human. */
import { z } from 'zod'
import { deliveryHour } from '../engine/communication.js'
import { estimateHours, planRoute } from '../engine/movement.js'
import { nearestSector } from '../engine/world.js'
import type { Models } from '../model.js'
import { assessment, colleagues, escalation, perspective, player, prompt, type Campaign, type Letter } from './common.js'
import { artifacts, dispositions, fileMail, send } from './mail.js'
import { openingMail } from './runtime.js'
import { escalate } from './system.js'

/** Only a compact brief is needed before the letter can reach the inbox. */
function ready(letter: Letter) {
  return letter.assessment && 'decision' in letter.assessment
}

/** Recover earlier saves where unopened letters were still awaiting the aide. */
export function restoreMail(game: Campaign) {
  const general = player(game)
  game.openingPending ??= false
  game.incoming ??= []
  // Recover only the original H+0 plot. Never reveal present positions on resume.
  if (!game.openingChart) {
    const opening = [...general.history, ...general.inbox, ...game.incoming]
      .find(letter => letter.type === 'chart' && letter.written === 0)
    game.openingChart = opening?.type === 'chart' ? opening.chart
      : game.world.hour === 0 ? dispositions(game, general) : {}
  }
  const firstUnfinished = general.inbox.findIndex(letter => !ready(letter))
  if (firstUnfinished >= 0) game.incoming.unshift(...general.inbox.splice(firstUnfinished))
  const prior = game.assessment
  if (!game.notes.length && (!prior || 'decisions' in prior)) {
    game.notes = [...new Set(general.history.flatMap(letterNotes))]
  }
  if (prior && 'decisions' in prior && Array.isArray(prior.decisions)) {
    const advice = prior.advice.map(item => item.from + ' — ' + item.recommendation)
    game.notes.push([prior.situation, ...prior.decisions, ...advice].join('\n'))
    delete game.assessment
  }
}

/** Older annotations may be the only surviving record of a notebook entry. */
function letterNotes(letter: Letter) {
  if (letter.notes?.length) return letter.notes
  return letter.context?.trim() ? ['H+' + letter.written + ' · ' + letter.from + ' — ' + letter.context.trim()] : []
}

/** Project only opened attachments, even if newer reports are waiting on the desk. */
export function playerBriefing(game: Campaign) {
  const general = player(game)
  return {
    name: game.name,
    general: game.player,
    fleet: general.fleet,
    standardComplements: game.standardComplements,
    hour: game.world.hour,
    depot: general.home,
    universe: game.world.universe,
    ...artifacts(general.history, general.fleet, game.openingChart),
    history: general.history,
    unread: general.inbox.length,
    sent: game.sent,
    couriers: game.couriers - general.pending.length,
    contacts: colleagues(game, general).filter(actor => actor.role !== 'aide').map(actor => ({
      name: actor.person.name,
      role: actor.role,
      waiting: general.pending.some(order => order.to === actor.person.name),
    })),
    assessment: game.assessment,
    previousNotes: game.notes,
    conversation: game.conversation,
    pending: general.pending,
    people: Object.values(game.actors).filter(actor => actor.fleet === general.fleet).map(actor => ({
      name: actor.person.name,
      role: actor.role,
    })),
    reminders: game.reminders,
    pinned: game.pinned,
  }
}

export type Briefing = ReturnType<typeof playerBriefing>

/** Compare a quiet local report only with earlier reports already filed for the same sector. */
export function earlierFighting(view: Briefing, index: number) {
  const letter = view.history[index]
  if (letter?.type !== 'report' || letter.fix.engaged) return []
  const sector = nearestSector(view.universe, letter.fix.position)
  const { latest } = artifacts(view.history.slice(0, index), view.fleet)
  return Object.entries(latest).filter(([name, fix]) =>
    name !== letter.from && fix.engaged && fix.observed <= letter.fix.observed &&
    !letter.fix.fightingNearby.includes(name) && nearestSector(view.universe, fix.position) === sector)
}

/** Estimate reinforcement times using only a reported fix and the public routes. */
export function estimateOrder(view: Briefing, name: string, target: string, direct = false, forced = false) {
  const start = view.latest[name]!.position
  const arrives = deliveryHour(view.hour, view.universe.locations[view.depot]!, start)
  const delay = Math.floor(arrives * 2) / 2 + 0.5 - view.hour
  const legs = planRoute(view.universe, start, target, direct)
  const march = estimateHours(view.universe, start, legs, forced)
  return {
    start,
    legs,
    delay,
    march,
    arrival: view.hour + delay + march,
  }
}

/** Consult original correspondence without feeding the aide its own previous drafts. */
function original({ assessment, notes, context, ...dispatch }: Letter) {
  return dispatch
}

/** Ordinary updates use the last brief. A question or initial consolidation can consult the archive. */
function aideBrief(game: Campaign, letter?: Letter, question?: string) {
  const aide = colleagues(game, player(game)).find(actor => actor.role === 'aide')!
  const view = playerBriefing(game)
  const consult = Boolean(question || !letter)
  const earlier = consult ? [] : player(game).inbox
  const state = {
    ...perspective(game, aide),
    occasion: question ? 'The general is speaking to you.'
      : letter ? 'Replace the desk brief through this dispatch.'
      : 'Rebuild the desk brief from the archive.',
    current: earlier.at(-1)?.assessment ?? view.assessment,
    letter: letter && original(letter),
    question,
    previousNotes: !letter && !question ? view.previousNotes : undefined,
    reminders: view.reminders,
    pinned: view.pinned,
    artifacts: letter && !question ? artifacts([...view.history, ...earlier, letter], aide.fleet, game.openingChart) : {
      latest: view.latest,
      ports: view.ports,
    },
    contacts: view.contacts,
    opened: consult ? view.history.map(original) : undefined,
    pending: view.pending,
    sent: consult ? view.sent : view.sent.slice(-4),
    conversation: consult ? game.conversation : undefined,
  }
  return {
    aide,
    state,
  }
}

/** Rebuild a previous notebook once, including saves with only notes or consultations. */
function needsBrief(game: Campaign) {
  return !game.assessment && (player(game).history.length > 0 || game.conversation.length > 0 || game.notes.length > 0)
}

/** Ignore complete saves and finished turns that delivered nothing. */
export function hasUnfinishedMail(game: Campaign) {
  return game.openingPending || game.incoming.length > 0 || needsBrief(game)
}

/** Recompact against the exact preceding brief and release each finished letter immediately. */
export async function prepareMail(game: Campaign, models: Models, changed: () => void) {
  const general = player(game)
  const instructions = prompt(game.prompts, 'correspondence', 'aide')
  if (game.openingPending) {
    await openingMail(game, models)
    game.openingPending = false
    changed()
  }
  // Consolidate older notebooks once in the background. Keep the original record on disk.
  if (needsBrief(game)) {
    const { state } = aideBrief(game)
    const recovered = await models.generate('character', instructions, state, assessment)
    game.assessment ??= recovered
    changed()
  }
  while (game.incoming.length) {
    const letter = game.incoming[0]!
    if (!ready(letter)) {
      const { state } = aideBrief(game, letter)
      letter.assessment = await models.generate('character', instructions, state, assessment)
    }
    general.inbox.push(game.incoming.shift()!)
    changed()
  }
}

/** Opening a prepared letter files the enclosed notes and releases its courier exactly once. */
export function readLetter(game: Campaign, index: number) {
  const general = player(game)
  const letter = general.inbox[0]
  if (index !== general.history.length || !letter?.assessment) return
  fileMail(general, 1)
  game.assessment = letter.assessment
  delete letter.assessment
}

/** Only a direct request from the general can commission new work. */
export async function askAide(game: Campaign, question: string, index: number, models: Models) {
  const { aide, state } = aideBrief(game, player(game).history[index], question)
  const instructions = prompt(game.prompts, 'correspondence', 'aide', 'escalation')
  const result = await models.generate('character', instructions, state, z.object({
    text: z.string(),
    assessment,
    reminder: z.string().nullable(),
    escalation,
  }))
  await escalate(game, aide, result.escalation, models)
  if (result.reminder) game.reminders.push(result.reminder)
  game.conversation.push(question, result.text)
  game.assessment = result.assessment
  return result.text
}

/** Send exactly the words the player signed. */
export function sign(game: Campaign, to: string, body: string) {
  send(game, player(game), to, body)
}
