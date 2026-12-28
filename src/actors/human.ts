/** The aide works from the same sealed correspondence and known chart as the human. */
import { z } from 'zod'
import { deliveryHour } from '../engine/communication.js'
import { estimateHours, planRoute } from '../engine/movement.js'
import type { Models } from '../model.js'
import { colleagues, escalation, perspective, player, prompt, type Campaign, type Fix, type Letter } from './common.js'
import { fileMail, send } from './mail.js'
import { escalate } from './system.js'

const annotation = z.object({
  text: z.string(),
  notes: z.array(z.string()),
  reminder: z.string().nullable(),
})

/** Rebuild a missing notebook from the aide's original annotations on opened letters only. */
export function restoreNotes(game: Campaign) {
  if (game.notes.some(note => note.trim())) return
  game.notes = []
  for (const letter of player(game).history) {
    if (letter.context?.trim()) game.notes.push(annotationNote(letter, letter.context))
  }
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

/** Annotate once per opening. Only a direct request from the general can commission new work. */
async function consult(game: Campaign, models: Models, letter?: Letter, question?: string) {
  const aide = colleagues(game, player(game)).find(actor => actor.role === 'aide')!
  const view = playerBriefing(game)
  const state = {
    ...perspective(game, aide),
    occasion: question ? 'The general is speaking to you.' : 'Annotating a newly opened letter for the general.',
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
  const instructions = question
    ? prompt(game.prompts, 'correspondence', 'aide', 'escalation')
    : prompt(game.prompts, 'correspondence', 'aide')
  const result: z.infer<typeof annotation> & { escalation?: z.infer<typeof escalation> } =
    await models.generate('character', instructions, state, question ? annotation.extend({ escalation }) : annotation)
  if (question) {
    await escalate(game, aide, result.escalation ?? null, models)
    if (result.reminder) game.reminders.push(result.reminder)
    game.conversation = [...game.conversation.slice(-6), question, result.text]
  }
  const additions = result.notes.map(note => note.trim()).filter(Boolean)
  if (!question && letter && !additions.length && result.text.trim()) {
    additions.push(annotationNote(letter, result.text))
  }
  game.notes = [...new Set([...game.notes, ...additions])]
  return result.text
}

/** Open mail immediately. An interrupted annotation can be retried without releasing another courier. */
export async function readLetter(game: Campaign, index: number, models: Models) {
  const general = player(game)
  if (index === general.history.length && general.inbox.length) fileMail(general, 1)
  const letter = general.history[index]
  if (!letter || letter.context !== undefined) return
  letter.context = await consult(game, models, letter)
}

/** Take a question or an instruction in the context of the open page. */
export function askAide(game: Campaign, question: string, index: number, models: Models) {
  return consult(game, models, player(game).history[index], question)
}

/** Send exactly the words the player signed. */
export function sign(game: Campaign, to: string, body: string) {
  send(game, player(game), to, body)
}
