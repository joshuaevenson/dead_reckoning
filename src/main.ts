/** Node entry point. Filesystem, wall clock and terminal I/O stay outside the simulation. */
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { playerBriefing } from './actors/human.js'
import { createCampaign } from './scenario.js'
import { begin, catchUp, decode } from './session.js'
import { renderBriefing, renderReview } from './terminal/briefing.js'
import { runCommand } from './terminal/commands.js'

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

/** Summarize any reviews completed since the last visit. */
function update() {
  const before = session.campaign.world.hour
  catchUp(session, Date.now())
  if (session.campaign.world.hour > before) console.log(renderReview(playerBriefing(session.campaign), before))
}

/** Show the chart when entering or restarting a campaign. */
function showCampaign() {
  console.log(renderBriefing(playerBriefing(session.campaign), session.paused, true))
}

update()
showCampaign()
save()
const input = createInterface({
  input: process.stdin,
  output: process.stdout,
  prompt: 'HQ › ',
})

/** Process each line once and preserve the current save if command parsing fails. */
function handleLine(text: string) {
  update()
  const line = text.trim()
  if (line.toLowerCase() === 'quit') {
    input.close()
    return
  }
  try {
    if (line.toLowerCase() === 'new campaign') {
      session = begin(loadCampaign(scenario), Date.now())
      showCampaign()
    } else {
      console.log(runCommand(session, line, Date.now()))
    }
  } catch (error) {
    console.log(error instanceof Error ? error.message : String(error))
  }
  save()
  input.prompt()
}

input.prompt()
input.on('line', handleLine)
input.on('close', () => {
  save()
  console.log('Saved to ' + savePath)
})
