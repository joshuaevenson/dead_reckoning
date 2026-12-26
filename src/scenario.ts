/** Validate a static universe and an actor list, then build the opening campaign state. */
import { parse } from 'yaml'
import { z } from 'zod'
import { actorDefinition } from './actors/common.js'
import { createNetwork } from './actors/roster.js'
import { translateOrder } from './actors/leaf.js'
import { findHeadquarters, runActors } from './actors/runtime.js'
import { planRoute } from './engine/movement.js'
import type { Universe, World } from './engine/world.js'
import type { Campaign } from './simulation.js'

const locationName = z.string().regex(/^[A-Za-z0-9_-]+$/)
const universeSchema = z.object({
  locations: z.record(locationName, z.object({
    x: z.number(),
    y: z.number(),
  })),
  corridors: z.array(z.tuple([locationName, locationName])),
})

const scenarioSchema = z.object({
  name: z.string(),
  objective: z.object({
    location: locationName,
    holdHours: z.number().positive(),
    deadlineHours: z.number().positive(),
  }),
  actors: z.array(actorDefinition),
})

/** Reject dangling references before any campaign clock starts. */
function requireLocation(universe: Universe, name: string) {
  if (!Object.hasOwn(universe.locations, name)) throw new Error('Unknown location ' + name)
}

/** Each headquarters is an independent faction in the built-in scenarios. */
export function createCampaign(universeYaml: string, scenarioYaml: string): Campaign {
  const universe = universeSchema.parse(parse(universeYaml))
  const { name, objective, actors } = scenarioSchema.parse(parse(scenarioYaml))
  for (const corridor of universe.corridors) {
    for (const location of corridor) requireLocation(universe, location)
  }
  requireLocation(universe, objective.location)
  const network = createNetwork(actors)
  for (const post of network.headquarters) requireLocation(universe, post.definition.location)
  const world: World = {
    universe,
    hour: 0,
    formations: {},
  }
  for (const { definition: actor, mission } of network.leaves) {
    const headquarters = findHeadquarters(network, actor.headquarters)
    requireLocation(universe, actor.start)
    requireLocation(universe, mission.target)
    const position = { ...universe.locations[actor.start]! }
    world.formations[actor.id] = {
      faction: actor.headquarters,
      depot: headquarters.definition.location,
      position,
      course: translateOrder(mission),
      legs: planRoute(universe, position, mission.target, false),
      cohesion: actor.cohesion,
      supply: actor.supply,
      engaged: false,
    }
  }
  const occupation = Object.fromEntries(network.headquarters.map(post => [post.definition.id, 0]))
  runActors(world, network, objective.location, occupation)
  return {
    name,
    objective,
    world,
    network,
    occupation,
    result: null,
  }
}
