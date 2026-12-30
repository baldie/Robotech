import { realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import process from 'node:process';
import { defineConfig } from 'vitest/config';

import { SweepSequencer } from './tools/ci/sweep-shards.ts';
import { checkCanonicalCwd } from './tools/vitest-cwd.ts';

// Refuse a mis-cased working directory instead of failing every suite (#18).
const cwdCheck = checkCanonicalCwd(process.cwd(), realpathSync.native(process.cwd()), {
	argv: process.argv.join(' '),
	node: process.version,
	vitest: (createRequire(import.meta.url)('vitest/package.json') as { version: string }).version,
	platform: process.platform
});
if (!cwdCheck.ok) throw new Error(cwdCheck.message);

export default defineConfig({
	test: {
		// The core is engine-free, so its tests need no browser environment.
		environment: 'node',

		// The asset-pipeline tests are integration tests: several run the real
		// pipeline over the real 100 MB+ source models. Vitest's 5s default was
		// never appropriate for them and made the gate non-deterministic — the
		// hero bake-then-join test measures 5.06s, so it passed or failed on
		// machine load alone. 30s is generous enough for a loaded machine and
		// still short enough that a genuine hang fails rather than hangs CI.
		testTimeout: 30_000,

		// Sweep files get 120 s instead (#3971); a limit in a file still wins.
		setupFiles: ['tools/ci/sweep-timeout.setup.ts'],

		include: ['src/**/*.test.ts', 'tools/**/*.test.ts'],

		// Only `--shard` runs use it: CI's `ci sweep` shards get even work (#2752).
		sequence: { sequencer: SweepSequencer },

		// Keep each file's transformed code on disk between runs (#506), so the
		// edit loop re-transforms only what changed. Measured on the fast suite
		// in back-to-back pairs on a loaded 28-core machine: summed transform
		// 60-114 s down to 10-21 s, wall 38-61 s down to 29-46 s. Entries are
		// keyed by file content, Vitest version and config, so a stale entry
		// cannot be served; `npx vitest --clearCache` empties it. It lives in
		// node_modules/.vitest-cache, per checkout. Vitest 5 made it a top-level
		// option; it was `experimental.fsModuleCache` before (#1537).
		//
		// Tried and rejected: `isolate: false` for src/core (no measurable win:
		// the "import" figure is mostly test files' own top-level work, which
		// sharing modules across files does not save), and pre-bundling Babylon with
		// `deps.optimizer.ssr` (the tools/assets Babylon tests then fail).
		fsModuleCache: true
	}
});
