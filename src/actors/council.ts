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
  const { orders } = view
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
  // Each advisor offers a course privately to the chair before hearing anyone else.
  const remaining = await Promise.all(([...specialists, 'chief'] as const).map(async role => {
    const actor = staff.find(member => member.role === role)
    if (!actor) throw new Error('Missing council member ' + role)
    const brief = {
      ...perspective(game, actor),
      ...evidence,
    }
    const firstImpression = await models.decide(brief, {
      priority: {
        type: 'choice',
        instructions: 'Which command matters most to your answer given your experience and trust in the sources?',
        criteria: {
          ...Object.fromEntries(Object.entries(facts.latest).map(([name, fix]) => [name, fix.unit ?? name])),
          other: 'A different concern or no single command.',
        },
      },
      proposal: {
        type: 'choice',
        instructions: prompt(game.prompts, role) + '\nWhat would you risk given your own past experience? Choose your preferred course before debate.',
        criteria: {
          reinforce: 'Commit help to a threatened position.',
          press: 'Concentrate to exploit an opportunity.',
          withdraw: 'Trade ground to preserve ships.',
          hold: 'Hold ground with forces already committed.',
          scout: 'Seek specific evidence before committing.',
          stage: 'Move a reserve within supporting distance while preserving options.',
          other: 'A different course or a factual answer.',
          pass: 'Nothing useful to add.',
        },
      },
    })
    return {
      role,
      actor,
      brief,
      firstImpression,
    }
  }))
  while (remaining.length) {
    const discussion = [...meeting.opinions]
    const criteria: Record<string, string> = {}
    for (const { role, actor } of remaining) criteria[role] = actor.person.name
    if (discussion.length) criteria.finish = 'The question is answered. Close the meeting.'

    // Only offers go to the chair. Experience and memory stay with the individual.
    const { speaker } = await models.decide({
      question,
      followUp,
      previousMeeting: evidence.previousMeeting,
      hour: view.hour,
      mission: evidence.mission,
      artifacts: facts,
      offers: Object.fromEntries(remaining.map(member => [member.role, member.firstImpression])),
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
    const { role, actor, brief, firstImpression } = remaining.splice(index, 1)[0]!
    const answer = await models.generate('character', prompt(game.prompts, role, 'council'), {
      ...brief,
      firstImpression,
      discussion,
    }, discussion.length ? response : opinion)
    memories.set(actor, answer.memory)
    let recommendation = answer.recommendation
    if (recommendation && discussion.length) {
      const { contribution } = await models.decide({
        question,
        discussion,
        recommendation,
      }, {
        contribution: {
          type: 'choice',
          instructions: 'Does this change the decision? Restating a plan with the same figures or a personal anecdote is agreement.',
          criteria: {
            adds: 'New evidence, objection, meaningful timing constraint or different action.',
            agrees: 'Same conclusion without a new reason to act.',
          },
        },
      })
      if (contribution === 'agrees') recommendation = null
    }
    meeting.opinions.push({
      name: actor.person.name,
      role,
      recommendation: recommendation ?? 'Agreed.',
    })
    onSpeak?.(meeting)
  }
  for (const [actor, memory] of memories) actor.memory = memory
  game.meeting = meeting
}
