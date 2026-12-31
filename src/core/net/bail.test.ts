// Jumping off the Cyclone at speed (#3816) in a run's rules, and in a shared
// world: what core/net wires up. How it goes is core/earth/bail's tests.
import { describe, expect, it } from 'vitest';
import { bailRules, bikeOf, jumped, street } from '../earth/bail.checks';
import { STILL } from '../earth/armourSkid.checks';
import { EXPERIMENTS } from '../experiments';
import { use } from '../players/hands.checks';
import { createWorld, joinWorld, seatOf, SOLO, stepWorld } from '../players/world';
import { driveOffer, stepRun, type Run } from '../run';
import { othersIn } from './mp/sharedPoses';
import { startRun } from './start';
import { viewOf } from './view';

const ON = bailRules();

describe('jumping off the Cyclone at speed in a run (#3816)', () => {
	it('is for everyone, with no switch (#4042)', () => {
		expect(EXPERIMENTS.find((e) => e.param === 'bail')).toBeUndefined();
		expect(driveOffer(street(ON, 34), ON)).toBe('out');
		expect(jumped(street(ON, 34), ON, 1)[1]!.run.foot!.vx).toBeGreaterThan(30);
	});

	it('takes the press off the input record, and the bike it leaves is plain data', () => {
		const end = jumped(street(ON, 34), ON, 10).at(-1)!.run;
		expect(end.drive ?? null).toBeNull();
		const bike = bikeOf(end, ON)!;
		expect(bike.loose).toBe('running');
		expect(JSON.parse(JSON.stringify(bike))).toEqual(bike);
	});

	it('goes the very same in a shared world, moved once a tick however many are in it', () => {
		let alone = street(ON, 34);
		let world = joinWorld(
			createWorld(alone, SOLO),
			'ben',
			startRun(ON, { from: 'deck', speed: 0, stages: [] })
		);
		let rolled = 0;
		for (let t = 0; t < 60; t++) {
			const input = t === 5 ? use : STILL;
			alone = stepRun(alone, input, ON).run;
			world = stepWorld(world, { [SOLO]: input, ben: STILL }, ON).world;
			world = JSON.parse(JSON.stringify(world)) as typeof world;
			const plain = (r: Run) =>
				JSON.parse(JSON.stringify([r.drive ?? null, bikeOf(r, ON) ?? null])) as unknown;
			expect(plain(seatOf(world, SOLO)), `tick ${t}`).toEqual(plain(alone));
			if (bikeOf(alone, ON)?.loose) rolled++;
		}
		expect(rolled).toBeGreaterThan(50);
	});

	it('shows a friend in the same world the same slide, and its pose (#4042)', () => {
		let alone = street(ON, 34);
		let world = joinWorld(
			createWorld(alone, SOLO),
			'ben',
			startRun(ON, { from: 'deck', speed: 0, stages: [] })
		);
		const roster = [{ id: 1, player: SOLO }];
		const stances: (string | undefined)[] = [];
		for (let t = 0; t < 120; t++) {
			const input = t === 5 ? use : STILL;
			alone = stepRun(alone, input, ON).run;
			world = stepWorld(world, { [SOLO]: input, ben: STILL }, ON).world;
			world = JSON.parse(JSON.stringify(world)) as typeof world;
			const seen = viewOf(world, 'ben', ON);
			const [other] = othersIn(seen, roster, t, ON);
			const { x, y, z } = other!.pose;
			expect({ x, y, z }, `tick ${t}`).toEqual({ ...alone.foot!.position });
			expect(other!.pose.stance === 'slide', `tick ${t}: the pose`).toBe(!!alone.foot!.slide);
			stances.push(other!.pose.stance);
		}
		expect(stances.filter((s) => s === 'slide').length).toBeGreaterThan(40);
		expect(stances.at(-1), 'up again').toBeUndefined();
	});
});
