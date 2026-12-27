/** Advance the shared clock, physical systems, port control and actor schedule. */
import { updateEstimates } from './actors/human.js'
import { followStandingOrders, reportTransfers, runActors, type Network } from './actors/runtime.js'
import { resolveCombat } from './engine/combat.js'
import { consumeMarchReserves, updateLogistics } from './engine/logistics.js'
import { updateFormationPosition } from './engine/movement.js'
import { occupyPorts } from './engine/territory.js'
import { stepHours, type World } from './engine/world.js'

export interface Campaign {
  name: string
  world: World
  network: Network
  objective: {
    location: string
  }
}

/** Use identical step ordering during live play, manual advances and offline catch-up. */
export function advanceSimulation(campaign: Campaign, hours: number) {
  if (hours < 0 || !Number.isInteger(hours / stepHours)) throw new Error('Use multiples of 0.25 hours.')
  if (!hours) return
  const { world } = campaign
  const formations = Object.values(world.formations)
  const endHour = world.hour + hours
  while (world.hour < endHour) {
    world.hour += stepHours
    for (const formation of formations) {
      consumeMarchReserves(formation)
      updateFormationPosition(world.universe, formation)
    }
    resolveCombat(formations)
    for (const formation of formations) updateLogistics(world, formation)
    followStandingOrders(world, campaign.network)
    reportTransfers(world, campaign.network, occupyPorts(world))
    runActors(world, campaign.network, campaign.objective.location)
  }
  updateEstimates(campaign)
}
