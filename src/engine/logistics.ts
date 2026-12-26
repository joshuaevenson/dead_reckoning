/** Model stores, fatigue, recovery and resupply at a formation's home depot. */
import { locationAt, stepHours, type Formation, type Universe } from './world.js'

/** Charge the extra fuel and cohesion cost for time spent on an emergency burn. */
export function consumeMarchReserves(formation: Formation) {
  if (formation.engaged || !formation.legs.length || !formation.course.forced) return
  formation.supply = Math.max(0, formation.supply - stepHours)
  formation.cohesion = Math.max(0, formation.cohesion - stepHours * 2)
}

/** Replenish at home, consume stores in the field and recover while stationary. */
export function updateLogistics(universe: Universe, formation: Formation) {
  const atDepot = locationAt(universe, formation.position) === formation.depot
  if (!formation.engaged && !formation.legs.length) {
    formation.cohesion = Math.min(100, formation.cohesion + stepHours * (atDepot ? 8 : 1))
  }
  if (atDepot) {
    formation.supply = Math.min(48, formation.supply + stepHours * 6)
  } else {
    const consumption = formation.engaged ? 1.5 : 1
    formation.supply = Math.max(0, formation.supply - stepHours * consumption)
  }
}
