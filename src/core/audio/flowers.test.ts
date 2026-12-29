import { describe, expect, it } from 'vitest';
import {
	FLOWER_AUDIO_IDLE,
	FLOWER_BRUSH_CLIPS,
	FLOWER_CLIPS,
	FLOWER_CLIP_NAMES,
	FLOWER_PULL_CLIPS,
	FLOWER_SOUND,
	brushSound,
	flowerGain,
	flowerStereoLufs,
	pullCue,
	pullSound
} from './flowers';

describe('Flowers of Life sounds on Earth (#3459)', () => {
	it('accounts for every shipped flower clip in either brush or pull', () => {
		expect([...FLOWER_BRUSH_CLIPS, ...FLOWER_PULL_CLIPS].sort()).toEqual(
			[...FLOWER_CLIP_NAMES].sort()
		);
	});

	it('rotates the three brush takes without repeating back to back, even on a stuck die', () => {
		let state = FLOWER_AUDIO_IDLE;
		const clips: string[] = [];
		let n = 0;
		const dice = () => ((n = (n * 37 + 11) % 101), n / 101);
		for (let i = 0; i < 40; i++) {
			const next = brushSound(state, dice);
			state = next.state;
			clips.push(next.play.clip);
		}
		expect(new Set(clips)).toEqual(new Set(FLOWER_BRUSH_CLIPS));
		for (let i = 1; i < clips.length; i++) expect(clips[i]).not.toBe(clips[i - 1]);

		// Even with a constant RNG that always picks index 0, consecutive plays never match.
		let fixed = FLOWER_AUDIO_IDLE;
		const a = brushSound(fixed, () => 0);
		fixed = a.state;
		const b = brushSound(fixed, () => 0);
		expect(b.play.clip).not.toBe(a.play.clip);
	});

	it('alternates the two pull takes without repeating back to back', () => {
		let state = FLOWER_AUDIO_IDLE;
		const clips: string[] = [];
		for (let i = 0; i < 10; i++) {
			const next = pullSound(state, () => 0.1);
			state = next.state;
			clips.push(next.play.clip);
		}
		expect(new Set(clips)).toEqual(new Set(FLOWER_PULL_CLIPS));
		for (let i = 1; i < clips.length; i++) expect(clips[i]).not.toBe(clips[i - 1]);
		// Starts on either take depending on RNG.
		expect(pullSound(FLOWER_AUDIO_IDLE, () => 0.1).play.clip).toBe('earth_flower_pull_1');
		expect(pullSound(FLOWER_AUDIO_IDLE, () => 0.9).play.clip).toBe('earth_flower_pull_2');
	});

	it('levels every clip to its stereo-equivalent target LUFS with headroom below 0 dBFS', () => {
		for (const clip of FLOWER_BRUSH_CLIPS) {
			const gain = flowerGain(clip, FLOWER_SOUND.brushLufs);
			const heard = flowerStereoLufs(clip) + 20 * Math.log10(gain);
			const peak = FLOWER_CLIPS[clip].peakDb + 20 * Math.log10(gain);
			expect(heard).toBeCloseTo(FLOWER_SOUND.brushLufs, 6);
			expect(peak).toBeLessThan(-6);
		}
		for (const clip of FLOWER_PULL_CLIPS) {
			const gain = flowerGain(clip, FLOWER_SOUND.pullLufs);
			const heard = flowerStereoLufs(clip) + 20 * Math.log10(gain);
			const peak = FLOWER_CLIPS[clip].peakDb + 20 * Math.log10(gain);
			expect(heard).toBeCloseTo(FLOWER_SOUND.pullLufs, 6);
			expect(peak).toBeLessThan(-1);
		}
	});

	it('keeps the pull crossfade comfortably shorter than the shortest pull take', () => {
		const shortest = Math.min(...FLOWER_PULL_CLIPS.map((c) => FLOWER_CLIPS[c].seconds));
		expect(FLOWER_SOUND.pullCrossfadeS).toBeGreaterThan(0.05);
		expect(FLOWER_SOUND.pullCrossfadeS).toBeLessThan(shortest / 3);
	});

	it('starts on pull, stops on release, and leaves steady states alone', () => {
		expect(pullCue(false, true)).toBe('start');
		expect(pullCue(true, true)).toBeNull();
		expect(pullCue(true, false)).toBe('stop');
		expect(pullCue(false, false)).toBeNull();
	});
});
