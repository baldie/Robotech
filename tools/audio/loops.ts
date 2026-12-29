/**
 * Seamless loops for the engine sounds (#92). Pure functions over PCM, so they
 * can be tested without ffmpeg; tools/audio/encode-sfx.ts does the file work.
 *
 * Everything here makes a derived copy. David's WAV masters are never written.
 */

/** Planar PCM, -1..1 per sample. */
export interface Pcm {
	readonly rate: number;
	readonly channels: readonly Float32Array[];
}

const frames = (pcm: Pcm) => pcm.channels[0]?.length ?? 0;

/**
 * Loops `pcm` by crossfading its last `fade` frames into its first, equal power
 * (the content is broadband roar, which is uncorrelated across the fade). The
 * result is `fade` frames shorter, and its last frame is followed, in the
 * source, by the one its first frame starts from, so the wrap is continuous by
 * construction.
 */
export function crossfadeLoop(pcm: Pcm, fade: number): Pcm {
	const n = frames(pcm);
	if (fade <= 0 || 2 * fade > n) throw new Error(`fade ${fade} does not fit ${n} frames`);
	const length = n - fade;
	return {
		rate: pcm.rate,
		channels: pcm.channels.map((x) => {
			const out = x.slice(0, length);
			for (let i = 0; i < fade; i++) {
				const t = ((i + 0.5) / fade) * (Math.PI / 2);
				out[i] = x[i]! * Math.sin(t) + x[length + i]! * Math.cos(t);
			}
			return out;
		})
	};
}

/** One channel, the mean of all of them (#228): a distant bed needs no width, and decodes to half the memory. */
export function mono(pcm: Pcm): Pcm {
	const n = frames(pcm);
	const out = new Float32Array(n);
	for (const x of pcm.channels)
		for (let i = 0; i < n; i++) out[i] = out[i]! + x[i]! / pcm.channels.length;
	return { rate: pcm.rate, channels: [out] };
}

export interface CompressOptions {
	/** Level, dBFS, over which the gain comes down. */
	readonly thresholdDb: number;
	/** dB in over the threshold for each dB out. */
	readonly ratio: number;
	/** Seconds the detector takes to follow a rise, and a fall. */
	readonly attackS: number;
	readonly releaseS: number;
}

/**
 * A feed-forward compressor with no make-up gain (#228): it only ever turns
 * down. The channels share one peak detector, so a pop on one side turns both
 * down alike and the stereo image holds still. Used to take the edge off a
 * field recording's loudest moments, so a quiet bed never jumps out.
 */
export function compress(pcm: Pcm, options: CompressOptions): Pcm {
	const { thresholdDb, ratio, attackS, releaseS } = options;
	const n = frames(pcm);
	const attack = Math.exp(-1 / (attackS * pcm.rate));
	const release = Math.exp(-1 / (releaseS * pcm.rate));
	const threshold = 10 ** (thresholdDb / 20);
	const slope = 1 - 1 / ratio;
	const out = pcm.channels.map((x) => x.slice());
	let env = 0;
	for (let i = 0; i < n; i++) {
		let a = 0;
		for (const x of pcm.channels) a = Math.max(a, Math.abs(x[i]!));
		env = a + (env - a) * (a > env ? attack : release);
		if (env <= threshold) continue;
		const gain = (threshold / env) ** slope;
		for (const channel of out) channel[i] = channel[i]! * gain;
	}
	return { rate: pcm.rate, channels: out };
}

export interface LimitOptions {
	/** The peak (dBFS) no sample may pass. */
	readonly ceilingDb: number;
	/** Seconds the gain starts down before a peak, ramping, so it never steps. */
	readonly lookaheadS: number;
	/** Seconds the gain takes to come back up (time constant). */
	readonly releaseS: number;
}

/**
 * A lookahead peak limiter (#993): no sample comes out over the ceiling. The
 * gain ramps down over `lookaheadS` before each peak and recovers over
 * `releaseS` after, and the channels share it, so the stereo image holds.
 * Used to bring a click's peaks in so it can be played louder inside the
 * headroom every film use keeps (core/audio/film), rather than an exception.
 */
export function limit(pcm: Pcm, { ceilingDb, lookaheadS, releaseS }: LimitOptions): Pcm {
	const n = frames(pcm);
	const ceiling = 10 ** (ceilingDb / 20);
	const ahead = Math.max(1, Math.round(lookaheadS * pcm.rate));
	const recover = 1 - Math.exp(-1 / (releaseS * pcm.rate));
	// The gain each sample needs, at most 1.
	const need = new Float64Array(n);
	for (let i = 0; i < n; i++) {
		let a = 0;
		for (const x of pcm.channels) a = Math.max(a, Math.abs(x[i]!));
		need[i] = a > ceiling ? ceiling / a : 1;
	}
	// Ramped in over the lookahead: sample i is no louder than any need within
	// `ahead` after it allows, eased linearly from 1 at `ahead` away.
	const ramped = new Float64Array(n).fill(1);
	for (let j = 0; j < n; j++) {
		const g = need[j]!;
		if (g >= 1) continue;
		for (let k = 0; k <= ahead && j - k >= 0; k++) {
			const v = g + ((1 - g) * k) / ahead;
			if (v < ramped[j - k]!) ramped[j - k] = v;
		}
	}
	const out = pcm.channels.map((x) => x.slice());
	let gain = 1;
	for (let i = 0; i < n; i++) {
		gain = Math.min(ramped[i]!, gain + (1 - gain) * recover);
		for (const channel of out) channel[i] = channel[i]! * gain;
	}
	return { rate: pcm.rate, channels: out };
}

export interface GrainOptions {
	/** First source frame grains may start from. */
	readonly from: number;
	/** Grains end at or before this frame. */
	readonly to: number;
	/** Grain length in frames; grains overlap by half. */
	readonly grain: number;
	/** Grains in the loop; the loop is hops * grain / 2 frames. */
	readonly hops: number;
	readonly seed: number;
}

/** Small seeded PRNG (mulberry32), 0..1. */
function random(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/**
 * Builds a loop from a short steady stretch of a one-shot (the afterburner's
 * sustain is about half a second). Grains taken from seeded random points in
 * [from, to) are overlap-added on a circle with a sine window, which keeps the
 * power constant for uncorrelated content and makes the wrap seamless. Random
 * offsets keep the result from repeating at the grain rate.
 */
export function grainLoop(pcm: Pcm, { from, to, grain, hops, seed }: GrainOptions): Pcm {
	if (to - from < grain) throw new Error(`region ${from}..${to} is shorter than a grain`);
	if (grain % 2 || hops < 2) throw new Error('grain must be even and hops at least 2');
	const hop = grain / 2;
	const length = hops * hop;
	const next = random(seed);
	const offsets = Array.from({ length: hops }, () =>
		Math.floor(from + next() * (to - from - grain + 1))
	);
	const window = Float32Array.from({ length: grain }, (_, n) =>
		Math.sin((Math.PI * (n + 0.5)) / grain)
	);
	return {
		rate: pcm.rate,
		channels: pcm.channels.map((x) => {
			const out = new Float32Array(length);
			offsets.forEach((offset, k) => {
				for (let n = 0; n < grain; n++) out[(k * hop + n) % length]! += x[offset + n]! * window[n]!;
			});
			return out;
		})
	};
}

/**
 * Wraps a loop in `guard` frames of itself either side, and says where the
 * loop sits. A decoder that leaves encoder priming in shifts every sample by
 * the same few milliseconds; with the guards the loop points still land on
 * continuous audio, so it stays seamless and only its phase moves.
 */
export function withGuards(pcm: Pcm, guard: number): { pcm: Pcm; start: number; end: number } {
	const n = frames(pcm);
	if (guard > n) throw new Error('guard longer than the loop');
	return {
		pcm: {
			rate: pcm.rate,
			channels: pcm.channels.map((x) => {
				const out = new Float32Array(n + 2 * guard);
				out.set(x.subarray(n - guard), 0);
				out.set(x, guard);
				out.set(x.subarray(0, guard), guard + n);
				return out;
			})
		},
		start: guard,
		end: guard + n
	};
}

/**
 * How much the loop seam in [start, end) stands out: the largest second
 * difference within a few frames of the wrap, over the 99.9th percentile of
 * second differences elsewhere in the loop. A click is a spike in exactly
 * that measure; about 1 or below is inaudible.
 */
export function seamScore(pcm: Pcm, start: number, end: number): number {
	const length = end - start;
	const near = 4;
	let seam = 0;
	const rest: number[] = [];
	for (const x of pcm.channels) {
		const at = (i: number) => x[start + ((i + length) % length)]!;
		for (let i = 0; i < length; i++) {
			const d2 = Math.abs(at(i + 1) - 2 * at(i) + at(i - 1));
			const fromSeam = Math.min(i, length - 1 - i);
			if (fromSeam <= near) seam = Math.max(seam, d2);
			else rest.push(d2);
		}
	}
	rest.sort((a, b) => a - b);
	const reference = rest[Math.floor(rest.length * 0.999)] ?? 0;
	return reference > 0 ? seam / reference : seam > 0 ? Infinity : 0;
}

/** Reads 16-bit PCM or 32-bit float WAV (plain or WAVE_FORMAT_EXTENSIBLE). */
export function parseWav(bytes: Uint8Array): Pcm {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const tag = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));
	if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('not a WAV file');
	let format = 0,
		count = 0,
		rate = 0,
		bits = 0;
	let data: DataView | null = null;
	for (let at = 12; at + 8 <= bytes.length;) {
		const size = view.getUint32(at + 4, true);
		if (tag(at) === 'fmt ') {
			format = view.getUint16(at + 8, true);
			count = view.getUint16(at + 10, true);
			rate = view.getUint32(at + 12, true);
			bits = view.getUint16(at + 22, true);
			if (format === 0xfffe) format = view.getUint16(at + 32, true);
		} else if (tag(at) === 'data') {
			data = new DataView(bytes.buffer, bytes.byteOffset + at + 8, size);
		}
		at += 8 + size + (size & 1);
	}
	if (!data) throw new Error('WAV has no data chunk');
	const float = format === 3 && bits === 32;
	if (!float && !(format === 1 && bits === 16)) {
		throw new Error(`unsupported WAV: format ${format}, ${bits} bits`);
	}
	const width = bits / 8;
	const n = Math.floor(data.byteLength / width / count);
	const channels = Array.from({ length: count }, () => new Float32Array(n));
	for (let i = 0; i < n; i++) {
		for (let c = 0; c < count; c++) {
			const at = (i * count + c) * width;
			channels[c]![i] = float ? data.getFloat32(at, true) : data.getInt16(at, true) / 32768;
		}
	}
	return { rate, channels };
}

/** Interleaved 32-bit float WAV, so nothing is requantised before the encoder. */
export function wavFloat32(pcm: Pcm): Uint8Array {
	const count = pcm.channels.length;
	const n = frames(pcm);
	const bytes = new Uint8Array(44 + n * count * 4);
	const view = new DataView(bytes.buffer);
	const tag = (at: number, s: string) =>
		[...s].forEach((ch, i) => (bytes[at + i] = ch.charCodeAt(0)));
	tag(0, 'RIFF');
	view.setUint32(4, bytes.length - 8, true);
	tag(8, 'WAVE');
	tag(12, 'fmt ');
	view.setUint32(16, 16, true);
	view.setUint16(20, 3, true);
	view.setUint16(22, count, true);
	view.setUint32(24, pcm.rate, true);
	view.setUint32(28, pcm.rate * count * 4, true);
	view.setUint16(32, count * 4, true);
	view.setUint16(34, 32, true);
	tag(36, 'data');
	view.setUint32(40, n * count * 4, true);
	for (let i = 0; i < n; i++) {
		for (let c = 0; c < count; c++)
			view.setFloat32(44 + (i * count + c) * 4, pcm.channels[c]![i]!, true);
	}
	return bytes;
}

/** Vorbis's long-block hop and AAC's frame: both 1024 samples. */
export const CODEC_BLOCK = 1024;

/**
 * The crossfade nearest `fade` frames, rounded up, that leaves a loop of whole
 * CODEC_BLOCKs. The guard bands repeat the loop's ends, so the encoder then
 * sees the same samples in the same block positions either side of the seam,
 * codes them alike, and the decoded wrap is as continuous as the source.
 */
export function blockAlignedFade(frames: number, fade: number): number {
	return frames - CODEC_BLOCK * Math.floor((frames - fade) / CODEC_BLOCK);
}
