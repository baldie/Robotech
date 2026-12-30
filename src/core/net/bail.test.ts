// Jumping off the Cyclone at speed (#3816) in a run's rules, and in a shared
// world: what core/net wires up. How it goes is core/earth/bail's tests.
import { describe, expect, it } from 'vitest';
import { BAIL, DRIVE, pickBail } from '../drive';
import { bailRules, bikeOf, jumped, street } from '../earth/bail.checks';
import { STILL } from '../earth/armourSkid.checks';
import { EXPERIMENTS } from '../experiments';
import { use } from '../players/hands.checks';
import { createWorld, joinWorld, seatOf, SOLO, stepWorld } from '../players/world';
import { stepRun, type Run } from '../run';
import { startRun } from './start';

const ON = bailRules();

describe('jumping off the Cyclone at speed in a run (#3816)', () => {
	it('is only with its Experimental toggle on', () => {
		expect(['?bail=on', '', '?bail=off'].map(pickBail)).toEqual([true, false, false]);
		expect(ON.drive!.tuning).toMatchObject({ bail: BAIL });
		expect(bailRules('').drive!.tuning).not.toHaveProperty('bail');
		expect(DRIVE).not.toHaveProperty('bail');
		expect(EXPERIMENTS.find((e) => e.param === 'bail')?.issue).toBe(3816);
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
});
