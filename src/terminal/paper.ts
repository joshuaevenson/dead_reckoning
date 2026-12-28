/** Fit correspondence to a terminal page with a fixed place for actions and the notebook. */
import type { Briefing } from '../actors/human.js'
import { notebook } from './notebook.js'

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

/** Keep a shortcut and its description on the same line where space permits. */
function shortcuts(keys: string, width: number) {
  const lines: string[] = []
  for (const row of keys.split('\n')) {
    let line = ''
    for (const action of row.split(/ {3,}/)) {
      if (line && line.length + action.length + 3 > width) {
        lines.push(...wrap(line, width))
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

/** Turn between complete notebook entries. Split only entries taller than a page. */
function notePages(entries: string[][], room: number) {
  const pages: string[][] = []
  for (const entry of entries) {
    const last = pages.at(-1)
    if (last && last.length + 1 + entry.length <= room) last.push('', ...entry)
    else pages.push(...paginate(entry, room))
  }
  return pages
}

/** Page the notes below the controls on the desk and in short drafts. Other documents page separately. */
export function layout(view: Briefing, paper: Paper, width: number, rows: number) {
  const title = [...wrap(paper.header, width), divider(width)]
  if (rows >= 20 && (!paper.spacious || rows > 24)) title.push('')
  const keys = shortcuts(paper.keys, width)
  const document = wrap([paper.notice, paper.content].filter(Boolean).join('\n\n'), width)
  const space = Math.max(1, rows - title.length - keys.length - 4)
  const entries = notebook(view, width).map(entry => wrap(entry, width))
  const gap = rows >= 20 ? [''] : []
  const available = space - document.length - gap.length - 1
  const desk = paper.spacious && available >= 5
  const shortcut = paper.composing ? '/notes' : '[N]'
  const preview = paper.notesOpen ? [] : [...gap, divider(width, shortcut + ' Notebook')]
  if (!desk && !paper.notesOpen) {
    const budget = Math.min(Math.floor(rows / 6), available)
    const entry = entries.slice(0, 2).find(lines => lines.length <= budget)
    if (entry) preview.push(...entry)
  }
  const pages = paper.notesOpen ? notePages(entries, space)
    : desk ? notePages(entries, available)
    : paginate(document, Math.max(1, space - preview.length))
  const sheet = Math.min(pages.length - 1, Math.max(0, paper.sheet))
  const more = sheet + 1 < pages.length
  let label = ''
  if (pages.length > 1) {
    const back = sheet > 0 ? (paper.composing ? '  /prev' : '  [<]') : ''
    const next = more ? (paper.composing ? '  /more' : '  [>]') : ''
    label = (width < 46 ? '' : 'Page ') + (sheet + 1) + '/' + pages.length + back + next
    if (more && paper.reading) keys[0] = keys[0]!.replace('[Enter] Next', '[Enter] More')
  }
  const page = pages[sheet]!
  const heading = width < 46 && label ? shortcut + ' ' + label.replace(/  /g, ' ') : (shortcut + ' Notebook   ' + label).trim()
  const notes = desk ? [...gap, divider(width, heading), ...page] : preview
  const lines = [...title, ...(desk ? document : page), '', divider(width, desk ? '' : label), ...keys, ...notes, '']
  const text = lines.map(line => line ? '  ' + line : '').join('\n')
  return {
    text,
    sheet,
    more,
  }
}
