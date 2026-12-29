/**
 * What the Invid's voices (#3433, ./invidVoices) are made with: clicks ringing in
 * a shell, noise through a moving band, and a throat. Plain sums into a buffer,
 * seeded, so a sound is the same on every device and in the card's clips
 * (tools/audio/invid-clips). No recording, and engine-free: src/ui/invidAudio
 * plays the buffers.
 */
import { seeded } from '../breach/random';

/** Samples a second: up to 14 kHz, which is all these sounds have. */
export const SYNTH_RATE = 32000;
/** A moving band or note is worked out again this often, samples. */
const HOP = 32;

/** Over a sound's own length, 0 to 1: a fixed number, or how it changes. */
export type Over = number | ((u: number) => number);
const over = (v: Over, u: number) => (typeof v === 'number' ? v : v(u));
/** From `a` to `b` by equal steps of pitch. */
export const glide =
	(a: number, b: number) =>
	(u: number): number =>
		a * (b / a) ** u;
/** Up over the first `rise` of it, down over the last `fall`. */
export const swell =
	(rise: number, fall: number) =>
	(u: number): number =>
		Math.min(1, u / rise, (1 - u) / fall);
/** Gone by its end, the quicker for a higher `k`. */
export const dies =
	(k: number) =>
	(u: number): number =>
		Math.exp(-k * u) * Math.min(1, (1 - u) * 20);

/** One note a struck thing rings at: Hz, seconds to die to a third, how strong. */
export type Mode = readonly [hz: number, dieS: number, amp: number];
/** A band noise or a voice goes through: its middle (Hz), how narrow, how strong. */
export type Band = readonly [hz: Over, q: number, amp: number];

export interface Synth {
	readonly pcm: Float32Array;
	readonly rnd: () => number;
	/** Something hard struck at `at` s: its modes, over a click of noise `clickS` long. */
	ring(at: number, modes: readonly Mode[], gain: number, click?: number, clickS?: number): void;
	/** Noise through `bands`, from `at` for `len` s. */
	noise(at: number, len: number, bands: readonly Band[], level: Over): void;
	/** A throat: a buzz at `hz`, unsteady by `rough` (0..1), and `breath`, through `bands`. */
	throat(
		at: number,
		len: number,
		hz: Over,
		bands: readonly Band[],
		level: Over,
		sound?: { readonly rough?: number; readonly breath?: number }
	): void;
	/** A string of strikes, `rate` a second as it goes, each `modes` at `pitch` times their notes. */
	rattle(
		at: number,
		len: number,
		rate: Over,
		modes: readonly Mode[],
		level: Over,
		pitch?: Over
	): void;
	/** A pure note, or its first few odd ones with it (`edge` 0..1): machinery. */
	tone(at: number, len: number, hz: Over, level: Over, edge?: number): void;
}

export function synth(seconds: number, seed: number): Synth {
	const pcm = new Float32Array(Math.round(seconds * SYNTH_RATE));
	const rnd = seeded(seed);
	const spanOf = (at: number, len: number) => {
		const from = Math.max(0, Math.round(at * SYNTH_RATE));
		return [from, Math.min(pcm.length, from + Math.round(len * SYNTH_RATE))] as const;
	};

	/** `source` through each band in turn, summed: a state-variable filter, whose middle can move. */
	function banded(
		from: number,
		to: number,
		bands: readonly Band[],
		level: Over,
		source: (i: number, u: number) => number
	) {
		const raw = new Float32Array(Math.max(0, to - from));
		for (let i = 0; i < raw.length; i++) raw[i] = source(i, i / raw.length);
		for (const [hz, q, amp] of bands) {
			let a = 0;
			let b = 0;
			const k = 1 / q;
			for (let i = 0; i < raw.length; i += HOP) {
				const u = i / raw.length;
				const g = Math.tan((Math.PI * Math.min(over(hz, u), SYNTH_RATE * 0.44)) / SYNTH_RATE);
				const c = 1 / (1 + g * (g + k));
				const loud = Math.max(0, over(level, u)) * amp * k;
				const loud1 = Math.max(0, over(level, Math.min(1, (i + HOP) / raw.length))) * amp * k;
				for (let j = i; j < Math.min(i + HOP, raw.length); j++) {
					const v3 = raw[j]! - b;
					const v1 = c * (a + g * v3);
					const v2 = b + g * v1;
					a = 2 * v1 - a;
					b = 2 * v2 - b;
					pcm[from + j]! += v1 * (loud + ((loud1 - loud) * (j - i)) / HOP);
				}
			}
		}
	}

	const s: Synth = {
		pcm,
		rnd,
		ring(at, modes, gain, click = 0.6, clickS = 0.003) {
			const from = Math.round(at * SYNTH_RATE);
			for (const [hz, dieS, amp] of modes) {
				const n = Math.min(pcm.length - from, Math.round(dieS * 6 * SYNTH_RATE));
				const w = (2 * Math.PI * hz) / SYNTH_RATE;
				const r = Math.exp(-1 / (dieS * SYNTH_RATE));
				const c1 = 2 * r * Math.cos(w);
				const c2 = -r * r;
				let y1 = 0;
				let y2 = -(gain * amp * Math.sin(w)) / (r * r);
				for (let i = 0; i < n; i++) {
					const y = c1 * y1 + c2 * y2;
					y2 = y1;
					y1 = y;
					if (from + i >= 0) pcm[from + i]! += y;
				}
			}
			const n = Math.round(clickS * SYNTH_RATE);
			for (let i = 0; i < n && from + i < pcm.length; i++)
				if (from + i >= 0) pcm[from + i]! += (rnd() * 2 - 1) * gain * click * (1 - i / n) ** 2;
		},
		noise(at, len, bands, level) {
			const [from, to] = spanOf(at, len);
			banded(from, to, bands, level, () => (rnd() * 2 - 1) * 1.8);
		},
		throat(at, len, hz, bands, level, { rough = 0.1, breath = 0.1 } = {}) {
			const [from, to] = spanOf(at, len);
			let phase = 0;
			let shake = 0;
			let weak = 1;
			banded(from, to, bands, level, (_, u) => {
				phase += (over(hz, u) * (1 + shake)) / SYNTH_RATE;
				if (phase >= 1) {
					phase -= 1;
					// Each beat of it a little off the last, in time and in strength.
					shake = (rnd() * 2 - 1) * 0.12 * rough;
					weak = 1 - rnd() * 0.8 * rough;
				}
				// Opens slowly and claps shut.
				const open = phase < 0.62 ? Math.sin((Math.PI * phase) / 0.62) ** 2 : 0;
				const shut = phase >= 0.55 && phase < 0.62 ? -1.5 : 0;
				return (open + shut) * 2 * weak + (rnd() * 2 - 1) * breath * (0.4 + open);
			});
		},
		rattle(at, len, rate, modes, level, pitch = 1) {
			let t = 0;
			while (t < len) {
				const u = t / len;
				const p = over(pitch, u) * (0.94 + 0.12 * rnd());
				const g = Math.max(0, over(level, u)) * (0.7 + 0.3 * rnd());
				s.ring(
					at + t,
					modes.map(([hz, d, a]) => [hz * p, d, a]),
					g,
					0.5,
					0.0015
				);
				t += (0.8 + 0.4 * rnd()) / over(rate, u);
			}
		},
		tone(at, len, hz, level, edge = 0) {
			const [from, to] = spanOf(at, len);
			let phase = 0;
			for (let i = from; i < to; i++) {
				const u = (i - from) / (to - from);
				phase += (2 * Math.PI * over(hz, u)) / SYNTH_RATE;
				const y =
					Math.sin(phase) +
					edge * (Math.sin(2 * phase) / 2 + Math.sin(3 * phase) / 3 + Math.sin(5 * phase) / 5);
				pcm[i]! += y * Math.max(0, over(level, u));
			}
		}
	};
	return s;
}

/** The last `fadeS` of `pcm` laid over its start, and cut off: a loop with no join to hear. */
export function looped(pcm: Float32Array, fadeS: number): Float32Array {
	const n = Math.round(fadeS * SYNTH_RATE);
	const out = pcm.slice(0, pcm.length - n);
	for (let i = 0; i < n; i++) {
		const u = i / n;
		out[i] = out[i]! * Math.sqrt(u) + pcm[out.length + i]! * Math.sqrt(1 - u);
	}
	return out;
}

/**
 * How loud `pcm` is to an ear at its loudest tenth of a second, dB: with the lows
 * an ear hardly hears taken off, about as LUFS counts it. `above` (Hz) leaves only
 * what a phone's speaker gives back.
 */
export function loudness(pcm: Float32Array, above = 90): number {
	const step = Math.round(SYNTH_RATE * 0.025);
	const a = Math.exp((-2 * Math.PI * above) / SYNTH_RATE);
	const p = Math.exp((-2 * Math.PI * 1500) / SYNTH_RATE);
	let x1 = 0;
	let y1 = 0;
	let z1 = 0;
	let w1 = 0;
	let low = 0;
	const blocks: number[] = [];
	let sum = 0;
	for (let i = 0; i < pcm.length; i++) {
		const x = pcm[i]!;
		y1 = a * (y1 + x - x1);
		x1 = x;
		z1 = a * (z1 + y1 - w1);
		w1 = y1;
		// Over 1500 Hz an ear is 4 dB keener.
		low = p * low + (1 - p) * z1;
		const y = z1 + (z1 - low) * 0.58;
		sum += y * y;
		if ((i + 1) % step === 0 || i === pcm.length - 1) {
			blocks.push(sum / step);
			sum = 0;
		}
	}
	let most = 0;
	for (let i = 0; i < blocks.length; i++) {
		let four = 0;
		for (let j = i; j < i + 4; j++) four += blocks[j] ?? 0;
		most = Math.max(most, four / 4);
	}
	return 10 * Math.log10(most + 1e-12) - 0.7;
}

/** The highest a sample goes, of 1. */
const CEILING = 0.89;

/** `pcm` as loud as `db` (`loudness`), its peaks rounded off under the ceiling, and its ends silent. */
export function levelled(pcm: Float32Array, db: number, loop = false): Float32Array {
	const out = pcm.slice();
	// Rounding the peaks takes a little off, so it is measured again.
	for (let pass = 0; pass < 3; pass++) {
		const gain = 10 ** ((db - loudness(out)) / 20);
		for (let i = 0; i < out.length; i++) {
			const y = out[i]! * gain;
			const over = Math.abs(y) - CEILING / 2;
			out[i] =
				over <= 0
					? y
					: Math.sign(y) * (CEILING / 2) * (1 + Math.tanh(over / (CEILING / 2)) * 0.999);
		}
	}
	if (loop) return out;
	const n = Math.min(160, out.length >> 1);
	for (let i = 0; i < n; i++) out[out.length - 1 - i]! *= i / n;
	return out;
}
