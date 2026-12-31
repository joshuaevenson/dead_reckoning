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

const response = opinion.extend({
  recommendation: opinion.shape.recommendation.nullable(),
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
  const remaining = ([...specialists, 'chief'] as const).map(role => {
    const actor = staff.find(member => member.role === role)
    if (!actor) throw new Error('Missing council member ' + role)
    return {
      role,
      actor,
    }
  })
  while (remaining.length) {
    const discussion = [...meeting.opinions]
    const criteria: Record<string, string> = {}
    for (const { role, actor } of remaining) criteria[role] = actor.person.name
    if (discussion.length) criteria.finish = 'The question is answered. Close the meeting.'

    // Jev sees the public proceedings. Only the selected speaker receives their private brief.
    const { speaker } = await models.decide({
      question,
      followUp,
      previousMeeting: evidence.previousMeeting,
      hour: view.hour,
      mission: evidence.mission,
      artifacts: facts,
      discussion,
    }, {
      speaker: {
        type: 'choice',
        instructions: game.prompts.chair,
        criteria,
      },
    })
    if (speaker === 'finish' && discussion.length) break
    const index = remaining.findIndex(member => member.role === speaker)
    if (index < 0) throw new Error('Invalid council speaker.')
    const { role, actor } = remaining.splice(index, 1)[0]!
    const brief = {
      ...perspective(game, actor),
      ...evidence,
    }
    // The first speaker already has an independent turn. Later speakers weigh the evidence in private first.
    const firstImpression = discussion.length ? await models.decide(brief, {
      priority: {
        type: 'choice',
        instructions: prompt(game.prompts, role) + '\nWhich command most needs attention given your experience and trust in the sources?',
        criteria: {
          ...Object.fromEntries(Object.entries(facts.latest).map(([name, fix]) => [name, fix.unit ?? name])),
          other: 'A different concern or no single command.',
        },
      },
      urgency: {
        type: 'choice',
        instructions: 'From your perspective, can the general afford to wait for another report before acting?',
        criteria: {
          act: 'Delay is too costly.',
          wait: 'Better evidence is worth the delay.',
          uncertain: 'Depends on an unresolved question or no order is at issue.',
        },
      },
    }) : undefined
    const answer = await models.generate('character', prompt(game.prompts, role, 'council'), {
      ...brief,
      firstImpression,
      discussion,
    }, discussion.length ? response : opinion)
    memories.set(actor, answer.memory)
    meeting.opinions.push({
      name: actor.person.name,
      role,
      recommendation: answer.recommendation ?? 'Agreed.',
    })
    onSpeak?.(meeting)
  }
  for (const [actor, memory] of memories) actor.memory = memory
  game.meeting = meeting
}
