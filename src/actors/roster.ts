/** Assemble posts, reporting lines and opening missions from the scenario's actor list. */
import type { Definition, Headquarters, Order } from './common.js'
import { findHeadquarters, type Network } from './runtime.js'

/** Keep each callsign unique within its own headquarters and each address unique globally. */
export function createNetwork(actors: Definition[]): Network {
  const ids = new Set<string>()
  for (const actor of actors) {
    if (actor.id === 'draw' || ids.has(actor.id) || actor.id in Object.prototype) {
      throw new Error('Duplicate or reserved actor ID ' + actor.id)
    }
    ids.add(actor.id)
  }
  const commanders = actors.filter((actor): actor is Headquarters => actor.type === 'human' || actor.type === 'ai')
  if (!commanders.length) throw new Error('A campaign needs at least one headquarters.')
  const network: Network = {
    headquarters: commanders.map(definition => ({
      definition,
      history: [],
      orders: [],
      inbox: [],
      transfers: [],
      notebook: {},
      nextNote: 1,
      notes: {},
      advice: {},
    })),
    advisors: actors.filter(actor => actor.type === 'advisor'),
    leaves: [],
    packets: [],
  }
  for (const actor of actors) {
    if ('headquarters' in actor) findHeadquarters(network, actor.headquarters)
    if (actor.type !== 'leaf') continue
    if (actor.callsign in Object.prototype) throw new Error('Reserved callsign ' + actor.callsign)
    if (network.leaves.some(({ definition }) => definition.headquarters === actor.headquarters &&
        definition.callsign.toLowerCase() === actor.callsign.toLowerCase())) {
      throw new Error('Duplicate callsign ' + actor.callsign)
    }
    const mission: Order = {
      corps: actor.callsign,
      intent: 'secure',
      target: actor.destination ?? actor.start,
      forced: false,
      direct: false,
    }
    network.leaves.push({
      definition: actor,
      inbox: [],
      mission,
      acknowledged: 0,
      retiring: false,
      lastReport: null,
    })
  }
  for (const commander of commanders) {
    if (!network.leaves.some(leaf => leaf.definition.headquarters === commander.id)) {
      throw new Error('No formations assigned to ' + commander.id)
    }
  }
  return network
}
