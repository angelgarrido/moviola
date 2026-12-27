/// <reference path="../.sst/platform/config.d.ts" />

// One API function for every request (ADR 0005): rooms, joining, the TMDB proxy and the question bank
// (its questions for the lightning round and the phones' votes on them).

import { table } from './data.js'
import { collectQueue } from './quiz.js'
import { hostCode, roomTokenKey, tmdbToken } from './secrets.js'
import { domain } from './stage.js'

export const api = new sst.aws.Function('Api', {
	handler: 'functions/src/api.handler',
	link: [tmdbToken, roomTokenKey, hostCode, table, collectQueue],
	timeout: '15 seconds',
	url: { cors: { allowOrigins: [`https://${domain}`, 'http://localhost:5173'] } },
})
