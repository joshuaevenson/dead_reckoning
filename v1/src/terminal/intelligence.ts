/** Render dated intelligence enclosures without adding an interpretation or consulting the world. */
import type { Briefing } from '../actors/human.js'
import type { Evidence } from '../actors/records.js'

/** Keep prewar observations distinct from the time a courier delivered them. */
function stamp(hour: number) {
  return 'H' + (hour < 0 ? '' : '+') + hour
}

/** An omitted item is unknown. Only a checked zero can establish an absence. */
export function recordLine(record: Evidence) {
  const readings = []
  if (record.passages !== undefined) readings.push(record.passages + ' ship passages')
  if (record.tankers !== undefined) readings.push(record.tankers + ' tanker runs')
  if (record.fuelPercent !== undefined) readings.push(record.fuelPercent + '% fuel left')
  const window = record.since === record.observed || record.tankers === undefined && record.passages === undefined
    ? stamp(record.observed) : stamp(record.since) + ' to ' + stamp(record.observed)
  return record.port + ' · ' + window + ' · ' + readings.join(' · ') + ' — ' + record.source
}

/** Split hulls on the rolls by duty so the general can compare like forces. */
export function fleetStrength(view: Briefing) {
  const { deploy, reconnoiter, withdraw } = view.strength
  return view.fleet + ' · ' + (deploy + reconnoiter + withdraw) + ' ships reported · ' + deploy +
    ' line · ' + reconnoiter + ' scouting' + (withdraw ? ' · ' + withdraw + ' withdrawing' : '')
}

/** Use the same short dossier for the original letter and the notebook. */
export function dossierLines(view: Briefing, dossier: NonNullable<Briefing['dossier']>) {
  return [
    'Enemy commander   ' + dossier.commander,
    'Estimated enemy fleet   ' + dossier.strength,
    'Enemy interests   ' + dossier.interests,
    'Source   ' + dossier.source,
    '',
    fleetStrength(view),
    'At equal cohesion, 48 line ships deliver twice the fire of 24.',
    'Scouts can be counted in sightings. Only line ships in range fire.',
  ]
}
