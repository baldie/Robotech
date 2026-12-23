import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEV_BUILD } from '../src/core/build/builds.ts';
import { readBuildInfo } from './build-info-plugin.ts';
import { repoWith } from './build-info-plugin.checks';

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
