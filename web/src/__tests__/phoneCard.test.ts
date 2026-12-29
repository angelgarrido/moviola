import { describe, expect, it } from 'vitest'
import { phoneStage } from '../phoneCard'
import type { Clue, Snapshot } from '../types'

const quiz: Clue = { kind: 'quiz', film: { title: 'El aprendiz de brujo' }, text: '¿A quién da vida Nicolas Cage?', options: ['A', 'B', 'C', 'D'] }
const curiosities: Clue = { kind: 'curiosities', texts: ['Una'], extra: [] }
const synopsis: Clue = { kind: 'synopsis', text: 'Un brujo busca a su aprendiz.', extra: [] }
const characters: Clue = { kind: 'characters', names: ['Balthazar'], extra: [] }
const emoji: Clue = { kind: 'emoji', emojis: '🧙‍♂️🗽', variant: 'title', extra: [] }
const soundtrack: Clue = { kind: 'soundtrack', audio: { url: 'x', by: 'Apple' }, extra: [] }
const poster: Clue = { kind: 'poster', path: 'p', blur: 2 }

const snap = (phase: Snapshot['phase'], clue?: Clue, lightning?: object) => ({ phase, clue, lightning }) as unknown as Snapshot

describe('what a phone draws above its controls', () => {
	it.each([
		['a lightning question', snap('lightning', undefined, { index: 0 })],
		['the lightning summary', snap('lightning', undefined, { done: { right: [3] } })],
		['an unanswered «Quiz» question', snap('guess', quiz)],
		['curiosities while guessing', snap('guess', curiosities)],
		['a synopsis on a rebound', snap('rebound', synopsis)],
		['characters on the reveal', snap('reveal', characters)],
	])('%s is a text card that wraps, never the clipped 16:9 copy', (_name, s) => {
		expect(phoneStage(s)).toBe('card')
	})

	it.each([
		['a frame', snap('guess')],
		['a poster', snap('guess', poster)],
		['emojis', snap('guess', emoji)],
		['a soundtrack', snap('guess', soundtrack)],
		['curiosities while placing, where the timeline needs the room', snap('place', curiosities)],
	])('%s keeps the copy of the screen', (_name, s) => {
		expect(phoneStage(s)).toBe('screen')
	})

	it.each(['place', 'reveal'] as const)('an answered «Quiz» question draws nothing in %s: the controls say how it went', (phase) => {
		expect(phoneStage(snap(phase, { ...quiz, answer: 1 }))).toBe('none')
	})

	it.each([
		['a frame', undefined],
		['emojis', emoji],
		['a soundtrack', soundtrack],
		['a «Quiz» question', { ...quiz, answer: 1 }],
		['curiosities', curiosities],
	] as [string, Clue | undefined][])('«Era esta película» after %s draws nothing: the controls are the solution card, with room for it', (_name, clue) => {
		expect(phoneStage(snap('answer', clue))).toBe('none')
	})
})
