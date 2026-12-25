import type { Dispatch, Message, Order, Unit } from './model.js'

export const reviewInterval = 0.5

export function arrival(message: Message): number {
  return message.type === 'report' ? message.report.received : message.arrives
}

// Snapshot all readable mail before any replies are produced. Packets arriving
// exactly on the boundary wait for the following review.
export function takeMail(mail: Message[], hour: number): Message[] {
  if (hour % reviewInterval !== 0 || !mail.length) return []
  mail.sort((a, b) => arrival(a) - arrival(b))
  const firstUnread = mail.findIndex(m => arrival(m) >= hour)
  return mail.splice(0, firstUnread < 0 ? mail.length : firstUnread)
}

type OfficerAction =
  | { type: 'decline', reason: string }
  | { type: 'execute', mission: Order }

// The only post that can translate a dispatch into a physical mission.
export function interpret(officer: Pick<Unit, 'corps' | 'retiring'>, order: Dispatch): OfficerAction {
  if (officer.retiring) return { type: 'decline', reason: 'Must refit at home first.' }
  const { intent, target, direct, forced } = order
  return { type: 'execute', mission: { corps: officer.corps, intent, target, direct, forced } }
}
