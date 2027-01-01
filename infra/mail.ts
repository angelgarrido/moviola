/// <reference path="../.sst/platform/config.d.ts" />

// The poster by email, from the results screen (ADR 0018). Each stage sends from its own domain. A new
// SES account only reaches verified addresses until AWS lifts its sandbox (docs/next-steps.md).

import { domain } from './stage.js'

export const posterMail = new sst.aws.Email('PosterMail', { sender: domain })
