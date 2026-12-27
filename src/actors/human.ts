/** The player's interface exposes only reviewed correspondence and the public chart. */
import type { Campaign } from '../simulation.js'
import { latestReports, type Order, type PortNotice, type Report } from './common.js'
import { tellAide } from './notebook.js'
import { sendOrder, subordinates } from './runtime.js'

/** Find the human post configured by the scenario. */
function player(campaign: Campaign) {
  const players = campaign.network.headquarters.filter(post => post.definition.type === 'human')
  if (players.length !== 1) throw new Error('A terminal scenario needs exactly one human headquarters.')
  return players[0]!
}

/** The chart replaces the opening fixes. Orders and the staff letter complete the opening mail. */
export const openingLetters = 3

/** Open the next letter or revisit an earlier one without marking any intervening mail read. */
export function openLetter(campaign: Campaign, index: number) {
  const post = player(campaign)
  const read = post.readCount ?? 0
  const count = openingLetters + post.history.filter(report => report.reviewed > 0).length + post.transfers.length
  if (!Number.isInteger(index) || index < 0 || index > read || index >= count) throw new Error('No such letter.')
  if (index < read) return
  post.readCount = index + 1
  tellAide(post, {
    type: 'opened',
    view: playerBriefing(campaign),
  })
}

/** Only opened correspondence can inform the desk, questions or notes. */
export function playerBriefing(campaign: Campaign, opening = false) {
  const headquarters = player(campaign)
  const roster = subordinates(campaign.network, headquarters).map(({ definition }) => ({
    callsign: definition.callsign,
    name: definition.name,
    reserve: definition.reserve,
  }))
  const readCount = headquarters.readCount ?? 0
  const first = headquarters.history.filter(report => report.reviewed === 0)
  const arrived = [...headquarters.history.slice(first.length), ...headquarters.transfers]
    .sort((a, b) => a.reviewed - b.reviewed)
  const opened = opening ? 0 : Math.max(0, readCount - openingLetters)
  const mail = arrived.slice(0, opened)
  const ports: Record<string, PortNotice> = {}
  for (const item of mail) {
    if (!('type' in item)) continue
    const previous = ports[item.port]
    if (!previous || previous.observed <= item.observed) ports[item.port] = item
  }
  const history = readCount < 2 ? [] : [...first, ...mail.filter((item): item is Report => 'corps' in item)]
  const latest = latestReports(history)
  const orders = opening ? [] : headquarters.orders
  const advice: Record<string, string> = readCount < openingLetters ? {} : [...history].reverse().find(report => report.staff)?.staff ?? {}
  const { definition } = headquarters
  return structuredClone({
    name: campaign.name,
    objective: campaign.objective,
    hour: opening ? 0 : campaign.world.hour,
    readCount,
    letterCount: openingLetters + arrived.length,
    universe: campaign.world.universe,
    mail,
    ports,
    faction: headquarters.definition.id,
    depot: headquarters.definition.location,
    couriers: headquarters.definition.couriers,
    roster,
    history,
    latest,
    mandate: definition.type === 'human' ? definition.mandate : undefined,
    orders,
    pending: orders.filter(order => order.id > (latest[order.corps]?.acknowledged ?? 0)),
    advice,
    notebook: headquarters.notebook,
    notes: opening ? {} : headquarters.notes,
  })
}

export type Briefing = ReturnType<typeof playerBriefing>

/** Give the aide a personal instruction without sending it to a model or courier. */
export function instructAide(campaign: Campaign, instruction: string) {
  const post = player(campaign)
  const remove = instruction.match(/^forget\s+#?(\d+)$/i)
  if (remove) {
    tellAide(post, {
      type: 'forget',
      id: Number(remove[1]),
    })
    return 'Removed note #' + remove[1] + '.'
  }
  const match = instruction.match(/^(?:please )?(?:remember|make a note|take a note|record(?: a note)?|remind me|note)(?: that| to)?[,:]?\s+(.+)/i)
  if (!match) return
  tellAide(post, {
    type: 'remember',
    text: match[1]!.trim(),
  })
  return 'Recorded in your notebook.'
}

/** Keep one requested reminder beside the automatically maintained notes. */
export function pinAnswer(campaign: Campaign, text: string) {
  tellAide(player(campaign), {
    type: 'pin',
    text,
  })
}

/** Refresh the aide's time estimates after a watch, using only opened correspondence. */
export function updateEstimates(campaign: Campaign) {
  for (const post of campaign.network.headquarters) {
    if (post.definition.type !== 'human' || !post.readCount) continue
    tellAide(post, {
      type: 'clock',
      view: playerBriefing(campaign),
    })
  }
}

/** Submit an order on behalf of the human post without revealing delivery time. */
export function sendPlayerOrder(campaign: Campaign, order: Order) {
  const post = player(campaign)
  const number = sendOrder(campaign.world, campaign.network, post, order)
  tellAide(post, {
    type: 'sent',
    view: playerBriefing(campaign),
  })
  return number
}

/** Keep personal notes about an officer with the human post. */
export function recordNote(campaign: Campaign, callsign: string, text: string) {
  tellAide(player(campaign), {
    type: 'officer',
    callsign,
    text,
  })
}
