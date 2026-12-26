/** The player's interface exposes only reviewed correspondence and the public chart. */
import type { Campaign } from '../simulation.js'
import { latestReports, outstandingOrders, type Order } from './common.js'
import { sendOrder, subordinates } from './runtime.js'

/** Find the human post configured by the scenario. */
function player(campaign: Campaign) {
  const players = campaign.network.headquarters.filter(post => post.definition.type === 'human')
  if (players.length !== 1) throw new Error('A terminal scenario needs exactly one human headquarters.')
  return players[0]!
}

/** Produce a detached briefing that cannot reveal live positions or unread mail. */
export function playerBriefing(campaign: Campaign) {
  const headquarters = player(campaign)
  const roster = subordinates(campaign.network, headquarters).map(({ definition }) => ({
    callsign: definition.callsign,
    name: definition.name,
  }))
  return structuredClone({
    name: campaign.name,
    objective: campaign.objective,
    hour: campaign.world.hour,
    universe: campaign.world.universe,
    result: campaign.result,
    faction: headquarters.definition.id,
    depot: headquarters.definition.location,
    couriers: headquarters.definition.couriers,
    roster,
    history: headquarters.history,
    latest: latestReports(headquarters.history),
    pending: outstandingOrders(headquarters),
    advice: headquarters.advice,
    notes: headquarters.notes,
  })
}

export type Briefing = ReturnType<typeof playerBriefing>

/** Submit an order on behalf of the human post without revealing delivery time. */
export function sendPlayerOrder(campaign: Campaign, order: Order) {
  if (campaign.result) throw new Error('The campaign has ended.')
  return sendOrder(campaign.world, campaign.network, player(campaign), order)
}

/** Keep personal notes with the human post. */
export function recordNote(campaign: Campaign, callsign: string, text: string) {
  player(campaign).notes[callsign] = text
}
