/**
 * A pod coming away from a Flower of Life on Earth (#3459): a wet snap as the
 * hold ends, then the pod landing in the hand, heavy, soft and warm. Both are
 * made in code: David brought no file for either, no city sound is wet or soft,
 * and he said to make what the city cannot give (#3480 A). They take the place
 * of the pickup chime at this moment alone. `src/ui/flowerPodAudio.ts` plays them.
 *
 * Fibres, squelch and a thud: none of the Invid's shell clicks or throats
 * (#3433), and every note in them slides, so never the Cyclone's held hum (#3307).
 *
 * Taste call (taste:audio): the making, the levels and the timing are guesses,
 * not yet heard by David. If he brings recordings, they win.
 */
import { dies, glide, levelled, swell, synth, SYNTH_RATE } from './invidSynth';

export const FLOWER_POD = {
	snap: {
		seconds: 0.4,
		takes: 2,
		/** Loudest tenth of a second (./invidSynth `loudness`): the sharpest thing in a pull, over its -27 LUFS strain. */
		lufs: -21
	},
	pickup: {
		seconds: 0.42,
		/** Under the snap it follows. */
		lufs: -23,
		/** Seconds after the snap begins: once its crack is past, over its last wet tail. */
		afterS: 0.24
	}
} as const;

/** The first 3 ms eased in, so a sound opens without a click. */
function eased(pcm: Float32Array): Float32Array {
	const n = Math.round(0.003 * SYNTH_RATE);
	for (let i = 0; i < n; i++) pcm[i]! *= i / n;
	return pcm;
}

function snap(take: number): Float32Array {
	const { seconds, lufs } = FLOWER_POD.snap;
	const s = synth(seconds, 345901 + take * 1009);
	const { rnd } = s;
	const size = 0.92 + 0.16 * rnd();
	// The stem parts, a few fibres at a time.
	let at = 0;
	for (const hard of [1, 0.6, 0.75, 0.35]) {
		s.noise(
			at,
			0.022 + 0.014 * rnd(),
			[
				[glide(1900 * size, 900 * size), 1.1, 1.1],
				[glide(3400 * size, 2100 * size), 1.2, 0.5]
			],
			(u) => 1.5 * hard * dies(4)(u)
		);
		at += 0.012 + 0.02 * rnd();
	}
	// The give of it, low.
	s.tone(0, 0.11, glide(210 * size, 95 * size), (u) => 0.4 * dies(3.5)(u));
	// Then the wet: a suck of air and sap out of the socket, in lumps.
	const lumps = 5 + 2 * rnd();
	s.noise(
		0.03,
		0.3,
		[
			[glide(420 * size, 1250 * size), 3.2, 0.9],
			[glide(1700 * size, 800 * size), 2.2, 0.5]
		],
		(u) => 0.9 * swell(0.12, 0.7)(u) * (0.4 + 0.6 * Math.sin(Math.PI * lumps * u) ** 2)
	);
	// Drops of it letting go.
	for (let i = 0; i < 5; i++) {
		const hz = (480 + 620 * rnd()) * size;
		s.tone(
			0.07 + 0.05 * i + 0.02 * rnd(),
			0.03 + 0.02 * rnd(),
			glide(hz, hz * 1.4),
			(u) => 0.16 * dies(3)(u)
		);
	}
	return levelled(eased(s.pcm), lufs);
}

/** The snap's takes, each its own tear. */
export function podSnapTakes(): readonly Float32Array[] {
	return Array.from({ length: FLOWER_POD.snap.takes }, (_, take) => snap(take));
}

/** The pod in the hand: a weight dropping into the palm, and settling. */
export function podPickup(): Float32Array {
	const { seconds, lufs } = FLOWER_POD.pickup;
	const s = synth(seconds, 345977);
	for (const [at, hard] of [
		[0, 1],
		[0.13, 0.4]
	] as const) {
		s.tone(at, 0.28, glide(175, 88), (u) => 0.55 * hard * dies(3.6)(u));
		// The same weight an octave and more up, for a phone's speaker.
		s.tone(at, 0.2, glide(430, 235), (u) => 0.3 * hard * dies(3.4)(u));
		s.noise(
			at,
			0.24,
			[
				[glide(520, 300), 1, 1],
				[glide(1000, 560), 0.9, 0.4]
			],
			(u) => 0.75 * hard * swell(0.08, 0.85)(u) * dies(1.5)(u)
		);
	}
	return levelled(eased(s.pcm), lufs);
}

/** The next snap: never the one before it (`last`, -1 for none yet). */
export function nextSnap(last: number, random: () => number): number {
	const n = FLOWER_POD.snap.takes;
	const take = Math.min(n - 1, Math.floor(random() * n));
	return take === last ? (take + 1) % n : take;
}
