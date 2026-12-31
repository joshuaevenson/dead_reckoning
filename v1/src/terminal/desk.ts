/** Navigate correspondence without interpreting the player's prose or seeing hidden positions. */
import type { DraftSource, Letter, Meeting } from '../actors/records.js'
import { meetAdvisors } from '../actors/council.js'
import { askAide, dictate, earlierFighting, playerBriefing, readLetter, sign, signAll, type Briefing } from '../actors/human.js'
import type { Models } from '../model.js'
import type { Session } from '../session.js'
import { courier } from '../actors/timing.js'
import { duration, fieldReport, localStrength, renderMap, renderRoute } from './map.js'
import { identify, intelligenceNotes, notebookChanges, titles } from './notebook.js'
import { dossierLines, recordLine } from './intelligence.js'
import { layout } from './paper.js'

/** Identify the writer by the role known when the letter was sent. */
function sender(view: Briefing, letter: Letter) {
  const contact = view.contacts.find(person => person.name === letter.from)
  const role = letter.type === 'report' && letter.fix.precise ? 'Scout' : contact && titles[contact.role]
  return role ? letter.from + ' · ' + role : letter.from
}

/** Keep the original field artifact accessible even when a later fix has superseded it. */
function renderLetter(view: Briefing, index: number, archive = false) {
  const letter = view.history[index]!
  const lines = []
  if (archive || letter.written !== view.hour) lines.push('Written H+' + letter.written + '   ·   Received H+' + letter.received, '')
  lines.push(letter.body)
  if (letter.type === 'intelligence') {
    lines.push('', 'Intelligence packet', ...dossierLines(view, letter.dossier))
    if (letter.records.length) lines.push('', 'Commercial circulars', ...letter.records.map(recordLine))
  }
  if (letter.type === 'report') {
    lines.push('', fieldReport(view.universe, letter.from, letter.fix))
    if (archive) return lines.join('\n')
    const count = localStrength(view, letter.fix)
    if (count) lines.push(count)
    for (const [name, fix] of earlierFighting(view, index)) {
      lines.push(name + ' reported fighting in this sector at H+' + fix.observed + '.')
    }
  }
  return lines.join('\n')
}

/** Keep the speaker and role together on the original minutes and in the writing notebook. */
function remarks(meeting: Meeting) {
  return meeting.opinions.map(item =>
    item.name + ' · ' + titles[item.role] + ' — ' + item.recommendation).join('\n\n')
}

/** The reference stays on the desk and is never appended to an outgoing letter. */
function referenceText(view: Briefing, source: DraftSource) {
  switch (source.type) {
    case 'desk': return ''
    case 'letter': return 'From ' + sender(view, view.history[source.index]!) + '\n\n' + renderLetter(view, source.index)
    case 'meeting': return 'Council H+' + source.meeting.hour + ' · ' + source.meeting.question + '\n\n' + remarks(source.meeting)
    case 'answer': return 'Your aide\n' + source.text
  }
}

/** Slow work that can run while the player continues to use the desk. */
export type DeskTask = {
  type: 'advance'
  hours: number
}

export class Desk {
  page: 'home' | 'mail' | 'choose' | 'write' | 'sign' | 'ask' | 'answer' | 'archive' | 'meeting' | 'question' | 'drafts' = 'home'
  index = -1
  private changes = ''
  private liveMeeting: Meeting | undefined
  private dictationSheet: number | undefined
  private draftIndex = -1
  private reference: DraftSource = { type: 'desk' }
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
  overlay: 'notes' | 'chart' | 'intelligence' | 'orders' | undefined

  /** Keep the reader’s position even when the dictation controls change the page size. */
  private get dictating() {
    return this.dictationSheet !== undefined
  }

  /** Free text may contain a word that is also a desk shortcut. */
  get composing() {
    return this.dictating || this.page === 'write' || this.page === 'ask' || this.page === 'question'
  }

  /** Dictation and personal notes are available where the general is reading or thinking. */
  private get atDesk() {
    return ['home', 'mail', 'meeting', 'answer'].includes(this.page)
  }

  /** Keep the source paper within reach when the general starts writing. */
  private source(view: Briefing): DraftSource {
    if (this.page === 'mail') return {
      type: 'letter',
      index: this.index,
    }
    if (this.page === 'meeting' && view.meeting) return {
      type: 'meeting',
      meeting: view.meeting,
    }
    if (this.page === 'answer') return {
      type: 'answer',
      text: this.answer,
    }
    return { type: 'desk' }
  }

  /** The whole letter workflow shares a notebook, including address selection and signing. */
  private get writing() {
    return !this.overlay && (this.page === 'choose' || this.page === 'write' || this.page === 'sign')
  }

  /** Keep controls and the notebook on every page, including the signing page. */
  render(session: Session, columns = 80, rows = 30) {
    const view = playerBriefing(session.campaign)
    const width = Math.max(24, Math.min(80, columns - 4))
    const meeting = this.liveMeeting ?? view.meeting
    const letter = view.history[this.index]
    const composing = this.composing
    let title = 'Your desk · General ' + view.general + ' · ' + view.name
    const mail = view.unread ? view.unread + ' unread' : this.preparing ? 'Preparing dispatches…' : 'All letters read'
    const couriers = view.couriers + (view.couriers === 1 ? ' courier' : ' couriers')
    const capacity = view.couriers + '/' + (view.couriers + view.pending.length) + ' couriers free'
    const away = view.pending.length ? 'Away to ' + view.pending.map(order => order.to + ' H+' + order.written).join(', ') : ''
    const blocked = !view.couriers ? 'All couriers away. Open replies to free them.'
      : this.advancing ? 'Sign when the turn finishes.' : ''
    let content = mail + '    ·    ' + couriers + ' available'
    const write = view.drafts.length ? 'Write (' + view.drafts.length + ')' : 'Write'
    let keys = '[1] Communications   [2] ' + write + '   [3] Ask aide   [6] Meet advisors\n[M] Map    [4] Advance 4h    [5] ' +
      (session.paused ? 'Resume' : 'Pause') + '    [0] Save & quit    [help] More'
    if (width < 55) {
      title = 'Gen. ' + view.general
      content = mail + ' · ' + couriers
      keys = '[1] Mail  [2] ' + write + '\n[3] Ask aide  [6] Council\n[4] +4h  [5] ' +
        (session.paused ? 'Resume' : 'Pause') + '  [0] Quit\n[M] Map  [help] More'
    }
    if (this.overlay === 'notes') {
      title = 'Notebook'
      content = ''
      keys = '[B] Back    [H] Home'
    } else if (this.overlay === 'orders') {
      title = 'Orders from the admiral'
      content = view.orders.slice().reverse().map(letter =>
        sender(view, letter) + ' · H+' + letter.written + '\n' + letter.body).join('\n\n') || 'No orders opened yet.'
      keys = '[B] Back    [H] Home'
    } else if (this.overlay === 'intelligence') {
      title = 'Intelligence · Opened reports'
      content = intelligenceNotes(view, true).join('\n\n') || 'No intelligence filed yet.'
      keys = '[B] Back    [H] Home'
    } else if (this.overlay === 'chart') {
      title = 'Campaign map · Latest reports'
      content = renderMap(view)
      keys = '[B] Back    [H] Home'
    } else if (this.page === 'mail' && letter) {
      const total = view.history.length + view.unread
      title = 'Letter ' + (this.index + 1) + '/' + total + '  ·  ' + 'From ' + sender(view, letter)
      content = renderLetter(view, this.index)
      keys = (this.index + 1 === total ? '[Enter] Home' : '[Enter] Next') +
        '    [P] Prev    [M] Map    [W] ' + write + '    [A] Ask aide    [H] Home'
    } else if (this.page === 'drafts') {
      title = 'Writing · ' + capacity + ' · ' + view.drafts.length + ' pending'
      const needed = new Set(view.drafts.map(draft => draft.to)).size
      const drafts = view.drafts.map((draft, index) => {
        const waiting = view.pending.some(order => order.to === draft.to)
        return '[' + (index + 1) + '] ' + draft.to + ' · H+' + draft.written +
          (waiting ? ' · follow-up' : '') + '\n' + draft.body
      }).join('\n\n') || 'No unsigned letters.'
      const shortage = needed > view.couriers && view.couriers > 0
        ? 'Sending all needs ' + needed + ' couriers. Choose which letter goes first.' : ''
      const status = [shortage, blocked, away].filter(Boolean).join('\n')
      content = [status, drafts].filter(Boolean).join('\n\n')
      keys = (view.drafts.length ? 'Number to review   ' : '') +
        (blocked || shortage || !needed ? '' : '[S] Sign & send all   ') + '[C] Compose new   [H] Home'
    } else if (this.page === 'choose') {
      title = 'Choose a recipient · ' + capacity
      const contacts = view.contacts.map((contact, i) => {
        const role = view.scouts.includes(contact.name) ? 'Scout · give a route to watch' : titles[contact.role]
        const unit = view.latest[contact.name]?.unit ?? role
        return '[' + (i + 1) + '] ' + contact.name.padEnd(15) + unit + (contact.waiting ? ' · awaiting reply' : '')
      }).join('\n')
      content = [blocked, away, contacts].filter(Boolean).join('\n')
      keys = 'Choose a number    [H] Home'
    } else if (this.page === 'write' || this.page === 'sign') {
      title = (this.page === 'write' ? 'Draft' : 'Review letter') + ' to ' + this.recipient + ' · ' + capacity
      const report = view.latest[this.recipient]
      const location = report?.position ?? view.universe.locations[view.depot]!
      const timing = courier(view.hour, view.universe.locations[view.depot]!, location)
      const estimate = report
        ? `Courier ~${duration(timing.delivered - view.hour)} · review H+${timing.reviewed} · based on H+${report.observed}`
        : 'HQ delivery H+' + timing.delivered
      const pending = view.pending.filter(order => order.to === this.recipient).at(-1)
      const prior = pending ? ' · prior letter H+' + pending.written : ''
      content = [estimate + prior, this.body].filter(Boolean).join('\n\n')
      const exit = this.draftIndex < 0 ? '[H] Discard    [B] Save draft' : '[X] Discard    [B] Keep draft'
      keys = this.page === 'write' ? 'Write freely. Press Enter to review.    /cancel to return'
        : (blocked ? blocked + '\n' : '[1] Sign & send    ') + '[2] Add a line    [3] Rewrite    ' + exit
    } else if (this.page === 'ask' || this.page === 'answer') {
      title = this.page === 'answer' ? 'Your aide    ·    Saved in consultations' : 'Your aide'
      content = this.page === 'answer' ? identify(view, this.answer) : 'Ask your aide' + (letter ? ' about the letter from ' + letter.from : '')
      keys = this.page === 'ask' ? 'Ask a question or give an instruction.    /cancel to return'
        : '[S] Pin answer    [A] Ask aide    [W] ' + write + '    [B] Back    [H] Home'
    } else if ((this.liveMeeting || this.page === 'meeting') && meeting) {
      title = meeting.hour === view.hour ? 'Council' : 'Council held H+' + meeting.hour
      content = remarks(meeting)
      const topic = meeting.question
      if (title.length + topic.length + 20 <= width) title += '   ' + topic
      else content = topic + '\n\n' + content
      keys = this.liveMeeting ? 'Council in session…' : '[Q] Ask council   [W] ' + write + '   [H] Home   Type minutes to reread'
    } else if (this.page === 'question') {
      title = 'Ask the council'
      content = 'What should the advisors consider?'
      keys = 'Enter your question    /cancel to return'
    } else if (this.page === 'archive') {
      title = 'Desk records'
      content = this.answer
      keys = '[A] Ask aide    [W] ' + write + '    [H] Home'
    }
    if (!this.overlay && this.atDesk && !this.liveMeeting) {
      keys += width < 55 ? '\n[D] Dictate  [I] Intel\n[O] Orders  note <text>'
        : '\n[D] Dictate to aide   [I] Intel   [O] Orders   note <text> to save a thought'
      if (this.dictating) keys = 'Type your plan. Enter to propose letters.   /cancel to return'
    }
    const status = this.advancing ? 'Updating campaign…' : session.paused ? 'Paused' : ''
    const page = layout(view, {
      header: [title, 'H+' + view.hour, status].filter(Boolean).join(width < 55 ? ' · ' : '    ·    '),
      home: !this.overlay && !this.liveMeeting && this.page === 'home',
      content,
      notice: this.notice,
      keys,
      composing: composing && !this.overlay,
      notesOpen: this.overlay === 'notes',
      spacious: !this.overlay && !this.liveMeeting && (this.page === 'home' || this.writing || (composing && !this.dictating)),
      writing: this.writing,
      reference: this.writing ? referenceText(view, this.reference) : '',
      letterSheet: this.letterSheet,
      noteLine: this.noteLine,
      reading: !this.overlay && !this.liveMeeting && this.page === 'mail',
      changes: this.changes,
      sheet: this.sheet,
    }, width, rows)
    this.noteLine = page.noteLine
    this.letterSheet = page.letterSheet
    this.sheet = page.sheet
    this.more = page.more
    return page.text
  }

  /** A requested meeting waits for the current turn. A failed round leaves the prior minutes intact. */
  private async convene(session: Session, models: Models, question: string, redraw?: () => void) {
    this.sheet = 0
    this.notice = 'Meeting with your advisors…'
    redraw?.()
    await this.advancing
    try {
      await meetAdvisors(session.campaign, models, question, meeting => {
        this.notice = ''
        this.liveMeeting = meeting
        redraw?.()
      }, this.page === 'question')
    } finally {
      this.liveMeeting = undefined
    }
    this.page = 'meeting'
    this.index = -1
    this.sheet = 0
  }

  /** Keep navigation shortcuts out of free text, including letters consisting of a single word. */
  async respond(session: Session, text: string, models: Models, redraw?: () => void): Promise<DeskTask | void> {
    const game = session.campaign
    const view = playerBriefing(game)
    const key = text.trim().toLowerCase()
    const composing = !this.overlay && this.composing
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
      this.dictationSheet = undefined
      this.page = 'home'
    }
    const notes = composing ? key === '/notes' : key === 'n' || key === 'notes'
    const chart = !composing && (key === 'm' || key === 'map')
    const intelligence = composing ? key === '/intel' : key === 'i' || key === 'intel'
    const orders = composing ? key === '/orders' : key === 'o' || key === 'orders'
    if (notes || chart || intelligence || orders) {
      this.returnSheet = this.sheet
      this.sheet = 0
      this.overlay = notes ? 'notes' : chart ? 'chart' : orders ? 'orders' : 'intelligence'
      return
    }
    if (this.dictationSheet !== undefined) {
      if (key === '/cancel') {
        this.sheet = this.dictationSheet
        this.dictationSheet = undefined
        return
      }
      if (!key) return
      const source = this.source(view)
      this.notice = 'Your aide is preparing drafts…'
      redraw?.()
      await this.advancing
      const { reply, count } = await dictate(game, text, source, models)
      this.sheet = this.dictationSheet
      this.dictationSheet = undefined
      this.notice = reply || (count ? '' : 'No letters proposed.')
      return
    }
    if (this.atDesk && (key === 'd' || key === 'dictate')) {
      this.dictationSheet = this.sheet
      return
    }
    if (!composing && (key.startsWith('note ') || key.startsWith('remember '))) {
      game.reminders.push(text.trim().slice(key.indexOf(' ') + 1).trim())
      this.notice = 'Saved with your notes.'
      return
    }
    if (!this.writing) this.sheet = 0
    if (this.page === 'question') {
      if (key === '/cancel') this.page = 'meeting'
      else if (key) await this.convene(session, models, text, redraw)
      return
    }
    if (this.page === 'write' || this.page === 'ask') {
      if (key === '/cancel') {
        this.sheet = 0
        if (this.page === 'write' && this.draftIndex >= 0) this.page = 'drafts'
        else this.page = this.page === 'ask' && this.index >= 0 ? 'mail' : 'home'
      } else if (key && this.page === 'ask') {
        await this.advancing
        this.answer = await askAide(game, text, this.index, models)
        this.page = 'answer'
      } else if (key) {
        this.body = this.body ? this.body + '\n' + text : text
        if (this.draftIndex >= 0) view.drafts[this.draftIndex]!.body = this.body
        this.page = 'sign'
      }
      return
    }
    const finished = this.page === 'meeting' && !key || this.page === 'mail' && (key === '' || key === 'next') &&
      this.index + 1 === view.history.length && !view.unread
    if (finished || key === 'h' || key === 'home' || key === 'brief') {
      this.sheet = 0
      this.page = 'home'
      this.index = -1
    } else if (this.page === 'drafts' && key === 's' && view.drafts.length) {
      if (this.advancing || !view.couriers) {
        this.notice = 'Nothing sent. Drafts kept.'
        return
      }
      const recipients = signAll(game)
      this.notice = 'Sent to ' + recipients.join(', ') + '.'
      this.page = 'home'
      this.index = -1
    } else if (this.page === 'drafts' && key === 'c') {
      this.page = 'choose'
    } else if (this.page === 'drafts') {
      const index = Number(key) - 1
      const draft = view.drafts[index]
      if (!draft) throw new Error('Choose a draft number.')
      this.draftIndex = index
      this.reference = draft.source
      this.noteLine = undefined
      this.letterSheet = 0
      this.recipient = draft.to
      this.body = draft.body
      this.page = 'sign'
    } else if (this.page === 'choose') {
      const contact = view.contacts[Number(key) - 1]
      if (!contact) throw new Error('Choose a recipient by number.')
      this.letterSheet = 0
      this.recipient = contact.name
      this.body = ''
      this.page = 'write'
    } else if (this.page === 'sign') {
      if (key === '1') {
        this.letterSheet = 0
        // A turn replaces the packet list. Never block input or post to the outgoing snapshot.
        if (this.advancing || !view.couriers) {
          this.notice = 'Nothing sent. Press B to keep this draft.'
          return
        }
        sign(game, this.recipient, this.body)
        this.notice = 'Courier dispatched to ' + this.recipient + '.'
        this.sheet = 0
        if (this.draftIndex >= 0) view.drafts.splice(this.draftIndex, 1)
        this.page = this.draftIndex >= 0 && view.drafts.length ? 'drafts' : 'home'
        this.draftIndex = -1
        this.index = -1
      } else if (key === 'b' || (key === 'x' && this.draftIndex >= 0)) {
        if (this.draftIndex < 0) {
          game.drafts ??= []
          game.drafts.push({
            to: this.recipient,
            body: this.body,
            source: this.reference,
            written: view.hour,
          })
        } else if (key === 'x') view.drafts.splice(this.draftIndex, 1)
        this.draftIndex = -1
        this.sheet = 0
        this.page = game.drafts?.length ? 'drafts' : 'home'
      } else if (key === '2' || key === '3') {
        if (key === '3') this.body = ''
        this.page = 'write'
      }
    } else if (key === '6' || key === 'council') {
      await this.convene(session, models, 'What should we do now, and what can wait?', redraw)
    } else if (key === 'minutes') {
      if (!view.meeting) throw new Error('No minutes yet. Press 6 to meet your advisors.')
      this.page = 'meeting'
      this.index = -1
    } else if (key === 'q' && this.page === 'meeting') {
      this.page = 'question'
    } else if (key === 'a' || key === '3') {
      this.page = 'ask'
    } else if (this.page === 'answer' && key === 's') {
      game.pinned = this.answer
      this.notice = 'Pinned to your desk.'
    } else if (this.page === 'answer' && key === 'b') {
      this.page = this.index < 0 ? 'home' : 'mail'
    } else if (key === 'w' || key === '2' || key === 'r' || key === 'drafts') {
      this.reference = this.source(view)
      this.draftIndex = -1
      this.noteLine = undefined
      this.letterSheet = 0
      this.page = view.drafts.length || key === 'r' || key === 'drafts' ? 'drafts' : 'choose'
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
  if (key === 'log') return view.history.map((item, index) => 'From ' + sender(view, item) + '\n' + renderLetter(view, index, true)).join('\n\n') || 'No letters opened.'
  if (key.startsWith('route ')) {
    const args = key.split(/\s+/)
    const name = Object.keys(view.latest).find(name => name.toLowerCase().split(' ').includes(args[1]!))
    const port = Object.keys(view.universe.locations).find(port => port.toLowerCase() === args[2])
    if (!name || !port) throw new Error('Use route <surname> <port> after opening a chart or report.')
    return renderRoute(view, name, port, args.includes('direct'), args.includes('forced'))
  }
  return 'mail · map · intel · council · minutes · dictate · drafts · notes · old notes · consultations · sent · log · route <surname> <port> [direct] [forced]\n' +
    'remember <text> · forget <number> · unpin · pause · resume · wait <hours> · quit'
}
