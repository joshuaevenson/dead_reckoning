/** Draw the fixed chart with friendly labels from the latest reviewed fixes only. */
import { fleetStrength, recordLine } from './intelligence.js'
import type { Fix } from '../actors/records.js'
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
  if (!fix.engaged && fix.departAfter && fix.departAfter > fix.observed) {
    return 'Mustering at ' + position + ' until H+' + fix.departAfter
  }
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

/** Compare a corps with an earlier scout count, without treating every ship seen as a combatant. */
export function localStrength(view: Briefing, fix: Fix) {
  if (!fix.engaged) return
  const sector = nearestSector(view.universe, fix.position)
  const count = view.estimates.find(item => item.observed <= fix.observed &&
    item.sectors.length === 1 && item.sectors[0] === sector)
  if (count) return count.observer + ' saw ~' + count.ships + ' enemy ships near ' + sector +
    ' at H+' + count.observed + ' · may include scouts'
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
  const rows = [fleetStrength(view)]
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
  const active = Object.entries(view.latest)
    .filter(([, fix]) => fix.enemyFormations && (!scoutsOnly || fix.precise))
    .sort(([, a], [, b]) => b.observed - a.observed)
    .map(([name, fix]) => name + ' H+' + fix.observed + ' · ' + sighting(fix))
  for (const estimate of view.estimates) {
    if (view.latest[estimate.observer]?.observed !== estimate.observed) {
      active.push(estimate.observer + ' · ' + previousSighting(estimate))
    }
  }
  return active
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

/** Pin both roads to the desk, shortening port names only on very narrow screens. */
export function renderDiagram(view: Briefing, width: number, compact = false) {
  const { locations, corridors } = view.universe
  const flags = Object.keys(view.ports).length ? '   + Ours   − Enemy' : ''
  const labels: Record<string, string> = {}
  const sectors = new Map<string, string[]>()
  for (const [name, fix] of Object.entries(view.latest)) {
    const sector = fix.location ?? nearestSector(view.universe, fix.position)
    const officers = sectors.get(sector) ?? []
    officers.push(name)
    sectors.set(sector, officers)
  }
  for (const detail of ['names', 'ships', 'ports', 'short', 'initials']) {
    for (const name of Object.keys(locations)) {
      const notice = view.ports[name]
      const flag = notice ? (notice.ours ? '+' : '−') : ''
      const officers = sectors.get(name) ?? []
      const ships = officers.reduce((sum, key) => sum + view.latest[key]!.ships, 0)
      const present = detail === 'names' ? officers.join(', ') : detail === 'ships' && ships ? String(ships) : ''
      const port = detail === 'initials' ? name.slice(0, 1) : detail === 'short' ? name.slice(0, 3) : name
      labels[name] = (name === view.depot ? '◆ ' : '') + port + flag + (present ? ' (' + present + ')' : '')
    }
    const rows = routeDiagram(view.universe, labels, detail !== 'names' && (detail !== 'ships' || width < 66))
    if (rows && rows.every(row => row.length <= width)) {
      const legend = '◆ Depot' + (detail === 'ships' ? '   (Our ships by sector)' : detail === 'names' ? '   Last reported sector' : '') + flags
      if (!compact || detail === 'ships' || detail === 'names' || flags) rows.push(legend)
      return rows.join('\n')
    }
  }
  return corridors.map(([a, b]) => labels[a] + ' ↔ ' + labels[b]).join('\n')
}

/** Combine the diagram with the fixes known at the time of this chart. */
export function renderMap(view: Briefing) {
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
  return [times.join('\n'), positions].join('\n\n')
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
