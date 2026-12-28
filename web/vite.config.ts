import { resolve } from 'node:path'
import { defineConfig } from 'vite'

// Two pages: the game (index.html) and the admin page (admin.html). CloudFront serves `/admin` from
// `admin.html`: SST's StaticSite router appends `.html` to a path with no extension.
export default defineConfig({
	build: {
		rollupOptions: {
			input: { main: resolve(__dirname, 'index.html'), admin: resolve(__dirname, 'admin.html') },
		},
	},
})
