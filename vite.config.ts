import { defineConfig } from 'vite';

import { bootChunkGuard } from './tools/budget/boot-chunk-plugin.ts';
import { bootGroups } from './tools/bootGroups.ts';
import { buildInfoPlugin } from './tools/build-info-plugin.ts';
import { credits } from './tools/credits-plugin.ts';

export default defineConfig({
	// The boot-chunk guard (#1559): no multiplayer code in single player's first load, and a byte budget.
	plugins: [credits(), buildInfoPlugin(), bootChunkGuard()],
	define: {
		// VITE_FLIGHT_REVIEW=1 ships the dev tuning panel in a built preview.
		'import.meta.env.VITE_FLIGHT_REVIEW': JSON.stringify(process.env.VITE_FLIGHT_REVIEW ?? '0')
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
		sourcemap: true,
		// The boot in a few files, not two hundred (#3896): each one costs a slow phone a round trip.
		rolldownOptions: { output: { codeSplitting: { groups: bootGroups(import.meta.dirname) } } }
	},
	// Both ports are pinned, and both are strict. Vite's default on a busy port is
	// to walk to the next free one, which is why this repo collected six orphaned
	// servers on 4173/4178/4179/4180/4191/4317 in two days: every run that did not
	// clean up pushed the next one to a new port. A new port is a new origin, and a
	// new origin has to be granted browser access again by hand. Failing loudly on
	// a busy port is the cheaper error - it says "kill the stale server" instead of
	// silently costing a permission grant. To see what is holding one:
	//   netstat -ano | findstr :4173
	server: {
		port: 5173,
		strictPort: true,
		open: true
	},
	preview: {
		port: 4173,
		strictPort: true
	}
});
