/// <reference path="./.sst/platform/config.d.ts" />

// Robaplanos: static web, a small API, a real-time channel and the question bank. The resources are
// in infra/ (one file per concern); this file keeps only the app settings.
export default $config({
	app(input) {
		return {
			// The game's former name. Never change it: SST would create a new app, with an empty table and no secrets
			name: 'moviola',
			removal: 'remove',
			home: 'aws',
			providers: {
				aws: {
					// En CI las credenciales llegan por variables de entorno
					profile: process.env.CI ? undefined : 'moviola-temp',
					region: 'eu-west-3',
					defaultTags: {
						tags: { project: 'moviola', owner: 'angelgarrido', managed_by: 'sst', environment: input?.stage ?? 'dev' },
					},
				},
			},
		}
	},
	async run() {
		// Everything is in infra/, one file per concern
		const infra = await import('./infra/index.js')
		return infra.outputs
	},
})
