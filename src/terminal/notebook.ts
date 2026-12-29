/** Assemble the general's decision brief from opened reports, consultations and local records. */
import type { Briefing } from '../actors/human.js'
import { dossierLines, recordLine } from './intelligence.js'
import { duration, renderDiagram, sightings, strengthTable } from './map.js'

export const titles = {
  admiral: 'Fleet admiral',
  chief: 'Chief of staff',
  chart: 'Chart officer',
  intelligence: 'Intelligence officer',
  quartermaster: 'Quartermaster',
  gunnery: 'Chief of gunnery',
  officer: 'Field officer',
  commander: 'Commander',
  human: 'General',
  aide: 'Aide',
}

/** Supply titles from the known roster without changing the original correspondence. */
export function identify(view: Briefing, text: string) {
  for (const { name, role } of view.people) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const pattern = new RegExp('(?<![\\p{L}\\p{N}])' + escaped + '(?![\\p{L}\\p{N}])', 'giu')
    const title = role === 'officer' && view.scouts.includes(name) ? 'Scout' : titles[role]
    text = text.replace(pattern, (match, offset) => {
      const before = text.slice(0, offset).toLowerCase()
      if (before.endsWith(title.toLowerCase() + ' ') || before.endsWith('admiral ') || before.endsWith('general ')) return match
      return title + ' ' + match
    })
  }
  return text
}

/** Keep one line per judgement so the desk can highlight just the changed entries. */
function brief(assessment: Briefing['assessment']) {
  if (!assessment) return []
  const lines = []
  if (assessment.mission) lines.push('Mission   ' + assessment.mission)
  lines.push('Situation   ' + assessment.situation)
  if (assessment.decision) lines.push('Decide   ' + assessment.decision)
  for (const item of assessment.advice) lines.push(item.from + ' — ' + item.recommendation)
  return lines
}

/** Show the actual additions once, without asking the aide to paraphrase the letter. */
export function notebookChanges(before: Briefing, after: Briefing) {
  const previous = brief(before.assessment)
  const added = brief(after.assessment).filter(line => !previous.includes(line))
  const lines = added.map(line => identify(after, line))
  const letter = after.history.at(-1)!
  if (letter.type === 'intelligence') lines.push('[I] Intelligence packet filed')
  if (after.assessment?.inquiry && after.assessment.inquiry !== before.assessment?.inquiry) {
    lines.push('Investigate   ' + after.assessment.inquiry)
  }
  if (letter.type === 'chart') {
    const names = Object.keys(letter.chart).filter(name => before.latest[name] !== after.latest[name])
    if (names.length) lines.push('Chart updated · Field officers ' + names.join(', '))
  }
  if (letter.type === 'port' && before.ports[letter.port]?.written !== after.ports[letter.port]?.written) {
    lines.push('Chart · ' + letter.port + ' held by ' + letter.owner + ' at H+' + letter.written)
  }
  return lines.join('\n')
}

/** A compact intelligence section on the desk, with every dated source under I. */
export function intelligenceNotes(view: Briefing, full = false) {
  const sections = []
  const summary = []
  if (view.dossier) summary.push(...dossierLines(view.dossier))
  if (view.assessment?.inquiry) summary.push('Investigate   ' + view.assessment.inquiry)
  if (summary.length) sections.push((full ? '' : '[I] Intelligence\n') + summary.join('\n'))
  const records = full ? view.evidence : view.evidence.slice(0, 2)
  if (records.length) sections.push('Port records · Passages may repeat\n' + records.map(recordLine).join('\n'))
  const contacts = sightings(view)
  if (contacts.length) sections.push('Enemy sightings · May overlap\n' + contacts.join('\n'))
  if (full && view.meeting) {
    const opinions = view.meeting.opinions.map(item => item.name + ' · ' + titles[item.role] + ' — ' + item.recommendation)
    sections.push('Council H+' + view.meeting.hour + '\n' + opinions.join('\n'))
  }
  return sections
}

/** Keep the current state here and leave transcripts and order text in the desk records. */
export function notebook(view: Briefing, width: number, writing = false, reference = '') {
  const sections = [renderDiagram(view, width)]
  if (Object.keys(view.latest).length) sections.push(strengthTable(view, width))
  const summary = brief(view.assessment).map(line => identify(view, line))
  const opinions = view.assessment?.advice.length ?? 0
  const head = summary.length - opinions
  if (head) sections.push(summary.slice(0, head).join('\n'))
  if (opinions) sections.push(summary.slice(head).join('\n'))
  if (view.relief) {
    const { from, target, letterArrives, marchBegins, ordinaryArrival, forcedArrival } = view.relief
    sections.push([
      `${from} → ${target} · if sent now, clear route`,
      `Courier   ${duration(letterArrives - view.hour)} direct · arrives H+${letterArrives}`,
      `Ships     Leave H+${marchBegins} after orders`,
      `          ${duration(ordinaryArrival - marchBegins)} march → H+${ordinaryArrival} · ${duration(forcedArrival - marchBegins)} forced → H+${forcedArrival}`,
    ].join('\n'))
  }
  sections.push(...intelligenceNotes(view))
  if (view.pinned) sections.push(identify(view, '★ ' + view.pinned))
  if (view.scouts.length) {
    const routes = view.scouts.map(name => {
      const fix = view.latest[name]!
      const route = fix.course.type === 'reconnoiter' ? ' → ' + fix.course.destination : ' off patrol'
      return name + route + ' (H+' + fix.observed + ')'
    })
    sections.push('Scouting   ' + routes.join(' · ') + '\nWrite to a scout with a route to watch and whom to warn.')
  }
  if (view.pending.length) {
    const orders = view.pending.map(item => item.to + ' H+' + item.written)
    sections.push(identify(view, 'Awaiting replies   ' + orders.join(' · ')))
  }
  if (reference) sections.unshift(...reference.split(/\n{2,}/))
  if (view.reminders.length) {
    const notes = 'Your notes\n' + view.reminders.map((note, i) => (i + 1) + '. ' + note).join('\n')
    if (writing) sections.unshift(notes)
    else sections.push(notes)
  }
  return sections
}
