import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { advance, issue } from './game.js'
import { briefing, corps, type Corps } from './model.js'
import { begin, catchUp, decode } from './session.js'
import { estimate, help, history, plot, review, table } from './table.js'
import { ports, type Port } from './theater.js'

const path = process.env.DR_SAVE || '.campaign.json'
let session = existsSync(path) ? decode(readFileSync(path, 'utf8')) : begin(Date.now())
const view = () => briefing(session.game, 'blue')

function save() {
  const tmp = path + '.tmp'
  writeFileSync(tmp, JSON.stringify(session), { mode: 0o600 })
  renameSync(tmp, path)
}

function readCorps(input?: string): Corps {
  const id = corps.find(c => c.toLowerCase() === input)
  if (!id) throw new Error('Choose I, II, III or R.')
  return id
}

function readPort(input?: string): Port {
  const target = ports.find(p => p.toLowerCase() === input)
  if (!target) throw new Error('Choose ' + ports.join(', ') + '.')
  return target
}

function command(line: string) {
  const [verb, first, ...tail] = line.toLowerCase().split(/\s+/)
  const { game } = session
  switch (verb) {
    case 'help': return help
    case 'map': return plot(view())
    case 'log': {
      const count = Number(first ?? 6)
      if (!Number.isSafeInteger(count) || count < 1) throw new Error('Use log [positive count].')
      return history(view(), count)
    }
    case 'note': {
      const id = readCorps(first)
      game.hq.blue.notes[id] = line.split(/\s+/).slice(2).join(' ')
      break
    }
    case 'order':
    case 'route': {
      const id = readCorps(first)
      const intent = verb === 'route' ? 'secure' : tail.shift()
      if (intent !== 'return' && intent !== 'secure' && intent !== 'scout') throw new Error('Use secure, scout or return.')
      const target = intent === 'return' ? 'Vesta' : readPort(tail.shift())
      if (tail.some(flag => flag !== 'direct' && flag !== 'forced')) throw new Error('Options are direct and forced.')
      const direct = tail.includes('direct')
      const forced = tail.includes('forced')
      if (verb === 'route') return estimate(view().latest[id]!, target, direct, forced)
      return issue(game, 'blue', { corps: id, intent, target, forced, direct })
    }
    case 'pause': session.paused = true; break
    case 'resume':
      if (session.paused) session.clock = Date.now()
      session.paused = false
      break
    case 'wait': {
      if (!(Number(first) > 0)) throw new Error('Use wait [hours].')
      const before = game.hour
      advance(game, Number(first))
      if (game.hour > before) console.log(review(view(), before))
      break
    }
    case 'new':
      if (line.toLowerCase() !== 'new campaign') throw new Error('Type "new campaign" to replace this save.')
      session = begin(Date.now())
      return table(view(), false, true)
    case '':
    case 'brief': break
    default: throw new Error('Unknown command. Type help.')
  }
  return table(view(), session.paused)
}

function update() {
  const before = session.game.hour
  catchUp(session, Date.now())
  if (session.game.hour > before) console.log(review(view(), before))
}

update()
console.log(table(view(), session.paused, true))
save()
const input = createInterface({ input: process.stdin, output: process.stdout, prompt: 'HQ › ' })
input.prompt()
input.on('line', text => {
  update()
  const line = text.trim()
  if (line.toLowerCase() === 'quit') {
    input.close()
    return
  }
  try {
    console.log(command(line))
  } catch (error) {
    console.log(error instanceof Error ? error.message : String(error))
  }
  save()
  input.prompt()
})
input.on('close', () => {
  save()
  console.log('Saved to ' + path)
})
