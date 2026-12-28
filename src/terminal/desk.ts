/** Navigate correspondence without interpreting the player's prose or seeing hidden positions. */
import { askAide, playerBriefing, sign, type Briefing } from '../actors/human.js'
import type { Models } from '../model.js'
import type { Session } from '../session.js'
import { renderMap, renderPositions, renderRoute } from './map.js'
import { divider, layout, notebook } from './paper.js'

/** Separate the author's words from any field report and the aide's marginal note. */
function renderLetter(view: Briefing, index: number, width: number) {
  const letter = view.history[index]!
  const lines = []
  if (letter.written !== view.hour) lines.push('Written H+' + letter.written + '   ·   Received H+' + letter.received, '')
  lines.push(letter.body)
  if (letter.type === 'report') {
    lines.push('', renderPositions(view.universe, { [letter.from]: letter.fix }))
  }
  if (letter.context) lines.push('', divider(width, 'Your aide'), '', letter.context)
  return lines.join('\n')
}

const titles = {
  admiral: 'Fleet admiral',
  chief: 'Chief of staff',
  chart: 'Chart officer',
  officer: 'Field officer',
  commander: 'Commander',
  human: 'General',
  aide: 'Aide',
}

/** Slow work that can run while the player continues to use the desk. */
export type DeskTask =
  | { type: 'read', index: number }
  | { type: 'advance', hours: number }

export class Desk {
  page: 'home' | 'mail' | 'choose' | 'write' | 'sign' | 'ask' | 'answer' | 'archive' = 'home'
  index = -1
  recipient = ''
  body = ''
  answer = ''
  notice = ''
  advancing: Promise<void> | undefined
  annotating = new Set<number>()
  sheet = 0
  more = false
  returnSheet = 0
  overlay: 'notes' | 'chart' | undefined

  /** Keep controls and the notebook on every page, including the signing page. */
  render(session: Session, columns = 80, rows = 30) {
    const view = playerBriefing(session.campaign)
    const width = Math.max(24, Math.min(80, columns - 4))
    const letter = view.history[this.index]
    const composing = this.page === 'write' || this.page === 'ask'
    let title = 'Your desk    ·    ' + view.name
    let content = (view.unread ? view.unread + ' unread' : 'All letters read') +
      '    ·    ' + view.couriers + ' couriers available'
    let keys = '[1] Communications    [2] Write a letter    [3] Ask your aide\n[M] Chart    [4] Advance 4h    [5] ' +
      (session.paused ? 'Resume' : 'Pause') + '    [0] Save & quit    [help] More'
    if (width < 55) {
      keys = '[1] Mail    [2] Write    [3] Ask aide\n[M] Chart    [4] +4h    [5] ' +
        (session.paused ? 'Resume' : 'Pause') + '    [0] Quit    [help] More'
    }
    if (this.overlay === 'notes') {
      title = 'Notebook'
      content = notebook(view)
      keys = '[B] Back    [H] Home'
    } else if (this.overlay === 'chart') {
      const enclosed = this.page === 'mail' && letter?.type === 'chart'
      title = enclosed ? 'Chart from ' + letter.from + (letter.written === view.hour ? '' : '  ·  drawn H+' + letter.written) : 'Latest reports'
      content = renderMap(enclosed ? {
        ...view,
        latest: letter.chart,
        ports: {},
      } : view, width)
      keys = '[B] Back    [H] Home'
    } else if (this.page === 'mail' && letter) {
      const contact = view.contacts.find(person => person.name === letter.from)
      title = 'Letter ' + (this.index + 1) + '/' + (view.history.length + view.unread) +
        '    From ' + letter.from + (contact ? '  ·  ' + titles[contact.role] : '')
      content = renderLetter(view, this.index, width)
      if (this.annotating.has(this.index)) content += '\n\nYour aide is taking notes…'
      keys = '[Enter] Next    [P] Prev' + (letter.type === 'chart' ? '    [M] Chart' : '') +
        '    [W] Write    [A] Ask aide    [H] Home'
    } else if (this.page === 'choose') {
      title = 'Choose a recipient'
      content = view.contacts.map((contact, i) =>
        '[' + (i + 1) + '] ' + contact.name.padEnd(15) + titles[contact.role] + (contact.waiting ? ' · awaiting reply' : '')).join('\n')
      keys = 'Choose a number    [H] Home'
    } else if (this.page === 'write' || this.page === 'sign') {
      title = this.page === 'write' ? 'Draft' : 'Review letter'
      content = ('To ' + this.recipient + '\n\n' + this.body).trimEnd()
      keys = this.page === 'write' ? 'Write freely. Press Enter to review.    /cancel to discard'
        : '[1] Sign & send    [2] Add a line    [3] Rewrite    [H] Discard'
    } else if (this.page === 'ask' || this.page === 'answer') {
      title = 'Your aide'
      content = this.page === 'answer' ? this.answer : 'Ask your aide' + (letter ? ' about the letter from ' + letter.from : '')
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
      content,
      notice: this.notice,
      keys,
      composing: composing && !this.overlay,
      notesOpen: this.overlay === 'notes',
      spacious: !this.overlay && (this.page === 'home' || composing),
      reading: !this.overlay && this.page === 'mail',
      sheet: this.sheet,
    }, width, rows)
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
    if (key === (composing ? '/more' : '>') || (!key && !composing && this.more)) {
      this.sheet++
      return
    }
    if (key === (composing ? '/prev' : '<')) {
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
    this.returnSheet = this.sheet
    this.sheet = 0
    if (composing ? key === '/notes' : key === 'n' || key === 'notes') {
      this.overlay = 'notes'
      return
    }
    if (!composing && (key === 'm' || key === 'map')) {
      this.overlay = 'chart'
      return
    }
    if (this.page === 'write' || this.page === 'ask') {
      if (key === '/cancel') {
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
    if (key === 'h' || key === 'home' || key === 'brief') {
      this.page = 'home'
      this.index = -1
    } else if (this.page === 'choose') {
      const contact = view.contacts[Number(key) - 1]
      if (!contact || contact.waiting) throw new Error('Choose an available recipient.')
      this.recipient = contact.name
      this.body = ''
      this.page = 'write'
    } else if (this.page === 'sign') {
      if (key === '1') {
        await this.advancing
        sign(game, this.recipient, this.body)
        this.notice = 'Courier dispatched to ' + this.recipient + '. Type sent to reread your letter.'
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
      this.page = 'choose'
    } else if (key === '1' || key === 'mail' || this.page === 'mail' && ['', 'next', 'p'].includes(key)) {
      const first = view.unread ? view.history.length : view.history.length - 1
      const next = this.page === 'mail' ? this.index + (key === 'p' ? -1 : 1) : first
      if (next < 0 || next >= view.history.length + view.unread) {
        this.notice = 'No more letters in that direction.'
        return
      }
      this.index = next
      this.page = 'mail'
      if (view.history[next]?.context !== undefined) return
      return {
        type: 'read',
        index: next,
      }
    } else if (key === '4' || key.startsWith('wait ')) {
      const hours = key === '4' ? 4 : Number(key.slice(5))
      if (this.advancing) throw new Error('The campaign is already advancing.')
      return {
        type: 'advance',
        hours,
      }
    } else if (['5', 'pause', 'resume'].includes(key)) {
      await this.advancing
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
  if (key === 'sent') return view.sent.map(item => 'H+' + item.written + ' → ' + item.to + '\n' + item.body).join('\n\n') || 'No letters sent.'
  if (key === 'log') return view.history.map(item => 'H+' + item.written + ' · ' + item.from + '\n' + item.body).join('\n\n') || 'No letters opened.'
  if (key.startsWith('route ')) {
    const args = key.split(/\s+/)
    const name = Object.keys(view.latest).find(name => name.toLowerCase().split(' ').includes(args[1]!))
    const port = Object.keys(view.universe.locations).find(port => port.toLowerCase() === args[2])
    if (!name || !port) throw new Error('Use route <surname> <port> after opening a chart or report.')
    return renderRoute(view, name, port, args.includes('direct'), args.includes('forced'))
  }
  return 'mail · map · notes · sent · log · route <surname> <port> [direct] [forced]\n' +
    'remember <text> · forget <number> · unpin · pause · resume · wait <hours> · quit'
}
