import { describe, expect, it } from 'vitest';
import type { Pcm } from './loops';
import {
	CARD_PRESETS,
	ENCODE_DEFAULT,
	encodings,
	MUSIC_ENCODE,
	MUSIC_MASTER_EXTS,
	musicMasterFor,
	settingsFor,
	stereoIsRedundant,
	TODAY_BEFORE_1187,
	withChannels
} from './encode-settings';
import { SFX_LOOPS, SFX_ONESHOTS } from './sfx-loops';

const RATE = 48_000;

/** Seeded noise, so the test never depends on Math.random. */
function noise(seed: number, n: number): Float32Array {
	let s = seed >>> 0;
	return Float32Array.from({ length: n }, () => {
		s = (s * 1664525 + 1013904223) >>> 0;
		return (s / 2 ** 32) * 2 - 1;
	});
}

describe('encode settings (#1187 step 2)', () => {
	it("default to David's pick on the listening card, C: Vorbis q2, AAC 96k, auto-mono (#1221)", () => {
		expect(encodings(ENCODE_DEFAULT)).toEqual([
			{ ext: 'ogg', args: ['-c:a', 'libvorbis', '-q:a', '2'] },
			{ ext: 'm4a', args: ['-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart'] }
		]);
		expect(ENCODE_DEFAULT.channels).toBe('auto');
		expect(CARD_PRESETS.c).toBe(ENCODE_DEFAULT);
	});

	it('keep option A as the encodes that shipped before #1187', () => {
		expect(encodings(CARD_PRESETS.a)).toEqual([
			{ ext: 'ogg', args: ['-c:a', 'libvorbis', '-q:a', '5'] },
			{ ext: 'm4a', args: ['-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart'] }
		]);
		expect(CARD_PRESETS.a).toBe(TODAY_BEFORE_1187);
	});

	it('override only the three files C breaks, each codec back at today, never lower', () => {
		const overridden = Object.fromEntries(
			[...SFX_LOOPS, ...SFX_ONESHOTS].filter((s) => s.encode).map((s) => [s.name, s.encode])
		);
		expect(overridden).toEqual({
			// AAC's seam clicks at 96k (5.7); Vorbis q2 is clean.
			meltrandi_flight_loop: { aacKbps: TODAY_BEFORE_1187.aacKbps },
			// Vorbis q2's seam scores 2.1, past MAX_SEAM; AAC 96k is clean.
			battle_ambience_loop: { vorbisQ: TODAY_BEFORE_1187.vorbisQ },
			// AAC 96k decodes +0.9 dBFS past full scale.
			boombox_disc_insert: { aacKbps: TODAY_BEFORE_1187.aacKbps }
		});
		for (const o of Object.values(overridden)) {
			const s = settingsFor(o);
			expect(s.vorbisQ).toBeGreaterThanOrEqual(ENCODE_DEFAULT.vorbisQ);
			expect(s.aacKbps).toBeGreaterThanOrEqual(ENCODE_DEFAULT.aacKbps);
		}
	});

	it('encode the music at about 128 kb/s, from lossless masters only (#1221)', () => {
		expect(encodings(MUSIC_ENCODE)).toEqual([
			{ ext: 'ogg', args: ['-c:a', 'libvorbis', '-q:a', '4'] },
			{ ext: 'm4a', args: ['-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart'] }
		]);
		expect(MUSIC_ENCODE.channels).toBe('keep');
		expect(MUSIC_MASTER_EXTS).not.toContain('ogg');
		expect(MUSIC_MASTER_EXTS).not.toContain('m4a');
	});

	it("find a song's lossless master, never its shipped files", () => {
		const shipped = ['Battle Stations.ogg', 'Battle Stations.m4a'];
		expect(musicMasterFor('Battle Stations', shipped)).toBeNull();
		expect(musicMasterFor('Battle Stations', [...shipped, 'Battle Stations.flac'])).toBe(
			'Battle Stations.flac'
		);
		expect(musicMasterFor('minmei_song_1', ['minmei_song_1.wav', 'minmei_song_1.flac'])).toBe(
			'minmei_song_1.wav'
		);
	});

	it('layer a per-file override on the default', () => {
		expect(settingsFor({ channels: 'keep' }, CARD_PRESETS.b)).toEqual({
			vorbisQ: 3,
			aacKbps: 112,
			channels: 'keep'
		});
		expect(settingsFor(undefined)).toEqual(ENCODE_DEFAULT);
		expect(settingsFor({ aacKbps: 160 })).toEqual({ ...ENCODE_DEFAULT, aacKbps: 160 });
	});

	it('encode from the WAV masters, never a shipped file', () => {
		for (const s of [...SFX_LOOPS, ...SFX_ONESHOTS]) {
			expect(s.master).toMatch(/\.wav$/);
			expect(s.master).not.toBe(`${s.name}.ogg`);
		}
	});
});

describe('stereoIsRedundant (#1187)', () => {
	const n = RATE / 2;

	it('picks a near-identical stereo clip', () => {
		const l = noise(1, n);
		const wobble = noise(2, n);
		const r = Float32Array.from(l, (x, i) => x + 0.01 * wobble[i]!);
		expect(stereoIsRedundant({ rate: RATE, channels: [l, r] })).toBe(true);
	});

	it('leaves a wide clip alone', () => {
		expect(stereoIsRedundant({ rate: RATE, channels: [noise(1, n), noise(2, n)] })).toBe(false);
	});

	it('leaves a sound panned hard to one side alone', () => {
		expect(stereoIsRedundant({ rate: RATE, channels: [noise(1, n), new Float32Array(n)] })).toBe(
			false
		);
	});

	it('withChannels folds only when asked and redundant', () => {
		const l = noise(3, n);
		const same: Pcm = { rate: RATE, channels: [l, l.slice()] };
		const wide: Pcm = { rate: RATE, channels: [noise(4, n), noise(5, n)] };
		expect(withChannels(same, TODAY_BEFORE_1187)).toBe(same);
		expect(withChannels(same, ENCODE_DEFAULT).channels).toHaveLength(1);
		expect(withChannels(same, CARD_PRESETS.b).channels).toHaveLength(1);
		expect(withChannels(wide, CARD_PRESETS.b)).toBe(wide);
		expect(withChannels(wide, { ...CARD_PRESETS.b, channels: 'mono' }).channels).toHaveLength(1);
	});
});
