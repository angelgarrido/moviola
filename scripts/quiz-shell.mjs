// Runs a bundled pipeline script inside `sst shell` on the stage given with `--stage <dev|prod>` (dev by
// default), so it gets that stage's table and secrets: `node scripts/quiz-shell.mjs <script> [--stage prod] …`.
// The other arguments go on to the script, and the stage as `QUIZ_STAGE` (a script that writes checks it).

import { spawnSync } from 'node:child_process'

const STAGES = ['dev', 'prod']
const [script, ...rest] = process.argv.slice(2)
const at = rest.indexOf('--stage')
const stage = at < 0 ? 'dev' : rest[at + 1]
const args = at < 0 ? rest : [...rest.slice(0, at), ...rest.slice(at + 2)]
if (!script || !STAGES.includes(stage)) {
	console.error('Usage: … [--stage dev|prod] (dev by default)')
	process.exit(1)
}
console.log(`stage: ${stage}`)
const run = spawnSync('npx', ['sst', 'shell', '--stage', stage, '--', 'node', script, ...args], {
	stdio: 'inherit',
	env: { ...process.env, SST_TELEMETRY_DISABLED: '1', QUIZ_STAGE: stage },
})
process.exit(run.status ?? 1)
