/** Draw the fixed chart with friendly labels from the latest reviewed fixes only. */
import type { Briefing } from '../actors/human.js'
import { estimateHours, planRoute } from '../engine/movement.js'
import { locationAt, nearestSector, type Point, type Universe } from '../engine/world.js'
import { estimateOrder } from '../actors/human.js'

/** Keep fractional travel estimates legible on the chart. */
function duration(hours: number) {
  return hours + 'h'
}

/** Describe a known fix relative to the closest charted port. */
export function describePosition(universe: Universe, position: Point) {
  const name = locationAt(universe, position)
  if (name) return name
  return `near ${nearestSector(universe, position)} (${position.x.toFixed(1)}, ${position.y.toFixed(1)})`
}

/** Put reported positions and estimated arrivals beside the chart they belong to. */
export function renderPositions(universe: Universe, fixes: Briefing['latest']) {
  return Object.entries(fixes).map(([name, fix]) => {
    const { destination, direct, forced, type } = fix.course
    const legs = planRoute(universe, fix.position, destination, direct)
    const eta = fix.observed + estimateHours(universe, fix.position, legs, forced)
    const position = describePosition(universe, fix.position)
    const course = fix.moving ? ' → ' + destination + (fix.engaged ? '' : ' est. H+' + eta) : ''
    const duty = type === 'reconnoiter' ? 'Scout' : type === 'withdraw' ? 'Returning' : 'Line'
    const enemy = fix.strength === 0 ? '' : ' · Enemy ' + fix.strength + (!fix.precise && fix.strength === 2 ? '+' : '') +
      ' near ' + fix.sectors.join(', ') + (fix.factions.length ? ' (' + fix.factions.join(', ') + ')' : '')
    return 'H+' + fix.observed + '  ' + duty + ' ' + name + ' · ' + position + course +
      ' · cohesion ' + Math.round(fix.cohesion) + '% · supply ' + fix.supply + '/48' +
      (fix.engaged ? ' · fighting' : '') + enemy
  }).join('\n')
}

/** Scale the chart to the desk. Use a list of corridors on very narrow screens. */
export function renderDiagram(view: Briefing, width: number) {
  const { locations, corridors } = view.universe
  const grid = Array.from({ length: 10 }, () => Array<string>(width).fill(' '))
  const right = Math.max(...Object.values(locations).map(position => position.x))

  /** Write a label without changing the width of the map. */
  function label(position: Point, text: string, offset = 0) {
    const row = grid[Math.round(position.y - 2) + offset]
    if (!row) return
    const center = 6 + Math.round(position.x * (width - 12) / right)
    const column = Math.max(0, Math.min(width - text.length, center - Math.floor(text.length / 2)))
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
    const notice = view.ports[name]
    const flag = notice ? (notice.ours ? ' +' : ' −') : ''
    const port = symbol + ' ' + name + flag
    const present = Object.entries(view.latest).filter(([, report]) => locationAt(view.universe, report.position) === name)
    const names = present.map(([name]) => name).join(' ')
    const combined = port + ' (' + names + ')'
    if (names && combined.length <= width / 3 - 1) {
      label(position, combined)
    } else {
      label(position, port)
      if (names) label(position, names.length <= width / 3 - 1 ? names : present.length + ' officers', 1)
    }
  }
  const chart = width >= 44 ? [
    '◆ Depot   ╱ Corridor   (Field officers)',
    ...grid.map(row => row.join('').trimEnd()).filter(Boolean),
    ...(Object.keys(view.ports).length ? ['Port dispatches    + Ours    − Enemy    Unmarked ports have no dispatch.'] : []),
  ] : ['Fast corridors', ...corridors.map(pair => pair.join(' ↔ '))]
  return chart.join('\n')
}

/** Combine the diagram with the fixes known at the time of this chart. */
export function renderMap(view: Briefing, width: number) {
  const positions = Object.keys(view.latest).length
    ? 'Field officers · Reported positions\n\n' + renderPositions(view.universe, view.latest)
    : 'No positions reported yet.'
  return renderDiagram(view, width) + '\n\n' + positions
}

/** Estimate a march using the last reported position available to the player. */
export function renderRoute(view: Briefing, callsign: string, target: string, direct: boolean, forced: boolean) {
  const report = view.latest[callsign]
  if (!report) throw new Error('No position report yet.')
  const { start, legs, delay, march, arrival } = estimateOrder(view, callsign, target, direct, forced)
  const path = [describePosition(view.universe, start), ...legs.map(leg => leg.destination)]
  const lines = [
    'Estimated route · ' + path.join(' → '),
    `  Courier and review ${duration(delay)} + march ${duration(march)} = ${duration(arrival - view.hour)} from now.`,
    report.observed === view.hour ? '  Assumes a clear route.' : `  Based on a report ${duration(view.hour - report.observed)} old. Fighting can delay arrival.`,
  ]
  return lines.join('\n')
}
