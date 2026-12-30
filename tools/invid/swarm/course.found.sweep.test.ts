// The house-post jam and shuttle cases (#3619) and narrow-opening wedging (#3618):
// guarded under both pre-swarm (`shipped`) and Directed (`mind: 'B'`, orders live, #3514).
// Scouts 3 and 8 of the shuttle start 1 m and 5 m from where they were found: a ruin stands there now (#3405).
// A log lies where the Soldier of both was found (#3407): it starts 2 m off. The pilot of "stuck" starts 1 m
// off, or the rocks and plants send them past the door they went in by, and nobody has a house to watch.
// That house is the office now (#3444), its door 3 m along: both pilots sidestep to it on the way over (from tick 960).
// The shuttle's sidestep is half as long since Scouts come closer to walls (#3963): their blows shove its pilot
// 2 m further along on the way.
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
