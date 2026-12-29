/** A field officer turns private correspondence and local observations into orders for one formation. */
import { z } from 'zod'
import type { Command } from '../engine/world.js'
import type { Models } from '../model.js'
import { escalation, mission, prompt, type Campaign, type Officer } from './common.js'
import type { reviewPapers } from './knowledge.js'
import type { Fix } from './records.js'
import { letterBody } from './mail.js'

const dispatch = letterBody.extend({
  memory: z.string(),
  liaison: z.object({
    to: z.string(),
    body: z.string(),
  }).nullable(),
})

const shortUpdate = dispatch.extend({
  body: z.string().trim().min(1).max(100),
})

const fieldLetter = dispatch.extend({
  body: z.string().trim().min(1).max(180),
})

const interpretation = fieldLetter.extend({
  demonstration: z.enum(['circuit', 'drain']).nullable(),
  plan: z.array(mission),
  escalation,
})

export type LeafAction =
  | { type: 'course', command: Command }
  | { type: 'demonstration', action: 'drain' | 'circuit' }
  | { type: 'report', body: string, fix: Fix }
  | { type: 'liaison', to: string, body: string, fix: Fix }
  | { type: 'escalate', request: NonNullable<z.infer<typeof escalation>> }

/** Keep conditions in the officer's plan. The engine receives only the chosen physical course. */
function courseFor(officer: Officer, action: string, patrols: string[]): Command | undefined {
  if (action === 'continue') return
  if (action === 'withdraw') return {
    type: 'withdraw',
    destination: officer.home,
    direct: false,
    forced: false,
  }
  const destination = patrols.find((_, index) => action === 'patrol' + index)
  if (destination) return {
    type: 'reconnoiter',
    destination,
    direct: false,
    forced: false,
  }
  const task = officer.plan.find((_, index) => action === 'task' + index)
  if (!task) throw new Error('Unknown mission choice.')
  const { condition, ...course } = task
  return course
}

/** Compare enemy movement and firing independently of track order and sector boundaries. */
function trackState(fix: Fix) {
  return (fix.tracks ?? []).map(track => track.bearing + (track.firing ? '*' : '')).sort().join(',')
}

/** A scout sends news, including a completed sweep of a previously unobserved port. */
function reportDue(observation: Fix, last?: Fix) {
  if (observation.earlierContact || observation.evidence) return true
  if (observation.broken && !last?.broken) return true
  if (last && observation.course.type !== last.course.type) return true
  if (observation.engaged !== (last?.engaged ?? false)) return true
  if (!!observation.enemyFormations !== !!last?.enemyFormations) return true
  if (observation.fightingNearby.some(name => !last?.fightingNearby.includes(name))) return true
  if (!observation.precise) return observation.engaged && observation.observed - (last?.observed ?? 0) >= 4

  if (!observation.enemyFormations && observation.location === observation.course.destination &&
      observation.location !== last?.location) return true
  if (!last) return false
  if (observation.enemyFormations !== last.enemyFormations) return true
  if (Math.abs((observation.estimatedEnemyShips ?? 0) - (last.estimatedEnemyShips ?? 0)) >= 10) return true
  return trackState(observation) !== trackState(last) ||
    last.fightingNearby.some(name => !observation.fightingNearby.includes(name))
}

/** Read new orders once and let local decisions continue between letters. */
export async function leafActor(
  officer: Officer,
  view: ReturnType<typeof reviewPapers>,
  observation: Fix,
  headquarters: string,
  peers: string[],
  prompts: Campaign['prompts'],
  models: Models,
): Promise<LeafAction[]> {
  const { engaged, location, enemyFormations, sectors, supply, closeContact, factions, fightingNearby } = observation
  const signal = JSON.stringify([
    observation.broken, observation.neighbours, location, engaged, enemyFormations, sectors,
    factions, fightingNearby, closeContact, Math.ceil(supply / 12),
    observation.tracks.map(track => track.bearing),
  ])
  const mail = officer.inbox.length > 0
  const courierReady = view.hour >= (officer.reportCourierBack ?? 0)
  // Recheck the latest fix when the vessel returns, without queueing stale dispatches.
  const due = courierReady && reportDue(observation, officer.lastReport)
  // A quiet formation already executing its starting course has no correspondence to reconsider.
  const watch = engaged ? view.hour % 1 === 0 : officer.history.length > 0 && view.hour % 4 === 0
  if (!mail && !due && !watch && signal === officer.lastSignal) return []

  const actions: LeafAction[] = []
  const orders = officer.inbox.some(letter => letter.from === headquarters)
  let message: z.infer<typeof dispatch> | undefined
  if (mail) {
    const instructions = prompt(prompts, 'correspondence', 'officer', 'escalation')
    const result = await models.generate('character', instructions, {
      ...view,
      headquarters,
      peers,
      occasion: 'Read incoming correspondence. Acknowledge orders to HQ. A peer letter is information, not an order. Describe intent conditionally pending local execution.',
      lastReport: officer.lastReport,
      observation,
      plan: officer.plan,
      recentActions: officer.log,
    }, interpretation)
    if (result.plan.some(task => !Object.hasOwn(view.chart.locations, task.destination))) {
      throw new Error('An officer proposed an uncharted destination.')
    }
    if (orders && result.demonstration && location && !engaged && supply >= 4) actions.push({
      type: 'demonstration',
      action: result.demonstration,
    })
    if (result.plan.length) officer.plan = result.plan
    officer.memory = result.memory
    message = result
    if (result.escalation) actions.push({
      type: 'escalate',
      request: result.escalation,
    })
  }

  const criteria: Record<string, string> = {
    continue: 'Maintain course or remain on station',
    withdraw: 'Disengage and return to the depot',
  }
  for (const [index, task] of officer.plan.entries()) criteria['task' + index] = JSON.stringify(task)
  // A scout on station can extend its screen along an adjacent corridor on its own initiative.
  const patrols = observation.precise && location
    ? view.chart.corridors.filter(pair => pair.includes(location)).flat().filter(port => port !== location)
    : []
  for (const [index, port] of patrols.entries()) criteria['patrol' + index] = 'Extend patrol toward ' + port + ' if consistent with standing orders'
  const choice = await models.decide({
    officer: officer.person,
    memory: officer.memory,
    circumstances: officer.circumstances,
    recentActions: officer.log,
    incoming: view.incoming,
    artifacts: view.artifacts,
    observation,
    lastReport: officer.lastReport,
    home: officer.home,
    ordersReceived: orders,
  }, {
    action: {
      type: 'choice',
      instructions: prompts.troops,
      criteria,
    },
    report: {
      type: 'choice',
      instructions: prompts.reporting,
      criteria: {
        wait: 'No material change. Save the courier.',
        brief: 'One useful change. Send a single line.',
        dispatch: 'A development requires a decision or explanation from the field.',
      },
    },
  })
  const action = observation.broken ? 'withdraw' : String(choice.action)
  const command = courseFor(officer, action, patrols)
  if (command) actions.push({
    type: 'course',
    command,
  })
  officer.lastSignal = signal
  officer.log = [...officer.log.slice(-5), {
    hour: view.hour,
    location,
    action,
    course: command ?? observation.course,
    enemyFormations,
    engaged,
  }]
  // Preserve the sighting made on this watch even if the officer now changes course.
  const record: Fix = {
    ...observation,
    course: command ?? observation.course,
  }
  if (record.course.type !== 'deploy') record.engaged = false
  if (command) record.moving = !record.engaged && record.location !== command.destination
  const prior = officer.lastReport?.course ?? observation.course
  const changed = record.course.type !== prior.type || record.course.destination !== prior.destination
  const scout = observation.precise || record.course.type === 'reconnoiter'
  const initiative = scout ? record.course.type !== prior.type : changed || choice.report !== 'wait'
  const notify = orders || due || (courierReady && initiative)
  if (!mail && notify) {
    const brief = officer.lastReport && !changed && !record.broken &&
      record.engaged === officer.lastReport.engaged && choice.report !== 'dispatch'
    const report = await models.generate('character', prompt(prompts, 'correspondence', 'officer'), {
      ...view,
      headquarters,
      peers,
      plan: officer.plan,
      occasion: brief ? 'One-line update to headquarters. State only the change.'
        : 'Short field dispatch to headquarters. Give the news and its consequence in two sentences at most.',
      observation: record,
      executingCourse: record.course,
      lastReport: officer.lastReport,
      recentActions: officer.log,
    }, brief ? shortUpdate : fieldLetter)
    officer.memory = report.memory
    message = report
  }
  if (message && notify) actions.push({
    type: 'report',
    body: message.body,
    fix: record,
  })
  // Never turn a peer's courtesy message into an endless exchange of replies.
  const note = message?.liaison
  if (note && peers.includes(note.to) && note.body.trim() && (orders || due || !mail)) actions.push({
    type: 'liaison',
    to: note.to,
    body: note.body,
    fix: record,
  })
  return actions
}
