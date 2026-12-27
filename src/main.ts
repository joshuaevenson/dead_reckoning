/** Node entry point. Filesystem, wall clock and terminal I/O stay outside the simulation. */
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { playerBriefing } from './actors/human.js'
import { createCampaign } from './scenario.js'
import { begin, catchUp, decode } from './session.js'
import { renderBriefing, renderNotebook } from './terminal/briefing.js'
import { Desk } from './terminal/desk.js'
import { configuredModel } from './model.js'

const scenario = process.argv[2] ?? 'ceres'
if (!/^[a-z0-9-]+$/.test(scenario)) throw new Error('Use a scenario name such as ceres or iris.')
const savePath = process.env.DR_SAVE || (scenario === 'ceres' ? '.campaign.json' : `.campaign-${scenario}.json`)

/** Load static data only when starting a scenario. */
function loadCampaign(name: string) {
  return createCampaign(
    readFileSync('data/universe.yaml', 'utf8'),
    readFileSync(`data/scenarios/${name}.yaml`, 'utf8'),
  )
}

/** Stop before autosave can overwrite an incompatible campaign. */
function loadSession() {
  if (!existsSync(savePath)) return begin(loadCampaign(scenario), Date.now())
  const json = readFileSync(savePath, 'utf8')
  try {
    return decode(json)
  } catch (error) {
    console.error(error instanceof SyntaxError ? 'Invalid campaign save.' : String(error))
    console.error('Rename ' + savePath + ' or set DR_SAVE to a new path to start a new campaign.')
    process.exit(1)
  }
}

let session = loadSession()

/** Atomically replace the previous snapshot after writing the entire session. */
function save() {
  const temporaryPath = savePath + '.tmp'
  writeFileSync(temporaryPath, JSON.stringify(session), { mode: 0o600 })
  renameSync(temporaryPath, savePath)
}

const desk = new Desk(configuredModel())
const input = createInterface({
  input: process.stdin,
  output: process.stdout,
})

/** Keep controls visible with the current page and leave piped transcripts readable. */
function show(content: string) {
  if (process.stdout.isTTY && process.stdin.isTTY && process.env.TERM !== 'dumb') {
    process.stdout.cursorTo(0, 0)
    process.stdout.clearScreenDown()
  }
  const notes = renderNotebook(playerBriefing(session.campaign))
  console.log([content, desk.controls(session), notes].filter(Boolean).join('\n\n'))
  input.setPrompt(desk.prompt())
  input.prompt()
}

/** Serialize lines so an outstanding model call cannot race a confirmation. */
catchUp(session, Date.now())
save()
show(renderBriefing(playerBriefing(session.campaign), session.paused))
for await (const text of input) {
  const line = text.trim()
  catchUp(session, Date.now())
  if (line.toLowerCase() === 'quit' || (desk.atHome() && line === '0')) {
    input.close()
    break
  }
  try {
    if (desk.atHome() && line.toLowerCase() === 'new campaign') {
      session = begin(loadCampaign(scenario), Date.now())
      show(renderBriefing(playerBriefing(session.campaign), session.paused))
    } else {
      show(await desk.respond(session, line))
    }
  } catch (error) {
    show(error instanceof Error ? error.message : String(error))
  }
  save()
}
save()
console.log('Saved to ' + savePath)
