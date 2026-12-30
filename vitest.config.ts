import { configDefaults, defineConfig } from 'vitest/config'

/**
 * One coverage floor for statements, branches, functions and lines alike (same approach as
 * `today`): per-metric or per-file thresholds churn on every refactor.
 * Measured 2026-12-26: statements 94.4%, branches 89.3%, functions 92.8%, lines 94.4%.
 * Raise it as tests are added; never lower it to make a change pass.
 */
const COVERAGE_FLOOR = 85

export default defineConfig({
	test: {
		// Reviewer agents check the repo out under .claude/worktrees; their copies are not this repo's tests
		exclude: [...configDefaults.exclude, '.claude/**'],
		coverage: {
			provider: 'v8',
			// Pure logic that runs without a browser or AWS. The DOM/network glue (ui.ts, main.ts,
			// realtime.ts, api.ts) and the Lambda handlers are checked by hand in `npm run demo`.
			include: [
				'web/src/game.ts',
				'web/src/announce.ts',
				'web/src/clone.ts',
				'web/src/tempo.ts',
				'web/src/session.ts',
				'web/src/device.ts',
				'web/src/narrate.ts',
				'web/src/clues.ts',
				'web/src/catalog.ts',
				'web/src/guard.ts',
				'web/src/legacy.ts',
				'web/src/reload.ts',
				'web/src/categories.ts',
				'web/src/names.ts',
				'web/src/onboarding.ts',
				'web/src/tmdbCache.ts',
				'web/src/invite.ts',
				'web/src/spatial.ts',
				'web/src/lightning.ts',
				'web/src/phoneCard.ts',
				'web/src/titleLiteral.ts',
				'functions/src/access.ts',
				'functions/src/adminAuth.ts',
				'functions/src/audio/itunesSelect.ts',
				'functions/src/audio/bank.ts',
				'functions/src/audio/pace.ts',
				'functions/src/audio/prefetch.ts',
				'functions/src/audio/rerank.ts',
				'functions/src/audio/iconicPick.ts',
				'functions/src/audio/famousSongs.ts',
				'functions/src/audio/newSoundtracks.ts',
				'functions/src/token.ts',
				'functions/src/topics.ts',
				'functions/src/quiz/model.ts',
				'functions/src/quiz/text.ts',
				'functions/src/quiz/robots.ts',
				'functions/src/quiz/ranking.ts',
				'functions/src/quiz/queries.ts',
				'functions/src/quiz/prompts.ts',
				'functions/src/quiz/outputs.ts',
				'functions/src/quiz/tasks.ts',
				'functions/src/quiz/router.ts',
				'functions/src/quiz/sites.ts',
				'functions/src/quiz/collect.ts',
				'functions/src/quiz/write.ts',
				'functions/src/quiz/emoji.ts',
				'functions/src/quiz/yearEvents.ts',
				'functions/src/quiz/famousQuotes.ts',
				'functions/src/quiz/bank.ts',
				'functions/src/quiz/html.ts',
				'functions/src/quiz/tmdb.ts',
				'functions/src/quiz/filmEntities.ts',
				'functions/src/quiz/store.ts',
				'functions/src/quiz/select.ts',
				'functions/src/quiz/usage.ts',
				'functions/src/quiz/spend.ts',
				'functions/src/quiz/costs.ts',
				'functions/src/quiz/llm/limits.ts',
				'functions/src/quiz/forGame.ts',
				'functions/src/quiz/votes.ts',
				'functions/src/quiz/seed.ts',
				'functions/src/quiz/transfer.ts',
				'functions/src/quiz/fingerprint.ts',
				'functions/src/quiz/admin.ts',
			],
			reporter: ['text', 'lcov'],
			thresholds: {
				statements: COVERAGE_FLOOR,
				branches: COVERAGE_FLOOR,
				functions: COVERAGE_FLOOR,
				lines: COVERAGE_FLOOR,
			},
		},
	},
})
