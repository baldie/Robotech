/**
 * The cassette's song (#450): a placeholder, made in code. An original
 * synth-pop loop of four bars, a stand-in until David picks how it should
 * sound (the taste:audio card), or supplies a recording he is licensed to use.
 *
 * It is NOT any real Minmei or Macross song, and imitates none: no lyrics, no
 * melody line at all, only a common chord loop, an arpeggio walking each
 * chord's own notes, a bass and a drum machine. Two styles for the card:
 * `pop` (shipped: bright, 116 bpm, drums) and `ballad` (slow, soft, no drums).
 *
 * Engine-free: `renderSong` writes the samples (mono, -1 to 1), a loop whose
 * end meets its start; ui/cassetteAudio puts them in an AudioBuffer. How it
 * is heard from the stereo is `songVoice`. Every number is a guess.
 */
import { cross, dot, length, sub, type Vec3 } from '../math';
import type { Ear } from './intruder';

export type SongStyle = 'pop' | 'ballad';

/** `?cassettesong=ballad` (Options > Experimental, the #450 card): the slow one. Else pop. */
export function pickSongStyle(search: string): SongStyle {
	return new URLSearchParams(search).get('cassettesong')?.trim().toLowerCase() === 'ballad'
		? 'ballad'
		: 'pop';
}

export const SONG = {
	pop: { bpm: 116, drums: true, arp: 4, bright: 1 },
	ballad: { bpm: 76, drums: false, arp: 2, bright: 0.55 }
} as const satisfies Record<
	SongStyle,
	{ bpm: number; drums: boolean; arp: number; bright: number }
>;

/** How it is heard from the stereo. */
export const SONG_VOICE = {
	/** The loop's level at the stereo, against the rest of the mix (0-1). */
	level: 0.4,
	/** Metres off at which it is at half its level. */
	halfAt: 70,
	/** It fades out from here to nothing at `farthest` (m): its earshot, about. */
	fadeFrom: 650,
	farthest: 900,
	panWidth: 0.6
} as const;

/**
 * The chord loop, a bar each, as MIDI notes: F, D minor, B flat, C. A loop
 * found in thousands of songs, owned by none.
 */
const CHORDS: readonly (readonly number[])[] = [
	[53, 57, 60],
	[50, 53, 57],
	[46, 50, 53],
	[48, 52, 55]
];
const BARS = CHORDS.length;

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** Samples in one loop at `rate`. */
export function songLength(rate: number, style: SongStyle = 'pop'): number {
	return Math.round(((BARS * 4 * 60) / SONG[style].bpm) * rate);
}

/** A small seeded noise source, so the drums are the same every render. */
function noise(seed: number): () => number {
	let s = seed >>> 0;
	return () => {
		s = (s * 1664525 + 1013904223) >>> 0;
		return (s / 0x100000000) * 2 - 1;
	};
}

/** The loop, mono, peak at 0.8. */
export function renderSong(rate: number, style: SongStyle = 'pop'): Float32Array {
	const cfg = SONG[style];
	const n = songLength(rate, style);
	const out = new Float32Array(n);
	const beat = n / (BARS * 4);
	const bar = beat * 4;
	const tau = 2 * Math.PI;
	// A note from `start` for `len` samples: attack, then an exponential fall, then a short release.
	const note = (
		start: number,
		len: number,
		f: number,
		amp: number,
		partials: readonly number[],
		decay: number,
		attack = 0.004
	) => {
		const a = Math.max(1, attack * rate);
		const r = Math.max(1, 0.03 * rate);
		const end = Math.min(n, Math.floor(start + len));
		for (let i = Math.max(0, Math.floor(start)); i < end; i++) {
			const t = (i - start) / rate;
			const k = i - start;
			const env = Math.min(1, k / a) * Math.exp(-t * decay) * Math.min(1, (end - i) / r) * amp;
			let v = 0;
			for (let h = 0; h < partials.length; h++) v += partials[h]! * Math.sin(tau * f * (h + 1) * t);
			out[i]! += v * env;
		}
	};
	const bright = cfg.bright;
	CHORDS.forEach((chord, b) => {
		const at = b * bar;
		// The pad: the chord held through the bar, two voices a note, a touch apart.
		for (const m of chord)
			for (const detune of [-0.15, 0.15])
				note(
					at,
					bar,
					hz(m + 12) * 2 ** (detune / 12),
					0.05,
					[1, 0.35 * bright, 0.15 * bright],
					0.25,
					0.06
				);
		// The bass: the root, on the eighths (pop) or the half bar (ballad).
		const step = cfg.drums ? beat / 2 : bar / 2;
		for (let s = 0; s < bar - 1; s += step)
			note(at + s, step * 0.9, hz(chord[0]! - 12), 0.16, [1, 0, 0.3, 0, 0.12], 3);
		// The arpeggio: the chord's own notes up an octave and back, `arp` to a beat.
		const order = [0, 1, 2, 1];
		const len = beat / cfg.arp;
		for (let s = 0, k = 0; s < bar - 1; s += len, k++) {
			const m = chord[order[k % order.length]!]! + 24;
			note(at + s, len * 1.6, hz(m), 0.07, [1, 0.25 * bright, 0.08], 7);
		}
	});
	if (cfg.drums) {
		const rnd = noise(450);
		for (let q = 0; q < BARS * 4; q++) {
			const at = Math.floor(q * beat);
			// Kick on every beat, a falling sine.
			const kick = Math.floor(0.18 * rate);
			for (let k = 0; k < kick && at + k < n; k++) {
				const t = k / rate;
				const f = 50 + 90 * Math.exp(-t * 30);
				const env = Math.min(1, k / (0.002 * rate)) * Math.exp(-t * 18);
				out[at + k]! += Math.sin(tau * f * t) * env * 0.38;
			}
			// Clap on two and four: noise in a short burst.
			if (q % 2 === 1)
				for (let k = 0; k < 0.14 * rate && at + k < n; k++) {
					const t = k / rate;
					out[at + k]! += rnd() * Math.exp(-t * 28) * 0.16;
				}
			// Hats on the off-beats.
			const off = Math.floor(at + beat / 2);
			for (let k = 0; k < 0.04 * rate && off + k < n; k++)
				out[off + k]! += rnd() * Math.exp(-(k / rate) * 90) * 0.07;
		}
	}
	let peak = 0;
	for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(out[i]!));
	const g = peak > 0 ? 0.8 / peak : 1;
	for (let i = 0; i < n; i++) out[i]! *= g;
	return out;
}

/** 1 near the stereo, half at `halfAt`, fading to nothing at `farthest`. */
export function songFalloff(distance: number): number {
	const v = SONG_VOICE;
	const roll = v.halfAt / (v.halfAt + Math.max(0, distance));
	const fade =
		distance <= v.fadeFrom
			? 1
			: Math.max(0, 1 - (distance - v.fadeFrom) / (v.farthest - v.fadeFrom));
	return roll * fade;
}

/** Its level and pan from the camera (`ear`): silent with no ear. */
export function songVoice(at: Vec3, ear: Ear | null): { gain: number; pan: number } {
	if (!ear) return { gain: 0, pan: 0 };
	const d = sub(at, ear.eye);
	const distance = length(d);
	const r = cross(ear.up, sub(ear.target, ear.eye));
	const rl = length(r);
	const side = distance > 1e-6 && rl > 1e-9 ? dot(r, d) / (rl * distance) : 0;
	return { gain: SONG_VOICE.level * songFalloff(distance), pan: SONG_VOICE.panWidth * side };
}
