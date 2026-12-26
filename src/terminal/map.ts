/** Draw the fixed chart with friendly labels from the latest reviewed fixes only. */
import type { Briefing } from '../actors/human.js'
import { locationAt, nearestSector, type Point, type Universe } from '../engine/world.js'
import { estimateHours, planRoute } from '../engine/movement.js'

/** Describe a known fix relative to the closest charted port. */
export function describePosition(universe: Universe, position: Point) {
  const name = locationAt(universe, position)
  if (name) return name
  return `near ${nearestSector(universe, position)} (${position.x.toFixed(1)}, ${position.y.toFixed(1)})`
}

/** Project chart coordinates onto a character grid with a second row for callsigns. */
export function renderMap(view: Briefing) {
  const { locations, corridors } = view.universe
  const grid = Array.from({ length: 10 }, () => Array<string>(78).fill(' '))

  /** Write a label without changing the width of the map. */
  function label(position: Point, text: string, offset = 0) {
    const row = grid[Math.round(position.y - 2) + offset]
    if (!row) return
    const column = Math.max(0, 5 + Math.round(position.x * 4) - Math.floor(text.length / 2))
    row.splice(column, text.length, ...text)
  }

  for (const [from, to] of corridors) {
    const start = locations[from]!
    const end = locations[to]!
    const midpoint = {
      x: (start.x + end.x) / 2,
      y: (start.y + end.y) / 2,
    }
    label(midpoint, (end.y - start.y) * (end.x - start.x) > 0 ? '╲' : '╱')
  }
  for (const [name, position] of Object.entries(locations)) {
    let symbol = '◇'
    if (name === view.depot) symbol = '◆'
    if (name === view.objective.location) symbol = '◎'
    label(position, symbol + ' ' + name)
    const present = Object.values(view.latest).filter(report => locationAt(view.universe, report.position) === name)
    label(position, present.map(report => report.corps).join(' '), 1)
  }
  return [
    'THEATER    ◆ Home depot     ◎ Objective     ╱ Fast corridor',
    ...grid.map(row => row.join('').trimEnd()),
    'Labels show last reported ports. Other columns appear in the roster.',
  ].join('\n')
}

/** Estimate a march using the last reported position available to the player. */
export function renderRoute(view: Briefing, callsign: string, target: string, direct: boolean, forced: boolean) {
  const report = view.latest[callsign]
  if (!report) throw new Error('No position report yet.')
  const legs = planRoute(view.universe, report.position, target, direct)
  const hours = estimateHours(view.universe, report.position, legs, forced)
  const path = [describePosition(view.universe, report.position), ...legs.map(leg => leg.destination)]
  return `${path.join(' → ')} · ~${hours}h from last fix, excluding dispatch and combat.`
}
