import { describe, expect, it } from 'vitest';
import {
	ACTIONS,
	best,
	curve,
	scoreActions,
	scoreRule,
	type Behaviour,
	type Situation
} from './utility';
import { INTRUDER_BEHAVIOUR } from './behaviour';

const calm: Situation = {
	distance: 300,
	threat: 0,
	health: 1,
	ammo: 1,
	allies: 0,
	foe: 1,
	cover: 0,
	can: { thrusters: true, flying: true, boss: false }
};

describe('response curves', () => {
	it('ramps linearly between its ends and clamps outside them', () => {
		const ramp = { kind: 'ramp', from: 100, to: 300 } as const;
		expect(curve(ramp, 0)).toBe(0);
		expect(curve(ramp, 200)).toBeCloseTo(0.5);
		expect(curve(ramp, 400)).toBe(1);
	});

	it('runs a ramp backwards when its ends are swapped', () => {
		const falling = { kind: 'ramp', from: 300, to: 100 } as const;
		expect(curve(falling, 0)).toBe(1);
		expect(curve(falling, 400)).toBe(0);
	});

	it('peaks a bell at its peak and is zero at its edges', () => {
		const bell = { kind: 'bell', low: 100, peak: 300, high: 600 } as const;
		expect(curve(bell, 300)).toBe(1);
		expect(curve(bell, 100)).toBe(0);
		expect(curve(bell, 600)).toBe(0);
		expect(curve(bell, 450)).toBeCloseTo(0.5);
	});
});

describe('the utility scorer', () => {
	it('scores every action between 0 and 1', () => {
		for (const threat of [0, 0.5, 1]) {
			for (const distance of [50, 300, 700]) {
				const scores = scoreActions(INTRUDER_BEHAVIOUR, { ...calm, threat, distance });
				for (const action of ACTIONS) {
					expect(scores[action]).toBeGreaterThanOrEqual(0);
					expect(scores[action]).toBeLessThanOrEqual(1);
				}
			}
		}
	});

	it('is deterministic: the same situation scores the same', () => {
		const s = { ...calm, threat: 0.4, distance: 420, cover: 0.3 };
		expect(scoreActions(INTRUDER_BEHAVIOUR, s)).toEqual(scoreActions(INTRUDER_BEHAVIOUR, s));
	});

	it('presses a player who is not aiming at it at mid range', () => {
		expect(best(scoreActions(INTRUDER_BEHAVIOUR, { ...calm, distance: 300 }))).toBe('attack');
	});

	it('comes back for a player who has fallen behind', () => {
		expect(best(scoreActions(INTRUDER_BEHAVIOUR, { ...calm, distance: 650 }))).toBe('approach');
	});

	it('jinks out of the sights of a player aiming at it', () => {
		expect(best(scoreActions(INTRUDER_BEHAVIOUR, { ...calm, threat: 1, distance: 400 }))).toBe(
			'flank'
		);
	});

	it('breaks off when the player is on top of it and aiming', () => {
		expect(best(scoreActions(INTRUDER_BEHAVIOUR, { ...calm, threat: 1, distance: 80 }))).toBe(
			'retreat'
		);
	});

	it('takes cover when outgunned with the hull at hand', () => {
		expect(
			best(scoreActions(INTRUDER_BEHAVIOUR, { ...calm, threat: 1, distance: 400, cover: 1 }))
		).toBe('cover');
	});

	it('lets what the enemy can do change what an action is worth', () => {
		const tight = { ...calm, threat: 1, distance: 400 };
		const without = { ...tight, can: { ...tight.can, thrusters: false } };
		expect(scoreActions(INTRUDER_BEHAVIOUR, without).flank).toBeLessThan(
			scoreActions(INTRUDER_BEHAVIOUR, tight).flank
		);
	});

	it('reads its rules from the behaviour table, so editing the table changes the choice', () => {
		const coward: Behaviour = {
			...INTRUDER_BEHAVIOUR,
			retreat: { weight: 1, considerations: [] }
		};
		expect(best(scoreActions(coward, { ...calm, distance: 300 }))).toBe('retreat');
	});

	it('presses a player whose shield is low, even under their guns', () => {
		const aimedAt = { ...calm, threat: 0.8, distance: 200 };
		expect(best(scoreActions(INTRUDER_BEHAVIOUR, { ...aimedAt, foe: 0.1 }))).toBe('attack');
		expect(best(scoreActions(INTRUDER_BEHAVIOUR, { ...aimedAt, foe: 1 }))).not.toBe('attack');
	});

	it('leaves a player alone whose shield is still healthy', () => {
		const aimedAt = { ...calm, threat: 0.8, distance: 200 };
		expect(best(scoreActions(INTRUDER_BEHAVIOUR, { ...aimedAt, foe: 0.6 }))).not.toBe('attack');
	});

	it("takes the better of a rule's clauses", () => {
		const rule = {
			weight: 0.5,
			considerations: [],
			or: {
				weight: 0.9,
				considerations: [{ input: 'foe', curve: { kind: 'ramp', from: 1, to: 0 } }]
			}
		} as const;
		expect(scoreRule(rule, { ...calm, foe: 1 })).toBeCloseTo(0.5);
		expect(scoreRule(rule, { ...calm, foe: 0 })).toBeCloseTo(0.9);
	});

	it('breaks an exact tie in the fixed action order', () => {
		const flat = { approach: 0.5, flank: 0.5, retreat: 0.5, attack: 0.5, cover: 0.5 };
		expect(best(flat)).toBe(ACTIONS[0]);
	});
});
