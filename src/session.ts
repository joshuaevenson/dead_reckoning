/** Maintain the wall clock separately from the simulated campaign and its decisions. */
import { advanceSimulation, type Campaign } from './simulation.js'
import { stepHours } from './engine/world.js'

const saveVersion = 3

export interface Session {
  version: typeof saveVersion
  campaign: Campaign
  clock: number
  paused: boolean
}

/** Start an independent clock for a freshly loaded scenario. */
export function begin(campaign: Campaign, now: number): Session {
  return {
    version: saveVersion,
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

/** Accept only the current campaign save format. */
export function decode(json: string): Session {
  const session = JSON.parse(json)
  if (session?.version !== saveVersion) {
    throw new Error('Incompatible campaign save. Expected version ' + saveVersion + '.')
  }
  if (!Number.isFinite(session.clock) || typeof session.paused !== 'boolean' ||
      !Number.isFinite(session.campaign?.world?.hour) || !Array.isArray(session.campaign?.network?.packets)) {
    throw new Error('Unrecognized campaign save.')
  }
  return session
}
