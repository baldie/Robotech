import { describe, expect, it } from 'vitest';
import { AHEAD, easeHead, HEAD_LOOK, headTurnTo, lookPoint, pickHeadLook } from './headLook';

describe('the head’s limits (#2603)', () => {
	it('faces a point inside them exactly: right is plus yaw, up is plus pitch', () => {
		const t = headTurnTo(10, 0, 10);
		expect(t.yaw).toBeCloseTo(Math.PI / 4, 9);
		expect(t.pitch).toBe(0);
		expect(headTurnTo(-10, 0, 10).yaw).toBeCloseTo(-Math.PI / 4, 9);
		expect(headTurnTo(0, 2, 10).pitch).toBeCloseTo(Math.atan(0.2), 9);
	});

	it('holds at the edge past them, each way, and behind', () => {
		expect(headTurnTo(100, 0, 1).yaw).toBe(HEAD_LOOK.yaw);
		expect(headTurnTo(-100, 0, 1).yaw).toBe(-HEAD_LOOK.yaw);
		expect(headTurnTo(5, 0, -100).yaw).toBe(HEAD_LOOK.yaw);
		expect(headTurnTo(0, 100, 1).pitch).toBe(HEAD_LOOK.up);
		expect(headTurnTo(0, -100, 1).pitch).toBe(-HEAD_LOOK.down);
	});

	it('looks ahead at a point on the neck itself', () => {
		expect(headTurnTo(0, 0, 0)).toEqual(AHEAD);
	});
});

describe('the head’s easing (#2603)', () => {
	const right = { yaw: HEAD_LOOK.yaw, pitch: HEAD_LOOK.up };

	it('never snaps, never overshoots, and gets there', () => {
		let at = AHEAD;
		let last = 0;
		for (let ms = 0; ms < 1500; ms += 16) {
			at = easeHead(at, right, 16);
			// A fifth of the way in a frame, at most.
			expect(at.yaw - last).toBeLessThan(HEAD_LOOK.yaw * 0.2);
			expect(at.yaw).toBeGreaterThanOrEqual(last);
			expect(at.yaw).toBeLessThanOrEqual(right.yaw);
			last = at.yaw;
		}
		// Exactly: the pose then holds still.
		expect(at).toBe(right);
	});

	it('takes the same time at any frame rate, and holds with no time gone', () => {
		const run = (dt: number) => {
			let at = AHEAD;
			for (let k = 0; k < 160 / dt; k++) at = easeHead(at, right, dt);
			return at.yaw;
		};
		expect(run(4)).toBeCloseTo(run(32), 9);
		const mid = easeHead(AHEAD, right, 30);
		expect(easeHead(mid, AHEAD, 0)).toBe(mid);
	});
});

describe('the point it looks at (#2603)', () => {
	const line = { origin: { x: 0, y: 5, z: 0 }, direction: { x: 0, y: 0, z: 1 } };

	it('is where the aim lands, or far off with nothing hit', () => {
		expect(lookPoint(line, 90, 600)).toEqual({ x: 0, y: 5, z: 90 });
		expect(lookPoint(line, null, 600)).toEqual({ x: 0, y: 5, z: 600 });
	});

	it('is never beside or behind the head, 19 m ahead of the eye', () => {
		expect(lookPoint(line, 3, 600).z).toBe(HEAD_LOOK.nearest);
	});
});

it('is on unless `=off` asks it away (#2669)', () => {
	expect(pickHeadLook('')).toBe(true);
	expect(pickHeadLook('?headlook=off')).toBe(false);
	expect(pickHeadLook('?headlook=on')).toBe(true);
});
