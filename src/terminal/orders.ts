/** Guide the player through an ordinary dispatch without changing the campaign until confirmation. */
import type { Order } from '../actors/common.js'
import type { Briefing } from '../actors/human.js'
import { secretaryNote } from '../actors/correspondence.js'
import { heading } from './briefing.js'
import { renderRoute } from './map.js'

export type Draft =
  | { step: 'officer' }
  | { step: 'mission', corps: string }
  | { step: 'destination', corps: string, intent: 'secure' | 'scout' }
  | { step: 'confirm', order: Order }

const missions = ['secure', 'scout', 'return'] as const

/** Put the objective first while keeping every charted port available. */
function destinations(view: Briefing) {
  const objective = view.objective.location
  return [objective, ...Object.keys(view.universe.locations).filter(name => name !== objective)]
}

/** Keep the choices stable while couriers are in flight. */
export function renderDraft(view: Briefing, draft: Draft) {
  switch (draft.step) {
    case 'officer': {
      const lines = [heading('Who should receive the order?'), '']
      for (const [index, post] of view.roster.entries()) {
        const busy = view.pending.some(order => order.corps === post.callsign)
        const status = busy ? 'Awaiting reply' : secretaryNote(view, post.callsign)
        lines.push(`  [${index + 1}]  ${(post.name + ' · ' + post.callsign).padEnd(18)}${status}`)
      }
      lines.push('', `${view.couriers - view.pending.length} of ${view.couriers} couriers free. Each order uses one until a reply arrives.`)
      return lines.join('\n')
    }
    case 'mission':
      return [
        heading(`What should ${draft.corps} Corps do?`),
        '',
        '  [1] Secure   Move to a port and hold it against the enemy.',
        '  [2] Scout    Look for enemy forces and avoid battle.',
        '  [3] Return   Withdraw to ' + view.depot + ' to resupply.',
        '',
        'Only secure orders count toward holding ' + view.objective.location + '.',
      ].join('\n')
    case 'destination':
      return [
        heading(`Which port should ${draft.corps} Corps ${draft.intent}?`),
        '',
        ...destinations(view).map((name, index) => `  [${index + 1}]  ${name}` + (index === 0 ? '  ·  objective' : '')),
      ].join('\n')
    case 'confirm': {
      const { corps, intent, target, text, direct, forced } = draft.order
      const officer = view.roster.find(post => post.callsign === corps)!
      const report = view.latest[corps]
      const mission = intent === 'return' ? 'return to' : intent
      const notice = report?.intent === intent && report.target === target
        ? 'The last report already shows this mission. You can cancel with 0.'
        : 'The corps follows its current orders until the courier arrives.'
      return [
        heading('For your signature'),
        '',
        `  To ${officer.name} · ${corps} Corps`,
        '  ' + (text ?? `You are to ${mission} ${target}.`),
        '',
        heading('Your aide') + '   ' + [mission, target, direct && 'direct', forced && 'forced'].filter(Boolean).join(' '),
        '  ' + renderRoute(view, corps, target, direct, forced),
        '',
        notice,
        '',
        '  [1] Sign and send courier',
      ].join('\n')
    }
  }
}

/** Advance one prompt. A confirmed order goes through the same actor as a typed order. */
export function chooseDraft(view: Briefing, draft: Draft, choice: string): Draft | Order {
  const index = Number(choice) - 1
  switch (draft.step) {
    case 'officer': {
      const officer = view.roster[index]
      if (!officer) break
      if (view.pending.some(order => order.corps === officer.callsign)) {
        throw new Error('Awaiting a reply. Choose another officer or cancel to advance time.')
      }
      return {
        step: 'mission',
        corps: officer.callsign,
      }
    }
    case 'mission': {
      const intent = missions[index]
      if (!intent) break
      if (intent === 'return') return confirmation(draft.corps, intent, view.depot)
      return {
        step: 'destination',
        corps: draft.corps,
        intent,
      }
    }
    case 'destination': {
      const target = destinations(view)[index]
      if (target) return confirmation(draft.corps, draft.intent, target)
      break
    }
    case 'confirm':
      if (index === 0) return draft.order
  }
  throw new Error('Choose one of the numbers shown.')
}

/** Guided orders use normal speed and the fastest available route. */
function confirmation(corps: string, intent: Order['intent'], target: string): Draft {
  return {
    step: 'confirm',
    order: {
      corps,
      intent,
      target,
      forced: false,
      direct: false,
    },
  }
}
