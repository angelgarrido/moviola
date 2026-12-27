/// <reference path="../.sst/platform/config.d.ts" />

// One API function for every request (ADR 0005): rooms, joining and the TMDB proxy. The question bank's
// route and its link to the queue come in a later change; the table is linked for the soundtrack route.

import { table } from './data.js'
import { hostCode, roomTokenKey, tmdbToken } from './secrets.js'
import { domain } from './stage.js'

export const api = new sst.aws.Function('Api', {
	handler: 'functions/src/api.handler',
	link: [tmdbToken, roomTokenKey, hostCode, table],
	timeout: '15 seconds',
	url: { cors: { allowOrigins: [`https://${domain}`, 'http://localhost:5173'] } },
})
