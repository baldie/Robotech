import { defineConfig } from 'vitest/config';

export default defineConfig({
	test: {
		// The core is engine-free, so its tests need no browser environment.
		environment: 'node',
		include: ['src/**/*.test.ts', 'tools/**/*.test.ts']
	}
});
