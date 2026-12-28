/** Provide a local sensor fix without exposing the opposing fleet's actual state. */
import { distance, locationAt, nearestSector, type Formation, type World } from './world.js'

/** Limit strength and position estimates to the current sensor range. */
export function observeFormation(world: World, formation: Formation) {
  const scouting = formation.course.type === 'reconnoiter'
  const contacts = Object.values(world.formations).filter(other =>
    other.faction !== formation.faction && distance(other.position, formation.position) <= (scouting ? 5 : 2))
  const sectors = new Set(contacts.map(other => nearestSector(world.universe, other.position)))
  return {
    observed: world.hour,
    position: { ...formation.position },
    location: locationAt(world.universe, formation.position) ?? null,
    moving: formation.legs.length > 0,
    engaged: formation.engaged,
    cohesion: formation.cohesion,
    supply: formation.supply,
    sectors: [...sectors],
    factions: [...new Set(contacts.filter(other => scouting || distance(other.position, formation.position) <= 0.6).map(other => other.faction))],
    strength: scouting ? contacts.length : Math.min(contacts.length, 2),
    precise: scouting,
    closeContact: contacts.some(other => distance(other.position, formation.position) <= 1.2),
  }
}

export type Observation = ReturnType<typeof observeFormation>
