/** Wire actor inboxes to couriers and give each leaf access to its own formation only. */
import { collectArrivals, deliveryHour, type Packet } from '../engine/communication.js'
import { setCourse } from '../engine/movement.js'
import { observeFormation } from '../engine/visibility.js'
import type { Transfer } from '../engine/territory.js'
import type { World } from '../engine/world.js'
import { advisorActor, planOrders } from './ai.js'
import {
  createActor, outstandingOrders,
  type Actor, type Advisor, type Dispatch, type HeadquartersState, type LeafState, type Message, type Order,
} from './common.js'
import { applyStandingOrders, leafActor } from './leaf.js'

export interface Network {
  headquarters: HeadquartersState[]
  leaves: LeafState[]
  advisors: Advisor[]
  packets: Packet<Message>[]
}

export const reviewHours = 0.5

/** The port sends a courier to the occupying fleet and a last dispatch to the displaced one. */
export function reportTransfers(world: World, network: Network, changes: Transfer[]) {
  for (const change of changes) {
    for (const post of network.headquarters) {
      const { id, location } = post.definition
      if (id !== change.previous && id !== change.owner) continue
      const ports = world.universe.locations
      const arrives = deliveryHour(change.hour, ports[change.port]!, ports[location]!)
      network.packets.push({
        recipient: id,
        arrives,
        payload: {
          type: 'port',
          port: change.port,
          outcome: id === change.owner ? 'taken' : 'lost',
          observed: change.hour,
          received: arrives,
          reviewed: arrives,
        },
      })
    }
  }
}

/** Resolve a post by its scenario ID. */
export function findHeadquarters(network: Network, id: string) {
  const headquarters = network.headquarters.find(post => post.definition.id === id)
  if (!headquarters) throw new Error('Unknown headquarters ' + id)
  return headquarters
}

/** Return only the callsigns and posts serving one headquarters. */
export function subordinates(network: Network, headquarters: HeadquartersState) {
  return network.leaves.filter(leaf => leaf.definition.headquarters === headquarters.definition.id)
}

/** Route human and automated dispatches through the same limited courier service. */
export function sendOrder(world: World, network: Network, headquarters: HeadquartersState, order: Order) {
  const recipient = subordinates(network, headquarters).find(leaf => leaf.definition.callsign === order.corps)
  if (!recipient) throw new Error('Unknown callsign ' + order.corps)
  const pending = outstandingOrders(headquarters)
  if (pending.length >= headquarters.definition.couriers) throw new Error('All packets are away. Wait for an acknowledgement.')
  if (pending.some(packet => packet.corps === order.corps)) throw new Error('A packet to this corps is still outstanding.')
  if (!Object.hasOwn(world.universe.locations, order.target)) throw new Error('Unknown destination.')
  const dispatch: Dispatch = {
    ...order,
    id: headquarters.orders.length + 1,
    sent: world.hour,
  }
  const origin = world.universe.locations[headquarters.definition.location]!
  const destination = world.formations[recipient.definition.id]!.position
  headquarters.orders.push(dispatch)
  network.packets.push({
    recipient: recipient.definition.id,
    arrives: deliveryHour(world.hour, origin, destination),
    payload: {
      type: 'order',
      order: dispatch,
    },
  })
  return dispatch.id
}

/** Let each post enforce standing instructions without opening newly delivered mail. */
export function followStandingOrders(world: World, network: Network) {
  for (const leaf of network.leaves) {
    const formation = world.formations[leaf.definition.id]!
    const command = applyStandingOrders(leaf, observeFormation(world, formation), formation.depot)
    if (command) setCourse(world.universe, formation, command)
  }
}

/** Bind local sensors, one asset and the return courier to a leaf. */
function bindLeaf(world: World, network: Network, leaf: LeafState, headquarters: Actor) {
  const formation = world.formations[leaf.definition.id]!
  return leafActor(leaf, formation.depot,
    command => setCourse(world.universe, formation, command),
    report => {
      // Opening dispositions are already known when the clock starts.
      if (world.hour === 0) {
        headquarters.receive({
          type: 'report',
          report,
        })
        return
      }
      const home = world.universe.locations[formation.depot]!
      const arrives = deliveryHour(world.hour, formation.position, home)
      network.packets.push({
        recipient: leaf.definition.headquarters,
        arrives,
        payload: {
          type: 'report',
          report: {
            ...report,
            received: arrives,
          },
        },
      })
    })
}

/** Route incoming reports through the local staff, keeping advice out of the engine. */
function bindHeadquarters(world: World, network: Network, headquarters: HeadquartersState, objective: string) {
  const roster = subordinates(network, headquarters).map(leaf => leaf.definition)
  const general = createActor(headquarters.inbox, batch => {
    for (const message of batch) {
      if (message.type === 'port') headquarters.transfers.push({
        ...message,
        reviewed: world.hour,
      })
      if (message.type === 'advice') headquarters.advice[message.author] = message.text
      if (message.type === 'report') headquarters.history.push({
        ...message.report,
        reviewed: world.hour,
      })
    }
    // File the staff's assessment with the last letter of this sitting.
    const last = headquarters.history.at(-1)
    if (last && headquarters.definition.type === 'human' && batch.some(message => message.type === 'advice')) {
      last.staff = { ...headquarters.advice }
    }
    const reports = batch.filter(message => message.type === 'report')
    if (!reports.length) return
    for (const advisor of network.advisors) {
      if (advisor.headquarters !== headquarters.definition.id) continue
      const actor = advisorActor(advisor, headquarters, roster, world.hour, objective, general.receive)
      for (const message of reports) actor.receive(message)
      actor.run()
    }
  })
  return general
}

/** Automated commanders plan once per watch when new reports are available. */
function planWatch(world: World, network: Network, headquarters: HeadquartersState, objective: string) {
  const { definition } = headquarters
  if (definition.type !== 'ai' || world.hour % definition.planningHours !== 0) return
  const last = headquarters.history.at(-1)
  if (!last || last.reviewed <= world.hour - definition.planningHours) return
  const roster = subordinates(network, headquarters).map(leaf => leaf.definition)
  for (const order of planOrders(headquarters, roster, world.hour, objective)) {
    sendOrder(world, network, headquarters, order)
  }
}

/** Bind runtime behavior to saved inboxes. Review before delivering the current step's mail. */
export function runActors(world: World, network: Network, objective: string) {
  const reviewDue = world.hour % reviewHours === 0
  const arrivals = collectArrivals(network.packets, world.hour)
  if (!reviewDue && !arrivals.length) return
  const posts = new Map<string, Actor>()
  for (const headquarters of network.headquarters) {
    posts.set(headquarters.definition.id, bindHeadquarters(world, network, headquarters, objective))
  }
  for (const leaf of network.leaves) {
    const general = posts.get(leaf.definition.headquarters)!
    posts.set(leaf.definition.id, bindLeaf(world, network, leaf, general))
  }
  if (reviewDue) {
    for (const leaf of network.leaves) {
      const actor = posts.get(leaf.definition.id)!
      const formation = world.formations[leaf.definition.id]!
      const observation = observeFormation(world, formation)
      actor.receive({
        type: 'observation',
        observation,
      })
      actor.run()
    }
    for (const headquarters of network.headquarters) {
      const general = posts.get(headquarters.definition.id)!
      general.run()
      // Local advisors can respond in the same sitting.
      if (headquarters.inbox.length) general.run()
      planWatch(world, network, headquarters, objective)
    }
  }
  for (const packet of arrivals) {
    posts.get(packet.recipient)!.receive(packet.payload)
  }
}
