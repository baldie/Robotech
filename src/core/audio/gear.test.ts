import { describe, expect, it } from 'vitest';
import { GEAR_CLIP, gearCues, GEAR_SOUND } from './gear';

describe('the landing gear, heard (#1513)', () => {
	it('whines going down and coming up', () => {
		expect(gearCues({ gear: 'down' }, 0).map((c) => c.clip)).toEqual(['landing_gear']);
		expect(gearCues({ gear: 'up' }, 0).map((c) => c.clip)).toEqual(['landing_gear']);
	});

	it("plays David's new clip (#1838) at the gear's level, the same either way", () => {
		expect(GEAR_CLIP).toEqual({ lufs: -20.6, seconds: 1.99 });
		const down = gearCues({ gear: 'down' }, 0)[0]!;
		const up = gearCues({ gear: 'up' }, 7)[0];
		expect(down.gain).toBeCloseTo(10 ** ((GEAR_SOUND.lufs.gear - GEAR_CLIP.lufs) / 20), 6);
		expect(down.gain).toBeCloseTo(0.851, 3);
		expect(up).toEqual(down);
	});

	it('screeches on a touchdown, a take picked by the step count', () => {
		const a = gearCues({ touchdown: { speed: 50 } }, 0);
		const b = gearCues({ touchdown: { speed: 50 } }, 1);
		expect(a.map((c) => c.clip)).toEqual(['tire_squeal_1']);
		expect(b.map((c) => c.clip)).toEqual(['tire_squeal_2']);
		for (const c of [...a, ...b]) expect(c.gain).toBeGreaterThan(0);
	});

	it('rolls on quietly from a touchdown at a crawl, and says nothing for nothing', () => {
		expect(gearCues({ touchdown: { speed: GEAR_SOUND.screechSpeed - 1 } }, 0)).toEqual([]);
		expect(gearCues({}, 0)).toEqual([]);
	});
});
