/** The aide works from the same sealed correspondence and known chart as the human. */
import { z } from 'zod'
import { courier, relief } from './timing.js'
import { estimateHours, planRoute } from '../engine/movement.js'
import { nearestSector } from '../engine/world.js'
import type { Models } from '../model.js'
import { colleagues, escalation, player, prompt, type Campaign } from './common.js'
import { assessment, type DraftSource, type Letter } from './records.js'
import { artifacts, briefingFacts, papersFor, perspective } from './knowledge.js'
import { fileMail, send } from './mail.js'
import { openingMail } from './runtime.js'
import { escalate } from './system.js'

/** Project only opened attachments, even if newer reports are waiting on the desk. */
export function playerBriefing(game: Campaign) {
  const general = player(game)
  const { universe, hour } = game.world
  const chart = papersFor(game, general)
  const front = Object.values(chart.latest).filter(fix => fix.engaged).sort((a, b) => b.observed - a.observed)[0]
  // Keep both roads on the chart even after an officer withdraws or changes course.
  const objectives = new Set(Object.values(game.openingChart)
    .filter(fix => fix.course.type === 'deploy' && fix.course.destination !== general.home)
    .map(fix => fix.course.destination))
  const focus = game.assessment?.focus
  const target = focus && Object.hasOwn(universe.locations, focus) ? focus : front && nearestSector(universe, front.position)
  return {
    marches: [...objectives].map(port => relief(universe, general.home, hour, port)),
    relief: target && target !== general.home ? relief(universe, general.home, hour, target) : undefined,
    name: game.name,
    general: game.player,
    fleet: general.fleet,
    hour: game.world.hour,
    depot: general.home,
    universe: game.world.universe,
    ...chart,
    scouts: Object.keys(chart.latest).filter(name =>
      game.openingChart[name]?.precise || chart.latest[name]!.course.type === 'reconnoiter'),
    history: general.history,
    orders: general.history.filter(letter => game.actors[letter.from]?.role === 'admiral'),
    unread: general.inbox.length,
    sent: game.sent,
    drafts: game.drafts ?? [],
    couriers: game.couriers - general.pending.length,
    contacts: colleagues(game, general).filter(actor => actor.role !== 'aide').map(actor => ({
      name: actor.person.name,
      role: actor.role,
      waiting: general.pending.some(order => order.to === actor.person.name),
    })),
    meeting: game.meeting,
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
  const { delivered, reviewed } = courier(view.hour, view.universe.locations[view.depot]!, start)
  const departure = Math.max(reviewed, view.latest[name]!.departAfter ?? 0)
  const delay = departure - view.hour
  const legs = planRoute(view.universe, start, target, direct)
  const march = estimateHours(view.universe, start, legs, forced)
  return {
    start,
    legs,
    delivered,
    reviewed,
    delay,
    march,
    arrival: view.hour + delay + march,
  }
}

/** Consult original correspondence without feeding the aide its own previous drafts. */
function original({ assessment, ...dispatch }: Letter) {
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
    orders: [...view.orders, ...earlier.filter(item => game.actors[item.from]?.role === 'admiral')].map(original),
    letter: letter && original(letter),
    question,
    timings: question ? Object.keys(view.universe.locations).map(target => relief(view.universe, view.depot, view.hour, target)) : undefined,
    previousNotes: !letter && !question ? view.previousNotes : undefined,
    reminders: view.reminders,
    pinned: view.pinned,
    artifacts: briefingFacts(letter && !question
      ? papersFor(game, player(game), [...earlier, letter])
      : view),
    contacts: view.contacts,
    opened: consult ? view.history.map(original) : undefined,
    pending: view.pending,
    sent: consult ? view.sent : view.sent.slice(-4),
    meeting: consult ? view.meeting : undefined,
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
    if (!letter.assessment) {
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
  fileMail(general, game.world.hour, 1)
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

const proposals = z.object({
  reply: z.string(),
  letters: z.array(z.object({
    to: z.string().trim().min(1),
    body: z.string().trim().min(1),
  })),
})

/** Turn private dictation into unsigned drafts using only the general's opened papers. */
export async function dictate(game: Campaign, text: string, source: DraftSource, models: Models) {
  const { state } = aideBrief(game, undefined, text)
  const result = await models.generate('character', prompt(game.prompts, 'dictation'), {
    ...state,
    occasion: 'Take dictation from the general.',
    currentDocument: source.type === 'letter' ? state.opened?.[source.index] : source,
    dictation: text,
  }, proposals)
  const recipients = new Set(state.contacts.map(contact => contact.name))
  for (const letter of result.letters) {
    if (!recipients.delete(letter.to)) throw new Error('Unknown or repeated recipient. Please specify each officer by name.')
  }
  const drafts = game.drafts ??= []
  for (const letter of result.letters) drafts.push({
    ...letter,
    source,
    written: game.world.hour,
  })
  return {
    reply: result.reply,
    count: result.letters.length,
  }
}

/** Send exactly the words the player signed. */
export function sign(game: Campaign, to: string, body: string) {
  send(game, player(game), to, body)
}

/** Check the whole batch first. A courier carries all passages for one officer in draft order. */
export function signAll(game: Campaign) {
  const view = playerBriefing(game)
  const letters = new Map<string, string[]>()
  for (const draft of view.drafts) {
    const contact = view.contacts.find(person => person.name === draft.to)
    if (!contact || !draft.body.trim()) throw new Error('Check the recipient and text of each draft.')
    const passages = letters.get(draft.to) ?? []
    passages.push(draft.body)
    letters.set(draft.to, passages)
  }
  if (letters.size > view.couriers) {
    const next = view.couriers ? 'Choose one draft to send first.' : 'Open replies to release couriers.'
    throw new Error('Need ' + letters.size + ' couriers. Nothing sent. ' + next)
  }
  for (const [to, passages] of letters) sign(game, to, passages.join('\n\n'))
  game.drafts = []
  return [...letters.keys()]
}
