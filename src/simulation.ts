/** Advance the shared clock, physical systems, port control and actor schedule. */
import type { Campaign } from './actors/common.js'
import { reportTransfers } from './actors/mail.js'
import { runActors } from './actors/runtime.js'
import type { Models } from './model.js'
import { resolveCombat } from './engine/combat.js'
import { consumeMarchReserves, updateLogistics } from './engine/logistics.js'
import { updateFormationPosition } from './engine/movement.js'
import { recordPassage } from './engine/stations.js'
import { occupyPorts } from './engine/territory.js'
import { stepHours } from './engine/world.js'

/** Use identical step ordering during live play, manual advances and offline catch-up. */
export async function advanceSimulation(campaign: Campaign, hours: number, models: Models) {
  if (hours < 0 || !Number.isInteger(hours / stepHours)) throw new Error('Use multiples of 0.25 hours.')
  if (!hours) return
  const { world } = campaign
  const formations = Object.values(world.formations)
  const endHour = world.hour + hours
  while (world.hour < endHour) {
    world.hour += stepHours
    for (const formation of formations) {
      if (world.hour <= (formation.departAfter ?? 0)) continue
      consumeMarchReserves(formation)
      const next = formation.legs[0]
      updateFormationPosition(world.universe, formation)
      if (next && formation.legs[0] !== next) recordPassage(world, formation, next.destination)
    }
    resolveCombat(world)
    for (const formation of formations) updateLogistics(world, formation)
    const changes = occupyPorts(world)
    await Promise.all([reportTransfers(campaign, changes, models), runActors(campaign, models)])
  }
}
