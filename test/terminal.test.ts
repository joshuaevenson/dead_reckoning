import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { decode } from '../src/session.js'

test('terminal can pause, save, reopen, issue orders and finish the campaign', () => {
  const save = join(mkdtempSync(join(tmpdir(), 'dead-reckoning-')), 'campaign.json')
  const play = (...commands: string[]) => execFileSync(process.execPath, ['dist/src/terminal.js'], {
    input: [...commands, 'quit', ''].join('\n'), encoding: 'utf8',
    env: { ...process.env, DR_SAVE: save },
  })
  const start = play('pause', 'note I Reliable under pressure', 'order II secure Ceres',
    'order III secure Ceres', 'order R secure nowhere', 'wait 12')
  assert.match(start, /Choose Vesta/)
  assert.match(start, /H\+12:00/)
  const end = play('route R Ceres', 'order R secure Ceres', 'wait 48', 'log 2')
  assert.match(end, /PAUSED/)
  assert.match(end, /Reliable under pressure/)
  assert.match(end, /Victory/)
  assert.equal(decode(readFileSync(save, 'utf8')).game.result, 'blue')
})
