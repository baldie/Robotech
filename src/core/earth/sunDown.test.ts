// The sun goes down (#4264, standard since #4344): which light a wave is fought in, and when it changes.
import { describe, expect, it } from 'vitest';
import { EXPERIMENTS, experimentSearch } from '../experiments';
import type { Waves } from '../waves/waves';
import { INVID_WAVES } from './invidWaves';
import { SKYFALL } from './skyfall';
import { lightOfWave, lightWanted, pickSunDown, SUN_DOWN, sunStep, type SunNow } from './sunDown';
import { EARTH_WAVES } from './waveCounts';

const waves = (index: number, phase: Waves['phase'], phaseMs = 0): Waves => ({
	index,
	phase,
	phaseMs,
	escorts: []
});

describe('the sun goes down (#4264, standard since #4344)', () => {
	it('is on for everyone, and only the link’s off holds the afternoon', () => {
		expect(pickSunDown('')).toBe(true);
		expect(pickSunDown('?biome=earth')).toBe(true);
		expect(pickSunDown('?sundown=on')).toBe(true);
		expect(pickSunDown('?sundown=')).toBe(true);
		expect(pickSunDown('?sundown=off')).toBe(false);
		expect(pickSunDown('?sundown=%20OFF')).toBe(false);
	});

	it('is in no menu, and a pick stored from when it was does nothing (#4344)', () => {
		expect(EXPERIMENTS.map((e) => e.param)).not.toContain('sundown');
		for (const pick of ['on', 'off'])
			expect(experimentSearch('?biome=earth', { sundown: pick })).toBe('?biome=earth');
	});

	it('sinks once over the eight waves: afternoon to the third, gold to the sixth, sunset for the last two (#4358)', () => {
		const lights = Array.from({ length: EARTH_WAVES }, (_, i) => lightOfWave(i) + 1);
		expect(lights).toEqual([1, 1, 1, 2, 2, 2, 3, 3]);
	});

	it('walks back and forth from there in endless, and no light is fought in twice running (David, #4358)', () => {
		const lights = Array.from({ length: 10 }, (_, i) => lightOfWave(EARTH_WAVES + i) + 1);
		expect(lights).toEqual([2, 1, 2, 3, 2, 1, 2, 3, 2, 1]);
	});

	it('stands still all through a fight and a win, and is the next one well before the lull ends', () => {
		for (const index of [0, 2, 3, 5, 7, 8, 9]) {
			for (const ms of [0, 1000, 500_000])
				expect(lightWanted(waves(index, 'fighting', ms))).toBe(lightOfWave(index));
			expect(lightWanted(waves(index, 'quiet'))).toBe(lightOfWave(index));
			expect(lightWanted(waves(index, 'quiet', SUN_DOWN.changeMs))).toBe(lightOfWave(index + 1));
			const half = lightWanted(waves(index, 'quiet', SUN_DOWN.changeMs / 2));
			expect(half).toBeCloseTo((lightOfWave(index) + lightOfWave(index + 1)) / 2, 9);
		}
		expect(lightWanted(waves(EARTH_WAVES - 1, 'won', 60_000))).toBe(2);
		expect(SUN_DOWN.changeMs).toBeLessThan(INVID_WAVES.quietMs - 10_000);
	});

	it('hurries when Ready cuts the lull short, never jumping, and is done before the wave is down', () => {
		let now: SunNow = sunStep(null, waves(2, 'quiet', 5000), 5000);
		let last = now.light;
		let ms = 0;
		for (; now.light < 1; ms += 16) {
			now = sunStep(now, waves(3, 'fighting', ms), 5000 + ms);
			expect(now.light - last).toBeLessThan(0.01);
			last = now.light;
			expect(ms).toBeLessThan(10_000);
		}
		expect(ms).toBeLessThanOrEqual(SUN_DOWN.hurryMs + 16);
		// The first of them is still coming down out of the sky.
		expect(ms).toBeLessThan(SKYFALL.sureMs + SKYFALL.slowMs);
	});

	it('starts Try again in the afternoon at once, and a world joined late in its own light', () => {
		const sunset = sunStep(null, waves(7, 'fighting'), 300_000);
		expect(sunset.light).toBe(2);
		expect(sunStep(sunset, waves(0, 'fighting'), 0).light).toBe(0);
		expect(sunStep(sunset, null, 0).light).toBe(0);
	});
});
