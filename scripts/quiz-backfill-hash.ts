// Gives every fact and question stored before fingerprints existed its `hash#` owner item, so the store's
// duplicate guard covers them too. Run once per stage, before the first import into it; running it again
// changes nothing. Never calls a model and never queues anything.
// Run: npm run quiz:backfill-hash -- --stage <dev|prod> [--yes]   (prod needs --yes)

import { Resource } from 'sst'
import { backfillHashes } from '../functions/src/quiz/dynamoStore'

const stage = process.env.QUIZ_STAGE ?? 'dev'
if (stage === 'prod' && !process.argv.includes('--yes')) {
	console.error('This writes to the bank players use: add --yes to go ahead.')
	process.exit(1)
}

const { written, duplicates } = await backfillHashes(Resource.Data.name)
console.log(`${stage}: ${written} fingerprints written · ${duplicates.length} items with the same content as an earlier one (left as they are)`)
for (const item of duplicates) console.log(`  ${item}`)
