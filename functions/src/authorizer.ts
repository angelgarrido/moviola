// Autorizador de IoT Core: el navegador se conecta con su token de sala como contraseña MQTT.
import { Resource } from 'sst'
import { realtime } from 'sst/aws/realtime'
import { verifyToken } from './token.js'
import { grantsFor } from './topics.js'

const claimsOf = (token: string) => verifyToken(token, Resource.SecretRoomTokenKey.value)

// SST's helper always answers `isAuthenticated: true`, so it only builds the answer for a valid token
const allow = realtime.authorizer(async (token) => {
	const claims = claimsOf(token)
	return claims ? grantsFor(claims.role, `${Resource.App.name}/${Resource.App.stage}`, claims.room) : { subscribe: [], publish: [] }
})

interface ConnectEvent {
	protocolData?: { mqtt?: { password?: string } }
}

/** IoT Core asks again every few minutes, so a token that expires mid-game also drops the connection then */
export async function handler(event: ConnectEvent, context: { invokedFunctionArn: string }) {
	const token = Buffer.from(event.protocolData?.mqtt?.password ?? '', 'base64').toString()
	// A bad token must not even hold a connection open: with no topics it could read nothing, but it cost connection time
	if (!claimsOf(token)) return { isAuthenticated: false, principalId: 'refused', disconnectAfterInSeconds: 300, refreshAfterInSeconds: 300, policyDocuments: [] }
	return allow(event as never, context as never, () => {}) // the Lambda type wants a callback the helper never calls
}
