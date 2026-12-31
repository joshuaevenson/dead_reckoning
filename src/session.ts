/** Maintain the wall clock separately from the simulated campaign and its decisions. */
import { player, type Campaign, type Fix } from './actors/common.js'
import { restoreStaff } from './actors/council.js'
import { restoreCouriers } from './actors/mail.js'
import { restoreMail } from './actors/human.js'
import type { Models } from './model.js'
import { advanceSimulation } from './simulation.js'
import { stepHours } from './engine/world.js'

const saveVersion = 5

export interface Session {
  version: typeof saveVersion
  campaign: Campaign
  clock: number
  paused: boolean
  requestedHours?: number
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

/** Older version 5 campaigns counted enemy contacts but assigned no ship complements. */
function restoreComplements(game: Campaign) {
  const formations = game.world.formations
  if (Object.values(formations).every(formation => formation.ships)) return
  game.standardComplements = true
  const actors = Object.values(game.actors)
  const letters = [...actors.flatMap(actor => [...actor.history, ...actor.inbox]), ...game.incoming,
    ...game.packets.map(packet => packet.payload)]
  const opening = { ...game.openingChart }
  for (const letter of letters) {
    if (letter.type === 'chart' && letter.written === 0) Object.assign(opening, letter.chart)
  }
  for (const [name, formation] of Object.entries(formations)) {
    const role = opening[name]?.course.type ?? formation.course.type
    formation.ships ??= role === 'reconnoiter' ? 6 : 24
  }

  /** Preserve the original sighting without inferring any past enemies or battles from today's world. */
  function restoreFix(name: string, fix: Fix & { strength?: number }) {
    fix.ships ??= formations[name]!.ships
    fix.enemyFormations ??= fix.strength ?? 0
    fix.estimatedEnemyShips ??= null
    fix.fightingNearby ??= []
    delete fix.strength
  }
  for (const [name, fix] of Object.entries(game.openingChart)) restoreFix(name, fix)
  for (const letter of letters) {
    if (letter.type === 'report') restoreFix(letter.from, letter.fix)
    if (letter.type === 'chart') {
      for (const [name, fix] of Object.entries(letter.chart)) restoreFix(name, fix)
    }
  }
  for (const actor of actors) {
    if (actor.role !== 'officer') continue
    if (actor.lastReport) restoreFix(actor.person.name, actor.lastReport)
    for (const entry of actor.log) {
      if ('strength' in entry && typeof entry.strength === 'number') {
        entry.enemyFormations = entry.strength
        delete entry.strength
      }
    }
  }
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
  restoreStaff(session.campaign)
  restoreMail(session.campaign)
  restoreCouriers(session.campaign)
  restoreComplements(session.campaign)
  return session
}
