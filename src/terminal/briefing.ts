/** Render the human headquarters briefing and dispatch history as plain terminal text. */
import type { Briefing } from '../actors/human.js'
import type { Report } from '../actors/common.js'
import { locationAt } from '../engine/world.js'
import { describePosition, renderMap } from './map.js'

/** Show elapsed campaign time to the minute. */
function formatHour(hours: number) {
  return `H+${String(Math.floor(hours)).padStart(2, '0')}:${String(hours % 1 * 60).padStart(2, '0')}`
}

/** Show a destination only if it differs from the last reported port. */
function destination(view: Briefing, report: Report) {
  return locationAt(view.universe, report.position) === report.target ? '' : ' → ' + report.target
}

/** Keep observation, transport and headquarters review times distinct. */
export function renderHistory(view: Briefing, count: number) {
  const lines = ['DISPATCHES    Observed → delivered → reviewed']
  for (const report of view.history.slice(-count)) {
    const officer = view.roster.find(post => post.callsign === report.corps)
    const times = [report.observed, report.received, report.reviewed].map(formatHour)
    lines.push(
      `${times.join(' → ')}  ${report.corps} / ${officer?.name} · ${describePosition(view.universe, report.position)}`,
      `  ${report.status}${destination(view, report)} · cohesion ${report.cohesion}% · stores ${report.supply}h`,
    )
    if (report.contact) lines.push('  Sighted ' + report.contact + '.')
    if (report.message) lines.push('  ' + report.message)
  }
  return lines.join('\n')
}

/** Highlight the latest important report from each formation since the last visit. */
export function renderReview(view: Briefing, since: number) {
  if (since === view.hour) return ''
  const reports = view.history.filter(report => report.reviewed > since)
  const events = reports.filter(report => report.message || report.contact || report.status === 'engaged')
  const highlights = new Map(events.map(report => [report.corps, report]))
  const lines = [`Last ${view.hour - since}h · ${reports.length} dispatch${reports.length === 1 ? '' : 'es'} reviewed`]
  for (const report of highlights.values()) {
    const position = describePosition(view.universe, report.position)
    lines.push(`  ${formatHour(report.observed)}  ${report.corps} · ${position} · ${report.message || report.contact || report.status}`)
  }
  return lines.join('\n')
}

/** Summarize the objective, last known dispositions, outstanding mail and staff advice. */
export function renderBriefing(view: Briefing, paused: boolean, showMap = false) {
  const rule = '─'.repeat(76)
  const { location, deadlineHours, holdHours } = view.objective
  let status = paused ? 'PAUSED' : 'REAL TIME'
  if (view.result) status = 'CLOSED'
  const lines = [
    rule,
    `DEAD RECKONING    ${view.name}    ${formatHour(view.hour)} / ${deadlineHours}h    ${status}`,
    rule,
    `Hold ${location} uncontested for ${holdHours} consecutive hours. Flagship at ${view.depot}.`,
  ]
  if (view.result) {
    if (view.result === 'draw') lines.push('Draw. No fleet held the objective long enough.')
    else if (view.result === view.faction) lines.push('Victory. Your fleet secured ' + location + '.')
    else lines.push('Defeat. The enemy secured ' + location + '.')
    lines.push('Inspect the dispatches or type "new campaign" to start over.')
  }
  if (showMap) lines.push('', renderMap(view))
  const local = Object.values(view.latest).filter(report => report.heldHours !== null)
    .sort((first, second) => second.observed - first.observed)[0]
  if (local && !view.result) lines.push(`${location} · ${local.heldHours}h held as of ${formatHour(local.observed)} per ${local.corps} Corps.`)
  lines.push('', 'LAST REPORTS        Age     Coh.  Stores   Position and intent')
  for (const { callsign, name } of view.roster) {
    const report = view.latest[callsign]
    if (!report) continue
    const details = [report.status, report.intent, report.contact && 'Sighted ' + report.contact, view.notes[callsign]]
    lines.push(
      callsign.padEnd(5) + name.padEnd(15) + (view.hour - report.observed + 'h').padEnd(8)
      + (report.cohesion + '%').padEnd(6) + (report.supply + 'h').padEnd(9)
      + describePosition(view.universe, report.position) + destination(view, report),
      '     ' + details.filter(Boolean).join(' · '),
    )
  }
  lines.push('', `PACKETS    ${view.couriers - view.pending.length}/${view.couriers} available`)
  for (const order of view.pending) {
    const flags = [order.forced && 'forced', order.direct && 'direct'].filter(Boolean).join(' ')
    lines.push(`  #${order.id}  ${formatHour(order.sent)}  ${order.corps} · ${order.intent} ${order.target} ${flags} · awaiting reply`)
  }
  if (!view.result) {
    lines.push('')
    for (const [author, text] of Object.entries(view.advice)) {
      if (text) lines.push((author[0]!.toUpperCase() + author.slice(1)).padEnd(15) + text)
    }
  }
  lines.push('', `map · log · order ${view.roster[0]?.callsign} secure ${location} · wait 4 · help · quit`)
  return lines.join('\n')
}
