// Which facts are worth writing questions for. A run finds many more than a film needs (about 100 on the
// first run on dev), so the write step takes the best few and leaves the rest stored for later.

/** Facts rated below this are only taken when nothing better is left */
const GOOD_INTEREST = 3

/** Interleaves facts by topic, each topic in order of score, so a film's questions aren't all about one thing */
function roundRobin<T extends { topic: string }>(facts: T[], score: (fact: T) => number): T[] {
	const byTopic = new Map<string, T[]>()
	for (const fact of [...facts].sort((a, b) => score(b) - score(a))) {
		byTopic.set(fact.topic, [...(byTopic.get(fact.topic) ?? []), fact])
	}
	const queues = [...byTopic.values()]
	const out: T[] = []
	while (queues.some((queue) => queue.length)) for (const queue of queues) if (queue.length) out.push(queue.shift()!)
	return out
}

/**
 * Up to `n` facts: the good ones first, spread across topics, then the weak ones if there is room. The
 * score is the fact's interest unless another is given (the plan's worth, once a fact is planned).
 */
export function selectFacts<T extends { topic: string; interest: number }>(facts: T[], n: number, score: (fact: T) => number = (fact) => fact.interest): T[] {
	if (n <= 0) return []
	const good = roundRobin(
		facts.filter((fact) => score(fact) >= GOOD_INTEREST),
		score,
	)
	const weak = roundRobin(
		facts.filter((fact) => score(fact) < GOOD_INTEREST),
		score,
	)
	return [...good, ...weak].slice(0, n)
}
