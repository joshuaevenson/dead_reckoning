/** The admiral and each opposing commander independently order their own prewar deployment. */
import { z } from 'zod'
import type { Universe } from '../engine/world.js'
import type { Models } from '../model.js'
import { mission, person, prompt, type Campaign } from './common.js'

export const fleet = z.object({
  name: z.string(),
  depot: z.string(),
  headquarters: person,
  mandate: z.string(),
  officers: z.array(z.object({
    person,
    unit: z.string().trim().min(1).max(36),
    starts: z.array(z.string()).min(1),
    ships: z.int().min(1).max(100),
    departAfter: z.int().nonnegative(),
    supply: z.number(),
  })),
})

const deployment = z.object({
  intent: z.string(),
  directives: z.array(z.object({
    to: z.string(),
    start: z.string(),
    preparation: z.enum(['normal', 'light', 'drain', 'circuit']),
    orders: mission,
  })),
})

/** Project the muster roll explicitly. Even a superior cannot read a subordinate's private brief. */
export async function assemble(
  force: z.infer<typeof fleet>,
  commander: z.infer<typeof person>,
  chart: Universe,
  prompts: Campaign['prompts'],
  models: Models,
) {
  const plan = await models.generate('character', prompt(prompts, 'assembly'), {
    commander,
    chart,
    mandate: force.mandate,
    fleet: force.name,
    depot: force.depot,
    muster: force.officers.map(officer => ({
      name: officer.person.name,
      unit: officer.unit,
      starts: officer.starts,
      ships: officer.ships,
      departAfter: officer.departAfter,
      supply: officer.supply,
    })),
  }, deployment)
  const directives = new Map(plan.directives.map(order => [order.to, order]))
  if (plan.directives.length !== force.officers.length) throw new Error('Incomplete deployment from ' + commander.name)
  const officers = force.officers.map(officer => {
    const directive = directives.get(officer.person.name)
    if (!directive || !officer.starts.includes(directive.start) || !Object.hasOwn(chart.locations, directive.orders.destination)) {
      throw new Error('Invalid deployment for ' + officer.person.name)
    }
    return {
      ...officer,
      ...directive,
    }
  })
  return {
    ...force,
    intent: plan.intent,
    officers,
  }
}
