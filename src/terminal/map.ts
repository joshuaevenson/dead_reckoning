/** Draw the fixed chart with friendly labels from the latest reviewed fixes only. */
import type { Fix } from '../actors/common.js'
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

/** Describe the observed course and estimate travel only when movement is possible. */
function disposition(universe: Universe, fix: Fix, detailed = false) {
  const { destination, direct, forced, type } = fix.course
  const position = detailed ? describePosition(universe, fix.position)
    : fix.location ?? 'near ' + nearestSector(universe, fix.position)
  const duty = fix.engaged ? 'Fighting' : type === 'reconnoiter' ? 'Scouting'
    : type === 'withdraw' ? 'Withdrawing' : fix.moving ? 'Advancing' : 'Deployed'
  let result = duty + (fix.location ? ' at ' : ' ') + position
  if (fix.moving && !fix.engaged) result += ' → ' + destination
  if (detailed && fix.moving && !fix.engaged) {
    const legs = planRoute(universe, fix.position, destination, direct)
    result += ' · est. H+' + (fix.observed + estimateHours(universe, fix.position, legs, forced))
  }
  return result
}

/** A sighting describes one observer's sensor range, never an enemy fleet total. */
function sighting(fix: Fix) {
  const count = fix.enemyFormations
  if (!count) return 'No contacts detected'
  const number = !fix.precise && count === 2 ? '2+' : String(count)
  const contacts = number + (count === 1 ? ' formation' : ' formations')
  const ships = fix.estimatedEnemyShips ? ' (~' + fix.estimatedEnemyShips + ' ships)' : ''
  const fleet = fix.factions.join(', ') || 'Unidentified'
  return fleet + ' · ' + contacts + ships + ' near ' + fix.sectors.join(', ')
}

/** Keep the signed report and its dated return together, even after a newer fix arrives. */
export function fieldReport(universe: Universe, name: string, fix: Fix) {
  const lines = [
    name + ' · H+' + fix.observed + ' · ' + disposition(universe, fix, true),
    fix.ships + ' ships · cohesion ' + Math.round(fix.cohesion) + '% · supply ' + fix.supply + '/48',
    name + (fix.engaged ? ' engaged' : ' not engaged') + ' · ' + sighting(fix),
  ]
  if (fix.fightingNearby.length) lines.push('Friendly forces seen fighting · ' + fix.fightingNearby.join(', '))
  return lines.join('\n')
}

/** Compare each friendly command from the latest opened reports, keeping dates visible. */
export function strengthTable(view: Briefing, width: number) {
  const entries = Object.entries(view.latest)
  const total = entries.reduce((sum, [, fix]) => sum + fix.ships, 0)
  const standard = view.standardComplements ? ' · standard sizes' : ''
  const rows = [view.fleet + ' · ' + total + ' ships' + standard]
  const column = Math.max(8, ...Object.keys(view.latest).map(name => name.length))
  const wide = width >= column + 57
  if (wide) rows.push('Officer'.padEnd(column) + '  Ships  Cohesion  Supply  Report   Position')
  for (const [name, fix] of entries) {
    const cohesion = Math.round(fix.cohesion) + '%'
    const date = 'H+' + fix.observed
    if (wide) {
      rows.push(name.padEnd(column) + String(fix.ships).padStart(7) + cohesion.padStart(10) +
        String(fix.supply).padStart(8) + '  ' + date.padEnd(9) + disposition(view.universe, fix))
    } else {
      rows.push(name + ' · ' + fix.ships + ' ships · cohesion ' + cohesion + ' · supply ' + fix.supply + ' · ' + date)
    }
  }
  return rows.join('\n')
}

/** Keep overlapping estimates separate and attribute each sighting to its observer. */
export function sightings(view: Briefing, scoutsOnly = false) {
  return Object.entries(view.latest).filter(([, fix]) => fix.enemyFormations && (!scoutsOnly || fix.precise))
    .sort(([, a], [, b]) => b.observed - a.observed)
    .map(([name, fix]) => name + ' H+' + fix.observed + ' · ' + sighting(fix))
}

/** Center a port along a continuous stretch of corridor. */
function onRoute(label: string, width: number) {
  const left = Math.floor((width - label.length) / 2)
  return '─'.repeat(left) + label + '─'.repeat(width - label.length - left)
}

/** Draw alternating junctions and pairs of parallel routes from the chart coordinates. */
function routeDiagram(universe: Universe, labels: Record<string, string>, compact: boolean) {
  const { locations, corridors } = universe
  const columns = new Map<number, string[]>()
  const names = Object.keys(locations).sort((a, b) => locations[a]!.x - locations[b]!.x || locations[a]!.y - locations[b]!.y)
  for (const name of names) {
    const x = locations[name]!.x
    columns.set(x, [...(columns.get(x) ?? []), name])
  }
  const lanes = [...columns.values()]
  if (lanes.length % 2 === 0 || corridors.length !== (lanes.length - 1) * 2) return
  const rows = ['', '', '']
  for (const [i, lane] of lanes.entries()) {
    if (lane.length !== 1 + i % 2) return
    const first = labels[lane[0]!]!
    if (lane.length === 1) {
      const text = compact ? first : (i ? '─ ' : '') + first + (i < lanes.length - 1 ? ' ─' : '')
      rows[0] += ' '.repeat(text.length)
      rows[1] += text
      rows[2] += ' '.repeat(text.length)
      continue
    }
    // Do not draw a connection merely because two ports are adjacent on the page.
    for (const port of lane) {
      for (const junction of [lanes[i - 1]![0]!, lanes[i + 1]![0]!]) {
        if (!corridors.some(pair => pair.includes(port) && pair.includes(junction))) return
      }
    }
    const second = labels[lane[1]!]!
    const width = Math.max(first.length, second.length) + (compact ? 2 : 4)
    rows[0] += '╭' + onRoute(' ' + first + ' ', width) + '╮'
    rows[1] += '┤' + ' '.repeat(width) + '├'
    rows[2] += '╰' + onRoute(' ' + second + ' ', width) + '╯'
  }
  return rows.map(row => row.trimEnd())
}

/** Keep the map intact as the terminal narrows. The roster below retains every name. */
export function renderDiagram(view: Briefing, width: number) {
  const { locations, corridors } = view.universe
  const flags = Object.keys(view.ports).length ? ['+ Ours   − Enemy'] : []
  const labels: Record<string, string> = {}
  for (const detail of ['names', 'counts', 'ports']) {
    for (const name of Object.keys(locations)) {
      const notice = view.ports[name]
      const flag = notice ? (notice.ours ? ' +' : ' −') : ''
      const officers = Object.keys(view.latest).filter(key => view.latest[key]!.location === name)
      const present = detail === 'names' ? officers.join(', ') : officers.length
      const suffix = present && detail !== 'ports' ? ' (' + present + ')' : ''
      labels[name] = (name === view.depot ? '◆ ' : '') + name + flag + suffix
    }
    const rows = routeDiagram(view.universe, labels, detail === 'ports')
    if (rows && rows.every(row => row.length <= width)) {
      const legend = detail === 'counts' ? '◆ Depot   ─ Corridor   (2) Two formations' : '◆ Depot   ─ Corridor'
      return [...rows, legend, ...flags].join('\n')
    }
  }
  return ['Corridors · ◆ Depot', ...corridors.map(([a, b]) => labels[a] + ' ↔ ' + labels[b]), ...flags].join('\n')
}

/** Combine the diagram with the fixes known at the time of this chart. */
export function renderMap(view: Briefing, width: number) {
  const positions = Object.keys(view.latest).length
    ? Object.entries(view.latest).map(([name, fix]) => fieldReport(view.universe, name, fix)).join('\n\n')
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
