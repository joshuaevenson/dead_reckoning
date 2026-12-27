/** Manage temporary desk interactions. Reading and signing are the only actions that file mail. */
import { ask, dictate, type Exchange, type Model } from '../actors/assistant.js'
import { letterAt } from '../actors/desk.js'
import { instructAide, openLetter, openingLetters, pinAnswer, playerBriefing } from '../actors/human.js'
import type { Session } from '../session.js'
import { heading, paragraph, renderBriefing, renderLetter } from './briefing.js'
import { dispatch, menu, runCommand } from './commands.js'
import { chooseDraft, renderDraft, type Draft } from './orders.js'

type Page =
  | { type: 'home' }
  | { type: 'letter', index: number }
  | { type: 'draft', draft: Draft }
  | { type: 'write' }
  | { type: 'ask', conversation: Exchange[], letterIndex: number | undefined }

/** Keep the current page and unsigned text out of campaign saves. */
export class Desk {
  private page: Page = { type: 'home' }

  /** Bind the aide to the optional model chosen by the player. */
  constructor(private readonly model?: Model) {}

  /** Display the controls for the current piece of correspondence. */
  controls(session: Session) {
    switch (this.page.type) {
      case 'home': return menu(session).text
      case 'letter': {
        const { index } = this.page
        const more = index + 1 < playerBriefing(session.campaign).letterCount
        const controls = [more ? '[Enter] Next letter' : '[Enter] Back to desk']
        if (index) controls.push('[P] Previous')
        if (index > 0) controls.push('[W] Write')
        controls.push('[A] Ask aide', '[H] Home')
        return controls.join('   ')
      }
      case 'draft': return '[0] Discard draft    [H] Home'
      case 'write': return '[Enter] Guided order    [H] Home'
      case 'ask': {
        const pin = this.page.conversation.length ? '[S] Pin answer   ' : ''
        const back = this.page.letterIndex === undefined ? '' : '[B] Back to letter   '
        return pin + back + '[W] Write    [H] Home'
      }
    }
  }

  /** Choose a prompt suited to reading, dictating or conversing. */
  prompt() {
    switch (this.page.type) {
      case 'ask': return 'You › '
      case 'write': return 'Dictate › '
      case 'draft': return 'Choose › '
      case 'letter': return 'Letter › '
      case 'home': return 'Desk › '
    }
  }

  /** Reserve zero for leaving the game only where the menu labels it that way. */
  atHome() {
    return this.page.type === 'home'
  }

  /** Show a dated enclosure exactly as it was filed. */
  private read(session: Session, index: number) {
    openLetter(session.campaign, index)
    this.page = {
      type: 'letter',
      index,
    }
    return renderLetter(playerBriefing(session.campaign, index < openingLetters), index, session.campaign.world.hour > 0)
  }

  /** Show a draft without sending it. */
  private prepare(session: Session, draft: Draft) {
    const text = renderDraft(playerBriefing(session.campaign), draft)
    this.page = {
      type: 'draft',
      draft,
    }
    return text
  }

  /** Navigate the desk or pass an explicit command to the campaign. */
  async respond(session: Session, text: string): Promise<string> {
    const { campaign } = session
    const view = playerBriefing(campaign)
    const page = this.page
    const line = this.atHome() ? menu(session).choices.get(text) ?? text : text
    const key = line.toLowerCase()
    if (['h', 'home', 'brief', 'cancel', '0'].includes(key)) {
      this.page = { type: 'home' }
      return renderBriefing(view, session.paused)
    }
    if (page.type === 'ask' || page.type === 'home') {
      const officerNote = key.startsWith('note ') && view.roster.some(post => post.callsign.toLowerCase() === key.split(/\s+/)[1])
      if (page.type === 'ask' || !officerNote) {
        const receipt = instructAide(campaign, line)
        if (receipt) return receipt
      }
    }
    if (page.type === 'letter') {
      if (['', 'n', 'next'].includes(key)) {
        if (page.index + 1 < view.letterCount) return this.read(session, page.index + 1)
        this.page = { type: 'home' }
        return renderBriefing(view, session.paused)
      }
      if (key === 'p' || key === 'previous') return this.read(session, Math.max(0, page.index - 1))
    }
    if (page.type === 'draft') {
      const next = chooseDraft(view, page.draft, line)
      if ('step' in next) return this.prepare(session, next)
      const receipt = dispatch(session, next)
      this.page = { type: 'home' }
      return receipt
    }
    if (page.type === 'write') {
      if (!line) return this.prepare(session, { step: 'officer' })
      const order = await dictate(view, line, this.model)
      if (view.pending.some(item => item.corps === order.corps)) throw new Error('Read the reply from this officer before sending another order.')
      return this.prepare(session, {
        step: 'confirm',
        order,
      })
    }
    if (page.type === 'ask' && key !== 'w' && key !== 'write' && line) {
      const index = page.letterIndex
      if (index !== undefined && key === 'b') return this.read(session, index)
      const last = page.conversation.at(-1)
      if (last && key === 's') {
        pinAnswer(campaign, last.answer)
        this.page = { type: 'home' }
        return renderBriefing(playerBriefing(campaign), session.paused)
      }
      const letter = index === undefined ? undefined : letterAt(playerBriefing(campaign, index < openingLetters), index)
      const answer = await ask(view, line, page.conversation, this.model, letter)
      page.conversation.push({
        question: line,
        answer,
      })
      return heading('You') + '\n' + paragraph(line) + '\n\n' + heading('Aide') + '\n' + answer.split('\n').map(paragraph).join('\n')
    }

    this.page = { type: 'home' }
    if (key === 'unpin') {
      pinAnswer(campaign, '')
      return renderBriefing(playerBriefing(campaign), session.paused)
    }
    if (key === 'mission') return this.read(session, 0)
    if (['mail', 'communications', 'letters'].includes(key)) {
      return this.read(session, Math.min(view.readCount, view.letterCount - 1))
    }
    if (key === 'a' || key === 'ask' || key.startsWith('ask ')) {
      this.page = {
        type: 'ask',
        conversation: [],
        letterIndex: page.type === 'letter' ? page.index : undefined,
      }
      if (key.startsWith('ask ')) return this.respond(session, line.slice(4).trim())
      return heading('Your aide') + (this.model ? ' · Model configured' : ' · Local rules') +
        '\n\nGeneral, what would you like to know? I can consult the letters you have opened.\nTry “Who can reinforce us?” or “Remember to check the reserve.”'
    }
    if (key === 'w' || key === 'write' || key.startsWith('write ') || key === 'order') {
      if (view.readCount < 2) throw new Error('Open Communications and read the chart officer’s letter to locate your commanders.')
      if (view.pending.length >= view.couriers) throw new Error('All couriers are away. Check Communications for replies.')
      if (key === 'order') return this.prepare(session, { step: 'officer' })
      this.page = { type: 'write' }
      if (key.startsWith('write ')) return this.respond(session, line.slice(6).trim())
      const officer = view.roster[1] ?? view.roster[0]!
      return [
        heading('Write a letter') + (this.model ? ' · Model configured' : ' · Local rules'),
        '',
        'Address one officer and give one mission. I will prepare it for your signature.',
        'For example, “' + officer.name + ', secure ' + view.objective.location + '.”',
        '',
        view.roster.map(post => post.name + ' (' + post.callsign + ')').join('    '),
      ].join('\n')
    }
    return runCommand(session, line, Date.now())
  }
}
