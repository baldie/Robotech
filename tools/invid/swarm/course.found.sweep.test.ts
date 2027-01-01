// The house-post jam and shuttle cases (#3619) and narrow-opening wedging (#3618):
// guarded under both pre-swarm (`shipped`) and Directed (`mind: 'B'`, orders live, #3514).
// Found in the old, smaller town, and laid here at a home as far north of the main street as that house was,
// 314 m ("stuck") and 314.8 m ("shuttle") east of it (#3815): a few of the Invid start up to 6 m off that, where
// a house, a tree or a rock stands now. Scouts come closer to walls since #3963, and shoved the shuttle's pilot
// past the way in: that pilot starts 2 m further west and the one of "stuck" 1 m, in line with it, so both walk
// straight in. A start up to 0.3 m either side does as well.
// No Invid sees through a wall between two rooms since #4293, so the Soldier starts in the street, where it sees
// the pilot go in: from the north-west, where it stood, it lost them at the door and had nobody post a watch.
// Without the #3619 fix each case still has suspects going for a post.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { SwarmCase } from './cases';
import { watchCase } from './jams.frame';
import { casesOf, seedsOf } from './protocol';
import { groundOf, siteFor, stage } from './scenarios';

const cases = JSON.parse(
	readFileSync('tools/invid/swarm/course.found.json', 'utf8')
) as SwarmCase[];

describe('Scouts watching a house (#3619)', () => {
	it.each(
		cases.flatMap((c) => [
			[`${c.id} (shipped)`, c] as const,
			[`${c.id} (Directed)`, { ...c, mind: 'B' as const }] as const
		])
	)(
		'%s has no suspect going for a post',
		(_, c) => {
			const { report } = watchCase(c);
			const postSuspects = report.suspects.filter((s) =>
				s.goals.some((g) => g.startsWith('post '))
			);
			expect(postSuspects).toEqual([]);
			// The pilot did go in, and they did stand and watch the house.
			expect(report.doing.post).toBeGreaterThan(0.1);
		},
		60_000
	);
});

describe('Scouts through a narrow opening (#3618)', () => {
	it('three Scouts clear development-01 choke under Directed without wedging', () => {
		const seed = seedsOf('development', { purpose: 'course' }).get('development-01')!;
		const g = groundOf(seed);
		const c = casesOf('development', ['development-01'], [{ total: 3, leaders: 0 }]).find(
			(x) => x.kind === 'choke'
		)!;
		const { site } = siteFor(c, 'main', g);
		const { report } = watchCase(stage(c, 'main', site!, seed, 'C'));
		expect(report.suspects).toEqual([]);
	}, 60_000);
});
