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
	it('plays David’s earth_armour_off when folding back to the bike, and falls back going up while earth_armour_on is pending', () => {
		expect(armourChangeCue('down')).toEqual({
			clip: 'earth_armour_off',
			gain: armourChangeGain('earth_armour_off')
		});
		expect(armourChangeCue('up')).toBeNull();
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
