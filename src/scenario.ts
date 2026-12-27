/** Terra turns a prose scenario into private actor briefs and initial physical dispositions. */
import { parse } from 'yaml'
import { z } from 'zod'
import { mission, person, prompts, type Actor, type Campaign, type Role } from './actors/common.js'
import { openingMail } from './actors/runtime.js'
import { setCourse } from './engine/movement.js'
import type { Models } from './model.js'

const chart = z.object({
  locations: z.record(z.string(), z.object({
    x: z.number(),
    y: z.number(),
  })),
  corridors: z.array(z.tuple([z.string(), z.string()])),
})
const opening = z.object({
  name: z.string(),
  couriers: z.number(),
  admiral: person,
  chart: person,
  chief: person,
  aide: person,
  fleets: z.array(z.object({
    name: z.string(),
    depot: z.string(),
    headquarters: person,
    officers: z.array(z.object({
      person,
      start: z.string(),
      supply: z.number(),
      orders: mission,
    })),
  })),
})

/** Refuse impossible starting conditions before any officer writes or any save is replaced. */
export async function createCampaign(universeYaml: string, actorYaml: string, scenario: string, models: Models) {
  const universe = chart.parse(parse(universeYaml))
  const roles = prompts.parse(parse(actorYaml))
  const setup = await models.generate('terra', roles.system, {
    universe,
    scenario,
  }, opening)
  if (setup.fleets.length < 2 || new Set(setup.fleets.map(fleet => fleet.name)).size !== setup.fleets.length) {
    throw new Error('Terra must provide distinct opposing fleets.')
  }
  const human = setup.fleets[0]!
  const game: Campaign = {
    name: setup.name,
    prompts: roles,
    player: human.headquarters.name,
    actors: {},
    world: {
      hour: 0,
      universe,
      formations: {},
      control: {},
    },
    packets: [],
    sent: [],
    couriers: Math.max(1, Math.min(8, Math.round(setup.couriers))),
    notes: [],
    reminders: [],
    pinned: '',
    conversation: [],
    rules: [],
  }
  /** Bind each private brief to a unique address and an empty inbox. */
  function register(profile: Actor['person'], role: Role, fleet = human) {
    if (!profile.name.trim() || profile.name in game.actors) throw new Error('Duplicate or empty actor name.')
    const actor: Actor = {
      person: profile,
      role,
      fleet: fleet.name,
      home: fleet.depot,
      memory: '',
      inbox: [],
      history: [],
      circumstances: [],
      plan: [],
      log: [],
      pending: [],
    }
    game.actors[profile.name] = actor
    return actor
  }
  for (const role of ['admiral', 'chart', 'chief', 'aide'] as const) register(setup[role], role)
  for (const fleet of setup.fleets) {
    if (!fleet.officers.length || !Object.hasOwn(universe.locations, fleet.depot)) throw new Error('Invalid fleet or depot.')
    register(fleet.headquarters, fleet === human ? 'human' : 'commander', fleet)
    game.world.control[fleet.depot] = fleet.name
    for (const { person, start, supply, orders } of fleet.officers) {
      const actor = register(person, 'officer', fleet)
      if (!Object.hasOwn(universe.locations, start) || !Object.hasOwn(universe.locations, orders.destination)) {
        throw new Error('Terra placed a formation outside the chart.')
      }
      actor.plan.push(orders)
      const { condition, ...course } = orders
      const formation = game.world.formations[person.name] = {
        faction: fleet.name,
        depot: fleet.depot,
        position: { ...universe.locations[start]! },
        course,
        legs: [],
        cohesion: 100,
        supply: Math.max(0, Math.min(48, supply)),
        engaged: false,
      }
      setCourse(universe, formation, course)
      if (orders.type === 'deploy' && start === orders.destination) game.world.control[start] = fleet.name
    }
  }
  await openingMail(game, models)
  return game
}
