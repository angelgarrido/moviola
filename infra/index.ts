/// <reference path="../.sst/platform/config.d.ts" />

// Robaplanos's infrastructure, one file per concern. sst.config.ts keeps only the app settings.

import { api } from './api.js'
import { realtime } from './realtime.js'
import { web } from './web.js'
import './quiz.js'

export const outputs = { web: web.url, api: api.url, realtimeEndpoint: realtime.endpoint }
