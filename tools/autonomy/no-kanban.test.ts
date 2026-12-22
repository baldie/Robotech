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
	/^tools\/autonomy\/no-kanban\.test\.ts$/ // this test names what it guards against
];

describe('the retired kanban board', () => {
	it.each(['kanban', 'Needs David'])('%s is not mentioned outside historical records', (term) => {
		const out = spawnSync('git', ['grep', '-il', term], { encoding: 'utf8' });
		// 0 = matches, 1 = none; anything else means the grep itself failed.
		expect([0, 1]).toContain(out.status);
		const live = out.stdout
			.split('\n')
			.filter(Boolean)
			.filter((path) => !HISTORICAL.some((re) => re.test(path)));
		expect(live).toEqual([]);
	});
});
