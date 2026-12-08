import { describe, expect, it } from 'vitest';
import {
	TRAIL,
	clearTrail,
	createTrail,
	crumbAt,
	crumbFade,
	crumbTime,
	dropCrumb,
	liveCrumbs
} from './trail';

/** Flies a straight line along x at `speed` m/s for `ms`, a crumb attempt every 1/60 s. */
function fly(trail = createTrail(), speed = 150, ms = 3000, from = 0) {
	for (let t = 0; t <= ms; t += 1000 / 60) dropCrumb(trail, (speed * t) / 1000, 40, 0, from + t);
	return trail;
}

describe('the intruder trail (#226)', () => {
	it('drops a crumb every `spacing` metres, not every frame', () => {
		const trail = fly(createTrail(), 150, 1000);
		// 150 m in a second: about one crumb per 12 m.
		expect(trail.count).toBeGreaterThanOrEqual(Math.floor(150 / TRAIL.spacing) - 1);
		expect(trail.count).toBeLessThanOrEqual(Math.ceil(150 / TRAIL.spacing) + 1);
		const a = { x: 0, y: 0, z: 0 };
		const b = { x: 0, y: 0, z: 0 };
		crumbAt(trail, 0, a);
		crumbAt(trail, 1, b);
		expect(a.x - b.x).toBeGreaterThanOrEqual(TRAIL.spacing);
	});

	it('lingers after the intruder has gone, then fades out', () => {
		const trail = fly(createTrail(), 150, 2000);
		const dropped = trail.count;
		// The intruder holds still: no new crumbs. Half the life on, all are still there.
		expect(liveCrumbs(trail, 2000 + TRAIL.lifeMs / 2 - 2000)).toBe(dropped);
		// The oldest go first; past the life of the newest, none is left.
		const later = liveCrumbs(trail, 1000 + TRAIL.lifeMs);
		expect(later).toBeGreaterThan(0);
		expect(later).toBeLessThan(dropped);
		expect(liveCrumbs(trail, 2000 + TRAIL.lifeMs)).toBe(0);
	});

	it('keeps the newest crumbs when the ring is full', () => {
		const trail = fly(createTrail(16), 150, 4000);
		expect(trail.count).toBe(16);
		expect(crumbTime(trail, 0)).toBeGreaterThan(crumbTime(trail, 15));
		const newest = { x: 0, y: 0, z: 0 };
		crumbAt(trail, 0, newest);
		expect(newest.x).toBeGreaterThan(150 * 3.9 - TRAIL.spacing);
	});

	it('fades each crumb from full to nothing over its life', () => {
		expect(crumbFade(0)).toBe(1);
		expect(crumbFade(TRAIL.lifeMs / 2)).toBeGreaterThan(0);
		expect(crumbFade(TRAIL.lifeMs / 2)).toBeLessThan(0.5);
		expect(crumbFade(TRAIL.lifeMs)).toBe(0);
	});

	it('forgets everything on a clear', () => {
		const trail = fly();
		clearTrail(trail);
		expect(trail.count).toBe(0);
		expect(liveCrumbs(trail, 0)).toBe(0);
		dropCrumb(trail, 1, 2, 3, 10);
		expect(trail.count).toBe(1);
	});
});
