// Clears the bank's pause (`pausedUntil`), set when the model provider said the account was out of credit
// or over a limit: for when the owner tops up before the pause would end. It does not raise the monthly
// budget; a spent budget keeps the pipeline stopped until the 1st. The nightly job queues the waiting films.
// Run: npm run quiz:resume -- --stage <dev|prod>

import { Resource } from 'sst'
import { dynamoStore } from '../functions/src/quiz/dynamoStore'

const store = dynamoStore(Resource.Data.name)
const before = (await store.settings()).pausedUntil
await store.setPausedUntil(null)
console.log(before ? `Pause cleared (it was until ${before}).` : 'The bank was not paused.')
