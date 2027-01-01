/* Tipos de los recursos enlazados. `sst dev` y `sst deploy` regeneran este archivo. */
import 'sst'
declare module 'sst' {
	export interface Resource {
		App: { name: string; stage: string }
		SecretTmdbToken: { type: 'sst.sst.Secret'; value: string }
		SecretRoomTokenKey: { type: 'sst.sst.Secret'; value: string }
		SecretHostCode: { type: 'sst.sst.Secret'; value: string }
		SecretAdminKey: { type: 'sst.sst.Secret'; value: string }
		SecretAnthropicKey: { type: 'sst.sst.Secret'; value: string }
		Data: { name: string; type: 'sst.aws.Dynamo' }
		PosterMail: { configSet: string; sender: string; type: 'sst.aws.Email' }
		QuizCollectQueue: { type: 'sst.aws.Queue'; url: string }
		QuizWriteQueue: { type: 'sst.aws.Queue'; url: string }
	}
}
export {}
