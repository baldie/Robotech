import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { oggSeconds } from '../../../tools/audio/sfx.checks';
import {
	RIDER_LASER_CLIP,
	RIDER_LASER_MONO_UPMIX_DB,
	RIDER_LASER_SOUND,
	riderLaserGain,
	riderLaserStereoLufs,
	voicesToSteal
} from './riderLaser';

const SFX_DIR = resolve(import.meta.dirname, '../../../assets/audio/sfx');

describe('Earth rider gun shot audio (#3708)', () => {
	it('accounts for mono-to-stereo upmix and lands a single shot with safe peak headroom', () => {
		expect(riderLaserStereoLufs()).toBeCloseTo(
			RIDER_LASER_CLIP.lufs + RIDER_LASER_MONO_UPMIX_DB,
			6
		);
		const gain = riderLaserGain();
		// Applying gain to the shipped clip lands its stereo-equivalent loudness at RIDER_LASER_SOUND.lufs.
		expect(riderLaserStereoLufs() + 20 * Math.log10(gain)).toBeCloseTo(RIDER_LASER_SOUND.lufs, 6);
		// Single shot and worst-case overlapping voices stay well below 0 dBFS.
		const singlePeakDb = RIDER_LASER_CLIP.peakDb + 20 * Math.log10(gain);
		expect(singlePeakDb).toBeLessThan(-8);
		expect(singlePeakDb).toBeGreaterThan(-16);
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

	it('ships both encoded codecs for rider_laser matching the measured length', () => {
		const oggPath = join(SFX_DIR, `${RIDER_LASER_CLIP.name}.ogg`);
		const m4aPath = join(SFX_DIR, `${RIDER_LASER_CLIP.name}.m4a`);
		expect(existsSync(oggPath)).toBe(true);
		expect(existsSync(m4aPath)).toBe(true);
		expect(statSync(oggPath).size).toBeGreaterThan(1024);
		expect(statSync(m4aPath).size).toBeGreaterThan(1024);

		const ogg = readFileSync(oggPath);
		expect(ogg.subarray(0, 4).toString('latin1')).toBe('OggS');
		expect(Math.abs(oggSeconds(ogg) - RIDER_LASER_CLIP.seconds)).toBeLessThan(0.02);

		const m4a = readFileSync(m4aPath);
		expect(m4a.subarray(4, 8).toString('latin1')).toBe('ftyp');
	});
});
