import { describe, expect, it } from 'vitest'
import { renderPrompt } from '../prompts'

describe('rendering a prompt file', () => {
	const file = 'Eres un guionista.\nIdioma: {{lang}}\n<!-- user -->\nEntidades: {{entities}}\nTexto:\n{{page}}'

	it('splits the system part from the user part and fills the placeholders', () => {
		expect(renderPrompt(file, { lang: 'es', entities: 'Tiburón', page: 'texto' })).toEqual({
			system: 'Eres un guionista.\nIdioma: es',
			user: 'Entidades: Tiburón\nTexto:\ntexto',
		})
	})

	it('never reads placeholders inside a filled value, so a page cannot inject one', () => {
		expect(renderPrompt(file, { lang: 'es', entities: '{{page}}', page: '{{lang}}' }).user).toBe('Entidades: {{page}}\nTexto:\n{{lang}}')
	})

	it('fails on a placeholder with no value, rather than sending a broken prompt', () => {
		expect(() => renderPrompt(file, { lang: 'es', entities: 'x' })).toThrow('page')
	})

	it('a file without a user part is all system', () => {
		expect(renderPrompt('Solo sistema {{x}}', { x: '1' })).toEqual({ system: 'Solo sistema 1', user: '' })
	})
})
