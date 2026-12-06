import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

/**
 * Copies `CREDITS.md` into the build as `credits.txt`, which `index.html`
 * links to.
 *
 * CREDITS.md claimed it "ships with the game and must stay reachable from the
 * UI" while sitting at the repo root, out of `public/`, linked from nothing.
 * CC-BY-4.0 asks that the credit be reproduced wherever the work is shared, so
 * the right end state for a game built on four CC-BY models is attribution one
 * click from the game - not a prettier sentence.
 *
 * One copy, read at build time, so the root file stays the only source of
 * truth and cannot drift from what is served. `.txt` rather than `.md` because
 * every browser renders `text/plain` inline, while `text/markdown` downloads
 * in some of them, and a credits link that downloads a file is not reachable.
 *
 * `tools/check-credits.ts` runs after the build in `npm run ci` and fails if
 * the emitted copy is not byte-identical or if `index.html` stops linking it.
 */
function credits(): Plugin {
	return {
		name: 'robotech-credits',
		generateBundle() {
			this.emitFile({
				type: 'asset',
				fileName: 'credits.txt',
				source: readFileSync('CREDITS.md')
			});
		}
	};
}

export default defineConfig({
	plugins: [credits()],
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
