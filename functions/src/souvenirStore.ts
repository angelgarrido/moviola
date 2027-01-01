// The ports of souvenir.ts on AWS: messages, allowances and merchandise addresses in the app's table,
// and the poster's email through SES (ADR 0018).
import { ConditionalCheckFailedException, DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2'
import { DynamoDBDocumentClient, PutCommand, QueryCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import type { SendPoster, SouvenirStore, StoredMessage } from './souvenir.js'

/** The shape version every item of the table carries (ADR 0008) */
const SCHEMA = 1

export function souvenirStore(table: string, client = DynamoDBDocumentClient.from(new DynamoDBClient())): SouvenirStore {
	return {
		async addMessage(message) {
			await client.send(new PutCommand({ TableName: table, Item: { ...message, pk: 'message', sk: `${message.createdAt}#${message.id}`, v: SCHEMA } }))
		},
		async messages(limit) {
			const page = await client.send(new QueryCommand({ TableName: table, KeyConditionExpression: 'pk = :pk', ExpressionAttributeValues: { ':pk': 'message' }, ScanIndexForward: false, Limit: limit }))
			return (page.Items ?? []).map(({ id, text, createdAt }) => ({ id, text, createdAt }) as StoredMessage)
		},
		async take(kind, room, max, expiresAt) {
			try {
				await client.send(
					new UpdateCommand({
						TableName: table,
						Key: { pk: 'allowance', sk: `${kind}#${room}` },
						UpdateExpression: 'ADD used :one SET expiresAt = if_not_exists(expiresAt, :ttl)',
						ConditionExpression: 'attribute_not_exists(used) OR used < :max',
						ExpressionAttributeValues: { ':one': 1, ':ttl': expiresAt, ':max': max },
					}),
				)
				return true
			} catch (error) {
				if (error instanceof ConditionalCheckFailedException) return false
				throw error
			}
		},
		async addMerchAddress(email, now) {
			await client.send(
				new UpdateCommand({
					TableName: table,
					Key: { pk: 'merch', sk: email },
					UpdateExpression: 'SET askedAt = if_not_exists(askedAt, :now), v = :v',
					ExpressionAttributeValues: { ':now': now, ':v': SCHEMA },
				}),
			)
		},
	}
}

export function posterSender(domain: string, client = new SESv2Client()): SendPoster {
	return async ({ to, subject, text, image }) => {
		await client.send(
			new SendEmailCommand({
				FromEmailAddress: `Robaplanos <poster@${domain}>`,
				Destination: { ToAddresses: [to] },
				Content: {
					Simple: {
						Subject: { Data: subject, Charset: 'UTF-8' },
						Body: { Text: { Data: text, Charset: 'UTF-8' } },
						Attachments: [{ FileName: 'poster.jpg', ContentType: 'image/jpeg', ContentDisposition: 'ATTACHMENT', RawContent: image }],
					},
				},
			}),
		)
	}
}
