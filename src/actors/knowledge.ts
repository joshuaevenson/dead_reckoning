/** Reconstruct a post's knowledge from its own papers. No live formations or courier queues. */
import { player, type Actor, type Campaign } from './common.js'
import type { Evidence, Fix, Letter } from './records.js'

type Estimate = NonNullable<Fix['earlierContact']> & {
  observer: string
  written: number
  received: number
}

/** Keep the latest disclosure for each measurement. Traffic alone cannot supersede a fuel reading. */
function readings(records: Evidence[]) {
  const seen = new Set<string>()
  const result: Evidence[] = []
  for (const record of records.sort((a, b) => b.observed - a.observed)) {
    const { port, source, since, observed } = record
    const reading: Evidence = {
      port,
      source,
      since,
      observed,
    }
    let fresh = false
    for (const field of ['passages', 'tankers', 'fuelPercent'] as const) {
      const key = JSON.stringify([port, source, field])
      if (record[field] === undefined || seen.has(key)) continue
      seen.add(key)
      reading[field] = record[field]
      fresh = true
    }
    if (fresh) result.push(reading)
  }
  return result
}

/** Track friendly positions and enemy estimates independently, including delayed and forwarded fixes. */
export function artifacts(letters: Letter[], fleet: string, opening: Record<string, Fix> = {}) {
  const latest = { ...opening }
  const estimates = new Map<string, Estimate>()
  const records: Evidence[] = []
  const ports: Record<string, { written: number, ours: boolean }> = {}
  let intelligence: Extract<Letter, { type: 'intelligence' }> | undefined

  /** A chart repeats its observer's sighting. Never count the forwarder as a second witness. */
  function plot(observer: string, fix: Fix, letter: Letter) {
    if (!latest[observer] || latest[observer].observed < fix.observed) latest[observer] = fix
    if (fix.evidence) records.push(fix.evidence)
    const contacts = fix.earlierContact ? [fix.earlierContact] : []
    if (fix.estimatedEnemyShips !== null) contacts.push({
      observed: fix.observed,
      sectors: fix.sectors,
      ships: fix.estimatedEnemyShips,
    })
    for (const contact of contacts) {
      const key = JSON.stringify([observer, [...contact.sectors].sort()])
      const prior = estimates.get(key)
      if (prior && prior.observed >= contact.observed) continue
      estimates.set(key, {
        observer,
        ...contact,
        written: letter.written,
        received: letter.received,
      })
    }
  }

  for (const letter of letters) {
    switch (letter.type) {
      case 'intelligence':
        if (!intelligence || intelligence.written < letter.written) intelligence = letter
        records.push(...letter.records)
        break
      case 'port':
        if ((ports[letter.port]?.written ?? -Infinity) > letter.written) break
        ports[letter.port] = {
          written: letter.written,
          ours: letter.owner === fleet,
        }
        break
      case 'report':
        plot(letter.from, letter.fix, letter)
        break
      case 'chart':
        for (const [name, fix] of Object.entries(letter.chart)) plot(name, fix, letter)
        break
    }
  }
  return {
    estimates: [...estimates.values()].sort((a, b) => b.observed - a.observed),
    latest,
    strength: reportedStrength(latest),
    ports,
    dossier: intelligence?.dossier,
    evidence: readings(records),
  }
}

/** Count each command once by its last reported duty, including stale returns. */
function reportedStrength(latest: Record<string, Fix>) {
  const ships = {
    deploy: 0,
    reconnoiter: 0,
    withdraw: 0,
  }
  for (const fix of Object.values(latest)) ships[fix.course.type] += fix.ships
  return ships
}

/** Separate what officers said from their factual enclosures and the aide's annotations. */
export function correspondence({ from, to, written, received, reviewed, body }: Letter) {
  return {
    from,
    to,
    written,
    received,
    reviewed,
    body,
  }
}

/** Present each enclosure once, retaining the original full report in the archive. */
export function briefingFacts({ estimates, latest, strength, ports, dossier, evidence }: ReturnType<typeof artifacts>) {
  const positions = Object.entries(latest).map(([name, fix]) => {
    const { earlierContact, evidence, ...position } = fix
    return [name, position] as const
  })
  return {
    estimates,
    strength,
    latest: Object.fromEntries(positions),
    ports,
    dossier,
    evidence,
  }
}

/** Share only public geography and the post's private experience. Callers supply the papers under review. */
export function perspective(game: Campaign, actor: Actor) {
  return {
    person: actor.person,
    fleet: actor.fleet,
    home: actor.home,
    chart: game.world.universe,
    hour: game.world.hour,
    memory: actor.memory,
    circumstances: actor.circumstances,
    correspondence: actor.history.slice(-6).map(correspondence),
    capabilities: game.rules.filter(rule => rule.author === actor.person.name).map(rule => ({
      name: rule.name,
      appliesTo: rule.appliesTo,
    })),
  }
}

/** Only the general and the chart office start with the player's chart. Other posts learn by courier. */
export function papersFor(game: Campaign, actor: Actor, reviewing: Letter[] = []) {
  const general = player(game)
  const hasChart = actor === general || (actor.role === 'chart' && actor.fleet === general.fleet)
  return artifacts([...actor.history, ...reviewing], actor.fleet, hasChart ? game.openingChart : {})
}

/** A scheduled review includes the batch at that post, even before it goes into the archive. */
export function reviewPapers(game: Campaign, actor: Actor) {
  return {
    ...perspective(game, actor),
    artifacts: briefingFacts(papersFor(game, actor, actor.inbox)),
    incoming: actor.inbox.map(correspondence),
  }
}
