/** Physical station records. A berth entry counts passages, never the identity or intent of a ship. */
import { locationAt, type Formation, type World } from './world.js'

export type Preparation = 'normal' | 'light' | 'drain' | 'circuit'
export interface Station {
  fuel: number
  events: {
    hour: number
    passages: number
    tankers: number
  }[]
}

const capacity = 72
const tankerCapacity = 12
const coverageHours = 12

/** Start a port log on first use. One unit of fuel supplies one ship for 48 hours. */
function stationAt(world: World, port: string) {
  const stations = world.stations ??= {}
  return stations[port] ??= {
    fuel: capacity,
    events: [],
  }
}

/** Load actual stores before departure. Giving a smaller fuel signature shortens endurance. */
export function mobilize(world: World, formation: Formation, preparation: Preparation) {
  const port = locationAt(world.universe, formation.position)!
  const station = stationAt(world, port)
  const requested = formation.ships * formation.supply / 48
  const drawn = Math.min(station.fuel, preparation === 'light' ? requested / 2 : requested)
  formation.supply = 48 * drawn / formation.ships
  station.fuel -= drawn
  station.events.push({
    hour: world.hour,
    passages: formation.ships,
    tankers: Math.ceil(drawn / tankerCapacity),
  })
  if (preparation === 'drain' || preparation === 'circuit') demonstration(world, formation, preparation)
}

/** A demonstration requires a local formation, uses real supplies and never adds fighting ships. */
export function demonstration(world: World, formation: Formation, action: 'drain' | 'circuit') {
  const port = locationAt(world.universe, formation.position)
  if (!port || formation.engaged || formation.supply < 4) return
  const station = stationAt(world, port)
  if (action === 'drain') {
    station.fuel = Math.max(0, station.fuel - formation.ships)
  } else {
    station.events.push({
      hour: world.hour,
      passages: formation.ships,
      tankers: 0,
    })
  }
  formation.supply -= 4
}

/** Record an arrival once, including an intermediate port crossed during a movement step. */
export function recordPassage(world: World, formation: Formation, port: string) {
  const station = stationAt(world, port)
  station.events = station.events.filter(event => event.hour >= world.hour - coverageHours)
  station.events.push({
    hour: world.hour,
    passages: formation.ships,
    tankers: 0,
  })
}

/** Return a bounded local observation. An empty register covers only the stated interval. */
export function registerAt(world: World, port: string) {
  const station = world.stations?.[port]
  const since = Math.max(-6, world.hour - coverageHours)
  const events = station?.events.filter(event => event.hour >= since) ?? []
  return {
    port,
    since,
    observed: world.hour,
    passages: events.reduce((count, event) => count + event.passages, 0),
    tankers: events.reduce((count, event) => count + event.tankers, 0),
    fuelPercent: Math.round(100 * (station?.fuel ?? capacity) / capacity),
  }
}
