/** Prompt locally for missing keys. Never put secrets in saves, prompts, logs or Git. */
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import { connect } from './model.js'

/** Suppress echo, including pasted input, while readline owns the terminal. */
async function secret(label: string) {
  if (!process.stdin.isTTY) throw new Error('Missing ' + label + '. Start interactively or set the documented environment variables.')
  process.stdout.write(label + ' (hidden) › ')
  const reader = createInterface({
    input: process.stdin,
    output: new Writable({ write(_chunk, _encoding, done) { done() } }),
    terminal: true,
    historySize: 0,
  })
  try {
    const key = (await reader.question('')).trim()
    if (!key) throw new Error('No key entered.')
    return key
  } finally {
    reader.close()
    process.stdout.write('\n')
  }
}

/** Environment overrides are temporary. Only keys entered here are persisted. */
export async function loadModels(signal: AbortSignal) {
  const directory = '.dead-reckoning'
  const file = directory + '/keys.json'
  let keys: { openai?: string, jev?: string } = {}
  if (existsSync(file)) {
    try {
      keys = JSON.parse(readFileSync(file, 'utf8'))
    } catch {
      throw new Error('Cannot read ' + file + '. Move it aside to enter new keys.')
    }
  }
  const openai = process.env.OPENAI_API_KEY || keys.openai
  const jev = process.env.JEV_API_KEY || process.env.TYPESAFE_API_KEY || keys.jev
  if (!openai || !jev) {
    console.log('Keys entered here are saved locally in ' + file + '.')
    if (!openai) keys.openai = await secret('OpenAI API key')
    if (!jev) keys.jev = await secret('Jev API key')
    mkdirSync(directory, {
      recursive: true,
      mode: 0o700,
    })
    chmodSync(directory, 0o700)
    const temporary = file + '.' + process.pid
    writeFileSync(temporary, JSON.stringify(keys), {
      mode: 0o600,
      flag: 'wx',
    })
    renameSync(temporary, file)
  }
  return connect(openai || keys.openai!, jev || keys.jev!, signal)
}
