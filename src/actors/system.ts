/** The referee designs persistent capabilities on escalation. Local decisions resolve individual uses. */
import type { z } from 'zod'
import type { Models } from '../model.js'
import { mechanic, prompt, type Actor, type Campaign, type escalation, type Rule } from './common.js'

/** Register a data-only rule once and deliver its consequence privately, after the modeled delay. */
export async function escalate(game: Campaign, source: Actor, request: z.infer<typeof escalation>, models: Models) {
  if (!request) return
  let rule = game.rules.find(item => item.fleet === source.fleet && item.name === request.rule)
  if (!rule) {
    const design = await models.generate('system', prompt(game.prompts, 'system', 'expand'), {
      source: source.person,
      memory: source.memory,
      circumstances: source.circumstances,
      hour: game.world.hour,
      request,
      actors: Object.values(game.actors).map(actor => ({
        name: actor.person.name,
        fleet: actor.fleet,
        role: actor.role,
      })),
      chart: game.world.universe,
      existing: game.rules.filter(item => item.fleet === source.fleet),
    }, mechanic)
    rule = {
      ...design,
      fleet: source.fleet,
    }
    if (!rule.name.trim() || rule.outcomes.length < 2 || rule.outcomes.length > 5 ||
        rule.outcomes.some(outcome => !outcome.circumstance.trim()) ||
        !Object.hasOwn(game.actors, rule.recipient) || rule.delayHours < 0) {
      throw new Error('The referee returned an unusable rule. No changes committed.')
    }
  }
  const target = game.actors[Object.hasOwn(game.actors, request.target) ? request.target : rule.recipient]!
  const criteria = Object.fromEntries(rule.outcomes.map((outcome, i) => ['option' + i, outcome.description]))
  const answer = await models.decide({
    attempt: request.request,
    initiator: source.person.name,
    audience: target.person,
    memory: target.memory,
    circumstances: target.circumstances,
  }, {
    outcome: {
      type: 'choice',
      instructions: rule.question,
      criteria,
    },
  })
  const outcome = rule.outcomes[Number(String(answer.outcome).slice(6))]!
  if (!game.rules.includes(rule)) game.rules.push(rule)
  const received = game.world.hour + Math.max(0.25, rule.delayHours)
  game.packets.push({
    recipient: target.person.name,
    arrives: received,
    payload: {
      type: 'letter',
      from: 'Local intelligence',
      to: target.person.name,
      written: game.world.hour,
      received,
      body: outcome.circumstance,
      effect: outcome,
    },
  })
}

/** Apply only bounded resource changes and the information observable by the affected actor. */
export function applyEffect(game: Campaign, actor: Actor, outcome: Rule['outcomes'][number]) {
  actor.circumstances.push(outcome.circumstance)
  const formation = game.world.formations[actor.person.name]
  if (!formation || outcome.effect === 'none') return
  const limit = outcome.effect === 'supply' ? 48 : 100
  const delta = Math.max(-10, Math.min(10, outcome.amount))
  formation[outcome.effect] = Math.max(0, Math.min(limit, formation[outcome.effect] + delta))
}
