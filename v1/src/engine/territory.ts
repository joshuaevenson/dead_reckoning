/** A port remains in the hands of its last occupier until another force takes it. */
import { engagementRadius } from './combat.js'
import { distance, locationAt, type World } from './world.js'

export interface Transfer {
  port: string
  previous: string | null
  owner: string
  hour: number
}

/** Only a force deployed at its destination can take a port. Fighting delays the handover. */
export function occupyPorts(world: World) {
  const changes: Transfer[] = []
  const formations = Object.values(world.formations)
  for (const formation of formations) {
    if (formation.course.type !== 'deploy' || formation.legs.length || formation.engaged) continue
    const port = locationAt(world.universe, formation.position)
    if (!port || port !== formation.course.destination || world.control[port] === formation.faction) continue
    const defended = formations.some(other => other.faction !== formation.faction &&
      other.course.type === 'deploy' && distance(other.position, formation.position) <= engagementRadius)
    if (defended) continue
    changes.push({
      port,
      previous: world.control[port] ?? null,
      owner: formation.faction,
      hour: world.hour,
    })
    world.control[port] = formation.faction
  }
  return changes
}
