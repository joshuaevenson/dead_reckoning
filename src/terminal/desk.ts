/** Navigate correspondence without interpreting the player's prose or seeing hidden positions. */
import { askAide, earlierFighting, playerBriefing, readLetter, sign, type Briefing } from '../actors/human.js'
import type { Models } from '../model.js'
import type { Session } from '../session.js'
import { fieldReport, renderMap, renderRoute, sightings } from './map.js'
import { identify, notebookChanges, titles } from './notebook.js'
import { layout } from './paper.js'

/** Keep the original field artifact accessible even when a later fix has superseded it. */
function renderLetter(view: Briefing, index: number) {
  const letter = view.history[index]!
  const lines = []
  if (letter.written !== view.hour) lines.push('Written H+' + letter.written + '   ·   Received H+' + letter.received, '')
  lines.push(letter.body)
  if (letter.type === 'report') {
    lines.push('', fieldReport(view.universe, letter.from, letter.fix))
    for (const [name, fix] of earlierFighting(view, index)) {
      lines.push(name + ' reported fighting in this sector at H+' + fix.observed + '.')
    }
  }
  return lines.join('\n')
}

/** Slow work that can run while the player continues to use the desk. */
export type DeskTask = {
  type: 'advance'
  hours: number
}

export class Desk {
  page: 'home' | 'mail' | 'choose' | 'write' | 'sign' | 'ask' | 'answer' | 'archive' = 'home'
  index = -1
  private changes = ''
  recipient = ''
  body = ''
  answer = ''
  notice = ''
  advancing: Promise<void> | undefined
  preparing = false
  sheet = 0
  letterSheet = 0
  private noteLine: number | undefined
  more = false
  returnSheet = 0
  overlay: 'notes' | 'chart' | undefined

  /** The whole letter workflow shares a notebook, including address selection and signing. */
  private get writing() {
    return !this.overlay && (this.page === 'choose' || this.page === 'write' || this.page === 'sign')
  }

  /** Keep controls and the notebook on every page, including the signing page. */
  render(session: Session, columns = 80, rows = 30) {
    const view = playerBriefing(session.campaign)
    const width = Math.max(24, Math.min(80, columns - 4))
    const letter = view.history[this.index]
    const composing = this.page === 'write' || this.page === 'ask'
    let title = 'Your desk · General ' + view.general + ' · ' + view.name
    const mail = view.unread ? view.unread + ' unread' : this.preparing ? 'Preparing dispatches…' : 'All letters read'
    let content = mail + '    ·    ' + view.couriers + ' couriers available'
    let keys = '[1] Communications    [2] Write a letter    [3] Ask your aide\n[M] Map    [4] Advance 4h    [5] ' +
      (session.paused ? 'Resume' : 'Pause') + '    [0] Save & quit    [help] More'
    if (width < 55) {
      title = 'Your desk · General ' + view.general
      content = mail + ' · ' + view.couriers + ' couriers'
      keys = '[1] Mail    [2] Write    [3] Ask aide\n[M] Map    [4] +4h    [5] ' +
        (session.paused ? 'Resume' : 'Pause') + '    [0] Quit    [help] More'
    }
    const scout = sightings(view, true)[0]
    if (scout && scout.length <= width && rows >= 22) content += '\n' + scout
    if (this.overlay === 'notes') {
      title = 'Notebook'
      content = ''
      keys = '[B] Back    [H] Home'
    } else if (this.overlay === 'chart') {
      title = 'Campaign map · Latest reports'
      content = renderMap(view, width)
      keys = '[B] Back    [H] Home'
    } else if (this.page === 'mail' && letter) {
      const contact = view.contacts.find(person => person.name === letter.from)
      const total = view.history.length + view.unread
      title = 'Letter ' + (this.index + 1) + '/' + total + '  ·  ' +
        (contact ? titles[contact.role] + ' ' : '') + letter.from + ' → General ' + view.general + ' (you)'
      content = renderLetter(view, this.index)
      keys = (this.index + 1 === total ? '[Enter] Home' : '[Enter] Next') +
        '    [P] Prev    [M] Map    [W] Write    [A] Ask aide    [H] Home'
    } else if (this.page === 'choose') {
      title = 'Choose a recipient'
      content = view.contacts.map((contact, i) =>
        '[' + (i + 1) + '] ' + contact.name.padEnd(15) + titles[contact.role] + (contact.waiting ? ' · awaiting reply' : '')).join('\n')
      keys = 'Choose a number    [H] Home'
    } else if (this.page === 'write' || this.page === 'sign') {
      title = (this.page === 'write' ? 'Draft' : 'Review letter') + ' to ' + this.recipient
      content = this.body
      keys = this.page === 'write' ? 'Write freely. Press Enter to review.    /cancel to discard'
        : '[1] Sign & send    [2] Add a line    [3] Rewrite    [H] Discard'
    } else if (this.page === 'ask' || this.page === 'answer') {
      title = this.page === 'answer' ? 'Your aide    ·    Saved in consultations' : 'Your aide'
      content = this.page === 'answer' ? identify(view, this.answer) : 'Ask your aide' + (letter ? ' about the letter from ' + letter.from : '')
      keys = this.page === 'ask' ? 'Ask a question or give an instruction.    /cancel to return'
        : '[S] Pin answer    [A] Ask aide    [B] Back    [H] Home'
    } else if (this.page === 'archive') {
      title = 'Desk records'
      content = this.answer
      keys = '[A] Ask aide    [W] Write    [H] Home'
    }
    const status = this.advancing ? 'Updating campaign…' : session.paused ? 'Paused' : ''
    const page = layout(view, {
      header: title + '    ·    H+' + view.hour + (status ? '    ·    ' + status : ''),
      home: !this.overlay && this.page === 'home',
      content,
      notice: this.notice,
      keys,
      composing: composing && !this.overlay,
      notesOpen: this.overlay === 'notes',
      spacious: !this.overlay && (this.page === 'home' || this.writing || composing),
      writing: this.writing,
      letterSheet: this.letterSheet,
      noteLine: this.noteLine,
      reading: !this.overlay && this.page === 'mail',
      changes: this.changes,
      sheet: this.sheet,
    }, width, rows)
    this.noteLine = page.noteLine
    this.letterSheet = page.letterSheet
    this.sheet = page.sheet
    this.more = page.more
    return page.text
  }

  /** Keep navigation shortcuts out of free text, including letters consisting of a single word. */
  async respond(session: Session, text: string, models: Models): Promise<DeskTask | void> {
    const game = session.campaign
    const view = playerBriefing(game)
    const key = text.trim().toLowerCase()
    const composing = !this.overlay && (this.page === 'write' || this.page === 'ask')
    if (this.writing && (key === '/up' || key === '/down')) {
      this.letterSheet += key === '/up' ? -1 : 1
      return
    }
    if (key === (composing ? '/more' : '>') || (!key && !composing && this.more)) {
      if (this.writing) this.noteLine = undefined
      this.sheet++
      return
    }
    if (key === (composing ? '/prev' : '<')) {
      if (this.writing) this.noteLine = undefined
      this.sheet--
      return
    }
    this.notice = ''
    if (this.overlay) {
      if (this.overlay === 'chart' && (key === 'n' || key === 'notes')) {
        this.overlay = 'notes'
        this.sheet = 0
        return
      }
      if (key === 'b' || key === '') {
        this.overlay = undefined
        this.sheet = this.returnSheet
        return
      }
      if (key !== 'h' && key !== 'home') return
      this.overlay = undefined
      this.page = 'home'
    }
    const notes = composing ? key === '/notes' : key === 'n' || key === 'notes'
    const chart = !composing && (key === 'm' || key === 'map')
    if (notes || chart) {
      this.returnSheet = this.sheet
      this.sheet = 0
      this.overlay = notes ? 'notes' : 'chart'
      return
    }
    if (!this.writing) this.sheet = 0
    if (this.page === 'write' || this.page === 'ask') {
      if (key === '/cancel') {
        this.sheet = 0
        this.page = this.page === 'ask' && this.index >= 0 ? 'mail' : 'home'
      } else if (key && this.page === 'ask') {
        await this.advancing
        this.answer = await askAide(game, text, this.index, models)
        this.page = 'answer'
      } else if (key) {
        this.body = this.body ? this.body + '\n' + text : text
        this.page = 'sign'
      }
      return
    }
    const finished = this.page === 'mail' && (key === '' || key === 'next') &&
      this.index + 1 === view.history.length && !view.unread
    if (finished || key === 'h' || key === 'home' || key === 'brief') {
      this.sheet = 0
      this.page = 'home'
      this.index = -1
    } else if (this.page === 'choose') {
      const contact = view.contacts[Number(key) - 1]
      if (!contact || contact.waiting) throw new Error('Choose an available recipient.')
      this.letterSheet = 0
      this.recipient = contact.name
      this.body = ''
      this.page = 'write'
    } else if (this.page === 'sign') {
      if (key === '1') {
        await this.advancing
        sign(game, this.recipient, this.body)
        this.notice = 'Courier dispatched to ' + this.recipient + '. Type sent to reread your letter.'
        this.sheet = 0
        this.page = 'home'
        this.index = -1
      } else if (key === '2' || key === '3') {
        if (key === '3') this.body = ''
        this.page = 'write'
      }
    } else if (key === 'a' || key === '3') {
      this.page = 'ask'
    } else if (this.page === 'answer' && key === 's') {
      game.pinned = this.answer
      this.notice = 'Pinned to your desk.'
    } else if (this.page === 'answer' && key === 'b') {
      this.page = this.index < 0 ? 'home' : 'mail'
    } else if (key === 'w' || key === '2') {
      if (!view.couriers) throw new Error('All couriers are away.')
      this.noteLine = undefined
      this.letterSheet = 0
      this.page = 'choose'
    } else if (key === '1' || key === 'mail' || this.page === 'mail' && ['', 'next', 'p'].includes(key)) {
      const first = view.unread ? view.history.length : view.history.length - 1
      const next = this.page === 'mail' ? this.index + (key === 'p' ? -1 : 1) : first
      if (next < 0 || next >= view.history.length + view.unread) {
        if (!this.preparing || this.page === 'mail') this.notice = 'No more letters in that direction.'
        return
      }
      const opening = next === view.history.length
      readLetter(game, next)
      this.changes = opening ? notebookChanges(view, playerBriefing(game)) : ''
      this.index = next
      this.page = 'mail'
    } else if (key === '4' || key.startsWith('wait ')) {
      const hours = key === '4' ? 4 : Number(key.slice(5))
      if (this.advancing) throw new Error('The campaign is already advancing.')
      return {
        type: 'advance',
        hours,
      }
    } else if (['5', 'pause', 'resume'].includes(key)) {
      session.paused = key === '5' ? !session.paused : key === 'pause'
      session.clock = Date.now()
    } else if (key.startsWith('remember ')) {
      game.reminders.push(text.slice(9).trim())
    } else if (key.startsWith('forget ')) {
      const index = Number(key.slice(7)) - 1
      if (game.reminders[index]) game.reminders.splice(index, 1)
    } else if (key === 'unpin') {
      game.pinned = ''
    } else {
      this.answer = archive(view, key)
      this.page = 'archive'
      this.index = -1
    }
  }
}

/** Consult the public chart and filed correspondence without calling a model. */
function archive(view: Briefing, key: string) {
  if (key === 'consultations') {
    const entries = []
    for (let i = view.conversation.length - 2; i >= 0; i -= 2) {
      entries.push('You — ' + view.conversation[i] + '\nAide — ' + view.conversation[i + 1])
    }
    return entries.join('\n\n') || 'No consultations yet.'
  }
  if (key === 'old notes') return view.previousNotes.map(note => identify(view, note)).join('\n\n') || 'No earlier notebook.'
  if (key === 'sent') return view.sent.map(item => 'H+' + item.written + ' → ' + item.to + '\n' + item.body).join('\n\n') || 'No letters sent.'
  if (key === 'log') return view.history.map(item => 'H+' + item.written + ' · ' + item.from + '\n' + item.body).join('\n\n') || 'No letters opened.'
  if (key.startsWith('route ')) {
    const args = key.split(/\s+/)
    const name = Object.keys(view.latest).find(name => name.toLowerCase().split(' ').includes(args[1]!))
    const port = Object.keys(view.universe.locations).find(port => port.toLowerCase() === args[2])
    if (!name || !port) throw new Error('Use route <surname> <port> after opening a chart or report.')
    return renderRoute(view, name, port, args.includes('direct'), args.includes('forced'))
  }
  return 'mail · map · notes · old notes · consultations · sent · log · route <surname> <port> [direct] [forced]\n' +
    'remember <text> · forget <number> · unpin · pause · resume · wait <hours> · quit'
}
