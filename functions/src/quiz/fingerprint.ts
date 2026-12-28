// A content fingerprint for questions and facts, so the same question is recognised across stages even
// under another id: what it is about, its kind, what it asks and what answers it, compared as
// `normalise` compares text (no case, accents, punctuation or extra spaces). Options are left out: two
// questions with the same text and answer are the same question whatever their wrong options.

import { createHash } from 'node:crypto'
import { type QuestionBody, QuestionKind } from './model.js'
import { normalise } from './text.js'

const sha256 = (parts: string[]) => createHash('sha256').update(parts.join('|')).digest('hex')

/** What a body asks, and what answers it, in comparable form */
function content(body: QuestionBody): string[] {
	switch (body.kind) {
		case QuestionKind.Number:
		case QuestionKind.TrueFalse:
			return [normalise(body.text), String(body.answer)]
		case QuestionKind.Truths:
			// The truths' order is how they were shown, not what the question is
			return [normalise(body.text), normalise(body.lie), ...body.truths.map(normalise).sort()]
		case QuestionKind.Quote:
			return [normalise(body.quote), normalise(body.answer)]
		case QuestionKind.Emoji:
			// Emojis are not letters: `normalise` would leave nothing, so they are compared as written
			return [body.emojis.replace(/\s+/g, ''), normalise(body.answer)]
		case QuestionKind.Audio:
			return [`${body.track.provider}:${body.track.id}`, normalise(body.answer)]
		default:
			return [normalise(body.text), normalise(body.answer)]
	}
}

export function questionHash(question: { about: string; body: QuestionBody }): string {
	return sha256([question.about, question.body.kind, ...content(question.body)])
}

export function factHash(fact: { entity: string; statement: string }): string {
	return sha256([fact.entity, normalise(fact.statement)])
}
