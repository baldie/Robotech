// The kanban board was retired on 2026-12-05 for GitHub issues. Any live file
// that still mentions it would send an agent looking for a board that no longer
// exists. Historical records keep their mentions; they describe what was true.
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const HISTORICAL = [
	/^docs\/superpowers\/plans\//,
	/^docs\/superpowers\/specs\//,
	/^Artifacts\//,
	/^Decisions\//,
	/^tools\/autonomy\// // the migration tool names the old file
];

describe('the retired kanban board', () => {
	it('is not mentioned outside historical records', () => {
		const out = spawnSync('git', ['grep', '-il', 'kanban'], { encoding: 'utf8' });
		const live = out.stdout
			.split('\n')
			.filter(Boolean)
			.filter((path) => !HISTORICAL.some((re) => re.test(path)));
		expect(live).toEqual([]);
	});
});
