import { describe, expect, it } from 'vitest';
import type { Pcm } from './loops';
import { AUTO_TRIM, autoTrimBounds, cutOneShot } from './trim';

const RATE = 48_000;
const at = (s: number) => Math.round(s * RATE);

/** A stereo clip `seconds` long, `f(t)` on both channels. */
function clip(seconds: number, f: (t: number) => number): Pcm {
	const x = Float32Array.from({ length: at(seconds) }, (_, i) => f(i / RATE));
	return { rate: RATE, channels: [x, x.slice()] };
}

/** A 1 kHz tone at `level` (linear) from `on` to `off` seconds, silence around it. */
const burst = (seconds: number, on: number, off: number, level = 0.5) =>
	clip(seconds, (t) => (t >= on && t < off ? level * Math.sin(2 * Math.PI * 1000 * t) : 0));

describe('autoTrimBounds (#1187)', () => {
	it('trims silence at both ends to the pads', () => {
		const { from, to } = autoTrimBounds(burst(2, 0.5, 1.2));
		const win = at(AUTO_TRIM.windowS);
		// The pad before the attack, within one RMS window of the onset.
		expect(Math.abs(from - (at(0.5) - at(AUTO_TRIM.padBeforeS)))).toBeLessThanOrEqual(win);
		expect(from).toBeLessThanOrEqual(at(0.5) - at(AUTO_TRIM.padBeforeS));
		// The longer pad after the tail.
		expect(Math.abs(to - (at(1.2) + at(AUTO_TRIM.padAfterS)))).toBeLessThanOrEqual(win);
		expect(to).toBeGreaterThanOrEqual(at(1.2) + at(AUTO_TRIM.padAfterS));
	});

	it('keeps a quiet attack that rises out of the silence', () => {
		// A swell from -60 dBFS: it crosses -50 about 0.33 s in; nothing above
		// the threshold is cut, and the pad comes before that.
		const swell = clip(2, (t) => (t >= 0.3 && t < 1.5 ? 0.001 * 10 ** (t - 0.3) : 0));
		const { from } = autoTrimBounds(swell);
		const crossing = 0.3 + Math.log10(10 ** (-50 / 20) / 0.001 / Math.SQRT1_2);
		expect(from / RATE).toBeLessThan(crossing - AUTO_TRIM.padBeforeS + AUTO_TRIM.windowS);
	});

	it('keeps a long reverb tail down to the threshold', () => {
		// An exponential decay: -6 dBFS falling 20 dB a second, reaching
		// -50 dBFS RMS about 2.2 s after the hit.
		const tail = clip(4, (t) =>
			t >= 0.2 ? 0.5 * 10 ** ((-20 * (t - 0.2)) / 20) * Math.sin(2 * Math.PI * 440 * t) : 0
		);
		const { to } = autoTrimBounds(tail);
		const fades = 0.2 + (-50 - 20 * Math.log10(0.5 * Math.SQRT1_2)) / 20;
		expect(to / RATE).toBeGreaterThan(fades + AUTO_TRIM.padAfterS - AUTO_TRIM.windowS);
		expect(to / RATE).toBeLessThan(4);
	});

	it('measures a quiet clip against its own peak', () => {
		// Peaks at -26 dBFS with a tail 40 dB under it (-66 dBFS RMS, under
		// -50): the tail is kept, as it is played up in the game.
		const quiet = clip(2, (t) =>
			t >= 0.2 && t < 0.4
				? 0.05 * Math.sin(2 * Math.PI * 1000 * t)
				: t >= 0.4 && t < 1.4
					? 0.0005 * Math.sin(2 * Math.PI * 1000 * t)
					: 0
		);
		const { to } = autoTrimBounds(quiet);
		expect(to / RATE).toBeGreaterThan(1.4);
		// An absolute threshold alone would cut it at the hit.
		expect(autoTrimBounds(quiet, { ...AUTO_TRIM, belowPeakDb: 0 }).to / RATE).toBeLessThan(0.5);
	});

	it('keeps an all-silent clip whole', () => {
		expect(autoTrimBounds(clip(1, () => 0))).toEqual({ from: 0, to: at(1) });
	});

	it('hears either channel', () => {
		const left = new Float32Array(at(1));
		const right = Float32Array.from({ length: at(1) }, (_, i) =>
			i >= at(0.4) && i < at(0.6) ? 0.5 : 0
		);
		const { from, to } = autoTrimBounds({ rate: RATE, channels: [left, right] });
		expect(from).toBeLessThan(at(0.4));
		expect(from).toBeGreaterThan(at(0.3));
		expect(to).toBeGreaterThan(at(0.6));
	});
});

describe('cutOneShot (#1187)', () => {
	it('cuts to the automatic bounds and fades the cut edges, never the sound', () => {
		const pcm = burst(2, 0.5, 1.2);
		const got = cutOneShot(pcm, {});
		expect(got.how).toBe('auto');
		const x = got.pcm.channels[0]!;
		expect(x.length).toBe(at(got.to) - at(got.from));
		// Both edges start and end at silence: no click.
		expect(x[0]).toBe(0);
		expect(x[x.length - 1]).toBe(0);
		// The tone itself comes through untouched.
		const onset = at(0.5) - at(got.from);
		for (let i = onset; i < onset + at(0.6); i++)
			expect(x[i]).toBe(pcm.channels[0]![at(got.from) + i]);
	});

	it('leaves a clip with nothing to cut sample for sample', () => {
		const loud = clip(0.5, (t) => 0.5 * Math.sin(2 * Math.PI * 300 * t));
		const got = cutOneShot(loud, {});
		expect(got.how).toBe('whole');
		expect(got.pcm).toBe(loud);
	});

	it('fades only the edge it cut', () => {
		// Sound from the first sample: only the tail is cut.
		const pcm = burst(1, 0, 0.5);
		const got = cutOneShot(pcm, {});
		expect(got.from).toBe(0);
		expect(got.pcm.channels[0]![at(0.0005)]).toBe(pcm.channels[0]![at(0.0005)]);
		expect(got.to).toBeLessThan(1);
	});

	it('lets a hand-written trim win over the automatic one (#850)', () => {
		const pcm = burst(2, 0.5, 1.2);
		const trim = { from: 0.1, to: 1.9, fadeInS: 0.01, fadeOutS: 0.05 };
		const got = cutOneShot(pcm, { trim });
		expect(got.how).toBe('manual');
		expect(got.from).toBeCloseTo(0.1, 9);
		expect(got.to).toBeCloseTo(1.9, 9);
		expect(got.pcm.channels[0]!.length).toBe(at(1.8));
	});

	it('leaves a one-shot marked autoTrim: false whole', () => {
		const pcm = burst(2, 0.5, 1.2);
		const got = cutOneShot(pcm, { autoTrim: false });
		expect(got.how).toBe('whole');
		expect(got.pcm).toBe(pcm);
	});
});
