/**
 * Minmei's song in an empty city (#748): the reverb on the cassette's bus, so
 * the song reads as music echoing off the walls of a ghost town (David: "how
 * it would sound when playing in an empty ghost town echoing off the walls").
 * Only the song runs through it; every other sound stays dry.
 *
 * Its impulse response is made here, in code, seeded: no recorded room, no
 * third-party audio. A few early reflections off the facades across the
 * street, then a long tail of decaying noise that darkens as it dies (the air
 * and the brick take the highs first). Engine-free; ui/cassetteAudio turns it
 * into a ConvolverNode. `?songverb=off` leaves the song dry.
 *
 * Every number is a guess (taste: audio), not yet seen by David.
 */
import { seeded } from '../breach/random';

export const SONG_VERB = {
	/** The tail's length (s): it is 60 dB down by its end. A big street of hard walls. */
	seconds: 3.2,
	/** The gap (ms) before the tail starts: the nearest wall's echo is the first thing back. */
	preDelayMs: 24,
	/**
	 * The early reflections: the facades across the street and down it. Ms
	 * after the sound, level against the direct (0-1), and which side (-1
	 * left, 1 right). 20 to 60 m of extra path, each a little quieter.
	 */
	reflections: [
		{ ms: 31, level: 0.55, side: -0.7 },
		{ ms: 47, level: 0.45, side: 0.8 },
		{ ms: 73, level: 0.36, side: -0.3 },
		{ ms: 109, level: 0.3, side: 0.5 },
		{ ms: 151, level: 0.22, side: -0.9 },
		{ ms: 197, level: 0.17, side: 0.2 }
	],
	/** The tail's brightness: a one-pole lowpass from `brightHz` at its start to `darkHz` at its end. */
	brightHz: 7000,
	darkHz: 1200,
	/** The mix: the song as heard straight (0-1), and the reverb under it. */
	dry: 1,
	wet: 0.42,
	/** The seed of the tail's noise: the same room every run. */
	seed: 748
} as const;

export type SongVerbTuning = typeof SONG_VERB;

/** The ghost-town reverb is on the song (#748); false with `?songverb=off`, `0` or `false`. */
export function songVerbEnabled(search: string): boolean {
	const word = new URLSearchParams(search).get('songverb')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return word !== 'off' && word !== '0' && word !== 'false';
}

/**
 * The impulse response at `sampleRate`: two channels (left, right), each
 * `seconds` long. The reflections are single taps, panned; the tail is two
 * uncorrelated noises (a wide room), decaying 60 dB over its length.
 */
export function songImpulse(
	sampleRate: number,
	t: SongVerbTuning = SONG_VERB
): [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] {
	const n = Math.max(1, Math.round(t.seconds * sampleRate));
	const left = new Float32Array(n);
	const right = new Float32Array(n);
	const random = seeded(t.seed);
	const start = Math.round((t.preDelayMs / 1000) * sampleRate);
	// -60 dB by the end: e^(-k n) = 1e-3.
	const k = Math.log(1000) / Math.max(1, n - start);
	let lowL = 0,
		lowR = 0;
	for (let i = start; i < n; i++) {
		const f = (i - start) / Math.max(1, n - start);
		const hz = t.brightHz * Math.pow(t.darkHz / t.brightHz, f);
		const a = 1 - Math.exp((-2 * Math.PI * hz) / sampleRate);
		lowL += a * (random() * 2 - 1 - lowL);
		lowR += a * (random() * 2 - 1 - lowR);
		// It swells in over its first 30 ms, as the street fills with it.
		const swell = Math.min(1, (i - start) / (0.03 * sampleRate));
		const g = Math.exp(-k * (i - start)) * swell * 0.5;
		left[i] = lowL * g;
		right[i] = lowR * g;
	}
	for (const r of t.reflections) {
		const i = Math.round((r.ms / 1000) * sampleRate);
		if (i >= n) continue;
		left[i]! += r.level * Math.sqrt((1 - r.side) / 2);
		right[i]! += r.level * Math.sqrt((1 + r.side) / 2);
	}
	return [left, right];
}
