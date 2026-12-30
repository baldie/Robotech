import { describe, expect, it } from 'vitest';
import { FILM_USES } from './film';
import {
	ARMOUR_CHANGE_CLIPS,
	ARMOUR_CHANGE_CLIP_NAMES,
	ARMOUR_CHANGE_SOUND,
	armourChangeCue,
	armourChangeGain
} from './armourChange';

describe('Cyclone armour change sound on Earth (#3447)', () => {
	it.each([
		['up', 'earth_armour_on'],
		['down', 'earth_armour_off']
	] as const)('changing %s plays David’s %s', (way, clip) => {
		expect(armourChangeCue(way)).toEqual({ clip, gain: armourChangeGain(clip) });
	});

	it('lands at the Veritech transform’s target loudness with safe headroom below full scale', () => {
		expect(ARMOUR_CHANGE_SOUND.lufs).toBe(FILM_USES.transform.lufs);
		for (const clip of ARMOUR_CHANGE_CLIP_NAMES) {
			const gain = armourChangeGain(clip);
			const heard = ARMOUR_CHANGE_CLIPS[clip].lufs + 20 * Math.log10(gain);
			const peak = ARMOUR_CHANGE_CLIPS[clip].peakDb + 20 * Math.log10(gain);
			expect(heard).toBeCloseTo(ARMOUR_CHANGE_SOUND.lufs, 6);
			expect(peak).toBeLessThan(-6);
		}
	});
});
