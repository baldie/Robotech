import { describe, expect, it } from 'vitest';
import { FILM_CLIPS, FILM_USES, PREVIOUS_FILM_USES } from './film';
import { SHUTTER_SLAM, shutterSlams, slamFalloff } from './raidShutter';
import { RAID } from '../waves/raid';

describe('a raid shutter slamming shut (#834, card #850 C)', () => {
	it('sounds once for each hole whose shutter stops being wanted open', () => {
		expect(shutterSlams([true], [false])).toEqual([0]);
		expect(shutterSlams([false, true, true], [false, false, true])).toEqual([1]);
		// Held shut, held open, or a hole only just blasted (nothing before it): no slam.
		expect(shutterSlams([false], [false])).toEqual([]);
		expect(shutterSlams([true], [true])).toEqual([]);
		expect(shutterSlams([], [false])).toEqual([]);
		expect(shutterSlams([true, true], [false, false])).toEqual([0, 1]);
	});

	it('is heard at full level within `near`, falling off as 1/distance, and not past `farthest`', () => {
		expect(slamFalloff(0)).toBe(1);
		expect(slamFalloff(SHUTTER_SLAM.near)).toBe(1);
		expect(slamFalloff(2 * SHUTTER_SLAM.near)).toBeCloseTo(0.5, 9);
		expect(slamFalloff(SHUTTER_SLAM.farthest)).toBe(0);
		expect(slamFalloff(Number.NaN)).toBe(0);
		// From the cutscene's first stand, down the hold from the hole, it is still well heard.
		const v = RAID.vantage;
		expect(slamFalloff(Math.hypot(v.ahead, v.side, v.below))).toBeGreaterThan(0.5);
	});

	it("plays David's airlock_close under the wall blast, and nothing with ?newsfx=off", () => {
		expect(FILM_USES.shutterSlam.clips).toEqual(['airlock_close']);
		expect(FILM_USES.shutterSlam.lufs).toBeLessThan(FILM_USES.breachBlast.lufs);
		expect(PREVIOUS_FILM_USES.shutterSlam.clips).toEqual([]);
	});

	it('lands its clang as the shutter hits the bottom: the clip as shipped opens a slam’s length before it', () => {
		expect(SHUTTER_SLAM.clangS).toBeCloseTo(RAID.shutMs / 1000, 2);
		expect(SHUTTER_SLAM.clangS).toBeLessThan(FILM_CLIPS.airlock_close.seconds);
	});
});
