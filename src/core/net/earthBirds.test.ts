// The birds in a run's rules and its start (#3239): what core/net wires up.
// What they do is core/earth's birds.test.ts.
import { describe, expect, it } from 'vitest';
import { birdPerches, BIRDS, pickBirds } from '../earth/birds';
import { rulesFor, sim } from '../earth/flowers.checks';
import { EXPERIMENTS } from '../experiments';
import { hands } from '../players/hands.checks';
import { city } from '../players/stepWorld.checks';
import { createWorld, joinWorld, seatOf, stepWorld } from '../players/world';
import { startRun } from './start';

const start = { from: 'deck', speed: 0, stages: [] } as const;

describe('the birds in a run’s rules (#3239)', () => {
	it('are on by default on Earth alone, off with the kill switch, and gone from Experimental (#3598)', () => {
		expect([pickBirds(''), pickBirds('?birds=on'), pickBirds('?birds=off')]).toEqual([
			true,
			true,
			false
		]);
		expect(EXPERIMENTS.some((e) => e.param === 'birds')).toBe(false);
		const on = rulesFor();
		const off = rulesFor('&birds=off');
		expect([on, off, city(false)].map((r) => !!r.birds)).toEqual([true, false, false]);
		expect(startRun(off, start).birds).toBeUndefined();
	});

	it('bring the town’s perches, a flock on each of the first, in solo and co-op', () => {
		const on = rulesFor();
		expect(on.birds?.at).toEqual(birdPerches(sim));
		const begun = startRun(on, start);
		expect(begun.birds).toHaveLength(BIRDS.flocks);
		const two = joinWorld(createWorld(begun, 'a'), 'b', begun);
		const stepped = stepWorld(two, { a: hands(), b: hands() }, on).world;
		expect(seatOf(stepped, 'a').birds).toHaveLength(BIRDS.flocks);
		expect(seatOf(stepped, 'b').birds).toEqual(seatOf(stepped, 'a').birds);
	});
});
