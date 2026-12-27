/** Staff estimates use the chart, the general's orders and reviewed observations only. */
import { deliveryHour } from '../engine/communication.js'
import { estimateHours, planRoute, travel } from '../engine/movement.js'
import type { Report } from './common.js'
import type { Briefing } from './human.js'
import { reviewHours } from './runtime.js'

/** Express quarter-hour estimates in hours and minutes. */
export function duration(hours: number) {
  const minutes = hours % 1 * 60
  if (hours < 1 && minutes) return minutes + 'm'
  return Math.floor(hours) + 'h' + (minutes ? ' ' + minutes + 'm' : '')
}

/** Use a known order's march settings only while the officer reports following it. */
function reportedCourse(view: Briefing, report: Report) {
  const order = view.orders.find(sent => sent.id === report.acknowledged)
  const current = order?.intent === report.intent && order.target === report.target ? order : undefined
  return {
    legs: planRoute(view.universe, report.position, report.target, current?.direct ?? false),
    forced: current?.forced ?? false,
  }
}

/** Date the expected arrival from the observation, even if that date has already passed. */
export function expectedArrival(view: Briefing, report: Report) {
  const { legs, forced } = reportedCourse(view, report)
  return report.observed + estimateHours(view.universe, report.position, legs, forced)
}

/** Extrapolate a reported march on a private copy without inspecting the real formation. */
function project(view: Briefing, report: Report, hour: number) {
  if (report.status !== 'marching' && report.status !== 'retiring') return report.position
  const { legs, forced } = reportedCourse(view, report)
  const estimate = {
    position: { ...report.position },
    legs,
  }
  travel(view.universe, estimate, hour - report.observed, forced)
  return estimate.position
}

/** Model a courier, the next officer review and the subsequent march, assuming no delays. */
export function estimateOrder(view: Briefing, corps: string, target: string, direct = false, forced = false, sent = view.hour) {
  const report = sent === view.hour ? view.latest[corps] : view.history
    .filter(item => item.corps === corps && item.reviewed <= sent)
    .sort((a, b) => b.observed - a.observed)[0]
  if (!report) throw new Error('No position report yet.')
  const origin = view.universe.locations[view.depot]!
  const delivered = deliveryHour(sent, origin, project(view, report, sent))
  // Mail arriving on a review boundary waits until the next sitting.
  const read = (Math.floor(delivered / reviewHours) + 1) * reviewHours
  const start = project(view, report, read)
  const legs = planRoute(view.universe, start, target, direct)
  const march = estimateHours(view.universe, start, legs, forced)
  return {
    start,
    legs,
    delay: read - sent,
    march,
    arrival: read + march,
  }
}
