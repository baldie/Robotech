import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { findCreditsProblems } from './check-credits';

describe('findCreditsProblems', () => {
	const made: string[] = [];
	afterEach(() => {
		for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
	});

	/** A fake repo: CREDITS.md at the root, and whatever dist/ is described. */
	function repo(dist: { credits?: string; html?: string } | null): string {
		const dir = mkdtempSync(join(tmpdir(), 'robotech-credits-'));
		made.push(dir);
		writeFileSync(join(dir, 'CREDITS.md'), '# Credits\n\nCC-BY-4.0.\n');
		if (dist) {
			mkdirSync(join(dir, 'dist'));
			if (dist.credits !== undefined) writeFileSync(join(dir, 'dist/credits.txt'), dist.credits);
			if (dist.html !== undefined) writeFileSync(join(dir, 'dist/index.html'), dist.html);
		}
		return dir;
	}

	const good = { credits: '# Credits\n\nCC-BY-4.0.\n', html: '<a href="/credits.txt">Credits</a>' };

	it('passes when the build serves the credits and links them', () => {
		expect(findCreditsProblems(repo(good))).toEqual([]);
	});

	it('fails when the build does not emit the credits', () => {
		const problems = findCreditsProblems(repo({ html: good.html }));
		expect(problems.join('\n')).toMatch(/dist\/credits\.txt is missing/);
	});

	it('fails when the served copy has drifted from the root file', () => {
		const problems = findCreditsProblems(repo({ ...good, credits: '# Credits\n\nstale\n' }));
		expect(problems.join('\n')).toMatch(/not byte-identical/);
	});

	it('fails when nothing in the UI links the credits', () => {
		const problems = findCreditsProblems(repo({ ...good, html: '<canvas id="scene"></canvas>' }));
		expect(problems.join('\n')).toMatch(/not reachable from the UI/);
	});

	it('fails when there is no build at all', () => {
		expect(findCreditsProblems(repo(null))).toHaveLength(2);
	});
});
