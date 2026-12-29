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

/** Keep each shortcut or roster entry on the same line where space permits. */
function groupedLines(keys: string, width: number) {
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
  home: boolean
  content: string
  notice: string
  keys: string
  composing: boolean
  notesOpen: boolean
  spacious: boolean
  writing: boolean
  reference: string
  letterSheet: number
  noteLine: number | undefined
  reading: boolean
  changes: string
  sheet: number
}

/** Prefer paragraph boundaries, especially before a chart's troop list. */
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

/** Keep the recipient list or draft above the controls, leaving room to consult the notebook. */
function letterPage(document: string[], room: number, requested: number) {
  const limit = Math.max(1, Math.ceil(room / 2))
  const pages = paginate(document, limit)
  const sheet = Math.max(0, Math.min(requested, pages.length - 1))
  let label = ''
  if (pages.length > 1) {
    label = (sheet + 1) + '/' + pages.length
    if (sheet > 0) label += '  /up'
    if (sheet + 1 < pages.length) label += '  /down'
  }
  return {
    lines: pages[sheet]!,
    height: Math.min(limit, document.length),
    sheet,
    label,
  }
}

/** Page the entire notebook independently during correspondence, even for multi-page drafts. */
export function layout(view: Briefing, paper: Paper, width: number, rows: number) {
  const title = [...wrap(paper.header, width), divider(width)]
  if (rows >= 20 && (!paper.spacious || rows > 24)) title.push('')
  const keys = groupedLines(paper.keys, width)
  const document = wrap([paper.notice, paper.content].filter(Boolean).join('\n\n'), width)
  const space = Math.max(1, rows - title.length - keys.length - 4)
  const entries = notebook(view, width, paper.writing, paper.reference).map(entry => wrap(entry, width))
  const gap = rows >= 20 ? [''] : []
  const room = space - gap.length - 1
  const letter = paper.writing ? letterPage(document, room, paper.letterSheet) : undefined
  const content = letter?.lines ?? document
  const available = Math.max(1, room - (letter?.height ?? content.length))
  const desk = paper.writing || paper.home || (paper.spacious && available >= 5)
  // Fit ship counts alongside the map on short desks. The full table remains under N.
  const briefHeight = view.assessment ? (entries[2]?.length ?? 0) + 1 : 0
  if (paper.home && Object.keys(view.latest).length && entries[0]!.length + entries[1]!.length + 1 + briefHeight > available) {
    const sizes = Object.entries(view.latest).map(([name, fix]) => name + ' ' + fix.ships)
    const heading = view.standardComplements ? 'Ships (standard)' : 'Ships'
    const summary = groupedLines([heading, ...sizes].join('   '), width)
    const diagram = entries[0]!
    const fits = diagram.length + summary.length + 1 <= available
    const fullTable = entries[1]!
    entries.splice(0, 2, ...(fits ? [diagram, summary] : [summary, diagram]))
    entries.push(fullTable)
  }
  const shortcut = paper.composing ? '/notes' : '[N]'
  const preview = paper.notesOpen ? [] : [...gap, divider(width, shortcut + ' Notebook')]
  if (paper.reading && paper.changes) {
    const changes = wrap(paper.changes, width)
    if (document.length + preview.length + changes.length <= space) {
      preview.splice(gap.length, 1, divider(width, shortcut + ' Notebook updates'), ...changes)
    } else {
      document.push('', divider(width, 'Notebook updates'), ...changes)
    }
  } else if (!desk && !paper.notesOpen && !paper.reading) {
    const budget = Math.min(Math.floor(rows / 6), available)
    // The first entry is the permanent map. Preview the brief beneath other documents.
    const entry = entries.slice(1, 3).find(lines => lines.length <= budget)
    if (entry) preview.push(...entry)
  }
  const pages = paper.notesOpen ? notePages(entries, space)
    : desk ? notePages(entries, available)
    : paginate(document, Math.max(1, space - preview.length))
  let sheet = Math.min(pages.length - 1, Math.max(0, paper.sheet))
  // Track a line of text, since selecting an address or adding a paragraph changes page sizes.
  let noteLine = paper.noteLine
  if (paper.writing) {
    let start = 0
    for (const [index, lines] of pages.entries()) {
      const end = start + lines.filter(Boolean).length
      if (noteLine === undefined ? index === sheet : end > noteLine) {
        sheet = index
        noteLine ??= start
        break
      }
      start = end
    }
  }
  const more = sheet + 1 < pages.length
  let label = ''
  if (pages.length > 1) {
    const back = sheet > 0 ? (paper.composing ? '  /prev' : '  [<]') : ''
    const next = more ? (paper.composing ? '  /more' : '  [>]') : ''
    label = (width < 46 ? '' : 'Page ') + (sheet + 1) + '/' + pages.length + back + next
    if (more && paper.reading) keys[0] = keys[0]!.replace(/\[Enter\] (Next|Home)/, '[Enter] More')
  }
  const page = pages[sheet]!
  const heading = width < 46 && label ? shortcut + ' ' + label.replace(/  /g, ' ') : (shortcut + ' Notebook   ' + label).trim()
  const notes = desk ? [...gap, divider(width, heading), ...page] : preview
  const separator = divider(width, desk ? letter?.label : label)
  const lines = [...title, ...(desk ? content : page), '', separator, ...keys, ...notes, '']
  const text = lines.map(line => line ? '  ' + line : '').join('\n')
  return {
    text,
    sheet,
    letterSheet: letter?.sheet ?? paper.letterSheet,
    noteLine,
    more,
  }
}
