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

/** Keep each short entry and the plot together when turning notebook pages. */
export function notebook(view: Briefing, width: number) {
  const sections: string[] = []
  /** Leave the chart grid and tabular formation labels aligned. */
  function add(text: string) {
    sections.push(identify(view, text))
  }
  const assessment = view.assessment
  if (view.pinned) add('★ ' + view.pinned)
  if (assessment) add('Situation   ' + assessment.situation)
  if (assessment?.decisions.length) add('Decide   ' + assessment.decisions.join('\n         '))
  if (view.history.length) sections.push(renderDiagram(view, width))
  if (assessment?.advice.length) {
    const advice = assessment.advice.map(item => item.from + ' — ' + item.recommendation)
    add('Advice\n' + advice.join('\n\n'))
  }
  if (view.pending.length) {
    const orders = view.pending.map(item => 'H+' + item.written + ' → ' + item.to + ' — ' + item.body)
    add('Awaiting replies\n' + orders.join('\n'))
  }
  if (view.reminders.length) {
    add('Reminders\n' + view.reminders.map((note, i) => (i + 1) + '. ' + note).join('\n'))
  }
  if (Object.keys(view.latest).length) {
    sections.push('Field officers · Reported positions\n' + renderPositions(view.universe, view.latest))
  }
  for (let i = view.conversation.length - 2; i >= 0; i -= 2) {
    const heading = i === view.conversation.length - 2 ? 'Consultations · Newest first\n' : ''
    add(heading + 'You — ' + view.conversation[i] + '\nAide — ' + view.conversation[i + 1])
  }
  if (!assessment) view.previousNotes.forEach(add)
  return sections.length ? sections : ['Open a letter to start your notebook.']
}
