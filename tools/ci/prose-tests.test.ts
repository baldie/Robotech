// #2803: a docs-only PR runs `npm run lint` and nothing else, so lint must end
// with the prose tests, and every listed test must exist.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PROSE_TESTS } from './prose-tests.mjs';

describe('prose tests in lint', () => {
	it('lint runs them', () => {
		const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
		expect(pkg.scripts.lint).toContain('node tools/ci/prose-tests.mjs');
	});
	it('names the retired-board, CLAUDE.md and planning tests, all present', () => {
		expect(PROSE_TESTS).toEqual(
			expect.arrayContaining([
				'tools/autonomy/no-kanban.test.ts',
				'tools/claude-md.test.ts',
				'tools/autonomy/planned.test.ts'
			])
		);
		for (const file of PROSE_TESTS as string[]) expect(existsSync(file)).toBe(true);
	});
});
