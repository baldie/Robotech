import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { oggSeconds } from '../../../tools/audio/sfx.checks';
import {
	ARMOUR_LEVEL_CLIPS,
	BLASTER_LEVEL_CLIPS,
	RIDER_LASER_CLIP,
	RIDER_LASER_CLIP_NAMES,
	RIDER_LASER_CLIPS,
	RIDER_LASER_MONO_UPMIX_DB,
	RIDER_LASER_SOUND,
	riderLaserClipFor,
	riderLaserGain,
	riderLaserStereoLufs,
	voicesToSteal
} from './riderLaser';

const SFX_DIR = resolve(import.meta.dirname, '../../../assets/audio/sfx');

describe('Earth rider gun shot audio (#3708, #3469)', () => {
	it('accounts for mono-to-stereo upmix and lands every shot clip with safe peak headroom', () => {
		for (const name of RIDER_LASER_CLIP_NAMES) {
			const meta = RIDER_LASER_CLIPS[name];
			const expectedStereo = meta.lufs + (meta.mono ? RIDER_LASER_MONO_UPMIX_DB : 0);
			expect(riderLaserStereoLufs(name), name).toBeCloseTo(expectedStereo, 6);
			const gain = riderLaserGain(undefined, name);
			expect(riderLaserStereoLufs(name) + 20 * Math.log10(gain), name).toBeCloseTo(
				meta.targetLufs,
				6
			);
			const singlePeakDb = meta.peakDb + 20 * Math.log10(gain);
			expect(singlePeakDb, name).toBeLessThan(-7);
			expect(singlePeakDb, name).toBeGreaterThan(-16);
		}
		// Default arguments stay on base `rider_laser` at `RIDER_LASER_SOUND.lufs`.
		expect(riderLaserStereoLufs()).toBeCloseTo(
			RIDER_LASER_CLIP.lufs + RIDER_LASER_MONO_UPMIX_DB,
			6
		);
		expect(riderLaserGain()).toBeCloseTo(riderLaserGain(RIDER_LASER_SOUND.lufs, 'rider_laser'), 9);
	});

	it('maps hand blaster and Cyclone armour gun levels 0..3 to their own clips and keeps saddle gun on rider_laser', () => {
		expect(BLASTER_LEVEL_CLIPS.map((_, lv) => riderLaserClipFor('blaster', lv))).toEqual([
			'rider_laser',
			'earth_shot_level_1',
			'earth_shot_level_2',
			'earth_shot_level_3'
		]);
		expect(ARMOUR_LEVEL_CLIPS.map((_, lv) => riderLaserClipFor('armour', lv))).toEqual([
			'rider_laser',
			'earth_armour_shot_level_1',
			'earth_armour_shot_level_2',
			'earth_armour_shot_level_3'
		]);
		for (const lv of [-1, 0, 1, 2, 3, 4]) {
			expect(riderLaserClipFor('saddle', lv)).toBe('rider_laser');
		}
		// Clamps out-of-range and fractional levels safely.
		expect(riderLaserClipFor('blaster', -2)).toBe('rider_laser');
		expect(riderLaserClipFor('blaster', 2.9)).toBe('earth_shot_level_2');
		expect(riderLaserClipFor('blaster', 99)).toBe('earth_shot_level_3');
		expect(riderLaserClipFor('armour', -1)).toBe('rider_laser');
		expect(riderLaserClipFor('armour', 9)).toBe('earth_armour_shot_level_3');
	});

	it('caps overlapping voices by stealing only the oldest excess voices', () => {
		expect(voicesToSteal(0, 3)).toBe(0);
		expect(voicesToSteal(1, 3)).toBe(0);
		expect(voicesToSteal(2, 3)).toBe(0);
		expect(voicesToSteal(3, 3)).toBe(1);
		expect(voicesToSteal(5, 3)).toBe(3);
		expect(voicesToSteal(1, 1)).toBe(1);
		expect(voicesToSteal(0, 0)).toBe(0);
	});

	it.each(RIDER_LASER_CLIP_NAMES)(
		'ships both encoded codecs for %s matching the measured length',
		(name) => {
			const meta = RIDER_LASER_CLIPS[name];
			const oggPath = join(SFX_DIR, `${name}.ogg`);
			const m4aPath = join(SFX_DIR, `${name}.m4a`);
			expect(existsSync(oggPath)).toBe(true);
			expect(existsSync(m4aPath)).toBe(true);
			expect(statSync(oggPath).size).toBeGreaterThan(1024);
			expect(statSync(m4aPath).size).toBeGreaterThan(1024);

			const ogg = readFileSync(oggPath);
			expect(ogg.subarray(0, 4).toString('latin1')).toBe('OggS');
			expect(Math.abs(oggSeconds(ogg) - meta.seconds)).toBeLessThan(0.02);

			const m4a = readFileSync(m4aPath);
			expect(m4a.subarray(4, 8).toString('latin1')).toBe('ftyp');
		}
	);
});
