import { describe, expect, it } from 'vitest';
import { edgeTilt, LOOK, lookLimits, pickLookTilt, relaxLook, stepLook, tiltTarget } from './look';

const deg = (r: number) => (r * 180) / Math.PI;
const limits = { x: 0.7, y: Math.tan((24 * Math.PI) / 180) };

describe('the reticle tilts the view near its top and bottom (#546)', () => {
	it('does nothing in the middle of the cone', () => {
		expect(edgeTilt({ x: 0, y: 0 }, limits)).toBe(0);
		expect(edgeTilt({ x: 0, y: Math.tan((12 * Math.PI) / 180) }, limits)).toBe(0);
	});

	it('tilts up at the top, down at the bottom, full at the edge', () => {
		expect(edgeTilt({ x: 0, y: limits.y }, limits)).toBeCloseTo(1, 9);
		expect(edgeTilt({ x: 0, y: -limits.y }, limits)).toBeCloseTo(-1, 9);
		const part = edgeTilt({ x: 0, y: Math.tan((20 * Math.PI) / 180) }, limits);
		expect(part).toBeGreaterThan(0);
		expect(part).toBeLessThan(1);
	});

	it('ignores the side', () => {
		expect(edgeTilt({ x: limits.x, y: 0 }, limits)).toBe(0);
	});
});

describe('the tilt is held in its limits (#546)', () => {
	it('climbs at the rate', () => {
		const one = stepLook(0, 1, 1000);
		expect(deg(one)).toBeCloseTo(Math.min(LOOK.rateDeg, LOOK.upDeg), 6);
		expect(deg(stepLook(0, 0.5, 100))).toBeCloseTo(LOOK.rateDeg * 0.05, 6);
	});

	it('stops at the top and the bottom however long it is held', () => {
		const { min, max } = lookLimits();
		let up = 0;
		let down = 0;
		for (let i = 0; i < 600; i++) {
			up = stepLook(up, 1, 1000 / 60);
			down = stepLook(down, -1, 1000 / 60);
		}
		expect(up).toBe(max);
		expect(down).toBe(min);
		expect(deg(max)).toBeCloseTo(LOOK.upDeg, 9);
		expect(deg(min)).toBeCloseTo(-LOOK.downDeg, 9);
	});

	it('a share past full is no faster than full', () => {
		expect(stepLook(0, 5, 100)).toBe(stepLook(0, 1, 100));
	});

	it('eases back level, without passing it', () => {
		const tilt = (30 * Math.PI) / 180;
		const step = relaxLook(tilt, 100);
		expect(step).toBeLessThan(tilt);
		expect(step).toBeGreaterThan(0);
		expect(relaxLook(0.001, 100)).toBe(0);
		expect(relaxLook(-0.001, 100)).toBe(0);
	});
});

describe('the tilted target (#546)', () => {
	const eye = { x: 0, y: 10, z: 0 };
	const level = { x: 0, y: 10, z: 30 };

	it('leaves the eye where it is and keeps the distance', () => {
		const t = tiltTarget(eye, level, 0.4);
		expect(Math.hypot(t.x - eye.x, t.y - eye.y, t.z - eye.z)).toBeCloseTo(30, 9);
		expect(deg(Math.atan2(t.y - eye.y, Math.hypot(t.x, t.z)))).toBeCloseTo(deg(0.4), 9);
	});

	it("adds to the seat's own pitch and keeps its heading", () => {
		const down = { x: 30, y: 6, z: 30 };
		const base = Math.atan2(-4, Math.hypot(30, 30));
		const t = tiltTarget(eye, down, 0.3);
		expect(Math.atan2(t.y - eye.y, Math.hypot(t.x, t.z))).toBeCloseTo(base + 0.3, 9);
		expect(t.x).toBeCloseTo(t.z, 9);
	});

	it('never turns past straight up', () => {
		const t = tiltTarget(eye, level, 3);
		expect(Math.hypot(t.x, t.z)).toBeGreaterThan(0);
		expect(t.y).toBeGreaterThan(eye.y);
	});

	it('is the target itself untilted', () => {
		expect(tiltTarget(eye, level, 0)).toBe(level);
	});
});

describe('?looktilt=off (#546)', () => {
	it('is on unless switched off', () => {
		expect(pickLookTilt('')).toBe(true);
		expect(pickLookTilt('?looktilt=on')).toBe(true);
		expect(pickLookTilt('?looktilt=off')).toBe(false);
	});
});
