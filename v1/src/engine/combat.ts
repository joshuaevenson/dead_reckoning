/** Resolve simultaneous exchanges, losses and the point at which a formation breaks. */
import { setCourse } from './movement.js'
import { distance, stepHours, type Formation, type World } from './world.js'

export const engagementRadius = 0.6

/** A disorganized line puts fewer batteries into action even before it breaks. */
function firepower(formation: Formation) {
  return formation.ships * (0.5 + formation.cohesion / 200)
}

/** A broken formation must reach its depot and reorganize before obeying another course. */
export function enforceRetreat(world: World, formation: Formation) {
  if (formation.cohesion <= 0) formation.broken = true
  if (!formation.broken) return
  if (formation.cohesion >= 25 && !formation.legs.length &&
      formation.course.destination === formation.depot && world.control[formation.depot] === formation.faction) {
    formation.broken = false
    return
  }
  if (formation.course.type === 'withdraw' && formation.course.destination === formation.depot) return
  setCourse(world.universe, formation, {
    type: 'withdraw',
    destination: formation.depot,
    direct: false,
    forced: false,
  })
}

/** Compute the entire volley before applying damage. Count each visible wreck once per observer. */
export function resolveCombat(world: World) {
  const formations = Object.values(world.formations)
  for (const formation of formations) enforceRetreat(world, formation)
  const deployed = formations.filter(formation => formation.course.type === 'deploy')
  const exchanges = deployed.map(formation => {
    const nearby = deployed.filter(other => distance(other.position, formation.position) <= engagementRadius)
    const enemies = nearby.filter(other => other.faction !== formation.faction)
    const friendly = nearby.filter(other => other.faction === formation.faction)
    const opposition = enemies.reduce((sum, other) => sum + firepower(other), 0)
    const support = friendly.reduce((sum, other) => sum + firepower(other), 0)
    return {
      formation,
      enemies,
      pressure: opposition / support,
    }
  })
  const losses = new Map<Formation, number>()
  for (const { formation, enemies, pressure } of exchanges) {
    if (!enemies.length) {
      formation.engaged = false
      continue
    }
    if (!formation.engaged || !formation.battle) formation.battle = {
      since: world.hour,
      lost: 0,
      witnessed: 0,
      pressure: 'even',
    }
    formation.engaged = true
    const battle = formation.battle
    battle.pressure = pressure > 1.2 ? 'outgunned' : pressure < 0.8 ? 'superior fire' : 'even'
    const wear = stepHours * 5 * pressure
    formation.cohesion = Math.max(0, formation.cohesion - wear)
    // Accumulate damage between volleys. The surviving ships scatter when the line breaks.
    const damage = (formation.damage ?? 0) + wear * formation.ships / 500
    const lost = Math.min(formation.ships - 1, Math.floor(damage))
    formation.damage = damage - lost
    formation.ships -= lost
    battle.lost += lost
    losses.set(formation, lost)
    enforceRetreat(world, formation)
  }
  for (const { formation, enemies } of exchanges) {
    if (!formation.battle) continue
    for (const enemy of enemies) formation.battle.witnessed += losses.get(enemy) ?? 0
  }
}
