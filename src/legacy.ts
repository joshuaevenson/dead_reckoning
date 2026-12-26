/** One-way conversion of the original two-sided Ceres saves. Never write the old format. */
import type { Dispatch, Order, Report } from './actors/common.js'
import { translateOrder } from './actors/leaf.js'
import { findHeadquarters, subordinates } from './actors/runtime.js'
import type { Point } from './engine/world.js'
import type { Campaign } from './simulation.js'

interface OldOrder {
  side: string
  order: Dispatch
  arrives: number
}

interface OldCampaign {
  hour: number
  result: string | null
  occupation: Record<string, number>
  hq: Record<string, {
    history: Report[]
    orders: Dispatch[]
    notes: Record<string, string>
  }>
  units: {
    side: string
    corps: string
    position: Point
    mission: Order
    legs: {
      to: string
      speed: number
    }[]
    cohesion: number
    supply: number
    retiring: boolean
    engaged: boolean
    acknowledged: number
    lastReport: Report | null
  }[]
  couriers?: OldOrder[]
  mail: (OldOrder | {
    side: string
    report: Report
  })[]
}

/** Match old per-side callsigns to their new unique posts and preserve in-flight mail. */
export function restoreLegacyCampaign(campaign: Campaign, old: OldCampaign) {
  const { world, network } = campaign
  world.hour = old.hour
  campaign.result = old.result
  campaign.occupation = old.occupation
  network.packets = []
  for (const headquarters of network.headquarters) {
    const previous = old.hq[headquarters.definition.id]!
    headquarters.history = previous.history.map(report => ({
      ...report,
      reviewed: report.reviewed ?? report.received,
    }))
    headquarters.notes = previous.notes
    headquarters.orders = previous.orders
    headquarters.advice = {}
  }

  /** Resolve a historical callsign in the correct fleet. */
  function lookup(side: string, callsign: string) {
    const roster = subordinates(network, findHeadquarters(network, side))
    const leaf = roster.find(post => post.definition.callsign === callsign)
    if (!leaf) throw new Error('Unknown legacy formation ' + callsign)
    return leaf
  }

  for (const unit of old.units) {
    const leaf = lookup(unit.side, unit.corps)
    leaf.mission = unit.mission
    leaf.retiring = unit.retiring
    leaf.acknowledged = unit.acknowledged
    leaf.lastReport = unit.lastReport
    world.formations[leaf.definition.id] = {
      ...world.formations[leaf.definition.id]!,
      position: unit.position,
      course: translateOrder(unit.mission),
      legs: unit.legs.map(leg => ({
        destination: leg.to,
        speed: leg.speed,
      })),
      cohesion: unit.cohesion,
      supply: unit.supply,
      engaged: unit.engaged,
    }
  }
  for (const packet of [...old.mail, ...(old.couriers ?? [])]) {
    if ('report' in packet) {
      network.packets.push({
        recipient: packet.side,
        arrives: packet.report.received,
        payload: {
          type: 'report',
          report: packet.report,
        },
      })
    } else {
      network.packets.push({
        recipient: lookup(packet.side, packet.order.corps).definition.id,
        arrives: packet.arrives,
        payload: {
          type: 'order',
          order: packet.order,
        },
      })
    }
  }
  return campaign
}
