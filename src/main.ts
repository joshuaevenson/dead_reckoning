/** Node entry point. Only complete turns replace the previous campaign on disk. */
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { stripVTControlCharacters } from 'node:util'
import { hasUnfinishedMail, prepareMail } from './actors/human.js'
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
  let session = loadSession()
  const actorYaml = readFileSync('data/actors.yaml', 'utf8')
  if (session) session.campaign.prompts = loadPrompts(actorYaml)
  const prompt = readFileSync('data/scenarios/' + scenario + '.txt', 'utf8')
  console.log('Uses paid OpenAI and Jev calls for setup, correspondence and simulation, including catch-up.')
  const shutdown = new AbortController()
  const models = await loadModels(shutdown.signal)
  const input = createInterface({
    input: process.stdin,
    output: process.stdout,
  })
  const desk = new Desk()
  const pending = new Set<Promise<void>>()
  let busy = false
  let closing = false
  let starting = false
  let clockFailed = false

  /** Keep terminal escape sequences out of generated correspondence. */
  function show() {
    if (process.stdout.isTTY && process.stdin.isTTY && process.env.TERM !== 'dumb') {
      process.stdout.cursorTo(0, 0)
      process.stdout.clearScreenDown()
    }
    const page = starting || !session ? 'Preparing the theater…    [0] Quit'
      : desk.render(session, process.stdout.columns, process.stdout.rows)
    console.log(stripVTControlCharacters(page))
    input.setPrompt('  › ')
    input.prompt(true)
  }

  /** Publish completed work without clearing a partially typed line or an active question. */
  function background(work: Promise<void>, finish: (success: boolean) => void) {
    let success = false
    const task = work.then(() => {
      if (session) save(session)
      success = true
    }).catch(error => {
      if (shutdown.signal.aborted) return
      desk.notice = error instanceof Error ? error.message : 'Could not complete the update.'
      if (closing || !session) console.error(desk.notice)
      if (!session) {
        process.exitCode = 1
        input.close()
      }
    }).finally(() => {
      pending.delete(task)
      finish(success)
      if (session && !busy && !input.line) show()
    })
    pending.add(task)
  }

  /** Build a new theater off the input loop, preserving the old session if setup fails. */
  async function start() {
    await Promise.all(pending)
    const campaign = await createCampaign(
      readFileSync('data/universe.yaml', 'utf8'),
      actorYaml,
      prompt,
      models,
    )
    session = begin(campaign, Date.now())
    clockFailed = false
  }

  /** Keep quit available even while the referee is creating a theater. */
  function newCampaign() {
    starting = true
    background(start(), () => {
      starting = false
      deliverMail()
    })
  }

  /** Save each finished dispatch, even when a different request is still running. */
  function publish() {
    if (session) save(session)
    if (!busy && !closing && !input.line) show()
  }

  /** Mail arrives independently of whether the general is looking at the desk. */
  function deliverMail() {
    if (closing || starting || !session || desk.preparing || !hasUnfinishedMail(session.campaign)) return
    desk.preparing = true
    background(prepareMail(session.campaign, models, publish), () => { desk.preparing = false })
  }

  /** Allow one time advance at a time. Browsing always sees the last complete turn. */
  function updateClock(hours?: number) {
    if (!session || starting) return
    const now = Date.now()
    if (session.campaign.openingPending) {
      if (hours !== undefined) desk.notice = 'Waiting for the opening dispatches.'
      return
    }
    if (desk.advancing || (hours === undefined && !elapsedHours(session, now))) return
    if (hours) session.requestedHours = hours
    desk.advancing = hours === undefined ? catchUp(session, now, models) : advance(session, hours, models)
    background(desk.advancing, success => {
      if (hours === undefined) clockFailed = !success
      if (!success && session && !closing) delete session.requestedHours
      desk.advancing = undefined
      if (session?.campaign.incoming.length) deliverMail()
    })
  }

  if (session) {
    save(session)
    deliverMail()
    updateClock(session.requestedHours)
  } else {
    newCampaign()
  }
  const timer = setInterval(() => {
    if (!busy && !clockFailed) updateClock()
  }, 15_000)
  show()
  for await (const text of input) {
    busy = true
    const key = text.trim().toLowerCase()
    const composing = desk.page === 'write' || desk.page === 'ask'
    if ((!composing && key === 'quit') || (!desk.overlay && desk.page === 'home' && key === '0')) break
    if (starting || !session) {
      busy = false
      show()
      continue
    }
    try {
      if (!desk.overlay && desk.page === 'home' && key === 'new campaign') {
        newCampaign()
      } else {
        const task = await desk.respond(session, text, models)
        if (task?.type === 'advance') updateClock(task.hours)
      }
      save(session)
    } catch (error) {
      desk.notice = error instanceof Error ? error.message : 'Could not complete this turn.'
    }
    busy = false
    show()
  }
  clearInterval(timer)
  closing = true
  busy = true
  input.close()
  process.stdin.pause()
  shutdown.abort()
  await Promise.all(pending)
  if (session) {
    save(session)
    console.log('Saved to ' + savePath)
  }
}

play().catch(error => {
  console.error(error instanceof Error ? error.message : 'Could not start the game.')
  process.exitCode = 1
})
