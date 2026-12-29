// The house-post jam and shuttle cases (#3619): Scouts sent to watch a door settle without shoving each other off.
// Scouts 3 and 8 of the shuttle start 1 m and 5 m from where they were found: a ruin stands there now (#3405).
// Without the #3619 fix the case still has suspects going for a post.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { SwarmCase } from './cases';
import { watchCase } from './jams.frame';

const cases = JSON.parse(
	readFileSync('tools/invid/swarm/course.found.json', 'utf8')
) as SwarmCase[];

describe('Scouts watching a house (#3619)', () => {
	it.each(cases.map((c) => [c.id, c] as const))(
		'%s has no suspect going for a post',
		(_, c) => {
			const { report } = watchCase(c);
			const postSuspects = report.suspects.filter((s) =>
				s.goals.some((g) => g.startsWith('post '))
			);
			expect(postSuspects).toEqual([]);
		},
		60_000
	);
});
