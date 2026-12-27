/** The general's correspondence and the aide's notebook, built only from opened mail. */
import type { Briefing } from './human.js'
import { openingLetters } from './human.js'
import {
  fieldLetter, instructions, reinforcementGap, reliefInstructions, signature,
} from './correspondence.js'

export interface Letter {
  sender: string
  subject: string
  paragraphs: string[]
  enclosure?: 'chart'
  written: number
  received: number
}

/** Keep the original chart and advice anchored to the opening dispositions. */
export function letterAt(view: Briefing, index: number): Letter {
  const { location } = view.objective
  const opening = {
    written: 0,
    received: 0,
  }
  switch (index) {
    case 0: return {
      ...opening,
      sender: 'Fleet Admiral Avelin · Admiralty',
      subject: 'Your command at ' + view.depot,
      paragraphs: [
        view.mandate ?? `General, I entrust you with the expedition to ${location}.`,
        instructions(view),
        'Captain Marin sends the chart under separate cover. I leave the disposition of your corps to you.',
      ],
    }
    case 1: return {
      ...opening,
      sender: 'Captain Marin · Chart Office',
      subject: 'Opening positions and fast routes',
      paragraphs: [
        'The marked routes are faster than open space. I have allowed time for a courier in each estimate of how soon help could arrive.',
      ],
      enclosure: 'chart',
    }
    case 2: return {
      ...opening,
      sender: 'Colonel Arden · Chief of Staff',
      subject: 'Before you commit the fleet',
      paragraphs: [
        view.advice.chiefOfStaff ?? 'General, bring your corps close enough that one can come to the aid of another. An isolated corps may break while its relief is still marching.',
        reinforcementGap(view),
        reliefInstructions(view),
      ].filter(Boolean),
    }
    default: {
      const report = view.mail[index - openingLetters]
      if (!report) throw new Error('This dispatch has not been opened.')
      if ('type' in report) {
        const lost = report.outcome === 'lost'
        return {
          sender: report.port + ' · Port Command',
          subject: report.port + (lost ? ' has fallen' : ' secured'),
          written: report.observed,
          received: report.received,
          paragraphs: [lost
            ? 'Enemy troops have occupied the port. I have sent the last courier out with this dispatch. We can no longer guarantee passage.'
            : 'Our troops have taken possession of the port. The local guard answers to your command.'],
        }
      }
      return {
        sender: signature(view, report),
        subject: report.contact ? 'Enemy sighted' : 'Field dispatch',
        written: report.observed,
        received: report.received,
        paragraphs: [
          fieldLetter(view, report),
          `Cohesion ${report.cohesion}%. Supplies for ${report.supply} hours at the usual rate.`,
          report.staff?.supply ? 'Supply adds · ' + report.staff.supply : '',
          !report.staff?.supply && report.staff?.chiefOfStaff ? 'Arden adds · ' + report.staff.chiefOfStaff : '',
        ].filter(Boolean),
      }
    }
  }
}
