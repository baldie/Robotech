import { describe, expect, it } from 'vitest';
import { CASINGS, casingClink, pickGunBrass } from './casings';

const strike = (speed: number, first = true) => ({ at: { x: 0, y: 0, z: 0 }, speed, first });

describe('pickGunBrass', () => {
	it('opts in on on, 1, or true and stays off otherwise', () => {
		expect(pickGunBrass('')).toBe(false);
		expect(pickGunBrass('?gunbrass=off')).toBe(false);
		expect(pickGunBrass('?gunbrass=on')).toBe(true);
		expect(pickGunBrass('?gunbrass=1')).toBe(true);
		expect(pickGunBrass('?gunbrass=true')).toBe(true);
		expect(pickGunBrass('?gunbrass=ON')).toBe(true);
	});
});

describe('casingClink (#2310)', () => {
	it('rings once per strike, the first louder than a bounce', () => {
		const first = casingClink(strike(6), 'concrete', 4, () => 0.5)!;
		const bounce = casingClink(strike(6, false), 'concrete', 4, () => 0.5)!;
		expect(first.pings).toHaveLength(1);
		expect(first.pings[0]!.bounces).toBe(0);
		expect(bounce.gain).toBeLessThan(first.gain);
	});

	it('is softer for a softer strike, and damped and lower on grass', () => {
		const hard = casingClink(strike(7), 'concrete', 4, () => 0.5)!;
		const soft = casingClink(strike(1), 'concrete', 4, () => 0.5)!;
		const grass = casingClink(strike(7), 'grass', 4, () => 0.5)!;
		expect(soft.gain).toBeLessThan(hard.gain);
		expect(grass.gain).toBeCloseTo(hard.gain * CASINGS.grassGain);
		expect(grass.pings[0]!.freqHz).toBeLessThan(hard.pings[0]!.freqHz);
	});

	it('varies the note strike to strike', () => {
		const a = casingClink(strike(5), 'concrete', 4, () => 0.1)!;
		const b = casingClink(strike(5), 'concrete', 4, () => 0.9)!;
		expect(a.pings[0]!.freqHz).not.toBe(b.pings[0]!.freqHz);
	});

	it('is silent with the pod high above the floor', () => {
		expect(casingClink(strike(6), 'concrete', CASINGS.maxHeightM, () => 0.5)).toBeNull();
		expect(casingClink(strike(6), 'concrete', Infinity, () => 0.5)).toBeNull();
	});
});
