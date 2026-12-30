import { describe, expect, it } from 'vitest';
import { EARTH_BED, EARTH_BED_CLIP, earthBedGain } from './earthBed';
import { ONFOOT_STEP } from './foes';
import { INVID_STEP_SPECS } from './invidSteps';
import { WIND } from './wind';

describe('Earth background loop (#3689)', () => {
	it('is silent whenever inactive (off Earth, paused, or ended)', () => {
		expect(earthBedGain(false)).toBe(0);
		expect(earthBedGain(false, 0)).toBe(0);
		expect(earthBedGain(false, 0.5)).toBe(0);
		expect(earthBedGain(false, 1)).toBe(0);
	});

	it('lands at EARTH_BED.lufs in town and yields gently in the sandstorm', () => {
		const inTown = earthBedGain(true, 0);
		expect(EARTH_BED_CLIP.lufs + 20 * Math.log10(inTown)).toBeCloseTo(EARTH_BED.lufs, 5);
		const inStorm = earthBedGain(true, 1);
		expect(inStorm).toBeCloseTo(inTown * EARTH_BED.stormDuck, 6);
		expect(earthBedGain(true, 0.5)).toBeGreaterThan(inStorm);
		expect(earthBedGain(true, 0.5)).toBeLessThan(inTown);
		// Clamps out-of-range and non-finite wind safely.
		expect(earthBedGain(true, -1)).toBeCloseTo(inTown, 6);
		expect(earthBedGain(true, 2)).toBeCloseTo(inStorm, 6);
		expect(earthBedGain(true, Number.NaN)).toBeCloseTo(inTown, 6);
	});

	it('sits well under the footsteps of every Invid (#3746) and the sandstorm wind (#3464)', () => {
		for (const [kind, { loud }] of Object.entries(INVID_STEP_SPECS))
			expect(EARTH_BED.lufs, kind).toBeLessThanOrEqual(
				ONFOOT_STEP.lufs + 20 * Math.log10(loud) - 10
			);
		expect(EARTH_BED.lufs).toBeLessThanOrEqual(WIND.lufs - 15);
	});
});
