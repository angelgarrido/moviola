// Compares the plan step on two models over facts already in dev's table: how often Claude Haiku 5.5 and
// Claude Opus 5.5 agree on whether a fact is worth a question, its purpose and its kinds, and what each
// cost. Read-only: no plan is stored. A measuring tool, not the pipeline: it is the one place a model is
// chosen outside tasks.ts, by overriding it in its own provider wrapper.
// Run: npm run quiz:compare-plan -- 578 603 … (TMDB ids of films that have facts). It spends money.

import { join } from 'node:path'
import { Resource } from 'sst'
import { dynamoStore } from '../functions/src/quiz/dynamoStore'
import { anthropicProvider } from '../functions/src/quiz/llm/anthropic'
import type { LlmProvider } from '../functions/src/quiz/llm/provider'
import { type FactPlan, WORTH_WRITING } from '../functions/src/quiz/outputs'
import { promptLoader } from '../functions/src/quiz/prompts'
import { runTask } from '../functions/src/quiz/router'
import { QuizTask } from '../functions/src/quiz/tasks'
import { addUsage, emptyUsage, estimateCostUsd } from '../functions/src/quiz/usage'

const MODELS = ['claude-haiku-5-5', 'claude-opus-5-5'] as const
const CHUNK = 40

const films = process.argv.slice(2).filter((arg) => /^\d+$/.test(arg))
if (!films.length) {
	console.error('Usage: npm run quiz:compare-plan -- <tmdb id> [<tmdb id> …]')
	process.exit(1)
}

const store = dynamoStore(Resource.Data.name)
const base = anthropicProvider(Resource.SecretAnthropicKey.value)
const loadPrompt = promptLoader(join(process.cwd(), 'functions', 'prompts'))
const usage = Object.fromEntries(MODELS.map((model) => [model, emptyUsage()]))
const totals = { facts: 0, planned: { haiku: 0, opus: 0 }, sameVerdict: 0, sameWorth: 0, worthDiff: 0, samePurpose: 0, kindsOverlap: 0, both: 0 }

for (const id of films) {
	const entity = await store.entity(`film:${id}`)
	const facts = await store.facts(`film:${id}`)
	if (!entity || !facts.length) {
		console.log(`film:${id}: no facts, skipped`)
		continue
	}
	const title = [entity.name, [entity.originalName, entity.year].filter(Boolean).join(', ')].filter(Boolean).join(' (') + (entity.originalName || entity.year ? ')' : '')
	const plans: Record<string, (FactPlan | null)[]> = {}
	for (const model of MODELS) {
		const provider: LlmProvider = { ...base, complete: (request) => base.complete({ ...request, model }) }
		plans[model] = []
		for (let start = 0; start < facts.length; start += CHUNK) {
			const chunk = facts.slice(start, start + CHUNK)
			const list = chunk.map((fact, i) => `${i}. [${[fact.topic, fact.refersTo].filter(Boolean).join(', ')}] ${fact.statement}`).join('\n')
			const result = await runTask(QuizTask.Plan, { entity: title, facts: list }, { providers: { anthropic: provider }, loadPrompt, aiEnabled: async () => true }, chunk.length)
			if (result.ok) usage[model] = addUsage(usage[model], { ...result, model })
			plans[model].push(...(result.ok ? result.output : chunk.map(() => null)))
		}
	}
	let filmAgree = 0
	facts.forEach((_, i) => {
		const [h, o] = MODELS.map((model) => plans[model][i])
		totals.facts++
		if (h) totals.planned.haiku++
		if (o) totals.planned.opus++
		if (!h || !o) return
		totals.both++
		const same = h.worth >= WORTH_WRITING === o.worth >= WORTH_WRITING
		if (same) {
			totals.sameVerdict++
			filmAgree++
		}
		if (h.worth === o.worth) totals.sameWorth++
		totals.worthDiff += Math.abs(h.worth - o.worth)
		if (h.purpose === o.purpose) totals.samePurpose++
		if (h.kinds.some((kind) => o.kinds.includes(kind)) || (!h.kinds.length && !o.kinds.length)) totals.kindsOverlap++
	})
	const worthy = (model: string) => plans[model].filter((plan) => plan && plan.worth >= WORTH_WRITING).length
	console.log(`${entity.name}: ${facts.length} facts · worth writing: Haiku ${worthy(MODELS[0])}, Opus ${worthy(MODELS[1])} · same verdict on ${filmAgree}`)
}

const pct = (n: number) => `${Math.round((100 * n) / Math.max(1, totals.both))}%`
console.log(`\nFacts: ${totals.facts} · planned by Haiku ${totals.planned.haiku}, by Opus ${totals.planned.opus}, by both ${totals.both}`)
console.log(
	`Same verdict (worth writing or not): ${pct(totals.sameVerdict)} · same worth: ${pct(totals.sameWorth)} · mean worth difference: ${(totals.worthDiff / Math.max(1, totals.both)).toFixed(2)}`,
)
console.log(`Same purpose: ${pct(totals.samePurpose)} · kinds overlap: ${pct(totals.kindsOverlap)}`)
for (const model of MODELS) console.log(`${model}: ${JSON.stringify(usage[model].models[model] ?? {})} · about $${estimateCostUsd(usage[model]).toFixed(2)}`)
