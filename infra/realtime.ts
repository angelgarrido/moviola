/// <reference path="../.sst/platform/config.d.ts" />

import { roomTokenKey } from './secrets.js'

export const realtime = new sst.aws.Realtime('Realtime', {
	authorizer: { handler: 'functions/src/authorizer.handler', link: [roomTokenKey] },
})
