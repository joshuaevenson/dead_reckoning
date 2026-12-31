/** Maintain the wall clock separately from the simulated campaign and its decisions. */
import { z } from 'zod'
import { campaign, player, type Campaign } from './actors/common.js'
import { specialists } from './actors/records.js'
import type { Models } from './model.js'
import { advanceSimulation } from './simulation.js'
import { stepHours } from './engine/world.js'

const saveVersion = 5

const snapshot = z.object({
  version: z.literal(saveVersion),
  campaign,
  clock: z.number(),
  paused: z.boolean(),
  requestedHours: z.number().nonnegative().optional(),
})

export type Session = z.infer<typeof snapshot>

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
  const next = structuredClone(game)
  next.incoming = []
  await advanceSimulation(next, hours, models)
  delete session.requestedHours

  // The simulation only delivers to the human. Keep couriers released and notes made during the turn.
  game.incoming.push(...next.incoming)
  general.circumstances = player(next).circumstances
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
  const start = session.clock
  const hours = elapsedHours(session, now)
  await advance(session, hours, models)
  if (session.clock === start) session.clock += hours * 3_600_000
}

/** Validate the structure and addresses before exposing a save to actors or spending anything. */
export function decode(json: string, currentPrompts?: Campaign['prompts']): Session {
  const raw = JSON.parse(json)
  if (raw?.version !== saveVersion) throw new Error('Incompatible campaign save. Expected version ' + saveVersion + '.')
  // Use the current role instructions before validation so adding a prompt does not invalidate a campaign.
  if (currentPrompts && raw.campaign && typeof raw.campaign === 'object') raw.campaign.prompts = currentPrompts
  const result = snapshot.safeParse(raw)
  if (!result.success) {
    const path = result.error.issues[0]?.path.join('.')
    throw new Error('Incompatible campaign save. Missing or invalid ' + path + '.')
  }
  const game = result.data.campaign
  const { formations, universe } = game.world
  /** Resolve saved routes against this campaign's original geography. */
  function hasPort(name: string) {
    return Object.hasOwn(universe.locations, name)
  }
  if (player(game)?.role !== 'human' || universe.corridors.flat().some(port => !hasPort(port))) {
    throw new Error('Invalid headquarters or chart in campaign save.')
  }
  const general = player(game)
  const staff = Object.values(game.actors).filter(actor => actor.fleet === general.fleet)
  for (const role of ['admiral', 'aide', 'chief', ...specialists]) {
    if (!staff.some(actor => actor.role === role)) throw new Error('Incompatible campaign save. Missing ' + role + '.')
  }
  if (general.inbox.some(letter => !letter.assessment)) throw new Error('Incomplete inbox in campaign save.')
  for (const [name, actor] of Object.entries(game.actors)) {
    if (actor.person.name !== name || !hasPort(actor.home) || actor.inbox.some(letter => letter.to !== name) ||
        actor.history.some(letter => letter.to !== name && letter.from !== name) ||
        (actor.role === 'officer' && formations[name]?.faction !== actor.fleet)) {
      throw new Error('Invalid actor or mailbox in campaign save.')
    }
  }
  for (const [name, formation] of Object.entries(formations)) {
    if (game.actors[name]?.role !== 'officer' || !hasPort(formation.depot) ||
        !hasPort(formation.course.destination) || formation.legs.some(leg => !hasPort(leg.destination))) {
      throw new Error('Invalid formation or route in campaign save.')
    }
  }
  if (game.incoming.some(letter => letter.to !== game.player) ||
      game.packets.some(packet => !Object.hasOwn(game.actors, packet.recipient) || packet.payload.to !== packet.recipient)) {
    throw new Error('Invalid courier address in campaign save.')
  }
  return result.data
}
