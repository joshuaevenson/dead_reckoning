/** Maintain the wall clock separately from the simulated campaign and its decisions. */
import { player, type Campaign } from './actors/common.js'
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

/** Run a turn in isolation. Reading mail and updating the notebook can continue on the live desk. */
export async function advance(session: Session, hours: number, models: Models) {
  if (hours === 0) return
  const game = session.campaign
  const general = player(game)
  const waiting = general.inbox.length
  const next = structuredClone(game)
  await advanceSimulation(next, hours, models)

  // The simulation only delivers to the human. Keep couriers released and notes made during the turn.
  const arrivals = player(next)
  general.inbox.push(...arrivals.inbox.slice(waiting))
  general.circumstances = arrivals.circumstances
  next.actors[game.player] = general
  game.actors = next.actors
  game.world = next.world
  game.packets = next.packets
  game.rules = next.rules
}

/** Count only whole steps, leaving fractional time for the next check-in. */
export function elapsedHours(session: Session, now: number) {
  if (session.paused) return 0
  const stepMilliseconds = stepHours * 3_600_000
  return Math.max(0, Math.floor((now - session.clock) / stepMilliseconds)) * stepHours
}

/** Advance the saved wall clock only after the simulation succeeds. */
export async function catchUp(session: Session, now: number, models: Models) {
  const hours = elapsedHours(session, now)
  await advance(session, hours, models)
  session.clock += hours * 3_600_000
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
