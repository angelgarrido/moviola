// Runs a quiz script inside `sst shell` for the stage given with `--stage <dev|prod>` (default dev), so
// it reaches that stage's table and queues. A .ts script is bundled with esbuild first, as the other
// quiz scripts are. Every other argument is passed on, `--stage` included, so the script can check it.
// Usage (from package.json): node scripts/quiz-stage.mjs <script> [--stage <dev|prod>] [args…]

import { execFileSync } from 'node:child_process'
import { basename } from 'node:path'

const STAGES = ['dev', 'prod']
const [script, ...args] = process.argv.slice(2)
const at = args.indexOf('--stage')
const stage = at >= 0 ? args[at + 1] : 'dev'
if (!script || !STAGES.includes(stage)) {
	console.error(`Usage: node scripts/quiz-stage.mjs <script> [--stage ${STAGES.join('|')}] [args…]`)
	process.exit(1)
}
const passed = at >= 0 ? args : ['--stage', stage, ...args]

let entry = script
if (script.endsWith('.ts')) {
	entry = `.sst/${basename(script, '.ts')}.mjs`
	execFileSync('npx', ['esbuild', script, '--bundle', '--platform=node', '--format=esm', '--packages=external', '--log-level=warning', `--outfile=${entry}`], { stdio: 'inherit' })
}
try {
	execFileSync('npx', ['sst', 'shell', '--stage', stage, '--', 'node', entry, ...passed], { stdio: 'inherit', env: { ...process.env, SST_TELEMETRY_DISABLED: '1' } })
} catch (error) {
	process.exit(error.status ?? 1)
}
