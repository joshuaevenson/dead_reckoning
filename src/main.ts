/** Node entry point. Only complete turns replace the previous campaign on disk. */
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { stripVTControlCharacters } from 'node:util'
import { readLetter } from './actors/human.js'
import { loadModels } from './keys.js'
import { createCampaign, loadPrompts } from './scenario.js'
import { advance, begin, catchUp, decode, elapsedHours, type Session } from './session.js'
import { Desk } from './terminal/desk.js'

const scenario = process.argv[2] ?? 'ceres'
const savePath = process.env.DR_SAVE || (scenario === 'ceres' ? '.campaign.json' : `.campaign-${scenario}.json`)
let lastSaved = ''

/** Reject incompatible saves before requesting credentials or spending anything. */
function loadSession() {
  if (!existsSync(savePath)) return
  try {
    return decode(readFileSync(savePath, 'utf8'))
  } catch (error) {
    throw new Error((error instanceof SyntaxError ? 'Invalid campaign save.' : String(error)) +
      ' Rename ' + savePath + ' or set DR_SAVE to a new path to start fresh.')
  }
}

/** Replace the snapshot atomically after all decisions for this turn have succeeded. */
function save(session: Session) {
  const snapshot = JSON.stringify(session)
  if (snapshot === lastSaved) return
  const temporaryPath = savePath + '.tmp'
  writeFileSync(temporaryPath, snapshot, { mode: 0o600 })
  renameSync(temporaryPath, savePath)
  lastSaved = snapshot
}

/** Keep the desk responsive while the clock or aide is working. */
async function play() {
  if (!/^[a-z0-9-]+$/.test(scenario)) throw new Error('Use a scenario name such as ceres or iris.')
  const saved = loadSession()
  const actorYaml = readFileSync('data/actors.yaml', 'utf8')
  if (saved) saved.campaign.prompts = loadPrompts(actorYaml)
  const prompt = readFileSync('data/scenarios/' + scenario + '.txt', 'utf8')
  console.log('Uses paid OpenAI and Jev calls for setup, correspondence and simulation, including catch-up.')
  const models = await loadModels()
  /** Read scenario prompts once when starting a new campaign. */
  async function start() {
    console.log('Preparing the theater and opening dispatches…')
    const campaign = await createCampaign(
      readFileSync('data/universe.yaml', 'utf8'),
      actorYaml,
      prompt,
      models,
    )
    return begin(campaign, Date.now())
  }
  let session = saved ?? await start()
  save(session)
  const input = createInterface({
    input: process.stdin,
    output: process.stdout,
  })
  const desk = new Desk()
  const pending = new Set<Promise<void>>()
  let busy = false
  let closing = false
  /** Keep terminal escape sequences out of generated correspondence. */
  function show() {
    if (process.stdout.isTTY && process.stdin.isTTY && process.env.TERM !== 'dumb') {
      process.stdout.cursorTo(0, 0)
      process.stdout.clearScreenDown()
    }
    console.log(stripVTControlCharacters(desk.render(session, process.stdout.columns, process.stdout.rows)))
    input.setPrompt('  › ')
    input.prompt(true)
  }

  /** Publish completed work without clearing a partially typed line or an active question. */
  function background(work: Promise<void>, finish: () => void) {
    const task = work.then(() => save(session)).catch(error => {
      desk.notice = error instanceof Error ? error.message : 'Could not complete the update.'
      if (closing) console.error(desk.notice)
    }).finally(() => {
      pending.delete(task)
      finish()
      if (!busy && !input.line) show()
    })
    pending.add(task)
  }

  /** Allow one time advance at a time. Browsing always sees the last complete turn. */
  function updateClock(hours?: number) {
    const now = Date.now()
    if (desk.advancing || (hours === undefined && !elapsedHours(session, now))) return
    desk.advancing = hours === undefined ? catchUp(session, now, models) : advance(session, hours, models)
    background(desk.advancing, () => { desk.advancing = undefined })
  }

  updateClock()
  show()
  for await (const text of input) {
    busy = true
    const key = text.trim().toLowerCase()
    const composing = desk.page === 'write' || desk.page === 'ask'
    if ((!composing && key === 'quit') || (!desk.overlay && desk.page === 'home' && key === '0')) break
    try {
      if (!desk.overlay && desk.page === 'home' && key === 'new campaign') {
        await Promise.all(pending)
        session = await start()
      } else {
        updateClock()
        const task = await desk.respond(session, text, models)
        if (task?.type === 'advance') updateClock(task.hours)
        if (task?.type === 'read' && !desk.annotating.has(task.index)) {
          desk.annotating.add(task.index)
          background(readLetter(session.campaign, task.index, models), () => desk.annotating.delete(task.index))
        }
      }
      save(session)
    } catch (error) {
      desk.notice = error instanceof Error ? error.message : 'Could not complete this turn.'
    }
    busy = false
    show()
  }
  closing = true
  busy = true
  input.close()
  process.stdin.pause()
  if (pending.size) console.log('Finishing outstanding updates before saving…')
  await Promise.all(pending)
  console.log('Saved to ' + savePath)
}

play().catch(error => {
  console.error(error instanceof Error ? error.message : 'Could not start the game.')
  process.exitCode = 1
})
