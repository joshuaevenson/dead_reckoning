/** The aide works from the same sealed correspondence and known chart as the human. */
import { z } from 'zod'
import { deliveryHour } from '../engine/communication.js'
import { estimateHours, planRoute } from '../engine/movement.js'
import type { Models } from '../model.js'
import { colleagues, escalation, perspective, player, prompt, type Campaign, type Fix, type Letter } from './common.js'
import { fileMail, send } from './mail.js'
import { openingMail } from './runtime.js'
import { escalate } from './system.js'

const annotation = z.object({
  text: z.string(),
  notes: z.array(z.string()),
})

/** Recover earlier saves where unopened letters were still awaiting the aide. */
export function restoreMail(game: Campaign) {
  const general = player(game)
  game.openingPending ??= false
  game.incoming ??= []
  const firstUnfinished = general.inbox.findIndex(letter => !letter.context?.trim())
  if (firstUnfinished >= 0) game.incoming.unshift(...general.inbox.splice(firstUnfinished))
  if (!game.notes.some(note => note.trim())) {
    game.notes = [...new Set(general.history.flatMap(letterNotes))]
  }
}

/** Older annotations may be the only surviving record of a notebook entry. */
function letterNotes(letter: Letter) {
  if (letter.notes?.length) return letter.notes
  return letter.context?.trim() ? [annotationNote(letter, letter.context)] : []
}

/** Preserve the aide's wording with the original source and date. */
function annotationNote(letter: Letter, text: string) {
  return 'H+' + letter.written + ' · ' + letter.from + ' — ' + text.trim()
}

/** Project only opened attachments, even if newer reports are waiting on the desk. */
export function playerBriefing(game: Campaign) {
  const general = player(game)
  const latest: Record<string, Fix> = {}
  const ports: Record<string, { written: number, ours: boolean }> = {}
  for (const letter of general.history) {
    if (letter.type === 'port' && (ports[letter.port]?.written ?? -1) <= letter.written) {
      ports[letter.port] = {
        written: letter.written,
        ours: letter.owner === general.fleet,
      }
    }
    if (letter.type === 'chart') Object.assign(latest, letter.chart)
    if (letter.type === 'report' && (latest[letter.from]?.observed ?? -1) <= letter.fix.observed) {
      latest[letter.from] = letter.fix
    }
  }
  return {
    name: game.name,
    hour: game.world.hour,
    depot: general.home,
    universe: game.world.universe,
    latest,
    ports,
    history: general.history,
    unread: general.inbox.length,
    sent: game.sent,
    couriers: game.couriers - general.pending.length,
    contacts: colleagues(game, general).filter(actor => actor.role !== 'aide').map(actor => ({
      name: actor.person.name,
      role: actor.role,
      waiting: general.pending.some(order => order.to === actor.person.name),
    })),
    notes: game.notes,
    reminders: game.reminders,
    pinned: game.pinned,
  }
}

export type Briefing = ReturnType<typeof playerBriefing>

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

/** Share the opened record and one specific letter, never the rest of the incoming mail. */
function aideBrief(game: Campaign, letter?: Letter, question?: string) {
  const aide = colleagues(game, player(game)).find(actor => actor.role === 'aide')!
  const view = playerBriefing(game)
  const state = {
    ...perspective(game, aide),
    occasion: question ? 'The general is speaking to you.'
      : 'Prepare a marginal note and notebook entries before delivering this letter to the general.',
    letter,
    question,
    notes: view.notes.slice(-8),
    reminders: view.reminders,
    pinned: view.pinned,
    chartFixes: view.latest,
    portReports: view.ports,
    contacts: view.contacts,
    recentMail: view.history.slice(-4).filter(item => item !== letter).map(item => ({
      from: item.from,
      written: item.written,
      body: item.body,
    })),
    sent: view.sent.slice(-4),
    conversation: game.conversation,
  }
  return {
    aide,
    state,
  }
}

/** Prepare only the enclosure. No actions or changes to the general's notebook are authorized. */
async function annotate(game: Campaign, letter: Letter, models: Models) {
  if (letter.context?.trim()) return
  const { state } = aideBrief(game, letter)
  const result = await models.generate('character', prompt(game.prompts, 'correspondence', 'aide'), state, annotation)
  if (!result.text.trim()) throw new Error('The aide returned an empty annotation.')
  letter.context = result.text.trim()
  letter.notes = result.notes.map(note => note.trim()).filter(Boolean)
}

/** Ignore complete saves and finished turns that delivered nothing. */
export function hasUnfinishedMail(game: Campaign) {
  return game.openingPending || game.incoming.length > 0 ||
    player(game).history.some(letter => !letter.context?.trim())
}

/** Prepare a few arrivals concurrently and release complete dispatches in courier order. */
export async function prepareMail(game: Campaign, models: Models, changed: () => void) {
  const general = player(game)
  if (game.openingPending) {
    await openingMail(game, models)
    game.openingPending = false
    changed()
  }
  // Earlier versions could save a letter midway through its first reading.
  for (const letter of general.history) {
    if (letter.context?.trim()) continue
    await annotate(game, letter, models)
    game.notes = [...new Set([...game.notes, ...letterNotes(letter)])]
    changed()
  }
  while (game.incoming.length) {
    const batch = game.incoming.slice(0, 3)
    const results = await Promise.allSettled(batch.map(async letter => {
      await annotate(game, letter, models)
      while (game.incoming[0]?.context?.trim()) general.inbox.push(game.incoming.shift()!)
      changed()
    }))
    for (const result of results) {
      if (result.status === 'rejected') throw result.reason
    }
  }
}

/** Opening a prepared letter files the enclosed notes and releases its courier exactly once. */
export function readLetter(game: Campaign, index: number) {
  const general = player(game)
  const letter = general.inbox[0]
  if (index !== general.history.length || !letter) return
  fileMail(general, 1)
  game.notes = [...new Set([...game.notes, ...letterNotes(letter)])]
}

/** Only a direct request from the general can commission new work. */
export async function askAide(game: Campaign, question: string, index: number, models: Models) {
  const { aide, state } = aideBrief(game, player(game).history[index], question)
  const instructions = prompt(game.prompts, 'correspondence', 'aide', 'escalation')
  const result = await models.generate('character', instructions, state, annotation.extend({
    reminder: z.string().nullable(),
    escalation,
  }))
  await escalate(game, aide, result.escalation, models)
  if (result.reminder) game.reminders.push(result.reminder)
  game.conversation = [...game.conversation.slice(-6), question, result.text]
  const additions = result.notes.map(note => note.trim()).filter(Boolean)
  game.notes = [...new Set([...game.notes, ...additions])]
  return result.text
}

/** Send exactly the words the player signed. */
export function sign(game: Campaign, to: string, body: string) {
  send(game, player(game), to, body)
}
