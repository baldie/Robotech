import { describe, expect, it } from 'vitest';
import type { Quat } from '../math';
import { CREAK, CREAK_IDLE, stepCreak, turnRate, type Creak } from './creak';

/** A yaw of `deg` degrees about +Y. */
const yaw = (deg: number): Quat => {
	const h = (deg * Math.PI) / 360;
	return { x: 0, y: Math.sin(h), z: 0, w: Math.cos(h) };
};

describe('turnRate', () => {
	it('reads degrees a second between two orientations', () => {
		expect(turnRate(yaw(0), yaw(10), 100)).toBeCloseTo(100, 6);
		expect(turnRate(yaw(0), yaw(-10), 100)).toBeCloseTo(100, 6);
	});
	it('treats q and -q as the same orientation', () => {
		const q = yaw(30);
		expect(turnRate(q, { x: -q.x, y: -q.y, z: -q.z, w: -q.w }, 16)).toBeCloseTo(0, 6);
	});
	it('is 0 for no time', () => {
		expect(turnRate(yaw(0), yaw(90), 0)).toBe(0);
	});
});

describe('stepCreak (#482)', () => {
	const run = (rates: readonly number[], dtMs = 16, from: Creak = CREAK_IDLE) => {
		let c = from;
		const out: boolean[] = [];
		for (const r of rates) {
			const s = stepCreak(c, r, dtMs);
			c = s.creak;
			out.push(s.sounds);
		}
		return { creak: c, out };
	};

	it('sounds once as a sharp turn starts, not every step of it', () => {
		const { out } = run([0, 0, 200, 220, 180, 120, 90]);
		expect(out).toEqual([false, false, true, false, false, false, false]);
	});

	it('stays quiet for a slow drift', () => {
		const { out } = run(Array.from({ length: 200 }, () => CREAK.onDegS * 0.8));
		expect(out.some(Boolean)).toBe(false);
	});

	it('sounds again for a new turn once the last has settled and the gap has passed', () => {
		const settle = Array.from({ length: Math.ceil(CREAK.gapMs / 16) + 1 }, () => 0);
		const { out } = run([200, ...settle, 200]);
		expect(out.filter(Boolean).length).toBe(2);
	});

	it('never chatters: turns closer than the gap are one', () => {
		const { out } = run([200, 0, 0, 200, 0, 0, 200]);
		expect(out.filter(Boolean).length).toBe(1);
	});

	it('holds a turn through a dip that stays over the off rate (hysteresis)', () => {
		const settle = Array.from({ length: Math.ceil(CREAK.gapMs / 16) + 1 }, () => CREAK.offDegS + 5);
		const { out } = run([200, ...settle, 200]);
		expect(out.filter(Boolean).length).toBe(1);
	});
});
