/** Maintain the wall clock separately from the simulated campaign and its decisions. */
import type { Campaign } from './actors/common.js'
import { restoreNotes } from './actors/human.js'
import type { Models } from './model.js'
import { advanceSimulation } from './simulation.js'
import { stepHours } from './engine/world.js'

const saveVersion = 5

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
export async function catchUp(session: Session, now: number, models: Models) {
  if (session.paused) return
  const stepMilliseconds = stepHours * 3_600_000
  const steps = Math.max(0, Math.floor((now - session.clock) / stepMilliseconds))
  await advanceSimulation(session.campaign, steps * stepHours, models)
  session.clock += steps * stepMilliseconds
}

/** Accept only the current campaign save format. */
export function decode(json: string): Session {
  const session = JSON.parse(json)
  if (session?.version !== saveVersion) {
    throw new Error('Incompatible campaign save. Expected version ' + saveVersion + '.')
  }
  if (!Number.isFinite(session.clock) || typeof session.paused !== 'boolean' ||
      !Number.isFinite(session.campaign?.world?.hour) || !Array.isArray(session.campaign?.packets) ||
      session.campaign?.actors?.[session.campaign?.player]?.role !== 'human') {
    throw new Error('Unrecognized campaign save.')
  }
  restoreNotes(session.campaign)
  return session
}
