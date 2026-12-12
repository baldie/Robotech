import { describe, expect, it } from 'vitest';
import {
	compress,
	crossfadeLoop,
	mono,
	grainLoop,
	limit,
	parseWav,
	seamScore,
	withGuards,
	wavFloat32,
	type Pcm
} from './loops';

/** Seeded white noise, so the tests are deterministic. */
function noise(frames: number, seed = 1): Float32Array {
	const out = new Float32Array(frames);
	let s = seed;
	for (let i = 0; i < frames; i++) {
		s = (s * 1664525 + 1013904223) >>> 0;
		out[i] = s / 2 ** 31 - 1;
	}
	return out;
}

/** Noise through a one-pole low-pass: band-limited like a jet roar, so a seam jump stands out. */
function roar(frames: number, seed = 1): Float32Array {
	const n = noise(frames, seed);
	let y = 0;
	return n.map((x) => (y += 0.05 * (x - y)));
}

function rms(x: Float32Array): number {
	return Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length);
}

const pcm = (...channels: Float32Array[]): Pcm => ({ rate: 1000, channels });

describe('crossfadeLoop', () => {
	it('shortens by the fade and wraps continuously: the last frame is followed by the one after it in the source', () => {
		const x = Float32Array.from({ length: 100 }, (_, i) => i);
		const out = crossfadeLoop(pcm(x), 10).channels[0]!;
		expect(out.length).toBe(90);
		// Past the fade the source is untouched.
		expect([...out.slice(10)]).toEqual([...x.slice(10, 90)]);
		// The fade starts as the source tail, which continues from the loop's last frame.
		expect(Math.abs(out[0]! - x[90]!)).toBeLessThan(0.5);
		expect(out[89]).toBe(x[89]);
	});

	it('removes a seam click that the raw loop has', () => {
		const x = roar(4000);
		x.fill(0.8, 3990); // a jump at the very end
		expect(seamScore(pcm(x), 0, 4000)).toBeGreaterThan(3);
		const out = crossfadeLoop(pcm(x), 400);
		expect(seamScore(out, 0, out.channels[0]!.length)).toBeLessThan(2);
	});
});

describe('compress', () => {
	const rate = 8000;
	const sine = (amp: number, frames: number) =>
		Float32Array.from({ length: frames }, (_, i) => amp * Math.sin((2 * Math.PI * 200 * i) / rate));
	const peakDb = (x: Float32Array) =>
		20 * Math.log10(x.reduce((a, v) => Math.max(a, Math.abs(v)), 0));
	const options = { thresholdDb: -20, ratio: 4, attackS: 0.005, releaseS: 0.2 };

	it('leaves anything under the threshold exactly as it was', () => {
		const x = sine(0.05, rate); // -26 dBFS
		expect([...compress({ rate, channels: [x] }, options).channels[0]!]).toEqual([...x]);
	});

	it('turns a level over the threshold down by the ratio, once settled', () => {
		const x = sine(0.5, rate); // -6 dBFS: 14 dB over, so 10.5 dB down
		const out = compress({ rate, channels: [x] }, options).channels[0]!;
		expect(peakDb(out.slice(rate / 2))).toBeCloseTo(-6 - 14 * 0.75, 0);
	});

	it('links the channels: a pop on one side turns both down alike, so the image does not move', () => {
		const loud = sine(0.5, rate);
		const quiet = sine(0.05, rate);
		const [l, r] = compress({ rate, channels: [loud, quiet] }, options).channels;
		const i = rate - 7;
		expect(l![i]! / loud[i]!).toBeCloseTo(r![i]! / quiet[i]!, 6);
	});

	it('makes a copy, never writing the master', () => {
		const x = sine(0.5, 100);
		const before = [...x];
		compress({ rate, channels: [x] }, options);
		expect([...x]).toEqual(before);
	});
});

describe('limit (#993)', () => {
	const rate = 8000;
	const options = { ceilingDb: -6, lookaheadS: 0.002, releaseS: 0.01 };
	const ceiling = 10 ** (-6 / 20);
	/** A quiet bed with one sharp spike in it, as a click is. */
	const click = () => {
		const x = Float32Array.from({ length: rate / 4 }, (_, i) => 0.1 * Math.sin(i / 3));
		x[1000] = 0.95;
		x[1001] = -0.9;
		return x;
	};

	it('lets no sample past the ceiling, on either channel', () => {
		const [l, r] = limit(
			{ rate, channels: [click(), click().map((v) => v * 0.5)] },
			options
		).channels;
		for (const ch of [l!, r!])
			for (const v of ch) expect(Math.abs(v)).toBeLessThanOrEqual(ceiling + 1e-9);
	});

	it('leaves what is far from a peak as it was, and never steps the gain', () => {
		const x = click();
		const out = limit({ rate, channels: [x] }, options).channels[0]!;
		// Before the lookahead and well after the release, untouched.
		for (let i = 0; i < 1000 - 0.002 * rate - 1; i++) expect(out[i]).toBe(x[i]);
		expect(out[1900]! / x[1900]!).toBeCloseTo(1, 3);
		// The gain eases down over the lookahead: no jump between two samples' gains.
		const gains = Array.from({ length: 40 }, (_, k) => 980 + k)
			.filter((i) => Math.abs(x[i]!) > 0.01)
			.map((i) => out[i]! / x[i]!);
		for (let k = 1; k < gains.length; k++)
			expect(Math.abs(gains[k]! - gains[k - 1]!)).toBeLessThan(0.2);
	});

	it('makes a copy, never writing the master', () => {
		const x = click();
		const before = [...x];
		limit({ rate, channels: [x] }, options);
		expect([...x]).toEqual(before);
	});
});

describe('mono', () => {
	it('averages the channels into one', () => {
		const out = mono(pcm(Float32Array.from([1, 0.5, -1]), Float32Array.from([0, 0.5, 1])));
		expect(out.channels).toHaveLength(1);
		expect([...out.channels[0]!]).toEqual([0.5, 0.5, 0]);
		expect(out.rate).toBe(1000);
	});

	it('passes a mono source through', () => {
		const x = Float32Array.from([0.25, -0.25]);
		expect([...mono(pcm(x)).channels[0]!]).toEqual([0.25, -0.25]);
	});
});

describe('grainLoop', () => {
	const source = roar(3000, 7);
	const options = { from: 500, to: 2500, grain: 200, hops: 20, seed: 3 };

	it('is hops half-grains long, deterministic per seed, and keeps the level', () => {
		const a = grainLoop(pcm(source), options).channels[0]!;
		const b = grainLoop(pcm(source), options).channels[0]!;
		expect(a.length).toBe(2000);
		expect([...a]).toEqual([...b]);
		expect(rms(a) / rms(source.subarray(500, 2500))).toBeGreaterThan(0.8);
		expect(rms(a) / rms(source.subarray(500, 2500))).toBeLessThan(1.25);
	});

	it('loops without a click', () => {
		const out = grainLoop(pcm(source), options);
		expect(seamScore(out, 0, 2000)).toBeLessThan(2);
	});

	it('uses the same offsets for every channel, so the stereo image holds', () => {
		const out = grainLoop(pcm(source, source), options);
		expect([...out.channels[1]!]).toEqual([...out.channels[0]!]);
	});

	it('rejects a region shorter than a grain', () => {
		expect(() => grainLoop(pcm(source), { ...options, from: 0, to: 100 })).toThrow();
	});
});

describe('withGuards', () => {
	it('pads the loop with its own tail before and head after, so loop points can drift by up to the guard', () => {
		const x = Float32Array.from({ length: 10 }, (_, i) => i);
		const { pcm: out, start, end } = withGuards(pcm(x), 3);
		expect([...out.channels[0]!]).toEqual([7, 8, 9, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 1, 2]);
		expect([start, end]).toEqual([3, 13]);
	});
});

describe('seamScore', () => {
	it('is near 1 for a whole number of sine cycles and large for a jump', () => {
		const sine = Float32Array.from({ length: 1000 }, (_, i) =>
			Math.sin((2 * Math.PI * 5 * i) / 1000)
		);
		expect(seamScore(pcm(sine), 0, 1000)).toBeLessThan(1.5);
		expect(seamScore(pcm(sine), 0, 980)).toBeGreaterThan(3);
	});
});

describe('wav round trip', () => {
	it('writes 32-bit float and reads it back', () => {
		const x = Float32Array.from([0, 0.5, -0.25, 1]);
		const back = parseWav(wavFloat32({ rate: 48000, channels: [x, x] }));
		expect(back.rate).toBe(48000);
		expect([...back.channels[1]!]).toEqual([...x]);
	});
});
