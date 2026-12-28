/** Node entry point. Only complete turns replace the previous campaign on disk. */
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { stripVTControlCharacters } from 'node:util'
import { loadModels } from './keys.js'
import { createCampaign, loadPrompts } from './scenario.js'
import { begin, catchUp, decode, type Session } from './session.js'
import { Desk } from './terminal/desk.js'

const scenario = process.argv[2] ?? 'ceres'
const savePath = process.env.DR_SAVE || (scenario === 'ceres' ? '.campaign.json' : `.campaign-${scenario}.json`)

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
  const temporaryPath = savePath + '.tmp'
  writeFileSync(temporaryPath, JSON.stringify(session), { mode: 0o600 })
  renameSync(temporaryPath, savePath)
}

/** Run the desk and serialize input around outstanding actor calls. */
async function play() {
  if (!/^[a-z0-9-]+$/.test(scenario)) throw new Error('Use a scenario name such as ceres or iris.')
  let session = loadSession()
  const actorYaml = readFileSync('data/actors.yaml', 'utf8')
  if (session) session.campaign.prompts = loadPrompts(actorYaml)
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
  if (!session) session = await start()
  else if (!session.paused) {
    console.log('Bringing dispatches up to date…')
    await catchUp(session, Date.now(), models)
  }
  save(session)
  const input = createInterface({
    input: process.stdin,
    output: process.stdout,
  })
  const desk = new Desk()
  /** Keep terminal escape sequences out of generated correspondence. */
  function show(current: Session) {
    if (process.stdout.isTTY && process.stdin.isTTY && process.env.TERM !== 'dumb') {
      process.stdout.cursorTo(0, 0)
      process.stdout.clearScreenDown()
    }
    console.log(stripVTControlCharacters(desk.render(current, process.stdout.columns, process.stdout.rows)))
    input.setPrompt('  › ')
    input.prompt()
  }
  show(session)
  for await (const text of input) {
    const key = text.trim().toLowerCase()
    const composing = desk.page === 'write' || desk.page === 'ask'
    if ((!composing && key === 'quit') || (!desk.overlay && desk.page === 'home' && key === '0')) break
    try {
      let next: Session = structuredClone(session)
      if (!desk.overlay && desk.page === 'home' && key === 'new campaign') {
        next = await start()
      } else {
        await catchUp(next, Date.now(), models)
        await desk.respond(next, text, models)
      }
      save(next)
      session = next
    } catch (error) {
      desk.notice = error instanceof Error ? error.message : 'Could not complete this turn.'
    }
    show(session)
  }
  console.log('Saved to ' + savePath)
}

play().catch(error => {
  console.error(error instanceof Error ? error.message : 'Could not start the game.')
  process.exitCode = 1
})
