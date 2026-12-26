/** Resolve local engagements using simultaneous positions and numerical advantage. */
import { distance, stepHours, type Formation } from './world.js'

export const engagementRadius = 0.6

/** Resolve every contact before any formation can respond or withdraw. */
export function resolveCombat(formations: Formation[]) {
  const deployed = formations.filter(formation => formation.course.type === 'deploy')
  for (const formation of formations) {
    formation.engaged = false
    if (formation.course.type !== 'deploy') continue
    const nearby = deployed.filter(other => distance(other.position, formation.position) <= engagementRadius)
    const hostileCount = nearby.filter(other => other.faction !== formation.faction).length
    if (!hostileCount) continue
    const friendlyCount = nearby.length - hostileCount
    formation.engaged = true
    formation.cohesion = Math.max(0, formation.cohesion - stepHours * 5 * hostileCount / friendlyCount)
  }
}
