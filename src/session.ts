import { advance, newGame } from './game.js'
import type { Game } from './model.js'

export type Session = { version: 1, game: Game, clock: number, paused: boolean }
export function begin(now: number): Session {
  return { version: 1, game: newGame(), clock: now, paused: false }
}

const quarterHour = 900_000
export function catchUp(session: Session, now: number) {
  if (session.paused) return
  const ticks = Math.max(0, Math.floor((now - session.clock) / quarterHour))
  advance(session.game, ticks / 4)
  session.clock += ticks * quarterHour
}

export function decode(json: string): Session {
  const session = JSON.parse(json)
  if (session?.version !== 1 || !Number.isFinite(session.clock) ||
      !Number.isFinite(session.game?.hour) || !Array.isArray(session.game?.units) ||
      typeof session.paused !== 'boolean') throw new Error('Unrecognized campaign save.')
  return session
}
