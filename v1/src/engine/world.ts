/** Physical state of the theater. All distances use chart units and time uses hours. */
import { z } from 'zod'

export const point = z.object({
  x: z.number(),
  y: z.number(),
})
export const geography = z.object({
  locations: z.record(z.string(), point),
  corridors: z.array(z.tuple([z.string(), z.string()])),
})

export const command = z.object({
  type: z.enum(['deploy', 'reconnoiter', 'withdraw']),
  destination: z.string(),
  forced: z.boolean(),
  direct: z.boolean(),
})

// A moving object only needs a position and a route. Battle and stores belong to formations.
const movement = z.object({
  position: point,
  legs: z.array(z.object({
    destination: z.string(),
    speed: z.number().positive(),
  })),
})

export const battle = z.object({
  since: z.number(),
  lost: z.int().nonnegative(),
  witnessed: z.int().nonnegative(),
  pressure: z.enum(['outgunned', 'even', 'superior fire']),
})

export const readiness = z.object({
  departAfter: z.number().nonnegative().optional(),
  ships: z.int().positive(),
  cohesion: z.number().min(0).max(100),
  supply: z.number().min(0).max(48),
  engaged: z.boolean(),
})

const formation = movement.extend({
  ...readiness.shape,
  faction: z.string(),
  depot: z.string(),
  course: command,
  broken: z.boolean().optional(),
  damage: z.number().optional(),
  battle: battle.optional(),
})

const station = z.object({
  fuel: z.number().nonnegative(),
  events: z.array(z.object({
    hour: z.number(),
    passages: z.int().nonnegative(),
    tankers: z.int().nonnegative(),
  })),
})

export const world = z.object({
  stations: z.record(z.string(), station).optional(),
  hour: z.number(),
  universe: geography,
  formations: z.record(z.string(), formation),
  control: z.record(z.string(), z.string()),
})

export type World = z.infer<typeof world>
export type Point = z.infer<typeof point>
export type Universe = z.infer<typeof geography>
export type Movement = z.infer<typeof movement>
export type Leg = Movement['legs'][number]
export type Command = z.infer<typeof command>
export type Formation = z.infer<typeof formation>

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
