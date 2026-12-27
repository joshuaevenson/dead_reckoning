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
      if (!contact) return 'No one reports enemy ships. A scout can see farther, but will fall back if pressed. Who will hold the port if we send one?'
      return `${contact.corps} Corps saw ${contact.contact}. Several officers may be seeing the same ships. I would hesitate to call this their main force.`
    case 'chiefOfStaff': {
      const committed = reports.filter(report => report.target === objective && report.intent === 'secure')
      const pending = outstandingOrders(headquarters)
      const free = roster.filter(leaf => {
        const report = latest[leaf.callsign]
        return report?.status === 'holding' && report.target !== objective &&
          !pending.some(order => order.corps === leaf.callsign)
      })
      const lead = committed[0]
      const support = free[0]
      if (support && !pending.length && committed.length === 1 && lead) {
        const commander = roster.find(leaf => leaf.callsign === lead.corps)!.name
        if (lead.supply <= 24 && lead.status === 'holding') {
          return `${commander} must withdraw with ten hours of supplies left. Fighting burns them faster. Send ${support.name} to secure ${objective} before ${commander} has to leave.`
        }
        return `I'd send ${support.name} to secure ${objective}. Together our corps share the strain of battle. Apart, the enemy can beat them one by one.`
      }
      if (!committed.length && !pending.length && support) return `No corps reports holding or moving to secure ${objective}. Send ${support.name} if we mean to retake it.`
      const reserve = free.find(leaf => leaf.reserve)
      if (!reserve) return 'Watch the supplies of the first corps to arrive. If every corps withdraws together, the enemy can occupy the port without firing a shot.'
      if (contact) return `I'd send ${reserve.name} to ${objective} now. The news is already old and the reserve still has to march.`
      return `Keep ${reserve.name} in reserve. A fresh corps can relieve a tired one without leaving ${objective} empty.`
    }
    case 'supply': {
      const low = reports.find(report => report.supply < 16 && report.intent !== 'return')
      if (low) return `${low.corps} Corps reports only ${low.supply} hours of supplies. At ten they turn for ${headquarters.definition.location}. Have relief in place before they leave.`
      return ''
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
  return createActor<Message>([], messages => {
    if (!messages.some(message => message.type === 'report')) return
    reply({
      type: 'advice',
      author: advisor.specialty,
      text: assess(advisor, headquarters, roster, hour, objective),
    })
  })
}
