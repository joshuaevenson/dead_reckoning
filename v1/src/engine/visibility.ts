/** Provide a local sensor fix without exposing the opposing fleet's actual state. */
import { z } from 'zod'
import { battle, point, readiness, distance, locationAt, nearestSector, type Formation, type World } from './world.js'

export const observation = readiness.extend({
  observed: z.number(),
  position: point,
  location: z.string().nullable(),
  moving: z.boolean(),
  neighbours: z.array(z.string()),
  broken: z.boolean(),
  battle: battle.nullable(),
  unresolved: z.boolean(),
  wake: z.enum(['heavy', 'light']).nullable(),
  tracks: z.array(z.object({
    sector: z.string(),
    bearing: z.string(),
    ships: z.int().positive(),
    firing: z.boolean(),
  })),
  fightingNearby: z.array(z.string()),
  sectors: z.array(z.string()),
  factions: z.array(z.string()),
  enemyFormations: z.int().nonnegative(),
  estimatedEnemyShips: z.int().positive().nullable(),
  precise: z.boolean(),
  closeContact: z.boolean(),
})

/** Limit strength and position estimates to the current sensor range. */
export function observeFormation(world: World, formation: Formation, opening = false): z.infer<typeof observation> {
  const scouting = formation.course.type === 'reconnoiter'
  const nearby = Object.entries(world.formations).filter(([, other]) =>
    other !== formation && distance(other.position, formation.position) <= (scouting ? 5 : 2))
  const contacts = opening ? [] : nearby.map(([, other]) => other).filter(other => other.faction !== formation.faction)
  const neighbours = nearby.filter(([, other]) => other.faction === formation.faction).map(([name]) => name)
  const fightingNearby = nearby.filter(([, other]) => other.faction === formation.faction && other.engaged)
    .map(([name]) => name)
  // At long range a patrol can resolve a column, but cannot count ships behind its screen.
  const unresolved = scouting && contacts.some(other => distance(other.position, formation.position) > 2.5)
  // A forced burn can make a small column look as hot as a large one.
  const exhaust = contacts.reduce((sum, other) =>
    moving(world, other) ? sum + other.ships * (other.course.forced ? 2 : 1) : sum, 0)
  const sightedShips = contacts.reduce((total, other) => total + other.ships, 0)
  const sectors = new Set(contacts.map(other => nearestSector(world.universe, other.position)))
  return {
    observed: world.hour,
    position: { ...formation.position },
    location: locationAt(world.universe, formation.position) ?? null,
    moving: moving(world, formation),
    departAfter: formation.departAfter,
    neighbours,
    broken: !!formation.broken,
    battle: formation.battle ? { ...formation.battle } : null,
    unresolved,
    wake: unresolved && exhaust ? (exhaust >= 40 ? 'heavy' : 'light') : null,
    tracks: scouting && !unresolved ? contacts.map(other => track(world, other)) : [],
    engaged: formation.engaged,
    fightingNearby,
    ships: formation.ships,
    cohesion: formation.cohesion,
    supply: formation.supply,
    sectors: [...sectors],
    factions: [...new Set(contacts.filter(other => scouting || distance(other.position, formation.position) <= 0.6).map(other => other.faction))],
    enemyFormations: unresolved ? sectors.size : scouting ? contacts.length : Math.min(contacts.length, 2),
    estimatedEnemyShips: scouting && !unresolved && contacts.length ? Math.max(5, Math.round(sightedShips / 5) * 5) : null,
    precise: scouting,
    closeContact: contacts.some(other => distance(other.position, formation.position) <= 1.2),
  }
}

/** A planned course produces neither a heading nor a drive wake during muster. */
function moving(world: World, formation: Formation) {
  return !formation.engaged && formation.legs.length > 0 && world.hour >= (formation.departAfter ?? 0)
}

/** Estimate motion from the current heading, never an opponent's orders or final destination. */
function track(world: World, other: Formation) {
  const sector = nearestSector(world.universe, other.position)
  let bearing = 'stationary'
  const leg = other.legs[0]
  if (leg && moving(world, other)) {
    const point = world.universe.locations[leg.destination]!
    const angle = Math.atan2(point.y - other.position.y, point.x - other.position.x)
    const index = (Math.round(angle * 4 / Math.PI) + 8) % 8
    bearing = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'][index]!
  }
  return {
    sector,
    bearing,
    ships: Math.max(5, Math.round(other.ships / 5) * 5),
    firing: other.engaged,
  }
}
