import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

try {
	process.loadEnvFile('.env');
} catch {
	// no .env
}

export default defineConfig({
	plugins: [
		sveltekit({
			adapter: adapter(),
			// hooks.server.ts decides about requests from other sites (sameSite), also without https on a test machine.
			csrf: { trustedOrigins: ['*'] },
			csp: {
				mode: 'auto',
				directives: {
					'default-src': ['self'], 'script-src': ['self'], 'style-src': ['self', 'unsafe-inline'], 'img-src': ['self', 'data:', 'blob:'], 'font-src': ['self', 'data:'],
					'connect-src': ['self'], 'form-action': ['self'], 'frame-ancestors': ['none'], 'base-uri': ['self'], 'object-src': ['none']
				}
			},
			version: { pollInterval: 0 }
		})
	]
});
