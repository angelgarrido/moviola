import { describe, expect, it, vi } from 'vitest'

// Made-up values: the real ones only exist in a deployed stage
vi.mock('sst', () => ({
	Resource: { SecretRoomTokenKey: { value: 'firma-de-prueba' }, App: { name: 'moviola', stage: 'dev' } },
}))

import { handler } from '../authorizer'
import { signToken } from '../token'

const context = { invokedFunctionArn: 'arn:aws:lambda:eu-west-3:111122223333:function:authorizer' }
const inAnHour = () => Math.floor(Date.now() / 1000) + 3600

/** What IoT Core sends: the MQTT password arrives base64-encoded */
function connect(password?: string) {
	const mqtt = password === undefined ? {} : { password: Buffer.from(password).toString('base64'), username: 'phone' }
	return handler({ protocolData: { mqtt } } as never, context as never) as Promise<{ isAuthenticated: boolean; policyDocuments: { Statement: { Action: string; Resource: string | string[] }[] }[] }>
}

describe('the realtime authorizer', () => {
	it.each([
		['no password', undefined],
		['an empty password', ''],
		['a made-up token', 'not.a-token'],
		['a token signed with another key', signToken({ room: 'BCDFG', role: 'pad', exp: inAnHour() }, 'otra-firma')],
		['an expired token', signToken({ room: 'BCDFG', role: 'pad', exp: Math.floor(Date.now() / 1000) - 1 }, 'firma-de-prueba')],
	])('refuses the connection with %s', async (_, password) => {
		const response = await connect(password)
		expect(response.isAuthenticated).toBe(false)
		expect(response.policyDocuments).toEqual([])
	})

	it('lets a valid pad token connect, read its room state and send commands', async () => {
		const response = await connect(signToken({ room: 'BCDFG', role: 'pad', exp: inAnHour() }, 'firma-de-prueba'))
		expect(response.isAuthenticated).toBe(true)
		const statements = response.policyDocuments.flatMap((doc) => doc.Statement)
		expect(statements).toContainEqual(expect.objectContaining({ Action: 'iot:Publish', Resource: ['arn:aws:iot:eu-west-3:111122223333:topic/moviola/dev/BCDFG/cmd'] }))
		expect(statements).toContainEqual(expect.objectContaining({ Action: 'iot:Receive', Resource: ['arn:aws:iot:eu-west-3:111122223333:topic/moviola/dev/BCDFG/state'] }))
		// Never the screen's topic to publish on
		expect(statements.filter((s) => s.Action === 'iot:Publish').flatMap((s) => s.Resource)).not.toContain('arn:aws:iot:eu-west-3:111122223333:topic/moviola/dev/BCDFG/state')
	})
})
