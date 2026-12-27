/** Lay out correspondence first, followed by the secretary's working notes. */
import { styleText } from 'node:util'
import { fieldLetter, secretaryNote, signature } from '../actors/correspondence.js'
import { letterAt } from '../actors/desk.js'
import { renderMap } from './map.js'
import { duration } from '../actors/estimates.js'
import type { Briefing } from '../actors/human.js'

/** Use emphasis only on interactive terminals that support it. */
export function heading(text: string) {
  return process.stdout.isTTY ? styleText(['bold', 'cyan'], text) : text
}

/** Wrap prose at word boundaries so a dispatch stays readable on wide and narrow screens. */
export function paragraph(text: string) {
  const width = Math.min(74, process.stdout.columns || 80) - 2
  const lines = []
  let line = ''
  for (const word of text.split(/\s+/)) {
    if (line && line.length + 1 + word.length > width) {
      lines.push(line)
      line = ''
    }
    line = line ? line + ' ' + word : word
  }
  return '  ' + [...lines, line].join('\n  ')
}

/** Display a single signed letter and its enclosures. */
export function renderLetter(view: Briefing, index: number, showOriginalPositions = true) {
  const letter = letterAt(view, index)
  const lines = [
    heading('Letter ' + (index + 1) + ' of ' + view.letterCount) + '    ' + letter.subject,
    'From ' + letter.sender,
  ]
  if (letter.written > 0) lines.push('Written +' + duration(letter.written) + '    Delivered +' + duration(letter.received))
  for (const text of letter.paragraphs) lines.push('', paragraph(text))
  if (letter.enclosure === 'chart') {
    lines.push(renderMap(view, true))
    if (!showOriginalPositions) return lines.join('\n').trimEnd()
    for (const { callsign, name, reserve } of view.roster) {
      const officer = name + (reserve ? ' (reserve)' : '')
      lines.push('  ' + callsign.padEnd(5) + officer.padEnd(19) + secretaryNote(view, callsign))
    }
  }
  return lines.join('\n')
}

/** Keep the officer's account and all three timestamps together. */
export function renderHistory(view: Briefing, count: number) {
  const lines = [heading('Dispatches') + '    Times measured from the start of the campaign']
  if (view.history.length > count) lines.push(`Last ${count} of ${view.history.length}. Type "log ${view.history.length}" to read them all.`)
  for (const report of view.history.slice(-count)) {
    lines.push(
      '',
      heading(signature(view, report)),
      paragraph(fieldLetter(view, report)),
      `  Written +${duration(report.observed)} · delivered +${duration(report.received)} · read +${duration(report.reviewed)}`,
    )
  }
  return lines.join('\n')
}

/** Show supporting evidence and let the player compare staff opinions. */
export function renderStaff(view: Briefing) {
  const lines = [heading('Fleet condition') + '    Last reported values']
  for (const { callsign, name } of view.roster) {
    const report = view.latest[callsign]
    if (!report) continue
    const age = report.observed === view.hour ? 'just reported' : duration(view.hour - report.observed) + ' ago'
    lines.push(`  ${callsign.padEnd(4)}${name.padEnd(12)}Cohesion ${report.cohesion}% · supplies ${report.supply}h · ${age}`)
    if (view.notes[callsign]) lines.push('      Note · ' + view.notes[callsign])
  }
  lines.push('', paragraph('Cohesion is how well a corps can keep fighting. When it breaks, the corps withdraws. Fighting also consumes supplies faster.'))
  for (const [author, text] of Object.entries(view.advice)) {
    if (text) lines.push('', heading(author === 'chiefOfStaff' ? 'Chief of Staff' : author[0]!.toUpperCase() + author.slice(1)), paragraph(text))
  }
  return lines.join('\n')
}

/** Leave the desk clear until there is something to note. */
export function renderBriefing(view: Briefing, paused: boolean) {
  const time = duration(view.hour) + ' elapsed · ' + (paused ? 'Paused' : 'Real time')
  const lines = [heading('Your desk') + '    ' + view.name + '    ' + time, '']
  const unread = view.letterCount - view.readCount
  if (!unread) lines.push('All correspondence read.')
  else if (!view.readCount) lines.push('General, you have ' + unread + ' sealed letters. The first is from Fleet Admiral Avelin.')
  else lines.push(heading(unread + ' unread letter' + (unread === 1 ? '' : 's')) + ' waiting in Communications.')
  return lines.join('\n')
}

/** Put the same saved notebook beneath the controls on every page. */
export function renderNotebook(view: Briefing) {
  const notes = Object.values(view.notebook)
  if (!notes.length) return ''
  return [heading('Notes from your aide'), ...notes.map(paragraph)].join('\n')
}
