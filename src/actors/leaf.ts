/** Leaf agents turn correspondence and local sightings into physical commands and reports. */
import type { Command } from '../engine/world.js'
import type { Observation } from '../engine/visibility.js'
import { createActor, type LeafState, type Order, type Report } from './common.js'

/** Translate intent into one course for the asset attached to this post. */
export function translateOrder(order: Order): Command {
  const course = {
    destination: order.target,
    forced: order.forced,
    direct: order.direct,
  }
  switch (order.intent) {
    case 'secure': return {
      type: 'deploy',
      ...course,
    }
    case 'scout': return {
      type: 'reconnoiter',
      ...course,
    }
    case 'return': return {
      type: 'withdraw',
      ...course,
    }
  }
}

/** Apply standing instructions using only this formation's local information. */
function withdrawalReason(state: LeafState, observation: Observation, depot: string) {
  if (state.retiring) return
  if (observation.cohesion <= state.definition.withdrawAtCohesion) return 'Line breaking'
  if (state.mission.intent === 'scout' && observation.closeContact) return 'Enemy screen closing'
  if (observation.supply <= 10 && observation.location !== depot) return 'Stores low'
}

/** Standing instructions continue between mail reviews, including during an engagement. */
export function applyStandingOrders(state: LeafState, observation: Observation, depot: string) {
  if (state.retiring && observation.location === depot && observation.cohesion >= 95 && observation.supply >= 44) {
    state.retiring = false
    state.notice = 'Refit complete. Available for orders.'
  }
  const reason = withdrawalReason(state, observation, depot)
  if (!reason) return
  state.retiring = true
  state.mission = {
    corps: state.definition.callsign,
    intent: 'return',
    target: depot,
    direct: false,
    forced: false,
  }
  state.notice = reason + '. Withdrawing to refit.'
  return translateOrder(state.mission)
}

/** Express only the detail resolved by the local sensors. */
function describeContact(observation: Observation) {
  if (!observation.strength) return ''
  let strength = observation.strength === 1 ? 'a hostile column' : 'multiple hostile columns'
  if (observation.precise) {
    strength = `${observation.strength} enemy formation${observation.strength === 1 ? '' : 's'}`
  }
  return `${strength} near ${observation.sectors.join(' / ')}`
}

/** Describe the formation's condition to its superior. */
function reportStatus(state: LeafState, observation: Observation, depot: string): Report['status'] {
  if (state.retiring) return observation.location === depot ? 'refitting' : 'retiring'
  if (observation.engaged && state.mission.intent === 'secure') return 'engaged'
  if (observation.moving || observation.location !== state.mission.target) return 'marching'
  return 'holding'
}

/** Review orders as a batch, then report changes or send a four-hour position fix. */
export function leafActor(
  state: LeafState,
  depot: string,
  execute: (command: Command) => void,
  sendReport: (report: Report) => void,
) {
  return createActor(state.inbox, batch => {
    const fix = batch.find(message => message.type === 'observation')
    if (!fix) throw new Error('A leaf review needs a local observation.')
    const { observation, heldHours } = fix
    const remarks: string[] = []
    if (!state.lastReport) remarks.push('Opening disposition.')
    if (state.notice) remarks.push(state.notice)
    delete state.notice
    for (const message of batch) {
      if (message.type !== 'order') continue
      const { order } = message
      state.acknowledged = order.id
      if (state.retiring) {
        remarks.push(`#${order.id} declined. Must refit at home first.`)
        continue
      }
      state.mission = order
      execute(translateOrder(order))
      remarks.push(`#${order.id} read. Will ${order.intent} at ${order.target}.`)
    }

    const contact = describeContact(observation)
    const status = reportStatus(state, observation, depot)
    const last = state.lastReport
    if (!remarks.length && last?.contact === contact && last.status === status
        && observation.observed - last.observed < 4) return
    const report: Report = {
      corps: state.definition.callsign,
      observed: observation.observed,
      received: observation.observed,
      reviewed: observation.observed,
      position: observation.position,
      status,
      contact,
      heldHours,
      cohesion: Math.round(observation.cohesion),
      supply: Math.round(observation.supply),
      message: remarks.join(' '),
      acknowledged: state.acknowledged,
      target: state.mission.target,
      intent: state.mission.intent,
    }
    state.lastReport = report
    sendReport(report)
  })
}
