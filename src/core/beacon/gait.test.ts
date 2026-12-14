// The Destroid's walk and kick (#927).
import { describe, expect, it } from 'vitest';
import { BEACON, type DestroidPose } from './beacon';
import { GAIT, destroidGait } from './gait';

const pose = (walked: number, walking = 1, sinceShot = Infinity): DestroidPose => ({
	at: { x: 0, y: 0, z: 0 },
	yaw: 0,
	walked,
	walking,
	sinceShot
});

describe('the Destroid walk', () => {
	it('stands still and square when not walking or firing', () => {
		const g = destroidGait(pose(13, 0));
		expect(g.rise).toBeCloseTo(0);
		expect(g.sway).toBeCloseTo(0);
		expect(g.recoil).toBe(0);
		for (const leg of g.legs) {
			expect(leg.lift).toBeCloseTo(0);
			expect(leg.swing).toBeCloseTo(0);
		}
	});

	it('takes turns: one foot up mid-stride, the other planted, the body high', () => {
		const a = destroidGait(pose(BEACON.stride * 0.5));
		expect(a.legs[0].lift).toBeCloseTo(GAIT.lift);
		expect(a.legs[1].lift).toBe(0);
		expect(a.rise).toBeCloseTo(0);
		const b = destroidGait(pose(BEACON.stride * 1.5));
		expect(b.legs[1].lift).toBeCloseTo(GAIT.lift);
		expect(b.legs[0].lift).toBe(0);
		// It leans over whichever leg stands.
		expect(Math.sign(a.sway)).toBe(-Math.sign(b.sway));
	});

	it('comes down on each footfall: no foot lifted, the body at its lowest', () => {
		const g = destroidGait(pose(BEACON.stride * 3));
		expect(g.legs[0].lift + g.legs[1].lift).toBeCloseTo(0);
		expect(g.rise).toBeCloseTo(-GAIT.bob);
	});

	it('swings the stepping leg back to front, and the planted one front to back', () => {
		const start = destroidGait(pose(0.001));
		const end = destroidGait(pose(BEACON.stride - 0.001));
		expect(start.legs[0].swing).toBeLessThan(0);
		expect(end.legs[0].swing).toBeGreaterThan(0);
		expect(start.legs[1].swing).toBeGreaterThan(0);
		expect(end.legs[1].swing).toBeLessThan(0);
	});

	it('rocks back as a round leaves, and settles', () => {
		const now = destroidGait(pose(0, 0, 0));
		expect(now.recoil).toBeCloseTo(GAIT.recoil);
		expect(now.kick).toBeCloseTo(GAIT.kick);
		const later = destroidGait(pose(0, 0, GAIT.settleMs * 4));
		expect(later.recoil).toBeLessThan(GAIT.recoil * 0.05);
	});
});
