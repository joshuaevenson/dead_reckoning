/** Headquarters estimates use only public routes and the positions on its chart. */
import { deliveryHour } from '../engine/communication.js'
import { estimateHours, planRoute } from '../engine/movement.js'
import type { Point, Universe } from '../engine/world.js'

/** An officer reads at the first half-hour watch strictly after delivery. */
export function courier(hour: number, from: Point, to: Point) {
  const delivered = deliveryHour(hour, from, to)
  const reviewed = Math.floor(delivered * 2) / 2 + 0.5
  return {
    delivered,
    reviewed,
  }
}

/** Compare sending news straight to the front with sending a formation from headquarters. */
export function relief(universe: Universe, depot: string, hour: number, target: string) {
  const start = universe.locations[depot]!
  const legs = planRoute(universe, start, target, false)
  const { reviewed } = courier(hour, start, start)
  return {
    from: depot,
    target,
    letterArrives: deliveryHour(hour, start, universe.locations[target]!),
    marchBegins: reviewed,
    ordinaryArrival: reviewed + estimateHours(universe, start, legs, false),
    forcedArrival: reviewed + estimateHours(universe, start, legs, true),
  }
}
