// The report `npm run quiz:costs` prints: per day, the entities processed (the daily slots taken), what
// they cost and the questions stored; then the averages and the month against the budget.

import { stopReason } from './spend.js'
import type { BankSettings, DayItem } from './store.js'

const money = (value: number) => value.toFixed(2)
const ratio = (cost: number, count: number) => (count ? money(cost / count) : '-')

export function costReport(days: DayItem[], settings: Pick<BankSettings, 'monthlyBudgetUsd' | 'pausedUntil'>, monthSpend: number, now: Date): string[] {
	const lines = [`${'day'.padEnd(10)}  ${'entities'.padStart(8)}  ${'dollars'.padStart(8)}  ${'$/entity'.padStart(8)}  ${'questions'.padStart(9)}`]
	for (const day of days) {
		lines.push(`${day.day}  ${String(day.used).padStart(8)}  ${money(day.costUsd).padStart(8)}  ${ratio(day.costUsd, day.used).padStart(8)}  ${String(day.questions).padStart(9)}`)
	}
	const cost = days.reduce((sum, day) => sum + day.costUsd, 0)
	const entities = days.reduce((sum, day) => sum + day.used, 0)
	const questions = days.reduce((sum, day) => sum + day.questions, 0)
	lines.push(`per entity: ${entities ? `$${ratio(cost, entities)}` : '-'}   per question: ${questions ? `$${ratio(cost, questions)}` : '-'}`)
	const reason = stopReason(settings, monthSpend, now)
	const state = reason === 'limit' ? `paused until ${settings.pausedUntil}` : reason === 'budget' ? 'budget spent' : 'running'
	const share = Math.round((monthSpend / settings.monthlyBudgetUsd) * 100)
	lines.push(`month ${now.toISOString().slice(0, 7)}: $${money(monthSpend)} of $${money(settings.monthlyBudgetUsd)} (${share}%), ${state}`)
	return lines
}
