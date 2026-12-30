import { describe, expect, it } from 'vitest'
import { Difficulty } from '../model'
import { cleanQuote, hasStrongSwearing, MAX_QUOTE_CHARS, nearDuplicate, QUOTE_FAME_FLOOR, quoteDifficulty, quoteProblem, rankQuotes } from '../quotes'

describe('cleaning a quote line', () => {
	it.each([
		['a stage direction in brackets', '[camera zooms in] Here is Johnny!', 'Here is Johnny!'],
		['a stage direction in parentheses', 'I am your father. (Luke screams)', 'I am your father.'],
		['a leading speaker name', 'Hedwig: Hoot hoot.', 'Hoot hoot.'],
		['a speaker name of two words', 'Darth Vader: No, I am your father.', 'No, I am your father.'],
		['a speaker after a direction', '[to Harry] Hermione: It is LeviOsa, not LevioSA.', 'It is LeviOsa, not LevioSA.'],
		['the second speaker of a dialogue', 'Leia: I love you. Han: I know.', 'I love you. I know.'],
		['the space a direction leaves before punctuation', 'Hasta la vista (shoots), baby.', 'Hasta la vista, baby.'],
		['spacing', '  Here’s   looking at you, kid.  ', 'Here’s looking at you, kid.'],
	])('removes %s', (_, line, cleaned) => {
		expect(cleanQuote(line)).toBe(cleaned)
	})

	it('leaves a colon inside a sentence alone', () => {
		expect(cleanQuote('Rule number one: never lose.')).toBe('Rule number one: never lose.')
	})
})

describe('what makes a cleaned line unusable', () => {
	it.each([
		['nothing left once cleaned', '[silence]', 'empty'],
		['longer than the limit', 'a'.repeat(MAX_QUOTE_CHARS + 1), 'too long'],
		['strong swearing in English', 'Yippee-ki-yay, motherfucker!', 'swearing'],
		['strong swearing in Spanish', '¡Yupi ka-yei, hijo de puta!', 'swearing'],
	])('%s', (_, line, problem) => {
		expect(quoteProblem(cleanQuote(line))).toBe(problem)
	})

	it('a line at the limit, with mild words, is fine', () => {
		expect(quoteProblem('a'.repeat(MAX_QUOTE_CHARS))).toBeNull()
		expect(quoteProblem('Frankly, my dear, I don’t give a damn.')).toBeNull()
	})
})

describe('strong swearing', () => {
	it.each([['Fuck you!'], ['What the fucking hell'], ['¡Joder!'], ['Eres un cabrón'], ['Me cago en tu coño'], ['No seas gilipollas']])('flags «%s»', (line) => {
		expect(hasStrongSwearing(line)).toBe(true)
	})

	it.each([['Moby Dick was a whale'], ['Que la fuerza te acompañe'], ['Get away from her, you bitch!'], ['Computadora']])('lets «%s» through', (line) => {
		expect(hasStrongSwearing(line)).toBe(false)
	})
})

describe('near-duplicate lines', () => {
	it.each([
		['the same line with other punctuation', "I'll be back.", 'I’ll be back!'],
		['a shorter cut of the same line', 'Here’s looking at you, kid.', 'Here’s looking at you, kid. Play it again.'],
		['most words shared', 'You’re gonna need a bigger boat.', 'You are gonna need a bigger boat, Chief.'],
	])('%s is a duplicate', (_, a, b) => {
		expect(nearDuplicate(a, b)).toBe(true)
	})

	it.each([
		['different lines with common words', 'I am your father.', 'You are the father of the year.'],
		['an empty line', '', 'Hello.'],
	])('%s is not', (_, a, b) => {
		expect(nearDuplicate(a, b)).toBe(false)
	})
})

describe('a quote’s difficulty comes from its fame', () => {
	it.each([
		[5, Difficulty.Easy],
		[4, Difficulty.Medium],
		[3, Difficulty.Hard],
	])('fame %i is %s', (fame, difficulty) => {
		expect(quoteDifficulty(fame)).toBe(difficulty)
	})
})

describe('ranking a film’s candidate lines', () => {
	const line = (quote: string, fame: number, spanish = false) => ({ about: 'film:1', quote, speaker: '', fame, spanish })

	it('cleans the lines, drops those below the fame floor or unusable, and puts the best known first', () => {
		const ranked = rankQuotes(
			[
				line('Brody: Smile, you son of a bitch!', 4),
				line('An obscure line only a fan would place.', QUOTE_FAME_FLOOR - 1),
				line('[shouting] We are going to need a bigger boat.', 5),
				line(`${'Long line. '.repeat(15)}`, 5),
				line('Fuck this shark.', 5),
			],
			[],
		)
		expect(ranked.map((q) => [q.quote, q.fame])).toEqual([
			['We are going to need a bigger boat.', 5],
			['Smile, you son of a bitch!', 4],
		])
	})

	it('at equal fame, a line from a Spanish page goes first: it needs no dub', () => {
		const ranked = rankQuotes([line('Here is Johnny.', 5), line('Aquí está Johnny... no, otra.', 5, true)], [])
		expect(ranked.map((q) => q.spanish)).toEqual([true, false])
	})

	it('drops a near-duplicate of a better line and of a line the film already holds', () => {
		const ranked = rankQuotes([line('You’re gonna need a bigger boat.', 5), line('You are gonna need a bigger boat!', 4), line('I’ll be back.', 5), line('Show me the money!', 4)], ['I will be back'])
		expect(ranked.map((q) => q.quote)).toEqual(['You’re gonna need a bigger boat.', 'Show me the money!'])
	})
})
