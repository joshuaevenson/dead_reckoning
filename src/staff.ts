import { corps, depots, type Briefing, type Order } from './model.js'

// The opposing staff cannot inspect units, courier arrival times or the real map.
export function plan(view: Briefing): Order[] {
  const orders: Order[] = []
  const alarm = Object.values(view.latest).some(r => r.contact && view.hour - r.observed <= 8)
  for (const id of corps) {
    const report = view.latest[id]
    if (!report || view.pending.some(o => o.corps === id)) continue
    if (report.status === 'retiring' || report.status === 'refitting') continue
    if (report.intent === 'secure' && report.target === 'Ceres') continue
    if (id === 'R' && !alarm && view.hour < 18) continue
    if (id === 'III' && view.hour < 6) continue
    if (report.intent === 'return' && report.supply < 30) continue
    orders.push({ corps: id, intent: 'secure', target: 'Ceres', forced: alarm && id === 'R', direct: false })
  }
  return orders
}

export function advice(view: Briefing): string[] {
  const reports = Object.values(view.latest)
  const contact = reports.filter(r => r.contact).sort((a, b) => b.observed - a.observed)[0]
  const reserve = view.latest.R
  const low = reports.find(r => r.supply < 16 && r.intent !== 'return')
  const lines = [
    contact
      ? `Intelligence  ${contact.corps} saw ${contact.contact} ${view.hour - contact.observed}h ago. Reports may describe the same column.`
      : 'Intelligence  No contact in latest reports. Scouts see farther and avoid battle.',
  ]
  if (reserve?.target === depots[view.side] && !view.pending.some(o => o.corps === 'R')) {
    lines.push(contact
      ? 'Operations    Send R to Ceres now or risk arriving after the line breaks.'
      : 'Operations    Keep R fresh until the forward corps identify the main body.')
  }
  if (low) lines.push(`Supply        ${low.corps} is low. Expect an independent withdrawal toward ${depots[view.side]}.`)
  else if (contact) lines.push('Quartermaster A forced march buys time at the cost of cohesion and stores.')
  return lines
}
