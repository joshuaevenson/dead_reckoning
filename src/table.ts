import {
  corps, courierCount, deadline, officers, requiredHold, type Briefing, type Report,
} from './model.js'
import { advice } from './staff.js'
import { chart, describe, portAt, route, travelHours } from './theater.js'

const rule = '─'.repeat(76)
const time = (h: number) => `H+${String(Math.floor(h)).padStart(2, '0')}:${String(h % 1 * 60).padStart(2, '0')}`
const where = (r: Report) => portAt(r.position) ?? describe(r.position)
const destination = (r: Report) => portAt(r.position) === r.target ? '' : ' → ' + r.target

export function plot(view: Briefing): string {
  const at = (port: string) => corps.filter(id => {
    const r = view.latest[id]
    return r && portAt(r.position) === port
  }).join(' ')
  const line = (left: string, right: string) => ' '.repeat(17) + left.padEnd(32) + right
  return [
    'THEATER    Fast corridors shown · direct travel possible across open space',
    line(at('Iris'), at('Pallas')),
    line('◇ Iris', '◇ Pallas'),
    '           ╱             ╲                 ╱              ╲',
    '  ◆ Vesta                       ◎ Ceres                       ◆ Titan',
    '  ' + at('Vesta').padEnd(30) + at('Ceres').padEnd(30) + at('Titan'),
    '           ╲             ╱                 ╲              ╱',
    line('◇ Juno', '◇ Rhea'),
    line(at('Juno'), at('Rhea')),
    '  Our depot                     Objective                     Enemy depot',
    '  Labels show last reported ports. See the roster for columns in transit.',
  ].join('\n')
}

function dispatch(r: Report) {
  return [
    `${time(r.observed)} → ${time(r.received)} → ${time(r.reviewed ?? r.received)}  ${r.corps} / ${officers.blue[r.corps]} · ${where(r)}`,
    `  ${r.status}${destination(r)} · cohesion ${r.cohesion}% · stores ${r.supply}h`,
    r.contact && `  Sighted ${r.contact}.`,
    r.message && '  ' + r.message,
  ].filter(Boolean).join('\n')
}

export function history(view: Briefing, count: number) {
  return ['DISPATCHES    Observed → delivered → reviewed', ...view.history.slice(-count).map(dispatch)].join('\n')
}

export function review(view: Briefing, since: number) {
  if (since === view.hour) return ''
  const reports = view.history.filter(r => (r.reviewed ?? r.received) > since)
  const events = reports.filter(r => r.message || r.contact || r.status === 'engaged')
  const highlights = new Map(events.map(r => [r.corps, r]))
  const lines = [`Last ${view.hour - since}h · ${reports.length} dispatch${reports.length === 1 ? '' : 'es'} reviewed`]
  for (const r of [...highlights.values()].sort((a, b) => a.received - b.received)) {
    lines.push(`  ${time(r.observed)}  ${r.corps} · ${where(r)} · ${r.message || r.contact || r.status}`)
  }
  return lines.join('\n')
}

export function table(view: Briefing, paused: boolean, showMap = false) {
  const lines = [
    rule,
    `DEAD RECKONING     The Ceres crossing      ${time(view.hour)} / ${deadline}h     ${view.result ? 'CLOSED' : paused ? 'PAUSED' : 'REAL TIME'}`,
    rule,
    `Hold Ceres uncontested for ${requiredHold} consecutive hours. Flagship at Vesta.`,
  ]
  if (view.result) {
    lines.push(view.result === 'draw' ? 'Draw. Neither fleet held the junction long enough.'
      : view.result === 'blue' ? 'Victory. Your fleet secured the crossing.' : 'Defeat. Titan secured the crossing.',
      'Inspect the dispatches or type "new campaign" to start over.')
  }
  if (showMap) lines.push('', plot(view))
  const local = Object.values(view.latest).filter(r => r.heldHours !== null)
    .sort((a, b) => b.observed - a.observed)[0]
  if (local && !view.result) lines.push(`Ceres · ${local.heldHours}h held as of ${time(local.observed)} per ${local.corps} Corps.`)
  lines.push('', 'LAST REPORTS        Age     Coh.  Stores   Position and intent')
  for (const id of corps) {
    const r = view.latest[id]
    if (!r) continue
    lines.push(
      id.padEnd(5) + officers.blue[id].padEnd(15) + (view.hour - r.observed + 'h').padEnd(8)
      + (r.cohesion + '%').padEnd(6) + (r.supply + 'h').padEnd(9) + where(r) + destination(r),
      '     ' + [r.status, r.intent, r.contact && 'Sighted ' + r.contact, view.notes[id]].filter(Boolean).join(' · '),
    )
  }
  lines.push('', `PACKETS    ${courierCount - view.pending.length}/${courierCount} available`)
  for (const o of view.pending) {
    lines.push(`  #${o.id}  ${time(o.sent)}  ${o.corps} · ${o.intent} ${o.target}${o.forced ? ' forced' : ''}${o.direct ? ' direct' : ''} · awaiting reply`)
  }
  if (!view.result) lines.push('', ...advice(view))
  lines.push('', 'map · log · order II secure Ceres · wait 4 · help · quit')
  return lines.join('\n')
}

export function estimate(r: Report, target: keyof typeof chart, direct: boolean, forced: boolean) {
  const legs = route(r.position, target, direct)
  const path = [where(r), ...legs.map(l => l.to)].join(' → ')
  return `${path} · ~${travelHours(r.position, legs, forced)}h from last fix, excluding dispatch and combat.`
}

export const help = `COMMAND TABLE
  brief / map / log [count]       Review reports, corridors or dispatches
  order II secure Ceres           March and hold. Engaged forces fight in place.
  order III scout Pallas          Observe at longer range and evade close contact
  order I return                  Disengage and head home to Vesta
  route R Ceres [direct] [forced] Estimate march time from last reported position
  note I Held under fire          Replace a notebook entry (omit text to clear)
  wait 4                          Advance hours now, in steps of 0.25h
  pause / resume                  Stop or restart real-time progress
  new campaign                    Replace this campaign and its notes
  quit                            Save and leave. An unpaused campaign continues.

Corps I, II, III and reserve R. Add "direct" or "forced" to any order.
Direct skips intermediate ports. Forced is 50% faster and consumes double
march stores plus 2 cohesion per hour. Engaged corps burn 1.5 stores/hour.
At 10 stores or broken cohesion, officers retire and refit on their own.
Only secure orders can hold Ceres. Wait for a reply before retasking a corps.`
