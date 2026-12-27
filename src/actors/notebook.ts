/** The aide keeps a saved notebook. Only mail the player opens can change its intelligence. */
import { createActor, type HeadquartersState } from './common.js'
import { pendingNote, secretaryNote } from './correspondence.js'
import { duration } from './estimates.js'
import type { Briefing } from './human.js'

type AideMessage =
  | { type: 'opened' | 'clock' | 'sent', view: Briefing }
  | { type: 'officer', callsign: string, text: string }
  | { type: 'remember' | 'pin', text: string }
  | { type: 'forget', id: number }

/** Refresh travel estimates and replace the old order record when its reply is opened. */
function updateMovements(book: Record<string, string>, view: Briefing) {
  for (const { callsign, name, reserve } of view.roster) {
    const report = view.latest[callsign]
    if (!report) continue
    const role = reserve ? ' (reserve)' : ''
    const order = view.pending.find(item => item.corps === callsign)
    const stamp = report.observed < view.hour ? ' · as of +' + duration(report.observed) : ''
    book['corps.' + callsign] = `${callsign} · ${name}${role} · ${secretaryNote(view, callsign)}${stamp}`
    const key = 'order.' + callsign
    if (order) book[key] = 'Awaiting reply · ' + pendingNote(view, order)
    else delete book[key]
  }
}

/** File a letter once. Newer observations take precedence over late couriers. */
function fileLetter(book: Record<string, string>, view: Briefing) {
  if (view.readCount === 1) book.mission = 'Secure ' + view.objective.location + ' and keep the passage open.'
  const newest = view.mail.at(-1)
  if (newest && 'type' in newest) {
    if (view.ports[newest.port]?.observed === newest.observed) {
      const outcome = newest.outcome === 'lost' ? 'Enemy occupation' : 'In our hands'
      book['port.' + newest.port] = `${newest.port} · ${outcome} reported at +${duration(newest.observed)}`
    }
    return
  }
  if (newest?.contact) book.contact = `${newest.corps} Corps sighted ${newest.contact} at +${duration(newest.observed)}.`
  const { supply, chiefOfStaff } = view.advice
  if (supply) book.counsel = 'Supply · ' + supply
  else if (chiefOfStaff && !view.pending.length) book.counsel = 'Arden · ' + chiefOfStaff.split(/(?<=\.) /)[0]
}

/** Process local requests in the general's presence using the same mailbox as other actors. */
export function tellAide(post: HeadquartersState, message: AideMessage) {
  const book = post.notebook
  const aide = createActor<AideMessage>([], batch => {
    for (const request of batch) {
      switch (request.type) {
        case 'opened':
          fileLetter(book, request.view)
          updateMovements(book, request.view)
          break
        case 'sent':
          delete book.counsel
          updateMovements(book, request.view)
          break
        case 'clock':
          updateMovements(book, request.view)
          break
        case 'remember': {
          const id = post.nextNote++
          book['note.' + id] = '#' + id + ' ' + request.text
          break
        }
        case 'forget':
          if (!book['note.' + request.id]) throw new Error('No personal note with that number.')
          delete book['note.' + request.id]
          break
        case 'officer':
          post.notes[request.callsign] = request.text
          if (request.text) book['officer.' + request.callsign] = request.callsign + ' Corps · ' + request.text
          else delete book['officer.' + request.callsign]
          break
        case 'pin':
          if (request.text) book.pin = 'Pinned · ' + request.text
          else delete book.pin
      }
    }
  })
  aide.receive(message)
  aide.run()
}
