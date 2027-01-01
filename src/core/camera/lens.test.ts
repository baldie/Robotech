import { describe, expect, it } from 'vitest';
import { begin, openingOf, rulesAt, turned, until } from '../earth/opening.checks';
import { openingView } from '../earth/opening';
import { SHOULDER } from '../onfoot/camera';
import { CAMERA_NEAR } from '../sdf1';
import { FOOT_NEAR } from './hull';
import { lensNear } from './lens';

describe('how near the lens draws (#4331)', () => {
	it('is a cut’s own while it plays, then that of whoever the eye is back with', () => {
		expect(lensNear(0.25, false)).toBe(0.25);
		expect(lensNear(0.25, true)).toBe(0.25);
		expect(lensNear(null, true)).toBe(FOOT_NEAR);
		expect(lensNear(null, false)).toBe(CAMERA_NEAR);
	});

	it('on foot is nearer than the eye may come to a wall or the ground', () => {
		expect(lensNear(null, true)).toBeLessThan(SHOULDER.clear);
		expect(lensNear(null, true)).toBeLessThan(SHOULDER.floorClear);
	});

	it('is the pilot’s again once the Earth opening’s close shot of the engine is over', () => {
		const rules = rulesAt('opening');
		const near = (run: ReturnType<typeof begin>) =>
			lensNear(openingView(run.opening, 0)?.near ?? null, !!run.foot);
		const landing = begin(rules);
		expect(near(landing)).toBe(FOOT_NEAR);
		const ride = turned(rules);
		expect(openingOf(ride).phase).toBe('ride');
		expect(near(ride)).toBe(FOOT_NEAR);
		const town = until(ride, (r) => !r.opening, 60 * 60, rules).at(-1)!.run;
		expect(town.foot).toBeTruthy();
		expect(near(town)).toBe(FOOT_NEAR);
	});
});
