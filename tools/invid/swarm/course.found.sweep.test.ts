// The house-post jam and shuttle cases (#3619) and narrow-opening wedging (#3618):
// guarded under both pre-swarm (`shipped`) and Directed (`mind: 'B'`, orders live, #3514).
// All of it 96 m west of where it was found: the homes' block moved that far as the town grew (#3815).
// Scouts 3 and 8 of the shuttle start up to 6 m off that: a house and a ruin stand there now (#3405, #3815).
// Without the #3619 fix the case still has suspects going for a post.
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
