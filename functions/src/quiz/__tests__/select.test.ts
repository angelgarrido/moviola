import { describe, expect, it } from 'vitest'
import { Topic } from '../model'
import { selectFacts } from '../select'

const fact = (id: string, topic: Topic, interest: number) => ({ id, topic, interest })

describe('choosing the facts worth writing questions for', () => {
	it('takes the most interesting first, and spreads them across topics', () => {
		const facts = [
			fact('p1', Topic.Production, 5),
			fact('p2', Topic.Production, 5),
			fact('p3', Topic.Production, 4),
			fact('g1', Topic.Gossip, 4),
			fact('a1', Topic.Awards, 3),
			fact('t1', Topic.Trivia, 2),
		]
		// One per topic in order of interest, then round again
		expect(selectFacts(facts, 4).map((f) => f.id)).toEqual(['p1', 'g1', 'a1', 'p2'])
	})

	it('never takes a fact rated below 3 while a better one is left', () => {
		const facts = [fact('a', Topic.Trivia, 2), fact('b', Topic.Gossip, 3), fact('c', Topic.Story, 1)]
		expect(selectFacts(facts, 2).map((f) => f.id)).toEqual(['b', 'a'])
	})

	it.each([[0], [-1]])('takes nothing when asked for %i', (n) => {
		expect(selectFacts([fact('a', Topic.Trivia, 5)], n)).toEqual([])
	})

	it('takes them all when there are fewer than asked', () => {
		expect(selectFacts([fact('a', Topic.Trivia, 3)], 10).map((f) => f.id)).toEqual(['a'])
	})
})
