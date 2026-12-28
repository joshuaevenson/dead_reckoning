/** Provide a local sensor fix without exposing the opposing fleet's actual state. */
import { distance, locationAt, nearestSector, type Formation, type World } from './world.js'

/** Limit strength and position estimates to the current sensor range. */
export function observeFormation(world: World, formation: Formation) {
  const scouting = formation.course.type === 'reconnoiter'
  const nearby = Object.entries(world.formations).filter(([, other]) =>
    other !== formation && distance(other.position, formation.position) <= (scouting ? 5 : 2))
  const contacts = nearby.map(([, other]) => other).filter(other => other.faction !== formation.faction)
  const fightingNearby = nearby.filter(([, other]) => other.faction === formation.faction && other.engaged)
    .map(([name]) => name)
  const sightedShips = contacts.reduce((total, other) => total + other.ships, 0)
  const sectors = new Set(contacts.map(other => nearestSector(world.universe, other.position)))
  return {
    observed: world.hour,
    position: { ...formation.position },
    location: locationAt(world.universe, formation.position) ?? null,
    moving: formation.legs.length > 0,
    engaged: formation.engaged,
    fightingNearby,
    ships: formation.ships,
    cohesion: formation.cohesion,
    supply: formation.supply,
    sectors: [...sectors],
    factions: [...new Set(contacts.filter(other => scouting || distance(other.position, formation.position) <= 0.6).map(other => other.faction))],
    enemyFormations: scouting ? contacts.length : Math.min(contacts.length, 2),
    estimatedEnemyShips: scouting && contacts.length ? Math.max(5, Math.round(sightedShips / 5) * 5) : null,
    precise: scouting,
    closeContact: contacts.some(other => distance(other.position, formation.position) <= 1.2),
  }
}

export type Observation = ReturnType<typeof observeFormation>
