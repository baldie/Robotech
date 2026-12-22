import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DECISIONS_DIR, decisionProblems, nextNumber } from './unique.ts';

describe('Decisions numbers (#1435)', () => {
	it('are unique in the repo', () => {
		expect(decisionProblems(readdirSync(DECISIONS_DIR))).toEqual([]);
	});

	it('names a shared number and every file that shares it', () => {
		expect(
			decisionProblems(['0016-a.md', '0017-b.md', '0017-c.md', '0017-d.md', 'README.md'])
		).toEqual(['0017 is used by 3: 0017-b.md, 0017-c.md, 0017-d.md']);
	});

	it('names a file that is not a numbered record', () => {
		expect(decisionProblems(['17-fuel.md'])).toEqual(['17-fuel.md: not named NNNN-slug.md']);
	});

	it('gives the next free number', () => {
		expect(nextNumber(['0001-a.md', '0019-b.md', 'README.md'])).toBe('0020');
		expect(nextNumber([])).toBe('0001');
	});
});
