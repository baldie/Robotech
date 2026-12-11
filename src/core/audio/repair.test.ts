import { describe, expect, it } from 'vitest';
import { REPAIR } from '../depot/repair';
import { REPAIR_CLIP, REPAIR_SOUND, repairCue, repairGain, repairOffsetS } from './repair';

describe('the repair sound (#754)', () => {
	it('starts as the hold fills and stops as it stops, once each way', () => {
		expect(repairCue(false, true)).toBe('start');
		expect(repairCue(true, true)).toBeNull();
		expect(repairCue(true, false)).toBe('stop');
		expect(repairCue(false, false)).toBeNull();
	});

	it('lands the file at its level, over the footsteps and under a missile on a wall', () => {
		expect(REPAIR_CLIP.lufs + 20 * Math.log10(repairGain())).toBeCloseTo(REPAIR_SOUND.lufs, 6);
		expect(REPAIR_SOUND.lufs).toBeGreaterThan(-31);
		expect(REPAIR_SOUND.lufs).toBeLessThan(-21);
	});

	it('loops: the 5 s hold is longer than the file', () => {
		expect(REPAIR.holdMs / 1000).toBeGreaterThan(REPAIR_CLIP.seconds);
	});

	it('picks up where the hold is, round the loop, after a let-go', () => {
		expect(repairOffsetS(0)).toBe(0);
		expect(repairOffsetS(1500)).toBeCloseTo(1.5, 9);
		expect(repairOffsetS(4000, 3.28)).toBeCloseTo(0.72, 9);
		expect(repairOffsetS(1000, 0)).toBe(0);
	});
});
