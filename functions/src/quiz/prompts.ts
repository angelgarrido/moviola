// Prompts are plain, versioned files in functions/prompts (`<task>.v<N>.md`). A line `<!-- user -->`
// separates the system prompt from the user message; `{{name}}` marks where the task's input goes.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const SPLIT = '<!-- user -->'

/** Reads prompt files from a folder: functions/prompts in the repo, the copy next to the code in a Lambda */
export function promptLoader(dir: string): (file: string) => string {
	return (file) => readFileSync(join(dir, file), 'utf8')
}

export interface RenderedPrompt {
	system: string
	user: string
}

/**
 * Fills the placeholders in one pass, so a value (a page's text, say) is never read again for
 * placeholders of its own. A placeholder without a value is an error, not an empty gap.
 */
export function renderPrompt(file: string, vars: Record<string, string>): RenderedPrompt {
	const fill = (text: string) =>
		text.replace(/\{\{(\w+)\}\}/g, (_, name: string) => {
			if (!(name in vars)) throw new Error(`Prompt placeholder without a value: ${name}`)
			return vars[name]
		})
	const at = file.indexOf(SPLIT)
	const system = at < 0 ? file : file.slice(0, at)
	const user = at < 0 ? '' : file.slice(at + SPLIT.length)
	return { system: fill(system).trim(), user: fill(user).trim() }
}
