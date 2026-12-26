/** Local, deterministic decisions for automated headquarters and their individual advisors. */
import {
  createActor, latestReports, outstandingOrders,
  type Advisor, type HeadquartersState, type Leaf, type Message, type Order,
} from './common.js'

/** Concentrate available formations and hold the reserve until contact or the fallback hour. */
export function planOrders(headquarters: HeadquartersState, roster: Leaf[], hour: number, objective: string) {
  const latest = latestReports(headquarters.history)
  const pending = outstandingOrders(headquarters)
  const contact = Object.values(latest).some(report => report.contact && hour - report.observed <= 8)
  const orders: Order[] = []
  for (const leaf of roster) {
    const report = latest[leaf.callsign]
    if (!report || pending.some(order => order.corps === leaf.callsign)) continue
    if (report.status === 'retiring' || report.status === 'refitting') continue
    if (report.intent === 'secure' && report.target === objective) continue
    if (leaf.reserve && !contact && hour < 18) continue
    if (hour < leaf.availableAfterHours) continue
    if (report.intent === 'return' && report.supply < 30) continue
    orders.push({
      corps: leaf.callsign,
      intent: 'secure',
      target: objective,
      forced: contact && leaf.reserve,
      direct: false,
    })
  }
  return orders.slice(0, headquarters.definition.couriers - pending.length)
}

/** Each advisor draws a different inference from the same reviewed reports. */
function assess(advisor: Advisor, headquarters: HeadquartersState, roster: Leaf[], hour: number, objective: string) {
  const latest = latestReports(headquarters.history)
  const reports = Object.values(latest)
  const contact = reports.filter(report => report.contact).sort((left, right) => right.observed - left.observed)[0]
  switch (advisor.specialty) {
    case 'intelligence':
      if (!contact) return 'No contact in latest reports. Scouts see farther and avoid battle.'
      return `${contact.corps} saw ${contact.contact} ${hour - contact.observed}h before this assessment. Sightings may overlap.`
    case 'operations': {
      const reserve = roster.find(leaf => leaf.reserve)
      if (!reserve || latest[reserve.callsign]?.target !== headquarters.definition.location) return ''
      if (outstandingOrders(headquarters).some(order => order.corps === reserve.callsign)) return ''
      if (contact) return `Send ${reserve.callsign} to ${objective} or risk arriving after the line breaks.`
      return `Keep ${reserve.callsign} fresh until the forward corps identify the main body.`
    }
    case 'supply': {
      const low = reports.find(report => report.supply < 16 && report.intent !== 'return')
      if (low) return `${low.corps} is low. Expect a withdrawal toward ${headquarters.definition.location}.`
      return contact ? 'A forced march buys time at the cost of cohesion and stores.' : ''
    }
  }
}

/** Respond to new correspondence with a local message for the general. */
export function advisorActor(
  advisor: Advisor,
  headquarters: HeadquartersState,
  roster: Leaf[],
  hour: number,
  objective: string,
  reply: (message: Message) => void,
) {
  return createActor([], messages => {
    if (!messages.some(message => message.type === 'report')) return
    reply({
      type: 'advice',
      author: advisor.specialty,
      text: assess(advisor, headquarters, roster, hour, objective),
    })
  })
}
