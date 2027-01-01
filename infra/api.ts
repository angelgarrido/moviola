/// <reference path="../.sst/platform/config.d.ts" />

// One API function for every request (ADR 0005): rooms, joining, the TMDB proxy and the question bank
// (its questions for the lightning round and the count of their showings), what the players send from the
// results screen (a message, the poster by email), and the admin page's routes.

import { table } from './data.js'
import { posterEmail, posterMail } from './mail.js'
import { collectQueue } from './quiz.js'
import { adminKey, hostCode, roomTokenKey, tmdbToken } from './secrets.js'
import { domain, formerDomain } from './stage.js'

export const api = new sst.aws.Function('Api', {
	handler: 'functions/src/api.handler',
	link: [tmdbToken, roomTokenKey, hostCode, adminKey, table, collectQueue, posterMail],
	environment: { POSTER_EMAIL: posterEmail },
	timeout: '15 seconds',
	// The former domain too: a screen that was open there when the redirect arrived can finish its game
	url: { cors: { allowOrigins: [`https://${domain}`, `https://${formerDomain}`, 'http://localhost:5173'] } },
})
