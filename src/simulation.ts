/** Advance the shared clock, physical systems, campaign objective and actor schedule. */
import { followStandingOrders, runActors, type Network } from './actors/runtime.js'
import { engagementRadius, resolveCombat } from './engine/combat.js'
import { consumeMarchReserves, updateLogistics } from './engine/logistics.js'
import { updateFormationPosition } from './engine/movement.js'
import { distance, locationAt, stepHours, type World } from './engine/world.js'

export interface Campaign {
  name: string
  world: World
  network: Network
  objective: {
    location: string
    holdHours: number
    deadlineHours: number
  }
  occupation: Record<string, number>
  result: string | null
}

/** Credit uninterrupted control only while the objective is uncontested. */
function evaluateCampaignObjectives(campaign: Campaign) {
  const { world, objective, occupation } = campaign
  const formations = Object.values(world.formations)
  const target = world.universe.locations[objective.location]!
  const contested = formations.some(formation =>
    formation.engaged && distance(formation.position, target) <= engagementRadius)
  const occupiers = new Set(formations.filter(formation =>
    formation.course.type === 'deploy' && locationAt(world.universe, formation.position) === objective.location)
    .map(formation => formation.faction))

  for (const faction of Object.keys(occupation)) {
    const controls = !contested && occupiers.size === 1 && occupiers.has(faction)
    const hours = controls ? occupation[faction]! + stepHours : 0
    occupation[faction] = hours
    if (hours >= objective.holdHours) campaign.result = faction
  }
  if (!campaign.result && world.hour >= objective.deadlineHours) campaign.result = 'draw'
}

/** Use identical step ordering during live play, manual advances and offline catch-up. */
export function advanceSimulation(campaign: Campaign, hours: number) {
  if (hours < 0 || !Number.isInteger(hours / stepHours)) throw new Error('Use multiples of 0.25 hours.')
  const { world } = campaign
  const formations = Object.values(world.formations)
  const endHour = world.hour + hours
  while (world.hour < endHour && !campaign.result) {
    world.hour += stepHours
    for (const formation of formations) {
      consumeMarchReserves(formation)
      updateFormationPosition(world.universe, formation)
    }
    resolveCombat(formations)
    for (const formation of formations) updateLogistics(world.universe, formation)
    followStandingOrders(world, campaign.network)
    evaluateCampaignObjectives(campaign)
    if (!campaign.result) runActors(world, campaign.network, campaign.objective.location, campaign.occupation)
  }
}
