import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { DEV_BUILD } from '../src/core/build/builds.ts';
import { readBuildInfo } from './build-info-plugin.ts';

describe('readBuildInfo', () => {
	it('is the dev build outside a repository, never an error', () => {
		const dir = mkdtempSync(join(tmpdir(), 'build-info-'));
		expect(readBuildInfo(dir, {})).toEqual(DEV_BUILD);
	});
	it('reads this checkout: a commit and up to five builds', () => {
		const info = readBuildInfo(process.cwd(), {});
		expect(info.known).toBe(true);
		expect(info.commit).toMatch(/^[0-9a-f]{7,}$/);
		expect(info.builds.length).toBeGreaterThan(0);
		expect(info.builds.length).toBeLessThanOrEqual(5);
	});
});

/**
 * A tiny main: each PR is a branch with one file, merged with --no-ff, so the
 * history has the shape GitHub's merge button gives.
 */
function repoWith(prs: { n: number; file: string }[]): string {
	const dir = mkdtempSync(join(tmpdir(), 'build-info-repo-'));
	const git = (...args: string[]) =>
		execFileSync('git', args, {
			cwd: dir,
			stdio: 'ignore',
			env: {
				...process.env,
				GIT_AUTHOR_NAME: 't',
				GIT_AUTHOR_EMAIL: 't@t',
				GIT_COMMITTER_NAME: 't',
				GIT_COMMITTER_EMAIL: 't@t'
			}
		});
	git('init', '-q', '-b', 'main');
	writeFileSync(join(dir, 'README.md'), 'x');
	git('add', '.');
	git('commit', '-q', '-m', 'root');
	for (const { n, file } of prs) {
		git('checkout', '-q', '-b', `issue-${n}`);
		mkdirSync(join(dir, file, '..'), { recursive: true });
		writeFileSync(join(dir, file), String(n));
		git('add', '.');
		git('commit', '-q', '-m', `Work for ${n}`);
		git('checkout', '-q', 'main');
		git(
			'merge',
			'-q',
			'--no-ff',
			`issue-${n}`,
			'-m',
			`Merge pull request #${n} from baldie/issue-${n}`,
			'-m',
			`PR ${n}`
		);
	}
	return dir;
}

describe('readBuildInfo lists only game builds (#2012)', () => {
	const prs = [
		{ n: 1, file: 'src/a.ts' },
		{ n: 2, file: 'src/b.ts' },
		{ n: 3, file: 'src/c.ts' },
		{ n: 4, file: 'tools/autonomy/sweep.ts' },
		{ n: 5, file: 'src/d.ts' },
		{ n: 6, file: '.claude/agents/lark.md' },
		{ n: 7, file: 'src/e.ts' },
		{ n: 8, file: 'src/e.test.ts' },
		{ n: 9, file: 'public/assets/x.glb' }
	];
	it('reads past pipeline merges to fill five game builds, numbering every commit', () => {
		const info = readBuildInfo(repoWith(prs), {});
		expect(info.number).toBe(10);
		expect(info.builds.map((b) => b.prs[0]!.number)).toEqual([9, 7, 5, 3, 2]);
		expect(info.builds.map((b) => b.number)).toEqual([10, 8, 6, 4, 3]);
	});
	it('falls back to the plain history in a shallow clone that cannot show the files', () => {
		const shallow = mkdtempSync(join(tmpdir(), 'build-info-shallow-'));
		execFileSync('git', ['clone', '-q', '--depth', '1', `file://${repoWith(prs)}`, shallow], {
			stdio: 'ignore'
		});
		const info = readBuildInfo(shallow, {});
		expect(info.known).toBe(true);
		expect(info.number).toBeNull();
		expect(info.builds.map((b) => b.prs[0]!.number)).toEqual([9]);
	});
});
