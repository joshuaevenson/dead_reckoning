/** A council speaks to the general in person, using the evidence on the desk. */
import { z } from 'zod'
import type { Models } from '../model.js'
import { colleagues, player, prompt, specialists, type Actor, type Campaign, type Meeting } from './common.js'
import { playerBriefing } from './human.js'
import { relief } from './timing.js'

const opinion = z.object({
  memory: z.string(),
  recommendation: z.string().trim().min(1),
})

/** Seat missing specialists in existing campaigns without rerolling the scenario or revealing private briefs. */
export function restoreStaff(game: Campaign) {
  const general = player(game)
  const names = {
    intelligence: 'Rivet',
    quartermaster: 'Lenoir',
    gunnery: 'Garnier',
  }
  for (const role of ['intelligence', 'quartermaster', 'gunnery'] as const) {
    if (colleagues(game, general).some(actor => actor.role === role)) continue
    let name = names[role]
    while (name in game.actors) name += ' II'
    game.actors[name] = {
      role,
      person: {
        name,
        personality: '',
        knowledge: '',
      },
      home: general.home,
      fleet: general.fleet,
      memory: '',
      inbox: [],
      history: [],
      circumstances: [],
      pending: [],
    }
  }
}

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
  const evidence = {
    hour: view.hour,
    question,
    general: view.general,
    mission: view.assessment?.mission,
    orders: view.history.filter(letter => game.actors[letter.from]?.role === 'admiral'),
    recent: view.history.slice(-8),
    sent: view.sent.slice(-6),
    pending: view.pending,
    couriers: view.couriers,
    latest: view.latest,
    ports: view.ports,
    dossier: view.dossier,
    evidence: view.evidence,
    inquiry: view.assessment?.inquiry,
    chart: view.universe,
    timings: Object.keys(view.universe.locations).map(target => relief(view.universe, view.depot, view.hour, target)),
    previousMeeting: followUp ? view.meeting : undefined,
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
      ...evidence,
      person: actor.person,
      memory: actor.memory,
      circumstances: actor.circumstances,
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
