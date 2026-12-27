/** Turn reviewed mail into letters and a secretary's notes, without access to the world. */
import { locationAt, nearestSector } from '../engine/world.js'
import type { Dispatch, Report } from './common.js'
import { duration, estimateOrder, expectedArrival } from './estimates.js'
import type { Briefing } from './human.js'

/** Express the commander's intent in terms of the ground and the people defending it. */
export function instructions(view: Briefing) {
  return `If you are driven from ${view.objective.location}, preserve the fleet. Rally the scattered corps and recover the port when you have the strength.`
}

/** Explain who can take a port and why a relief must be coordinated. */
export function reliefInstructions(view: Briefing) {
  return `Scouts can warn us, but it takes a fighting corps to occupy ${view.objective.location}. The local guard will stay behind when we march. Leave them unsupported and the enemy can take the port without a battle.`
}

/** Sign a letter with the name and command known to headquarters. */
export function signature(view: Briefing, report: Report) {
  const officer = view.roster.find(post => post.callsign === report.corps)
  return `${officer?.name} · ${report.corps} Corps`
}

/** Write from the officer's perspective at observation time, without later intelligence. */
export function fieldLetter(view: Briefing, report: Report) {
  const { position, intent, target, status } = report
  const port = locationAt(view.universe, position)
  const place = port ? 'at ' + port : 'near ' + nearestSector(view.universe, position)
  const sentences = []
  if (report.message && report.message !== 'Opening disposition.') sentences.push(report.message)
  switch (status) {
    case 'marching': {
      const march = duration(expectedArrival(view, report) - report.observed)
      if (port) sentences.push(`We leave ${port} for ${target}. I expect a ${march} march.`)
      else if (nearestSector(view.universe, position) === target) sentences.push(`We are approaching ${target}. I reckon ${march} to the port.`)
      else sentences.push(`We are ${place}, about ${march} from ${target}.`)
      if (intent === 'scout') sentences.push('I will scout the port and avoid battle.')
      break
    }
    case 'engaged':
      sentences.push(`We are fighting ${place}. ${report.cohesion < 50 ? 'Our line is wearing thin.' : 'The line holds.'}`)
      break
    case 'holding':
      sentences.push(intent === 'scout' ? `We are watching ${target}.` : `We hold ${target}.`)
      if (report.supply < 24) sentences.push(`We have ${report.supply} hours of supplies at the usual rate.`)
      break
    case 'retiring':
      sentences.push(`We are ${place}, falling back to ${target}.`)
      break
    case 'refitting':
      sentences.push(`We are taking on supplies and reorganizing ${place}.`)
  }
  if (report.contact) sentences.push(`We sighted ${report.contact}.`)
  return sentences.join(' ')
}

/** Distinguish a prediction from a confirmed arrival, even after the predicted time. */
function due(arrival: number, now: number) {
  if (arrival <= now) return 'arrival unconfirmed'
  return 'due in ' + duration(arrival - now)
}

/** Summarize each last known mission and the time to bring uncommitted troops forward. */
export function secretaryNote(view: Briefing, callsign: string) {
  const report = view.latest[callsign]
  if (!report) return 'No report yet'
  const { position, target, intent, status } = report
  const port = locationAt(view.universe, position)
  const place = port ?? 'near ' + nearestSector(view.universe, position)
  const objective = view.objective.location
  const pending = view.pending.some(order => order.corps === callsign)
  switch (status) {
    case 'engaged': return `Fighting ${port ? 'at ' : ''}${place} · march halted`
    case 'refitting': return 'Refitting at ' + target
    case 'retiring':
    case 'marching': {
      const mission = intent === 'scout' ? 'Scout ' : intent === 'return' ? 'Return to ' : ''
      const route = place === 'near ' + target ? 'Approaching ' + target : place + ' → ' + mission + target
      return `${route} · ${due(expectedArrival(view, report), view.hour)}`
    }
    case 'holding': {
      if (intent === 'scout') return 'Scouting ' + target
      if (target === objective || pending) return 'Holding ' + target
      const estimate = estimateOrder(view, callsign, objective)
      return `${target} · ${duration(estimate.arrival - view.hour)} to reinforce ${objective}`
    }
  }
}

/** A courier has left, but the officer may not have received or accepted the order. */
export function pendingNote(view: Briefing, order: Dispatch) {
  const { corps, target, direct, forced, sent, intent } = order
  const officer = view.roster.find(post => post.callsign === corps)!
  const mission = intent === 'return' ? 'return to' : intent
  const flags = [forced && 'forced', direct && 'direct'].filter(Boolean)
  const description = [mission, target, ...flags].join(' ')
  const { arrival } = estimateOrder(view, corps, target, direct, forced, sent)
  return `#${order.id}  ${officer.name} · ${description} · ${due(arrival, view.hour)} if accepted`
}

/** Compare the first march with the earliest relief available from a stationary corps. */
export function reinforcementGap(view: Briefing) {
  const target = view.objective.location
  const committed = view.roster.filter(post => {
    const report = view.latest[post.callsign]
    return report?.target === target && report.intent === 'secure'
  })
  const lead = committed[0]
  if (!lead || committed.length !== 1 || view.pending.length) return ''
  const report = view.latest[lead.callsign]!
  if (report.status !== 'marching') return ''
  const arrivals = view.roster.filter(post => view.latest[post.callsign]?.status === 'holding')
    .map(post => estimateOrder(view, post.callsign, target).arrival)
  if (!arrivals.length) return ''
  const first = expectedArrival(view, report)
  const gap = Math.min(...arrivals) - first
  if (first <= view.hour || gap <= 0) return ''
  return `Even if you send the courier now, ${lead.name} may fight alone for ${duration(gap)}.`
}
