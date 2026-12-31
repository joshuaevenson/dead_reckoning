/** Render dated intelligence enclosures without adding an interpretation or consulting the world. */
import type { Briefing } from '../actors/human.js'
import type { Evidence } from '../actors/intelligence.js'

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

/** Use the same short dossier for the original letter and the notebook. */
export function dossierLines(dossier: NonNullable<Briefing['dossier']>) {
  return [
    'Command   ' + dossier.commander,
    'Strength   ' + dossier.strength,
    'Interests   ' + dossier.interests,
    'Source   ' + dossier.source,
  ]
}
