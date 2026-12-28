/** Assemble the general's decision brief from opened reports, consultations and local records. */
import type { Briefing } from '../actors/human.js'
import { renderDiagram, renderPositions } from './map.js'

export const titles = {
  admiral: 'Fleet admiral',
  chief: 'Chief of staff',
  chart: 'Chart officer',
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
    const title = role === 'officer' && view.latest[name]?.course.type === 'reconnoiter' ? 'Scout' : titles[role]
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
  const lines = ['Situation   ' + assessment.situation]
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
  if (letter.type === 'chart') {
    const names = Object.keys(letter.chart).filter(name => before.latest[name] !== after.latest[name])
    if (names.length) lines.push('Chart updated · Field officers ' + names.join(', '))
  }
  if (letter.type === 'report' && before.latest[letter.from] !== after.latest[letter.from]) {
    lines.push(renderPositions(after.universe, { [letter.from]: letter.fix }))
  }
  if (letter.type === 'port' && before.ports[letter.port]?.written !== after.ports[letter.port]?.written) {
    lines.push('Chart · ' + letter.port + ' held by ' + letter.owner + ' at H+' + letter.written)
  }
  return lines.join('\n')
}

/** Keep the current state here and leave transcripts and order text in the desk records. */
export function notebook(view: Briefing, width: number) {
  const sections: string[] = []
  if (view.pinned) sections.push(identify(view, '★ ' + view.pinned))
  for (const line of brief(view.assessment)) sections.push(identify(view, line))
  if (view.pending.length) {
    const orders = view.pending.map(item => item.to + ' H+' + item.written)
    sections.push(identify(view, 'Awaiting replies   ' + orders.join(' · ')))
  }
  if (view.reminders.length) {
    sections.push(identify(view, 'Reminders\n' + view.reminders.map((note, i) => (i + 1) + '. ' + note).join('\n')))
  }
  const strength = Object.keys(view.latest).length
  if (strength || Object.keys(view.ports).length) sections.push(renderDiagram(view, width))
  if (strength) {
    const fleet = 'Fleet strength · ' + strength + (strength === 1 ? ' formation' : ' formations') + ' reported'
    sections.push(fleet + '\n' + renderPositions(view.universe, view.latest))
  }
  if (sections.length) return sections
  return [view.history.length ? 'Updating the brief…' : 'Open a letter to start your notebook.']
}
