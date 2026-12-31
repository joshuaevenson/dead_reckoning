/** Physical state of the theater. All distances use chart units and time uses hours. */
import type { Station } from './stations.js'

export interface Point {
  x: number
  y: number
}

export interface Universe {
  locations: Readonly<Record<string, Point>>
  corridors: readonly [string, string][]
}

export interface Leg {
  destination: string
  speed: number
}

interface Course {
  destination: string
  forced: boolean
  direct: boolean
}

export type Command =
  | (Course & { type: 'deploy' })
  | (Course & { type: 'reconnoiter' })
  | (Course & { type: 'withdraw' })

export interface Formation {
  faction: string
  ships: number
  broken?: boolean
  damage?: number
  battle?: {
    since: number
    lost: number
    witnessed: number
    pressure: 'outgunned' | 'even' | 'superior fire'
  }
  depot: string
  position: Point
  course: Command
  legs: Leg[]
  cohesion: number
  supply: number
  engaged: boolean
}

export interface World {
  stations?: Record<string, Station>
  hour: number
  universe: Universe
  formations: Record<string, Formation>
  control: Record<string, string>
}

export const stepHours = 0.25

/** Measure straight-line distance in open space. */
export function distance(start: Point, end: Point) {
  return Math.hypot(start.x - end.x, start.y - end.y)
}

/** Return the named location at a position, if any. */
export function locationAt(universe: Universe, position: Point) {
  return Object.keys(universe.locations).find(name => distance(position, universe.locations[name]!) < 0.001)
}

/** Resolve a position to the closest named sector for coarse sightings. */
export function nearestSector(universe: Universe, position: Point) {
  const locations = universe.locations
  return Object.keys(locations).reduce((closest, candidate) =>
    distance(position, locations[candidate]!) < distance(position, locations[closest]!) ? candidate : closest)
}
