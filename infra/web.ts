/// <reference path="../.sst/platform/config.d.ts" />

import { api } from './api.js'
import { posterEmail } from './mail.js'
import { realtime } from './realtime.js'
import { domain, formerDomain, topicPrefix } from './stage.js'

// Only the sources the page uses. The screen keeps the host code in localStorage, so a script that
// got in some other way must not be able to run or send it anywhere. Inline styles stay: the UI
// sets colours through `style` attributes. CloudFront adds it to every response. Media also comes
// from Apple's preview host, for the lightning round's soundtrack clips (the API only returns those).
const contentSecurityPolicy = $interpolate`default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: https://image.tmdb.org https://*.mzstatic.com; media-src 'self' https://audio-ssl.itunes.apple.com; frame-src https://www.youtube-nocookie.com; connect-src 'self' ${api.url} wss://${realtime.endpoint}; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`

// Sends the former domain to the same page on the new one, with its query: a room's QR carries the room
// and the invite there. It is an alias plus this redirect, not SST's `redirects`, because that would
// create a second distribution for a name the first one still holds, and CloudFront refuses it.
// CloudFront gives the query values still encoded, so they are passed on as they come. Its runtime
// lacks destructuring, so the code stays plain.
const redirectFormerDomain = `
  if (event.request.headers.host.value === '${formerDomain}') {
    const params = event.request.querystring;
    const query = Object.keys(params)
      .map((key) => (params[key].multiValue || [params[key]]).map((item) => key + '=' + item.value).join('&'))
      .join('&');
    return {
      statusCode: 301,
      statusDescription: 'Moved Permanently',
      headers: { location: { value: 'https://${domain}' + event.request.uri + (query ? '?' + query : '') } },
    };
  }`

export const web = new sst.aws.StaticSite('Web', {
	path: 'web',
	edge: {
		viewerRequest: { injection: redirectFormerDomain },
		viewerResponse: {
			injection: contentSecurityPolicy.apply((csp) => `event.response.headers['content-security-policy'] = { value: ${JSON.stringify(csp)} };`),
		},
	},
	build: { command: 'npm run build', output: 'dist' },
	dev: { command: 'npm run dev' },
	domain: { name: domain, aliases: [formerDomain] },
	environment: {
		VITE_API_URL: api.url,
		VITE_REALTIME_ENDPOINT: realtime.endpoint,
		VITE_REALTIME_AUTHORIZER: realtime.authorizer,
		VITE_TOPIC_PREFIX: topicPrefix,
		// The home screen offers «Recargar la última versión» on every stage but prod
		VITE_STAGE: $app.stage,
		// Whether the results screen offers «Compartir»
		VITE_POSTER_EMAIL: posterEmail,
		// Shown on the home screen, to tell at a glance whether a TV is running the latest deploy
		VITE_BUILD_TIME: new Date().toISOString(),
		// Shown in every footer: the release tag on prod (v1.0.0), the short commit on dev; empty on a laptop deploy
		VITE_VERSION: process.env.GITHUB_REF_TYPE === 'tag' ? process.env.GITHUB_REF_NAME : (process.env.GITHUB_SHA ?? '').slice(0, 7),
	},
})
