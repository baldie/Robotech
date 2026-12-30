import { describe, expect, it } from 'vitest';
import { FILM_CLIPS } from './film';
import type { Ear } from './intruder';
import {
	MINE_CLIPS,
	MINE_CLIP_NAMES,
	MINE_PICKUP,
	MINE_SOUND,
	mineArmFalloff,
	mineArmVoice,
	mineGain,
	minePickupCue,
	minePlantCue,
	mineStepCues
} from './mines';

const ear: Ear = {
	eye: { x: 0, y: 1.6, z: 0 },
	target: { x: 0, y: 1.6, z: 10 },
	up: { x: 0, y: 1, z: 0 }
};

describe('Earth mine sounds (#3458)', () => {
	it('lands each clip at its target loudness with safe peak headroom below full scale', () => {
		for (const clip of MINE_CLIP_NAMES) {
			const gain = mineGain(clip);
			const target = clip === 'earth_mine_plant' ? MINE_SOUND.plantLufs : MINE_SOUND.armLufs;
			const heard = MINE_CLIPS[clip].lufs + 20 * Math.log10(gain);
			const peak = MINE_CLIPS[clip].peakDb + 20 * Math.log10(gain);
			expect(heard).toBeCloseTo(target, 6);
			expect(peak).toBeLessThan(-3);
		}
	});

	it('plays the plant thunk centred at full level', () => {
		expect(minePlantCue()).toEqual({
			clip: 'earth_mine_plant',
			gain: mineGain('earth_mine_plant'),
			pan: 0
		});
	});

	it('keeps the arming click full while stepping back, then falls off and pans to its side', () => {
		expect(mineArmFalloff(0)).toBe(1);
		expect(mineArmFalloff(MINE_SOUND.near)).toBe(1);
		expect(mineArmFalloff(MINE_SOUND.near * 2)).toBeCloseTo(0.5, 6);
		expect(mineArmFalloff(MINE_SOUND.far)).toBe(0);
		expect(mineArmFalloff(MINE_SOUND.far + 10)).toBe(0);
		expect(mineArmFalloff(-1)).toBe(0);

		const beside = mineArmVoice({ x: 0, y: 0, z: 3 }, ear)!;
		expect(beside.clip).toBe('earth_mine_arm');
		expect(beside.gain).toBeCloseTo(mineGain('earth_mine_arm'), 6);
		expect(beside.pan).toBeCloseTo(0, 6);

		const right = mineArmVoice({ x: 10, y: 1.6, z: 0 }, ear)!;
		const left = mineArmVoice({ x: -10, y: 1.6, z: 0 }, ear)!;
		expect(right.pan).toBeGreaterThan(0.5);
		expect(left.pan).toBeLessThan(-0.5);
		expect(right.gain).toBeLessThan(beside.gain);
		expect(right.gain).toBeGreaterThan(0);

		expect(mineArmVoice({ x: MINE_SOUND.far, y: 1.6, z: 0 }, ear)).toBeNull();
		expect(mineArmVoice({ x: 0, y: 0, z: 1 }, null)).toBeNull();
	});

	it('turns step.mines events into cues and ignores blows and empty steps', () => {
		expect(mineStepCues({}, ear)).toEqual([]);
		expect(mineStepCues({ mines: { blew: [{ x: 0, y: 0, z: 2 }] } }, ear)).toEqual([]);
		expect(mineStepCues({ mines: { planted: true } }, ear)).toEqual([minePlantCue()]);
		expect(
			mineStepCues(
				{
					mines: {
						armed: [
							{ x: 0, y: 0, z: 2 },
							{ x: 100, y: 0, z: 0 }
						]
					}
				},
				ear
			)
		).toEqual([mineArmVoice({ x: 0, y: 0, z: 2 }, ear)]);
		expect(
			mineStepCues({ mines: { planted: true, armed: [{ x: 0, y: 0, z: 2 }] } }, ear)
		).toHaveLength(2);
	});

	it("plays David's disc, slowed, for a mine taken and for nothing else taken or put down", () => {
		const cue = minePickupCue();
		expect(cue).toMatchObject({ clip: 'boombox_disc_insert', pan: 0, rate: MINE_PICKUP.rate });
		// About 0.4 s, as the ticket asks, inside the shipped clip, with its peak well clear.
		expect(cue.take! / cue.rate!).toBeCloseTo(0.425, 3);
		expect(cue.take!).toBeLessThan(FILM_CLIPS.boombox_disc_insert.seconds);
		const lift = 20 * Math.log10(cue.gain);
		expect(MINE_PICKUP.measured + lift).toBeCloseTo(MINE_PICKUP.lufs, 6);
		expect(MINE_PICKUP.peakDb + lift).toBeLessThan(-3);

		expect(mineStepCues({ hand: { picked: 'mine' } }, null)).toEqual([cue]);
		expect(mineStepCues({ hand: { picked: 'cell' } }, ear)).toEqual([]);
		expect(mineStepCues({ hand: { dropped: 'mine' } }, ear)).toEqual([]);
	});
});
