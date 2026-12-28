// Search queries are built here from templates, never by the LLM: what we search for stays under our
// control, and adding a template is a one-line change.

import { EntityKind } from './model.js'

export interface QueryTarget {
	kind: EntityKind
	name: string
	originalName?: string
	year?: number
}
export type QueryPurpose = 'facts' | 'quotes'

/** `{n}`: the name with its year; `{o}`: the original title, for English sources */
const TEMPLATES: Partial<Record<EntityKind, Record<QueryPurpose, string[]>>> = {
	[EntityKind.Film]: {
		facts: ['{n} curiosidades', '{n} rodaje anécdotas', '{n} secretos del rodaje', '{o} behind the scenes trivia', '{o} production facts'],
		quotes: ['{n} frases célebres', '{o} quotes'],
	},
	[EntityKind.Person]: {
		facts: ['{n} anécdotas', '{n} curiosidades', '{n} entrevista', '{n} biography trivia'],
		quotes: [],
	},
	[EntityKind.Saga]: {
		facts: ['{n} saga curiosidades', '{o} franchise trivia'],
		quotes: [],
	},
}

export function queriesFor(target: QueryTarget, purpose: QueryPurpose = 'facts'): string[] {
	// A person's year is their birth year: it narrows a search for a film, but not for a person
	const year = target.year && target.kind !== EntityKind.Person ? ` ${target.year}` : ''
	const named = `"${target.name}"${year}`
	const original = `"${target.originalName ?? target.name}"${year}`
	const queries = (TEMPLATES[target.kind]?.[purpose] ?? []).map((template) => template.replace('{n}', named).replace('{o}', original))
	return [...new Set(queries)]
}
