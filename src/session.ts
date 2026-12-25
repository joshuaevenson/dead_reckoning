import { advance, newGame } from './game.js'
import { defaultControllers, type Game } from './model.js'

export type Session = { version: 2, game: Game, clock: number, paused: boolean }
export function begin(now: number): Session {
  return { version: 2, game: newGame(), clock: now, paused: false }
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
  if (session?.version === 1 && Array.isArray(session.game?.couriers) && Array.isArray(session.game.mail)) {
    for (const packet of session.game.mail) packet.type = 'report'
    for (const packet of session.game.couriers) session.game.mail.push({ ...packet, type: 'order' })
    delete session.game.couriers
    session.game.controllers = defaultControllers()
    session.version = 2
  }
  if (session?.version !== 2 || !Number.isFinite(session.clock) || !Array.isArray(session.game?.mail) ||
      !Number.isFinite(session.game?.hour) || !Array.isArray(session.game?.units) ||
      typeof session.paused !== 'boolean') throw new Error('Unrecognized campaign save.')
  return session
}
