import { describe, expect, it } from 'vitest';
import { WIND, WIND_CLIP, WIND_HEADROOM_DB, windGain } from './wind';

describe('core/audio/wind (#3464)', () => {
	it('is silent for zero, negative or non-finite wind and climbs monotonically to full', () => {
		expect(windGain(0)).toBe(0);
		expect(windGain(-0.2)).toBe(0);
		expect(windGain(Number.NaN)).toBe(0);
		const full = windGain(1);
		expect(full).toBeCloseTo(10 ** ((WIND.lufs - WIND_CLIP.lufs) / 20), 6);
		expect(windGain(0.5)).toBeCloseTo(full * 0.5, 6);
		expect(windGain(1.5)).toBe(full);
		// Target loudness is below the shipped file's level, so gain stays below unity.
		expect(full).toBeGreaterThan(0);
		expect(full).toBeLessThan(1);
	});

	it('encodes with headroom against the full-scale master', () => {
		expect(WIND_HEADROOM_DB).toBeGreaterThanOrEqual(4);
	});
});
