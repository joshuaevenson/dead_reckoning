/** Navigate correspondence without interpreting the player's prose or seeing hidden positions. */
import { askAide, playerBriefing, readLetter, sign, type Briefing } from '../actors/human.js'
import { estimateHours, planRoute } from '../engine/movement.js'
import type { Models } from '../model.js'
import type { Session } from '../session.js'
import { advanceSimulation } from '../simulation.js'
import { describePosition, renderMap, renderRoute } from './map.js'

/** Preserve the original enclosure and distinguish an estimate from a confirmed arrival. */
function renderLetter(view: Briefing, index: number) {
  const letter = view.history[index]!
  const lines = [
    'From ' + letter.from + '    ·    written H+' + letter.written + '    ·    received H+' + letter.received,
    letter.body,
  ]
  if (letter.type === 'chart') lines.push(renderMap({
    ...view,
    latest: letter.chart,
    ports: {},
  }, true))
  const reports = letter.type === 'chart' ? letter.chart : letter.type === 'report' ? { [letter.from]: letter.fix } : {}
  for (const [name, fix] of Object.entries(reports)) {
    const { destination, direct, forced, type } = fix.course
    const legs = planRoute(view.universe, fix.position, destination, direct)
    const eta = fix.observed + estimateHours(view.universe, fix.position, legs, forced)
    const course = fix.moving ? ' → ' + destination + (fix.engaged ? ' · fighting' : ' · est. H+' + eta) : ''
    lines.push(name + ' · ' + type + ' · ' + describePosition(view.universe, fix.position) + course + ' · stores ' + fix.supply)
  }
  lines.push('', 'Your aide    ' + letter.context)
  return lines.join('\n')
}

/** Keep personal reminders separate from the aide's revisable assessment. */
function notebook(view: Briefing) {
  const notes = [...view.notes, ...view.reminders.map((text, i) => (i + 1) + '. ' + text), view.pinned].filter(Boolean)
  return notes.length ? '\n\nAIDE’S NOTES\n' + notes.join('\n') : ''
}

export class Desk {
  page: 'home' | 'mail' | 'choose' | 'write' | 'sign' | 'ask' | 'answer' | 'archive' = 'home'
  index = -1
  recipient = ''
  body = ''
  answer = ''
  notice = ''

  /** Keep controls and the notebook on every page, including the signing page. */
  render(session: Session) {
    const view = playerBriefing(session.campaign)
    const header = view.name + '    ·    H+' + view.hour + (session.paused ? '    ·    Paused' : '')
    const letter = view.history[this.index]
    let content = view.unread + ' sealed communications    ·    ' + view.couriers + ' couriers available'
    let keys = '[1] Communications    [2] Write a letter    [3] Ask your aide\n[4] Advance 4h    [5] ' +
      (session.paused ? 'Resume' : 'Pause') + '    [0] Save & quit    [help] More'
    if (this.page === 'mail') {
      content = renderLetter(view, this.index)
      keys = '[Enter] Next    [P] Previous    [W] Write    [A] Ask aide    [H] Home'
    } else if (this.page === 'choose') {
      content = 'To whom?\n' + view.contacts.map((contact, i) =>
        '[' + (i + 1) + '] ' + contact.name + ' · ' + contact.role + (contact.waiting ? ' · awaiting reply' : '')).join('\n')
      keys = 'Choose a number    [H] Home'
    } else if (this.page === 'write' || this.page === 'sign') {
      content = 'To ' + this.recipient + '\n' + this.body
      keys = this.page === 'write' ? 'Write freely. Press Enter to review.    /cancel to discard'
        : '[1] Sign & send    [2] Add a line    [3] Rewrite    [H] Discard'
    } else if (this.page === 'ask' || this.page === 'answer') {
      content = this.page === 'answer' ? this.answer : 'Ask your aide' + (letter ? ' about the letter from ' + letter.from : '')
      keys = this.page === 'ask' ? 'Ask a question or give an instruction.    /cancel to return'
        : '[S] Pin answer    [A] Ask aide    [B] Back    [H] Home'
    } else if (this.page === 'archive') {
      content = this.answer
      keys = '[A] Ask aide    [W] Write    [H] Home'
    }
    return [header, content, this.notice, keys].filter(Boolean).join('\n\n') + notebook(view)
  }

  /** Keep navigation shortcuts out of free text, including letters consisting of a single word. */
  async respond(session: Session, text: string, models: Models) {
    this.notice = ''
    const game = session.campaign
    const view = playerBriefing(game)
    const key = text.trim().toLowerCase()
    if (this.page === 'write' || this.page === 'ask') {
      if (key === '/cancel') {
        this.page = this.page === 'ask' && this.index >= 0 ? 'mail' : 'home'
      } else if (key && this.page === 'ask') {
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
      await readLetter(game, next, models)
      this.index = next
      this.page = 'mail'
    } else if (key === '4' || key.startsWith('wait ')) {
      const hours = key === '4' ? 4 : Number(key.slice(5))
      await advanceSimulation(game, hours, models)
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
  if (key === 'map') return renderMap(view)
  if (key === 'sent') return view.sent.map(item => 'H+' + item.written + ' → ' + item.to + '\n' + item.body).join('\n\n') || 'No letters sent.'
  if (key === 'log') return view.history.map(item => 'H+' + item.written + ' · ' + item.from + '\n' + item.body).join('\n\n') || 'No letters opened.'
  if (key.startsWith('route ')) {
    const args = key.split(/\s+/)
    const name = Object.keys(view.latest).find(name => name.toLowerCase().split(' ').includes(args[1]!))
    const port = Object.keys(view.universe.locations).find(port => port.toLowerCase() === args[2])
    if (!name || !port) throw new Error('Use route <surname> <port> after opening a chart or report.')
    return renderRoute(view, name, port, args.includes('direct'), args.includes('forced'))
  }
  return 'mail · map · sent · log · route <surname> <port> [direct] [forced]\n' +
    'remember <text> · forget <number> · unpin · pause · resume · wait <hours> · quit'
}
