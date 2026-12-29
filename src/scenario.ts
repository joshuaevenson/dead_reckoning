/** The referee turns a prose scenario into private actor briefs and initial physical dispositions. */
import { parse } from 'yaml'
import { z } from 'zod'
import { assemble, fleet } from './actors/assembly.js'
import { authority, circulars } from './actors/intelligence.js'
import { mobilize } from './engine/stations.js'
import { person, player, prompt, prompts, type Actor, type Campaign, type Officer, type Role } from './actors/common.js'
import { dispositions } from './actors/mail.js'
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
  intelligence: person,
  quartermaster: person,
  gunnery: person,
  aide: person,
  authorities: z.array(authority),
  fleets: z.array(fleet),
})

/** Load the same role descriptions for a fresh campaign or a resumed one. */
export function loadPrompts(actorYaml: string) {
  return prompts.parse(parse(actorYaml))
}

/** Refuse impossible starting conditions before any officer writes or any save is replaced. */
export async function createCampaign(universeYaml: string, actorYaml: string, scenario: string, models: Models) {
  const universe = chart.parse(parse(universeYaml))
  const roles = loadPrompts(actorYaml)
  const setup = await models.generate('system', prompt(roles, 'system', 'setup'), {
    universe,
    scenario,
    responsibilities: {
      admiral: roles.admiral,
      chart: roles.chart,
      chief: roles.chief,
      intelligence: roles.intelligence,
      quartermaster: roles.quartermaster,
      gunnery: roles.gunnery,
      aide: roles.aide,
      commander: roles.commander,
      officer: roles.officer,
    },
  }, opening)
  if (setup.fleets.length < 2 || new Set(setup.fleets.map(fleet => fleet.name)).size !== setup.fleets.length) {
    throw new Error('The scenario needs distinct opposing fleets.')
  }
  for (const force of setup.fleets) {
    if (!force.officers.length || !Object.hasOwn(universe.locations, force.depot) ||
        force.officers.some(officer => officer.starts.some(port => !Object.hasOwn(universe.locations, port)))) {
      throw new Error('Invalid fleet or assembly port.')
    }
  }
  if (setup.authorities.some(item => !Object.hasOwn(universe.locations, item.port)) ||
      new Set(setup.authorities.map(item => item.port)).size !== setup.authorities.length) {
    throw new Error('Invalid or duplicate port authority.')
  }
  const fleets = await Promise.all(setup.fleets.map((force, index) =>
    assemble(force, index === 0 ? setup.admiral : force.headquarters, universe, roles, models)))
  const human = fleets[0]!
  const game: Campaign = {
    name: setup.name,
    authorities: setup.authorities,
    prompts: roles,
    player: human.headquarters.name,
    actors: {},
    world: {
      hour: -6,
      universe,
      formations: {},
      control: {},
    },
    packets: [],
    openingPending: true,
    openingChart: {},
    incoming: [],
    sent: [],
    couriers: Math.max(1, Math.min(8, Math.round(setup.couriers))),
    notes: [],
    reminders: [],
    pinned: '',
    conversation: [],
    rules: [],
  }
  /** Bind each private brief to a unique address and an empty inbox. */
  function register(profile: Actor['person'], role: Role, fleet = human, plan: Officer['plan'] = [], unit = '') {
    if (!profile.name.trim() || profile.name in game.actors) throw new Error('Duplicate or empty actor name.')
    const post = {
      person: profile,
      fleet: fleet.name,
      home: fleet.depot,
      memory: '',
      inbox: [],
      history: [],
      circumstances: [],
      pending: [],
    }
    game.actors[profile.name] = role === 'officer' ? {
      ...post,
      role,
      unit,
      plan,
      log: [],
    } : {
      ...post,
      role,
    }
  }
  for (const role of ['admiral', 'chart', 'chief', 'aide'] as const) register(setup[role], role)
  for (const fleet of fleets) {
    register(fleet.headquarters, fleet === human ? 'human' : 'commander', fleet)
    const commander = fleet === human ? setup.admiral : fleet.headquarters
    game.actors[commander.name]!.memory = fleet.intent
    game.world.control[fleet.depot] = fleet.name
    for (const { person, unit, start, ships, supply, orders, preparation } of fleet.officers) {
      register(person, 'officer', fleet, [orders], unit)
      const { condition, ...course } = orders
      const formation = game.world.formations[person.name] = {
        faction: fleet.name,
        ships,
        depot: fleet.depot,
        position: { ...universe.locations[start]! },
        course,
        legs: [],
        cohesion: 100,
        supply: Math.max(0, Math.min(48, supply)),
        engaged: false,
      }
      mobilize(game.world, formation, preparation)
      setCourse(universe, formation, course)
      if (orders.type === 'deploy' && start === orders.destination) game.world.control[start] = fleet.name
    }
  }
  for (const role of ['intelligence', 'quartermaster', 'gunnery'] as const) register(setup[role], role)
  game.circulars = await circulars(game, models)
  game.world.hour = 0
  game.openingChart = dispositions(game, player(game))
  return game
}
