/// <reference path="../.sst/platform/config.d.ts" />

// One API function for every request (ADR 0005): rooms, joining and the TMDB proxy. The question bank's
// route, and its links to the table and the queue, come in a later change, once both exist on every stage.

import { hostCode, roomTokenKey, tmdbToken } from './secrets.js'
import { domain } from './stage.js'

export const api = new sst.aws.Function('Api', {
	handler: 'functions/src/api.handler',
	link: [tmdbToken, roomTokenKey, hostCode],
	timeout: '15 seconds',
	url: { cors: { allowOrigins: [`https://${domain}`, 'http://localhost:5173'] } },
})
