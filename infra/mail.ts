/// <reference path="../.sst/platform/config.d.ts" />

// The poster by email, from the results screen (ADR 0018). Each stage sends from its own domain. A new
// SES account only reaches verified addresses until AWS lifts its sandbox (docs/next-steps.md).

import { domain } from './stage.js'

/**
 * «Compartir» on the results screen and the API route behind it. Off until there is a privacy notice and
 * AWS has granted production access; 'on' brings both back on every stage.
 */
export const posterEmail: 'on' | 'off' = 'off'

export const posterMail = new sst.aws.Email('PosterMail', { sender: domain })
