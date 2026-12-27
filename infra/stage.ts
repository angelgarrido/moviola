/// <reference path="../.sst/platform/config.d.ts" />

// Per-stage names. Everything lives in eu-west-3 so it can be removed in one go. Unavoidable
// exceptions: CloudFront and its certificate (us-east-1) and the DNS record in Route 53 (global).

export const domain = $app.stage === 'prod' ? 'moviola.agp.cat' : `${$app.stage}.moviola.agp.cat`
/** `{app}/{stage}`: keeps each deploy's topics apart on the account's shared IoT endpoint */
export const topicPrefix = `${$app.name}/${$app.stage}`
