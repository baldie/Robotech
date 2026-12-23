// The slower cases of build-info-plugin.test.ts, moved out of the edit loop (#2713).
import { describe, expect, it } from 'vitest';
import { readBuildInfo } from './build-info-plugin.ts';
import { repoWith } from './build-info-plugin.checks';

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
});
