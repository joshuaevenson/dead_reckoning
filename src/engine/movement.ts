/** Travel through open space and along fast corridors, including mid-course changes. */
import { distance, locationAt, stepHours, type Command, type Formation, type Leg, type Point, type Universe } from './world.js'

/** A formation already on a corridor can follow it in either direction. */
function travelSpeed(universe: Universe, start: Point, destination: string) {
  for (const [left, right] of universe.corridors) {
    if (left !== destination && right !== destination) continue
    const first = universe.locations[left]!
    const second = universe.locations[right]!
    if (distance(first, start) + distance(start, second) < distance(first, second) + 0.001) return 1
  }
  return 0.58
}

/** Find the fastest path, or restrict the search to one uninterrupted leg. */
export function planRoute(universe: Universe, start: Point, destination: string, direct: boolean): Leg[] {
  const frontier = [{
    position: start,
    hours: 0,
    legs: [] as Leg[],
  }]
  const visited = new Set<string>()
  while (frontier.length) {
    frontier.sort((first, second) => second.hours - first.hours)
    const { position, hours, legs } = frontier.pop()!
    const current = locationAt(universe, position)
    if (current === destination) return legs
    if (current && visited.has(current)) continue
    if (current) visited.add(current)

    for (const [name, point] of Object.entries(universe.locations)) {
      if (visited.has(name) || (direct && name !== destination)) continue
      const speed = travelSpeed(universe, position, name)
      const leg = {
        destination: name,
        speed,
      }
      frontier.push({
        position: point,
        hours: hours + distance(position, point) / speed,
        legs: [...legs, leg],
      })
    }
  }
  throw new Error('Unknown destination ' + destination)
}

/** Install a validated course on just the formation supplied by the caller. */
export function setCourse(universe: Universe, formation: Formation, command: Command) {
  formation.legs = planRoute(universe, formation.position, command.destination, command.direct)
  formation.course = command
  if (command.type !== 'deploy') formation.engaged = false
}

/** Calculate a travel estimate from a known fix, excluding combat and dispatch delays. */
export function estimateHours(universe: Universe, start: Point, legs: Leg[], forced: boolean) {
  let hours = 0
  for (const leg of legs) {
    const end = universe.locations[leg.destination]!
    hours += distance(start, end) / leg.speed
    start = end
  }
  return Math.ceil(hours / (forced ? 1.5 : 1) / stepHours) * stepHours
}

/** Spend one step's travel time across as many legs as the formation can cover. */
export function updateFormationPosition(universe: Universe, formation: Formation) {
  if (formation.engaged) return
  travel(universe, formation, stepHours, formation.course.forced)
}

/** Follow a course for a given interval, consuming the supplied route as it goes. */
export function travel(universe: Universe, formation: Pick<Formation, 'position' | 'legs'>, hours: number, forced: boolean) {
  let remainingHours = hours
  while (remainingHours > 0 && formation.legs.length) {
    const leg = formation.legs[0]!
    const end = universe.locations[leg.destination]!
    const speed = leg.speed * (forced ? 1.5 : 1)
    const duration = distance(formation.position, end) / speed
    if (duration <= remainingHours) {
      formation.position = { ...end }
      formation.legs.shift()
      remainingHours -= duration
    } else {
      const fraction = remainingHours / duration
      formation.position.x += (end.x - formation.position.x) * fraction
      formation.position.y += (end.y - formation.position.y) * fraction
      return
    }
  }
}
