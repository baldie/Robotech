import { describe, expect, it } from 'vitest';
import type { Pcm } from './loops';
import {
	CARD_PRESETS,
	ENCODE_DEFAULT,
	encodings,
	settingsFor,
	stereoIsRedundant,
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
	it('default to the encodes that shipped before #1187, argument for argument', () => {
		expect(encodings(ENCODE_DEFAULT)).toEqual([
			{ ext: 'ogg', args: ['-c:a', 'libvorbis', '-q:a', '5'] },
			{ ext: 'm4a', args: ['-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart'] }
		]);
		expect(CARD_PRESETS.a).toBe(ENCODE_DEFAULT);
	});

	it('ship nothing lossy before David picks: no sound overrides the default yet', () => {
		for (const s of [...SFX_LOOPS, ...SFX_ONESHOTS]) expect(s.encode).toBeUndefined();
	});

	it('layer a per-file override on the default', () => {
		expect(settingsFor({ channels: 'keep' }, CARD_PRESETS.b)).toEqual({
			vorbisQ: 3,
			aacKbps: 112,
			channels: 'keep'
		});
		expect(settingsFor(undefined)).toEqual(ENCODE_DEFAULT);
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
		expect(withChannels(same, ENCODE_DEFAULT)).toBe(same);
		expect(withChannels(same, CARD_PRESETS.b).channels).toHaveLength(1);
		expect(withChannels(wide, CARD_PRESETS.b)).toBe(wide);
		expect(withChannels(wide, { ...CARD_PRESETS.b, channels: 'mono' }).channels).toHaveLength(1);
	});
});
