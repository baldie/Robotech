import { describe, expect, it } from 'vitest';
import { act, condition, selector, sequence, tick, utility, type Context } from './tree';
import type { Situation } from './utility';

const situation: Situation = {
	distance: 300,
	threat: 0,
	health: 1,
	ammo: 1,
	allies: 0,
	foe: 1,
	cover: 0,
	can: { thrusters: true, flying: true, boss: false }
};
const ctx = (over: Partial<Situation> = {}): Context => ({
	situation: { ...situation, ...over },
	mode: null
});
const scores = { approach: 0.2, flank: 0.3, retreat: 0.1, attack: 0.8, cover: 0 };

describe('the behaviour tree', () => {
	const tree = selector(
		sequence(
			condition((c) => c.situation.health < 0.25),
			act('flee', 'retreat')
		),
		sequence(
			condition((c) => c.situation.distance > 700),
			act('patrol', null)
		),
		utility('engage', () => scores)
	);

	it('takes the first branch that succeeds, in priority order', () => {
		expect(tick(tree, ctx({ health: 0.1, distance: 900 }))).toMatchObject({
			mode: 'flee',
			action: 'retreat'
		});
		expect(tick(tree, ctx({ distance: 900 }))).toMatchObject({ mode: 'patrol', action: null });
	});

	it('scores the five actions inside the engage branch and picks the best', () => {
		const decision = tick(tree, ctx());
		expect(decision).toMatchObject({ mode: 'engage', action: 'attack' });
		expect(decision?.scores).toEqual(scores);
	});

	it('fails a sequence on its first failing condition', () => {
		const never = sequence(
			condition(() => false),
			act('patrol', null)
		);
		expect(tick(never, ctx())).toBeNull();
	});

	it('is deterministic', () => {
		expect(tick(tree, ctx({ distance: 420 }))).toEqual(tick(tree, ctx({ distance: 420 })));
	});
});
