/** A council speaks to the general in person, using the evidence on the desk. */
import { z } from 'zod'
import type { Models } from '../model.js'
import { colleagues, player, prompt, type Actor, type Campaign } from './common.js'
import { specialists, type Meeting } from './records.js'
import { playerBriefing } from './human.js'
import { briefingFacts, correspondence, perspective } from './knowledge.js'
import { relief } from './timing.js'

const opinion = z.object({
  memory: z.string(),
  recommendation: z.string().trim().min(1),
})

/** Speak in turn, sharing only public remarks. Commit private memories after the whole discussion. */
export async function meetAdvisors(
  game: Campaign,
  models: Models,
  question: string,
  onSpeak?: (meeting: Meeting) => void,
  followUp = false,
) {
  const view = playerBriefing(game)
  const staff = colleagues(game, player(game))
  const facts = briefingFacts(view)
  const orders = view.history.filter(letter => game.actors[letter.from]?.role === 'admiral')
  const evidence = {
    hour: view.hour,
    question,
    general: view.general,
    mission: view.assessment?.mission,
    artifacts: facts,
    orders: orders.map(correspondence),
    recent: view.history.slice(-8).filter(letter => !orders.includes(letter)).map(correspondence),
    sent: view.sent.slice(-6),
    pending: view.pending,
    couriers: view.couriers,
    timings: Object.keys(view.universe.locations).map(target => relief(view.universe, view.depot, view.hour, target)),
    previousMeeting: followUp ? view.meeting : undefined,
    followUp,
  }

  const meeting: Meeting = {
    hour: view.hour,
    question,
    opinions: [],
  }
  const memories = new Map<Actor, string>()
  for (const role of [...specialists, 'chief'] as const) {
    const actor = staff.find(member => member.role === role)
    if (!actor) throw new Error('Missing council member ' + role)
    const answer = await models.generate('character', prompt(game.prompts, role, 'council'), {
      ...perspective(game, actor),
      ...evidence,
      discussion: [...meeting.opinions],
    }, opinion)
    memories.set(actor, answer.memory)
    meeting.opinions.push({
      name: actor.person.name,
      role,
      recommendation: answer.recommendation,
    })
    onSpeak?.(meeting)
  }
  for (const [actor, memory] of memories) actor.memory = memory
  game.meeting = meeting
}
