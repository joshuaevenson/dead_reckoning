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
