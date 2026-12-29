import { describe, expect, it } from 'vitest';
import {
	PILOT_DOWN_CLIPS,
	PILOT_DOWN_CLIP_NAMES,
	PILOT_DOWN_HEADROOM_DB,
	PILOT_DOWN_SOUND,
	pickPilotDownClip,
	pilotDownCue,
	pilotDownGain,
	type PilotDownClip
} from './pilotDown';

describe('Earth pilot-down audio (#3461)', () => {
	it('measures both takes with positive codec headroom and valid durations', () => {
		expect(PILOT_DOWN_CLIP_NAMES).toEqual(['earth_pilot_down_1', 'earth_pilot_down_2']);
		expect(PILOT_DOWN_HEADROOM_DB).toBeGreaterThanOrEqual(3);
		for (const name of PILOT_DOWN_CLIP_NAMES) {
			const clip = PILOT_DOWN_CLIPS[name];
			expect(clip.seconds).toBeGreaterThan(0.5);
			expect(clip.peakDb).toBeLessThan(0);
			expect(clip.lufs).toBeLessThan(0);
		}
	});

	it('lands each take at solo loudness and plays 3 LU quieter under a blast, with clean peak headroom', () => {
		for (const name of PILOT_DOWN_CLIP_NAMES) {
			const solo = pilotDownGain(name, false);
			const under = pilotDownGain(name, true);
			expect(20 * Math.log10(solo) + PILOT_DOWN_CLIPS[name].lufs).toBeCloseTo(
				PILOT_DOWN_SOUND.lufs,
				6
			);
			expect(20 * Math.log10(under) + PILOT_DOWN_CLIPS[name].lufs).toBeCloseTo(
				PILOT_DOWN_SOUND.blastLufs,
				6
			);
			expect(under).toBeLessThan(solo);
			// Output true peak stays well below 0 dBFS.
			expect(20 * Math.log10(solo) + PILOT_DOWN_CLIPS[name].peakDb).toBeLessThan(-6);
		}
	});

	it('never repeats the same take back to back', () => {
		let last: PilotDownClip | null = null;
		const seen = new Set<PilotDownClip>();
		for (const roll of [0, 0, 0.99, 0.5, 0.1, 0.8]) {
			const next = pickPilotDownClip(last, roll);
			expect(next).not.toBe(last);
			seen.add(next);
			last = next;
		}
		expect(seen).toEqual(new Set(PILOT_DOWN_CLIP_NAMES));
	});

	it('builds cues with the chosen take and solo or under-blast gain', () => {
		const first = pilotDownCue(false, null, 0);
		expect(first.clip).toBe('earth_pilot_down_1');
		expect(first.gain).toBeCloseTo(pilotDownGain('earth_pilot_down_1', false), 9);

		const second = pilotDownCue(true, first.clip, 0);
		expect(second.clip).toBe('earth_pilot_down_2');
		expect(second.gain).toBeCloseTo(pilotDownGain('earth_pilot_down_2', true), 9);
	});
});
