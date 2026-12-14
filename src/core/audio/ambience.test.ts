import { describe, expect, it } from 'vitest';
import {
	FLYBY_GAIN,
	FLYBY_WHOOSH,
	pickAmbienceLevel,
	pickWhooshLevel,
	WHOOSH_GAIN
} from './ambience';

describe('the fly-by whoosh (#1382)', () => {
	it('plays quieter than the old bank whoosh: FLYBY_GAIN, -6 dB under it', () => {
		expect(FLYBY_GAIN).toBeCloseTo(0.15);
		expect(20 * Math.log10(FLYBY_GAIN / WHOOSH_GAIN)).toBeCloseTo(-6.02, 1);
		expect(FLYBY_WHOOSH).toEqual({ gain: FLYBY_GAIN, rate: 1 });
	});
});

describe('ambience switches', () => {
	it('are on by default, off with =off, and trim with =<dB>', () => {
		expect(pickWhooshLevel('')).toBe(1);
		expect(pickAmbienceLevel('')).toBe(1);
		expect(pickWhooshLevel('?whoosh=off')).toBeNull();
		expect(pickAmbienceLevel('?ambience=off')).toBeNull();
		expect(pickAmbienceLevel('?ambience=-6')).toBeCloseTo(0.501, 3);
		// One does not turn off the other.
		expect(pickAmbienceLevel('?whoosh=off')).toBe(1);
	});
});
