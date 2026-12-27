// Which questions play first. The formula is in docs/design/question-bank.md: interest × topic weight ×
// freshness × corroboration × votes; a game draws at random, weighted by it, so the top ones don't repeat.

import { Difficulty } from './model.js'

/** A question never shown gets a little extra, so new questions get played */
const NEW_BONUS = 0.1

/** How many different sites state the fact: 1, 1.25, then 1.5 from three on */
export function corroboration(sites: number): number {
	return sites >= 3 ? 1.5 : sites === 2 ? 1.25 : 1
}

export function voteFactor(counts: { likes: number; dislikes: number; shown: number }): number {
	const base = (counts.likes + 1) / (counts.likes + counts.dislikes + 2)
	return counts.shown === 0 ? base + NEW_BONUS : base
}

/** 1 for a fact that doesn't age; a time-sensitive one fades over `maxAgeYears` and then is gone */
export function freshness(fact: { timeSensitive: boolean; year?: number; now: number; maxAgeYears: number }): number {
	if (!fact.timeSensitive) return 1
	if (fact.year === undefined) return 0.5
	const age = Math.max(0, fact.now - fact.year)
	return age >= fact.maxAgeYears ? 0 : 1 - age / fact.maxAgeYears
}

export function score(q: { interest: number; topicWeight: number; freshness: number; sites: number; likes: number; dislikes: number; shown: number }): number {
	return q.interest * q.topicWeight * q.freshness * corroboration(q.sites) * voteFactor(q)
}

/** Hidden for good when two people mark it wrong, or when it plays badly enough */
export function shouldRetire(q: { wrong: number; shown: number; likes: number; dislikes: number }): boolean {
	return q.wrong >= 2 || (q.shown >= 5 && q.dislikes - q.likes >= 3)
}

/** After five plays, how often people got it right replaces the estimate */
export function measuredDifficulty(q: { asked: number; correct: number; estimate: Difficulty }): Difficulty {
	if (q.asked < 5) return q.estimate
	const rate = q.correct / q.asked
	return rate > 0.6 ? Difficulty.Easy : rate < 0.25 ? Difficulty.Hard : Difficulty.Medium
}

/** One item at random, each as likely as its weight; nothing when every weight is zero */
export function pickWeighted<T>(items: T[], weight: (item: T) => number, random: () => number): T | undefined {
	const weights = items.map((item) => Math.max(0, weight(item)))
	const total = weights.reduce((sum, w) => sum + w, 0)
	if (total <= 0) return undefined
	let target = random() * total
	let last: T | undefined
	for (let i = 0; i < items.length; i++) {
		if (weights[i] === 0) continue
		if (target < weights[i]) return items[i]
		target -= weights[i]
		last = items[i]
	}
	return last // only reached through rounding, with a draw of almost exactly 1
}
