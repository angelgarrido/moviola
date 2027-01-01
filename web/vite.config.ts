import { resolve } from 'node:path'
import { defineConfig } from 'vite'

// Two pages: the game (index.html) and the admin page (admin.html). CloudFront serves `/admin` from
// `admin.html`: SST's StaticSite router appends `.html` to a path with no extension.
export default defineConfig({
	build: {
		// The oldest TV browser we support: LG webOS 6 (2021) runs Chrome 79, where newer syntax (`??`, `?.`)
		// stops the page before it starts. One build for everyone: it adds under 1 kB to the download.
		// The rest is Vite's default, which the iPhones need too.
		target: ['chrome79', 'edge88', 'firefox78', 'safari14'],
		rollupOptions: {
			input: { main: resolve(__dirname, 'index.html'), admin: resolve(__dirname, 'admin.html') },
		},
	},
})
