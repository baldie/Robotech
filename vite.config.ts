import { defineConfig } from 'vite';

export default defineConfig({
	define: {
		'import.meta.env.VITE_FLIGHT_REVIEW': JSON.stringify(
			process.env.VITE_FLIGHT_REVIEW ??
				(process.env.VERCEL_ENV === 'preview' &&
				process.env.VERCEL_GIT_COMMIT_REF === 'codex/flight-core'
					? '1'
					: '0')
		)
	},
	build: {
		target: 'es2022',
		outDir: 'dist',
		// Vite's default is 'assets', which is also where the asset pipeline writes
		// the game's models (public/assets/, copied verbatim into dist/). Both
		// landing in dist/assets/ puts hashed bundle chunks and hand-placed model
		// directories in one namespace, where a future model id of 'index-a1b2c3d4'
		// — or a Vite change to its hashing — could collide silently. The bundle
		// moves rather than the models: our model URLs are already committed to
		// manifest.json and to public/assets/ on disk, while bundle URLs are
		// generated fresh by every build and referenced by nothing we write.
		assetsDir: 'bundle',
		sourcemap: true
	},
	server: {
		open: true
	}
});
