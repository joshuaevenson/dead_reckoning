/** A field officer turns private correspondence and local observations into orders for one formation. */
import { z } from 'zod'
import type { Command } from '../engine/world.js'
import type { Models } from '../model.js'
import { escalation, mission, prompt, type Campaign, type Fix, type Officer, type perspective } from './common.js'
import { letterBody } from './mail.js'

const interpretation = letterBody.extend({
  memory: z.string(),
  plan: z.array(mission),
  escalation,
})

export type LeafAction =
  | { type: 'course', command: Command }
  | { type: 'report', body: string }
  | { type: 'escalate', request: NonNullable<z.infer<typeof escalation>> }

/** Keep conditions in the officer's plan. The engine receives only the chosen physical course. */
function courseFor(officer: Officer, action: string): Command | undefined {
  if (action === 'continue') return
  if (action === 'withdraw') return {
    type: 'withdraw',
    destination: officer.home,
    direct: false,
    forced: false,
  }
  const task = officer.plan.find((_, index) => action === 'task' + index)
  if (!task) throw new Error('Unknown mission choice.')
  const { condition, ...course } = task
  return course
}

/** Standing orders require contact changes and a four-hour return from scouts and engaged units. */
function reportDue(observation: Fix, last?: Fix) {
  const contact = observation.enemyFormations > 0
  if (contact !== ((last?.enemyFormations ?? 0) > 0) || observation.engaged !== (last?.engaged ?? false)) return true
  const onWatch = observation.course.type === 'reconnoiter' || observation.engaged
  return onWatch && observation.observed - (last?.observed ?? 0) >= 4
}

/** Read new orders once and let local decisions continue between letters. */
export async function leafActor(
  officer: Officer,
  view: ReturnType<typeof perspective>,
  observation: Fix,
  prompts: Campaign['prompts'],
  models: Models,
): Promise<LeafAction[]> {
  const { engaged, location, enemyFormations, sectors, supply, closeContact, factions, fightingNearby } = observation
  const signal = JSON.stringify([location, engaged, enemyFormations, sectors, factions, fightingNearby, closeContact, Math.ceil(supply / 12)])
  const mail = officer.inbox.length > 0
  const due = reportDue(observation, officer.lastReport)
  // A quiet formation already executing its starting course has no correspondence to reconsider.
  const watch = engaged ? view.hour % 1 === 0 : officer.history.length > 0 && view.hour % 4 === 0
  if (!mail && !due && !watch && signal === officer.lastSignal) return []

  const actions: LeafAction[] = []
  let answer: string | undefined
  if (mail) {
    const instructions = prompt(prompts, 'correspondence', 'officer', 'escalation')
    const result = await models.generate('character', instructions, {
      ...view,
      incoming: officer.inbox,
      observation,
      plan: officer.plan,
      recentActions: officer.log,
    }, interpretation)
    if (result.plan.some(task => !Object.hasOwn(view.chart.locations, task.destination))) {
      throw new Error('An officer proposed an uncharted destination.')
    }
    if (result.plan.length) officer.plan = result.plan
    officer.memory = result.memory
    answer = result.body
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
  const choice = await models.decide({
    officer: officer.person,
    memory: officer.memory,
    circumstances: officer.circumstances,
    recentActions: officer.log,
    observation,
    lastReport: officer.lastReport,
    home: officer.home,
    ordersReceived: mail,
  }, {
    action: {
      type: 'choice',
      instructions: prompts.troops,
      criteria,
    },
    report: {
      type: 'noul',
      instructions: 'A significant development since the last report warrants notifying headquarters now.',
    },
  })
  const action = String(choice.action)
  const command = courseFor(officer, action)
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
  if (!mail && (due || Number(choice.report) >= 0.7)) {
    const report = await models.generate('character', prompt(prompts, 'correspondence', 'officer'), {
      ...view,
      occasion: due ? 'Standing report to headquarters. Emphasize what has changed or remains uncertain.'
        : 'Field report to headquarters',
      observation,
      executingCourse: command ?? observation.course,
      lastReport: officer.lastReport,
      recentActions: officer.log,
    }, letterBody)
    answer = report.body
  }
  if (answer !== undefined) actions.push({
    type: 'report',
    body: answer,
  })
  return actions
}
