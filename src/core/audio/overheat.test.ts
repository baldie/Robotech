import { describe, expect, it } from 'vitest';
import {
	OVERHEAT_CLIPS,
	OVERHEAT_CLIP_NAMES,
	OVERHEAT_HEADROOM_DB,
	OVERHEAT_LUFS,
	overheatGain
} from './overheat';

describe("the gun's overheat sounds (#799)", () => {
	it('lands each file at its level, the headroom given back', () => {
		for (const name of OVERHEAT_CLIP_NAMES) {
			const at =
				OVERHEAT_CLIPS[name].lufs - OVERHEAT_HEADROOM_DB + 20 * Math.log10(overheatGain(name));
			expect(at).toBeCloseTo(OVERHEAT_LUFS[name], 6);
		}
	});

	it('puts the overheats above the dry click, all under the engine and never past full scale', () => {
		expect(OVERHEAT_LUFS.gun_barrel_overheat).toBeGreaterThan(
			OVERHEAT_LUFS.trigger_pulled_but_not_cooled
		);
		expect(OVERHEAT_LUFS.earth_gun_overheat).toBeGreaterThan(
			OVERHEAT_LUFS.trigger_pulled_but_not_cooled
		);
		for (const name of OVERHEAT_CLIP_NAMES) {
			expect(OVERHEAT_LUFS[name]).toBeLessThan(-16);
			const peak =
				OVERHEAT_CLIPS[name].peakDb - OVERHEAT_HEADROOM_DB + 20 * Math.log10(overheatGain(name));
			expect(peak).toBeLessThan(0);
		}
	});
});
