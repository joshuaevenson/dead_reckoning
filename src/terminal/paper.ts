/** Fit correspondence to a terminal page with a fixed place for actions and the notebook. */
import type { Briefing } from '../actors/human.js'

/** Wrap at word boundaries while preserving paragraph breaks and indentation on the chart. */
export function wrap(text: string, width: number) {
  const lines: string[] = []
  for (let line of text.replace(/\r/g, '').replace(/\t/g, '  ').split('\n')) {
    while (line.length > width) {
      const space = line.lastIndexOf(' ', width)
      const end = space > 0 ? space : width
      lines.push(line.slice(0, end).trimEnd())
      line = line.slice(end).trimStart()
    }
    lines.push(line.trimEnd())
  }
  return lines
}

/** Separate sections without requiring terminal colours. */
export function divider(width: number, label = '') {
  return (label ? '── ' + label + ' ' : '').padEnd(width, '─')
}

/** Keep pins and numbered reminders distinct from the running record. */
function entries(view: Briefing) {
  const notes = view.notes.slice().reverse().map(note => '• ' + note)
  const reminders = view.reminders.map((note, i) => (i + 1) + '. ' + note)
  return [view.pinned && '★ ' + view.pinned, ...reminders, ...notes].filter(Boolean)
}

/** The full notebook is available without losing a letter or an unsigned draft. */
export function notebook(view: Briefing) {
  return entries(view).join('\n\n') || 'Your aide will add notes as you open letters.'
}

/** Reserve a compact preview under the controls even while the general is composing. */
function preview(view: Briefing, width: number, budget: number, paper: Paper) {
  const notes = entries(view)
  if (!notes.length) return wrap('Open a letter to start your notebook.', width)
  const shortcut = paper.composing ? '/notes' : '[N]'
  const lines = [divider(width, 'Notes  ' + shortcut + ' All ' + notes.length)]
  const spacious = paper.spacious && budget >= 6
  const count = Math.min(notes.length, spacious ? 3 : Math.max(1, Math.min(4, budget - 1)))
  const depth = spacious ? Math.min(3, Math.floor(budget / count) - 1) : 1
  for (const note of notes.slice(0, count)) {
    if (spacious && lines.length > 1) lines.push('')
    const parts = wrap(note.replace(/\s+/g, ' '), width - 3)
    const excerpt = parts.slice(0, depth)
    if (parts.length > excerpt.length) excerpt[excerpt.length - 1] += '…'
    lines.push(...excerpt.map((line, index) => index ? '  ' + line : line))
  }
  return lines
}

/** Keep a shortcut and its description on the same line where space permits. */
function shortcuts(keys: string, width: number) {
  const lines: string[] = []
  for (const row of keys.split('\n')) {
    let line = ''
    for (const action of row.split(/ {3,}/)) {
      if (line && line.length + action.length + 3 > width) {
        lines.push(line)
        line = ''
      }
      line += (line ? '   ' : '') + action
    }
    lines.push(...wrap(line, width))
  }
  return lines
}

interface Paper {
  header: string
  content: string
  notice: string
  keys: string
  composing: boolean
  notesOpen: boolean
  spacious: boolean
  reading: boolean
  sheet: number
}

/** Prefer paragraph boundaries, especially before an annotation or the chart's troop list. */
function paginate(lines: string[], size: number) {
  const pages: string[][] = []
  let start = 0
  while (start < lines.length) {
    let end = Math.min(start + size, lines.length)
    if (end < lines.length) {
      const gap = lines.lastIndexOf('', end)
      if (gap > start + size / 2) end = gap
    }
    pages.push(lines.slice(start, end))
    start = end
    while (lines[start] === '') start++
  }
  return pages
}

/** Page only the document. Leave room for the terminal prompt and the notebook below it. */
export function layout(view: Briefing, paper: Paper, width: number, rows: number) {
  const title = [...wrap(paper.header, width), divider(width)]
  if (rows >= 20) title.push('')
  const keys = shortcuts(paper.keys, width)
  const document = wrap([paper.notice, paper.content].filter(Boolean).join('\n\n'), width)
  const space = rows - title.length - keys.length - 4
  const budget = paper.spacious ? space - document.length - 1 : Math.floor(rows / 12)
  const notes = paper.notesOpen ? [] : preview(view, width, budget, paper)
  if (notes.length && rows >= 20) notes.unshift('')
  const room = Math.max(1, space - notes.length)
  const pages = paginate(document, room)
  const sheet = Math.min(pages.length - 1, Math.max(0, paper.sheet))
  const more = sheet + 1 < pages.length
  let label = ''
  if (pages.length > 1) {
    const back = sheet > 0 ? (paper.composing ? '  /prev' : '  [<]') : ''
    const next = more ? (paper.composing ? '  /more' : '  [>]') : ''
    label = 'Page ' + (sheet + 1) + '/' + pages.length + back + next
    if (more && paper.reading) keys[0] = keys[0]!.replace('[Enter] Next', '[Enter] More')
  }
  const lines = [...title, ...pages[sheet]!, '', divider(width, label), ...keys, ...notes, '']
  const text = lines.map(line => line ? '  ' + line : '').join('\n')
  return {
    text,
    sheet,
    more,
  }
}
