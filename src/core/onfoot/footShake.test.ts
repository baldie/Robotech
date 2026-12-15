import { describe, expect, it } from 'vitest';
import {
	defaultFootShake as T,
	footShakeOf,
	footfallShake,
	giantShake,
	GIANT_STEP,
	hitShake,
	pickFootShake,
	pilotGroundShake
} from './footShake';

const pilot = { x: 0, y: 0, z: 0 };
const at = (x: number) => ({ x, y: 0, z: 0 });

describe('footfallShake', () => {
	it('is heavy when close and stronger the closer it is', () => {
		expect(footfallShake(pilot, at(5))).toBe(T.heavy);
		expect(footfallShake(pilot, at(T.heavyRange))).toBe(T.heavy);
		expect(footfallShake(pilot, at(30))).toBeGreaterThan(footfallShake(pilot, at(60)));
		expect(footfallShake(pilot, at(60))).toBeGreaterThan(0);
	});
	it('is nothing out of range', () => {
		expect(footfallShake(pilot, at(T.stepRange))).toBe(0);
		expect(footfallShake(pilot, at(500))).toBe(0);
	});
});

describe('hitShake', () => {
	it('falls off with distance and stops at range', () => {
		expect(hitShake(pilot, at(0))).toBe(T.hit);
		expect(hitShake(pilot, at(10))).toBeGreaterThan(hitShake(pilot, at(30)));
		expect(hitShake(pilot, at(T.hitRange))).toBe(0);
	});
	it('weighs a blast more', () => {
		expect(hitShake(pilot, at(10), true)).toBeGreaterThan(hitShake(pilot, at(10)));
	});
});

describe('footShakeOf', () => {
	it('takes the strongest, never the sum', () => {
		const one = footShakeOf(pilot, { hits: [at(5)], blasts: [], steps: [at(5)] });
		expect(one).toBe(T.heavy);
		const many = footShakeOf(pilot, {
			hits: [at(1), at(1)],
			blasts: [at(1)],
			steps: [at(2), at(3)]
		});
		expect(many).toBeLessThanOrEqual(T.heavy);
	});
	it('is nothing with nothing near', () => {
		expect(footShakeOf(pilot, { hits: [at(200)], blasts: [], steps: [at(300)] })).toBe(0);
		expect(footShakeOf(pilot, { hits: [], blasts: [], steps: [] })).toBe(0);
	});
});

describe('pickFootShake', () => {
	it('is on, off with ?footshake=off, and a quarter for reduced motion', () => {
		expect(pickFootShake('', false)).toBe(1);
		expect(pickFootShake('?footshake=off', false)).toBe(0);
		expect(pickFootShake('', true)).toBe(T.reducedMotion);
		expect(pickFootShake('?footshake=off', true)).toBe(0);
	});

	it("feels the Destroid's feet (#927) from a roof blocks away, where a pod's are lost", () => {
		expect(footfallShake(pilot, at(300))).toBe(0);
		const far = giantShake(pilot, at(300));
		expect(far).toBeGreaterThan(0.1);
		expect(giantShake(pilot, at(40))).toBeGreaterThan(far);
		expect(giantShake(pilot, at(GIANT_STEP.range))).toBe(0);
		expect(footShakeOf(pilot, { hits: [], blasts: [], steps: [], giants: [at(300)] })).toBe(far);
	});
});

describe('pilotGroundShake (#1498)', () => {
	const impact = { hits: [at(5)], blasts: [], steps: [] };
	it('shakes for an impact 5 m from the pilot on foot', () => {
		expect(pilotGroundShake(false, pilot, impact)).toBeGreaterThan(0);
	});
	it('does not shake for the same impact while driving', () => {
		expect(pilotGroundShake(true, pilot, impact)).toBe(0);
		expect(pilotGroundShake(true, pilot, { ...impact, hits: [], blasts: [at(5)] })).toBe(0);
		expect(pilotGroundShake(true, pilot, impact, [2.2])).toBe(0);
	});
	it('on foot keeps the stronger of the extra kicks', () => {
		expect(pilotGroundShake(false, pilot, impact, [2.2])).toBe(2.2);
	});
});
