/** Maintain the wall clock separately from the simulated campaign and its decisions. */
import { advanceSimulation, type Campaign } from './simulation.js'
import { stepHours } from './engine/world.js'
import { restoreLegacyCampaign } from './legacy.js'

export interface Session {
  version: 3
  campaign: Campaign
  clock: number
  paused: boolean
}

/** Start an independent clock for a freshly loaded scenario. */
export function begin(campaign: Campaign, now: number): Session {
  return {
    version: 3,
    campaign,
    clock: now,
    paused: false,
  }
}

/** Advance whole steps and retain fractional time for the next check-in. */
export function catchUp(session: Session, now: number) {
  if (session.paused) return
  const stepMilliseconds = stepHours * 3_600_000
  const steps = Math.max(0, Math.floor((now - session.clock) / stepMilliseconds))
  advanceSimulation(session.campaign, steps * stepHours)
  session.clock += steps * stepMilliseconds
}

/** Only the original Ceres prototype used the two older save layouts. */
export function decode(json: string, loadCeres: () => Campaign): Session {
  const session = JSON.parse(json)
  if (!Number.isFinite(session?.clock) || typeof session.paused !== 'boolean') {
    throw new Error('Unrecognized campaign save.')
  }
  if (session.version === 1 || session.version === 2) {
    return {
      version: 3,
      campaign: restoreLegacyCampaign(loadCeres(), session.game),
      clock: session.clock,
      paused: session.paused,
    }
  }
  if (session.version !== 3 || !Number.isFinite(session.campaign?.world?.hour) ||
      !Array.isArray(session.campaign?.network?.packets)) throw new Error('Unrecognized campaign save.')
  return session
}
