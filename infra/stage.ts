/// <reference path="../.sst/platform/config.d.ts" />

// Per-stage names. Everything lives in eu-west-3 so it can be removed in one go. Unavoidable
// exceptions: CloudFront and its certificate (us-east-1) and the DNS record in Route 53 (global).

const stageDomain = (base: string) => ($app.stage === 'prod' ? base : `${$app.stage}.${base}`)
export const domain = stageDomain('robaplanos.agp.cat')
/** Where the game lived when it was called Moviola: shared links and printed QR codes still point here */
export const formerDomain = stageDomain('moviola.agp.cat')
/** `{app}/{stage}`: keeps each deploy's topics apart on the account's shared IoT endpoint */
export const topicPrefix = `${$app.name}/${$app.stage}`
