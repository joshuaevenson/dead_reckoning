/** Translate terminal input into player requests without consulting hidden world state. */
import { playerBriefing, recordNote, sendPlayerOrder } from '../actors/human.js'
import type { Session } from '../session.js'
import { advanceSimulation } from '../simulation.js'
import { renderBriefing, renderHistory, renderReview } from './briefing.js'
import { renderMap, renderRoute } from './map.js'

const help = `COMMAND TABLE
  brief / map / log [count]           Review recent news, corridors or dispatches
  order <corps> secure <port>         March and hold
  order <corps> scout <port>          Observe at range and evade close contact
  order <corps> return                Disengage and head home
  route <corps> <port>                Estimate travel from last reported position
  note <corps> [text]                 Replace a note or omit the text to clear
  wait 4                              Advance hours now in steps of 0.25h
  pause / resume                      Stop or restart real-time progress
  new campaign                        Replace this save with a fresh campaign
  quit                                Save and leave

Add "direct" or "forced" to an order or route. Direct skips intermediate
ports. Forced moves 50% faster and costs extra stores and cohesion.
Wait for a reply before retasking a corps. Only secure orders hold a port.`

/** Match names without regard to case while preserving their canonical spelling. */
function resolveName(choices: string[], input?: string) {
  const name = choices.find(choice => choice.toLowerCase() === input)
  if (!name) throw new Error('Choose ' + choices.join(', ') + '.')
  return name
}

/** Handle one line of player input and return the requested text. */
export function runCommand(session: Session, line: string, now: number) {
  const [verb, first, ...tail] = line.toLowerCase().split(/\s+/)
  const { campaign } = session
  const view = playerBriefing(campaign)
  switch (verb) {
    case 'help': return help
    case 'map': return renderMap(view)
    case 'log': {
      const count = Number(first ?? 6)
      if (!Number.isSafeInteger(count) || count < 1) throw new Error('Use log [positive count].')
      return renderHistory(view, count)
    }
    case 'note':
    case 'order':
    case 'route': {
      const corps = resolveName(view.roster.map(post => post.callsign), first)
      if (verb === 'note') {
        recordNote(campaign, corps, line.split(/\s+/).slice(2).join(' '))
        break
      }
      const intent = verb === 'route' ? 'secure' : tail.shift()
      if (intent !== 'return' && intent !== 'secure' && intent !== 'scout') throw new Error('Use secure, scout or return.')
      const target = intent === 'return' ? view.depot : resolveName(Object.keys(view.universe.locations), tail.shift())
      if (tail.some(flag => flag !== 'direct' && flag !== 'forced')) throw new Error('Options are direct and forced.')
      const direct = tail.includes('direct')
      const forced = tail.includes('forced')
      if (verb === 'route') return renderRoute(view, corps, target, direct, forced)
      const number = sendPlayerOrder(campaign, {
        corps,
        intent,
        target,
        forced,
        direct,
      })
      return `Packet #${number} sent to ${corps}. Awaiting reply.`
    }
    case 'pause':
      session.paused = true
      break
    case 'resume':
      if (session.paused) session.clock = now
      session.paused = false
      break
    case 'wait': {
      if (!(Number(first) > 0)) throw new Error('Use wait [hours].')
      advanceSimulation(campaign, Number(first))
      const updated = playerBriefing(campaign)
      return [renderReview(updated, view.hour), renderBriefing(updated, session.paused)].filter(Boolean).join('\n')
    }
    case '':
    case 'brief': break
    default: throw new Error('Unknown command. Type help.')
  }
  return renderBriefing(playerBriefing(campaign), session.paused)
}
