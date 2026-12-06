import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';

/**
 * The one resolved path to `CREDITS.md`, from this file's own location rather
 * than the working directory, so build and dev read the same file wherever the
 * process was started. `tools/check-credits.ts` derives its path the same way.
 */
export const CREDITS_SOURCE = new URL('../CREDITS.md', import.meta.url);

/**
 * Serves `CREDITS.md` as `credits.txt`, which `index.html` links to.
 *
 * CREDITS.md claimed it "ships with the game and must stay reachable from the
 * UI" while sitting at the repo root, out of `public/`, linked from nothing.
 * CC-BY-4.0 asks that the credit be reproduced wherever the work is shared, so
 * the right end state for a game built on four CC-BY models is attribution one
 * click from the game - not a prettier sentence.
 *
 * One source, read at request/build time, so the root file stays the only
 * source of truth and cannot drift from what is served. `.txt` rather than
 * `.md` because every browser renders `text/plain` inline, while
 * `text/markdown` downloads in some of them, and a credits link that downloads
 * a file is not reachable.
 *
 * Two paths, because `generateBundle` does not run under `vite dev`: the build
 * emits the file, and `configureServer` serves the same bytes in dev (preview
 * serves the built `dist/`). `tools/check-credits.ts` runs after the build in
 * `npm run ci` and fails if the emitted copy is not byte-identical or if
 * `index.html` stops linking it.
 */
export function credits(): Plugin {
	return {
		name: 'robotech-credits',
		configureServer(server) {
			server.middlewares.use((req, res, next) => {
				if (req.url?.split('?')[0] !== '/credits.txt') return next();
				res.setHeader('Content-Type', 'text/plain; charset=utf-8');
				res.end(readFileSync(CREDITS_SOURCE));
			});
		},
		generateBundle() {
			this.emitFile({
				type: 'asset',
				fileName: 'credits.txt',
				source: readFileSync(CREDITS_SOURCE)
			});
		}
	};
}
