/** Draw the fixed chart with friendly labels from the latest reviewed fixes only. */
import { recordLine } from './intelligence.js'
import type { Fix } from '../actors/common.js'
import type { Briefing } from '../actors/human.js'
import { estimateHours, planRoute } from '../engine/movement.js'
import { locationAt, nearestSector, type Point, type Universe } from '../engine/world.js'
import { estimateOrder } from '../actors/human.js'

/** Keep fractional travel estimates legible on the chart. */
export function duration(hours: number) {
  const minutes = Math.round(hours * 60)
  const parts = [minutes >= 60 ? Math.floor(minutes / 60) + 'h' : '', minutes % 60 ? minutes % 60 + 'm' : '']
  return parts.filter(Boolean).join(' ') || '0m'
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
  const duty = fix.broken ? (fix.moving ? 'Retreating' : 'Regrouping') : fix.engaged ? 'Fighting' : type === 'reconnoiter' ? 'Scouting'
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
  if (!count) return fix.observed === 0 ? 'Opening disposition · no sensor report' : 'No contacts detected'
  if (fix.unresolved) {
    const wake = fix.wake ? ' · ' + fix.wake + ' drive wake' : ''
    return 'Distant contacts near ' + fix.sectors.join(', ') + wake + ' · strength unknown'
  }
  const number = !fix.precise && count === 2 ? '2+' : String(count)
  const contacts = number + (count === 1 ? ' formation' : ' formations')
  const ships = fix.estimatedEnemyShips ? ' (~' + fix.estimatedEnemyShips + ' ships)' : ''
  const fleet = fix.factions.join(', ') || 'Unidentified'
  const range = fix.closeContact ? ' · close contact' : ''
  return fleet + ' · ' + contacts + ships + ' near ' + fix.sectors.join(', ') + range
}

/** Keep a fleeting close pass distinguishable from current sensor readings. */
function previousSighting(contact: NonNullable<Fix['earlierContact']>) {
  return 'Earlier H+' + contact.observed + ' · ~' + contact.ships + ' ships near ' + contact.sectors.join(', ')
}

/** Name the task recorded on this particular return, even when fighting has halted the march. */
function mission(fix: Fix) {
  const { type, destination, forced } = fix.course
  if (type === 'reconnoiter') return 'Scout ' + destination
  if (type === 'withdraw') return 'Withdraw to ' + destination
  if (fix.location === destination) return 'Hold ' + destination
  return (forced ? 'Force march to ' : 'Deploy at ') + destination
}

/** Keep the signed report and its dated return together, even after a newer fix arrives. */
export function fieldReport(universe: Universe, name: string, fix: Fix) {
  const unit = fix.unit ?? (fix.precise ? 'Scout patrol' : 'Field command')
  const lines = [
    name + ' · ' + unit + ' · Mission   ' + mission(fix),
    'H+' + fix.observed + ' · ' + disposition(universe, fix, true) + (fix.engaged ? '' : ' · not engaged'),
    fix.ships + ' ships · cohesion ' + Math.round(fix.cohesion) + '% · supply ' + fix.supply + '/48',
    sighting(fix),
  ]
  if (fix.earlierContact) lines.push(previousSighting(fix.earlierContact))
  if (fix.evidence) lines.push(recordLine(fix.evidence))
  if (fix.battle) {
    const { since, pressure, lost, witnessed } = fix.battle
    const state = fix.engaged ? 'Pinned · ' + pressure : 'Last battle · ' + pressure
    lines.push(state + ' · since H+' + since, lost + ' ships lost · ' + witnessed + ' enemy losses witnessed')
  }
  const tracks = new Map<string, number>()
  for (const track of fix.tracks ?? []) {
    const label = track.sector + ' · ~' + track.ships + ' ships · ' + track.bearing + (track.firing ? ' · firing' : '')
    tracks.set(label, (tracks.get(label) ?? 0) + 1)
  }
  for (const [label, count] of tracks) lines.push('  ' + (count > 1 ? count + ' × ' : '') + label)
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
  return Object.entries(view.latest).filter(([, fix]) => !scoutsOnly || fix.precise)
    .sort(([, a], [, b]) => b.observed - a.observed)
    .flatMap(([name, fix]) => {
      const lines = []
      if (fix.enemyFormations) lines.push(name + ' H+' + fix.observed + ' · ' + sighting(fix))
      if (fix.earlierContact) lines.push(name + ' · ' + previousSighting(fix.earlierContact))
      return lines
    })
}

/** Center a port along a continuous stretch of corridor. */
function onRoute(label: string, width: number) {
  const left = Math.floor((width - label.length) / 2)
  return '─'.repeat(left) + label + '─'.repeat(width - label.length - left)
}

/** Draw two parallel roads between junctions. Older charts rejoin after a single pair of ports. */
function routeDiagram(universe: Universe, labels: Record<string, string>, compact: boolean) {
  const { locations, corridors } = universe
  const columns = new Map<number, string[]>()
  const names = Object.keys(locations).sort((a, b) => locations[a]!.x - locations[b]!.x || locations[a]!.y - locations[b]!.y)
  for (const name of names) {
    const x = locations[name]!.x
    if (!columns.has(x)) columns.set(x, [])
    columns.get(x)!.push(name)
  }
  const lanes = [...columns.values()]
  const rows = ['', '', '']
  let edges = 0
  const gap = compact ? '─' : '───'
  for (let i = 0; i < lanes.length; i++) {
    const lane = lanes[i]!
    if (lane.length === 1) {
      if (i && lanes[i - 1]!.length === 1) return
      const text = (i && !compact ? '─ ' : '') + labels[lane[0]!]! + (i < lanes.length - 1 && !compact ? ' ─' : '')
      rows[0] += ' '.repeat(text.length)
      rows[1] += text
      rows[2] += ' '.repeat(text.length)
      continue
    }
    if (lane.length !== 2 || !i || i === lanes.length - 1) return
    const split = lanes[i - 1]!.length === 1
    const join = lanes[i + 1]!.length === 1
    // Check each drawn edge. An unfamiliar topology falls back to the corridor list.
    for (const [side, port] of lane.entries()) {
      const previous = lanes[i - 1]![split ? 0 : side]!
      const neighbours = join ? [previous, lanes[i + 1]![0]!] : [previous]
      for (const other of neighbours) {
        if (!corridors.some(pair => pair.includes(port) && pair.includes(other))) return
        edges++
      }
    }
    const pad = compact ? '' : ' '
    const north = pad + labels[lane[0]!]! + pad
    const south = pad + labels[lane[1]!]! + pad
    const width = Math.max(north.length, south.length)
    const line = split ? '─' : gap
    const end = join ? '─' : ''
    rows[0] += (split ? '╭' : '') + line + onRoute(north, width) + end + (join ? '╮' : '')
    rows[1] += (split ? '┤' : '') + ' '.repeat(line.length + width + end.length) + (join ? '├' : '')
    rows[2] += (split ? '╰' : '') + line + onRoute(south, width) + end + (join ? '╯' : '')
  }
  if (edges !== corridors.length) return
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
  const times = view.marches.map(march =>
    march.target + ' · courier H+' + march.letterArrives + ' · ships H+' + march.ordinaryArrival + ' · forced H+' + march.forcedArrival)
  if (times.length) times.unshift('Arrivals from ' + view.depot + ' if ordered now · clear routes')
  if (view.marches.length === 2) {
    const a = view.marches[0]!.target
    const b = view.marches[1]!.target
    const start = view.universe.locations[a]!
    const legs = planRoute(view.universe, start, b, false)
    times.push(a + ' ↔ ' + b + ' · ' + duration(estimateHours(view.universe, start, legs, false)) + ' by ship, plus orders')
  }
  times.push('Type route <officer> <port> to compare times.')
  return [renderDiagram(view, width), times.join('\n'), positions].join('\n\n')
}

/** Estimate a march using the last reported position available to the player. */
export function renderRoute(view: Briefing, callsign: string, target: string, direct: boolean, forced: boolean) {
  const report = view.latest[callsign]
  if (!report) throw new Error('No position report yet.')
  const { start, legs, delivered, reviewed, march, arrival } = estimateOrder(view, callsign, target, direct, forced)
  const path = [describePosition(view.universe, start), ...legs.map(leg => leg.destination)]
  const lines = [
    'Estimated route · ' + path.join(' → '),
    `  Courier to ${callsign}  ${duration(delivered - view.hour)} · delivered H+${delivered}`,
    `  Order reviewed H+${reviewed} · march ${duration(march)} · arrival H+${arrival}`,
    '  Couriers fly straight at 4× corridor speed. Ships must receive orders first.',
    ...(report.broken ? ['  Broken formation. No new march until recovery at depot.'] : []),
    report.observed === view.hour ? '  Assumes a clear route.' : `  Based on a report ${duration(view.hour - report.observed)} old. Fighting can delay arrival.`,
  ]
  return lines.join('\n')
}
