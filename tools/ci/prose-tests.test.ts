// #2803: a docs-only PR runs `npm run lint` and nothing else, so lint must end
// with the prose tests, and every listed test must exist.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path/posix';
import { describe, expect, it } from 'vitest';
import { PROSE_TESTS } from './prose-tests.mjs';

describe('prose tests in lint', () => {
	it('lint runs them', () => {
		const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
		expect(pkg.scripts.lint).toContain('node tools/ci/prose-tests.mjs');
	});
	it('names the retired-board, CLAUDE.md and planning tests, all present', () => {
		expect(PROSE_TESTS.length).toBeGreaterThanOrEqual(3);
		for (const prefix of PROSE_TESTS as string[]) {
			const dir = dirname(prefix);
			const found = readdirSync(dir).some(
				(f) => join(dir, f).startsWith(prefix) && f.endsWith('.test.ts')
			);
			expect(found, prefix).toBe(true);
		}
	});
});
