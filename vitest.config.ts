import { defineConfig } from 'vitest/config';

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

		include: ['src/**/*.test.ts', 'tools/**/*.test.ts']
	}
});
