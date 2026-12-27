/** Translate terminal input into player requests without consulting hidden world state. */
import { playerBriefing, recordNote, sendPlayerOrder } from '../actors/human.js'
import type { Order } from '../actors/common.js'
import type { Session } from '../session.js'
import { advanceSimulation } from '../simulation.js'
import { heading, renderBriefing, renderHistory, renderStaff } from './briefing.js'
import { renderMap, renderRoute } from './map.js'

const help = `COMMANDS
  Enter / h / home / brief            Home, including pending orders
  mail / mission                      Read letters or reopen the first letter
  write / ask                         Dictate a missive or consult your aide
  sent                                Read your outgoing correspondence
  order                               Choose an officer, mission and port
  map / log [count] / staff           Chart, recent dispatches or fleet details
  wait 4                              Advance four hours now (minimum step 0.25h)
  pause / resume                      Stop or restart real-time progress
  quit                                Save and leave

TYPED SHORTCUTS
  order <corps> secure <port>         March and hold
  order <corps> scout <port>          Observe at range and evade close contact
  order <corps> return                Disengage and head home
  route <corps> <port>                Estimate travel from last reported position
  remember <text> / forget <number>   Record or remove a personal note
  note <corps> [text]                 Replace a note or omit the text to clear
  new campaign                        Replace this save with a fresh campaign

Add "direct" or "forced" to an order or route. Direct skips intermediate
ports. Forced moves 50% faster and costs extra stores and cohesion.
Wait for a reply before retasking a corps. Only secure orders hold a port.`

/** Give correspondence, writing and conversation pride of place on the desk. */
export function menu(session: Session) {
  const actions = [
    ['1', 'mail', 'Communications'],
    ['2', 'write', 'Write a letter'],
    ['3', 'ask', 'Ask your aide'],
    ['4', 'wait 4', 'Advance 4h'],
    ['5', session.paused ? 'resume' : 'pause', session.paused ? 'Resume' : 'Pause'],
    ['0', 'quit', 'Save & quit'],
  ] as const
  const choices = new Map<string, string>()
  const labels = []
  for (const [key, command, label] of actions) {
    choices.set(key, command)
    labels.push(heading('[' + key + ']') + ' ' + label)
  }
  const footer = labels.slice(3).join('    ')
  return {
    choices,
    text: [labels.slice(0, 3).join('    '), footer, '[H] Home    [help] Commands'].join('\n'),
  }
}

/** Confirm both typed and guided orders using the same updated briefing. */
export function dispatch(session: Session, order: Order) {
  const number = sendPlayerOrder(session.campaign, order)
  const view = playerBriefing(session.campaign)
  return `Courier #${number} sent to ${order.corps} Corps.\n\n` + renderBriefing(view, session.paused)
}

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
    case 'sent':
      if (!view.orders.length) return 'No outgoing letters yet.'
      return view.orders.map(order => {
        const recipient = view.roster.find(post => post.callsign === order.corps)!
        return '#' + order.id + ' · To ' + recipient.name + ' at hour ' + order.sent + '\n  ' + (order.text ?? order.intent + ' ' + order.target)
      }).join('\n\n')
    case 'staff': return renderStaff(view)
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
        return renderStaff(playerBriefing(campaign))
      }
      const intent = verb === 'route' ? 'secure' : tail.shift()
      if (intent !== 'return' && intent !== 'secure' && intent !== 'scout') throw new Error('Use secure, scout or return.')
      const target = intent === 'return' ? view.depot : resolveName(Object.keys(view.universe.locations), tail.shift())
      if (tail.some(flag => flag !== 'direct' && flag !== 'forced')) throw new Error('Options are direct and forced.')
      const direct = tail.includes('direct')
      const forced = tail.includes('forced')
      if (verb === 'route') return renderRoute(view, corps, target, direct, forced)
      return dispatch(session, {
        corps,
        intent,
        target,
        forced,
        direct,
      })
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
      return renderBriefing(updated, session.paused)
    }
    case '':
    case 'h':
    case 'home':
    case 'brief': break
    default: throw new Error('Unknown command. Type help.')
  }
  return renderBriefing(playerBriefing(campaign), session.paused)
}
