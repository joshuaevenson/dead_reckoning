/** Local witnesses decide what to disclose. Only a dated copy can enter another actor's papers. */
import { z } from 'zod'
import { registerAt } from '../engine/stations.js'
import { deliveryHour } from '../engine/communication.js'
import type { Models } from '../model.js'
import { person, type Campaign, type Fix, type Officer } from './common.js'

export const authority = z.object({
  port: z.string(),
  government: z.string(),
  official: person,
})

export const dossier = z.object({
  commander: z.string(),
  strength: z.string(),
  interests: z.string(),
  source: z.string(),
})

export interface Evidence {
  port: string
  source: string
  since: number
  observed: number
  passages?: number
  tankers?: number
  fuelPercent?: number
}

/** Ask a port official about their own books. No one can give out an invented count. */
async function inquire(game: Campaign, official: z.infer<typeof authority>, models: Models, visitor?: string): Promise<Evidence | undefined> {
  const register = registerAt(game.world, official.port)
  const answer = await models.decide({
    ...official,
    register,
    visitor: visitor ?? 'Public commercial circular before hostilities',
  }, {
    disclose: {
      type: 'choice',
      instructions: game.prompts.customs,
      criteria: {
        refuse: 'Withhold the records.',
        traffic: 'Release only the number of ship passages.',
        fuel: 'Release only the percentage of fuel remaining.',
        ...(visitor ? { ledger: 'Allow inspection of all three entries including tanker runs.' } : {}),
      },
    },
  })
  if (answer.disclose === 'refuse') return
  const record = {
    port: register.port,
    source: official.official.name + ' · ' + official.government,
    since: register.since,
    observed: register.observed,
  }
  if (answer.disclose === 'ledger') return {
    ...register,
    source: record.source,
  }
  if (answer.disclose === 'traffic') return {
    ...record,
    passages: register.passages,
  }
  return {
    ...record,
    fuelPercent: register.fuelPercent,
  }
}

/** Commercial packets departed six hours before play. Exclude ports beyond courier reach. */
export async function circulars(game: Campaign, models: Models) {
  const records = await Promise.all((game.authorities ?? []).map(official => inquire(game, official, models)))
  return records.filter(record => record !== undefined)
}

/** Only a circular that could have reached this particular headquarters is available there. */
export function receivedAt(game: Campaign, home: string) {
  const ports = game.world.universe.locations
  return (game.circulars ?? []).filter(record =>
    deliveryHour(record.observed, ports[record.port]!, ports[home]!) <= game.world.hour)
}

/** A patrol can inspect once on reaching its assigned port and keep the result until a courier is free. */
async function inspect(game: Campaign, officer: Officer, port: string, models: Models) {
  const authority = game.authorities?.find(item => item.port === port)
  const record = authority && await inquire(game, authority, models, officer.fleet)
  if (record) return record
  const register = registerAt(game.world, port)
  return {
    port,
    source: officer.person.name + ' · tanker berths',
    since: register.since,
    observed: register.observed,
    tankers: register.tankers,
  }
}

/** Officers keep their own field notes until they can actually dispatch them. */
export async function reconnoiter(game: Campaign, officer: Officer, observation: Fix, models: Models) {
  const port = observation.location
  if (game.authorities && observation.precise && port && port === observation.course.destination &&
      (officer.inspection?.port !== port || officer.log.at(-1)?.location !== port)) {
    officer.inspection = await inspect(game, officer, port, models)
  }
  const last = officer.lastReport
  if (officer.inspection && officer.inspection.observed > (last?.observed ?? -1)) observation.evidence = officer.inspection
  // Preserve a close pass seen while the courier was away.
  if (observation.estimatedEnemyShips && !last?.estimatedEnemyShips) {
    officer.closePass = {
      observed: observation.observed,
      sectors: observation.sectors,
      ships: observation.estimatedEnemyShips,
    }
  } else if (officer.closePass && !observation.estimatedEnemyShips) {
    observation.earlierContact = officer.closePass
  }
}
