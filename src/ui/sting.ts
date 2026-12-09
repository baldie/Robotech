/**
 * The sting when a Zentraedi spots you (#449): "a sharp musical sting... on
 * foot the sting should feel like your heart dropping" (David, PR #429).
 *
 * Placeholders synthesised in the page, like the shield's warning and the
 * pickup's chime, so no file is needed; David may want to supply a wav. Three
 * to hear, for the card (taste:audio), in Options > Experimental > Spotted
 * sting:
 * - drop (A, the guess): a stab of two clashing brass notes that falls an
 *   octave, over a low thump: the heart dropping;
 * - stab (B): the same stab, held, bright and sharp: Metal Gear's "!";
 * - heart (C): two low heartbeats under a thin, high, clashing shimmer.
 */
export type StingKind = 'drop' | 'stab' | 'heart';

export const STING_KINDS: readonly StingKind[] = ['drop', 'stab', 'heart'];

/** `?sting=stab|heart` (Options > Experimental, #449); the drop otherwise. */
export function pickSting(search: string): StingKind {
	const word = new URLSearchParams(search).get('sting')?.trim().toLowerCase();
	return word === 'stab' || word === 'heart' ? word : 'drop';
}

/*
 * Taste call (taste:audio), a guess: loud enough to cut through the engine
 * (the shield hit is 0.45), short enough not to bury what follows.
 */
export const STING = {
	gain: 0.32,
	/** The stab: two notes a minor ninth apart (E5 over D#4), sawtooth through a closing filter. */
	notes: [311.13, 659.25],
	/** The drop falls this far, a ratio, over `fall` s. */
	drop: 0.5,
	fall: 0.55,
	/** How long the stab rings, s. */
	ring: 0.7,
	/** The thump under it, and the heartbeats: Hz, s. */
	thumpHz: 55,
	beat: 0.32
} as const;

/** Plays `kind` into `out` at `at` (the context's time); its length in seconds. */
export function playSting(
	ctx: BaseAudioContext,
	out: AudioNode,
	at: number,
	kind: StingKind
): number {
	const s = STING;
	const voices: AudioScheduledSourceNode[] = [];
	let last = null as AudioScheduledSourceNode | null;
	let lastStop = -Infinity;
	const end = (o: AudioScheduledSourceNode, when: number) => {
		o.stop(when);
		if (when >= lastStop) {
			lastStop = when;
			last = o;
		}
	};
	const nodes: AudioNode[] = [];
	const gain = (value: number) => {
		const g = ctx.createGain();
		g.gain.value = value;
		nodes.push(g);
		return g;
	};
	const tone = (type: OscillatorType, hz: number, into: AudioNode) => {
		const o = ctx.createOscillator();
		o.type = type;
		o.frequency.value = hz;
		o.connect(into);
		voices.push(o);
		return o;
	};
	const thump = (when: number, level: number) => {
		const v = gain(0);
		v.gain.setValueAtTime(0, when);
		v.gain.linearRampToValueAtTime(level, when + 0.006);
		v.gain.exponentialRampToValueAtTime(0.0005, when + 0.28);
		v.connect(out);
		const o = tone('sine', s.thumpHz * 2, v);
		o.frequency.setValueAtTime(s.thumpHz * 2, when);
		o.frequency.exponentialRampToValueAtTime(s.thumpHz, when + 0.12);
		o.start(when);
		end(o, when + 0.3);
	};
	let length: number;
	if (kind === 'heart') {
		thump(at, s.gain * 1.7);
		thump(at + 0.16, s.gain * 1.3);
		thump(at + s.beat + 0.16, s.gain * 1.2);
		thump(at + s.beat + 0.32, s.gain * 0.9);
		// A thin shimmer: the stab's two notes two octaves up, quiet, swelling and gone.
		const v = gain(0);
		v.gain.setValueAtTime(0, at);
		v.gain.linearRampToValueAtTime(s.gain * 0.18, at + 0.05);
		v.gain.exponentialRampToValueAtTime(0.0005, at + 0.9);
		v.connect(out);
		for (const hz of s.notes) {
			const o = tone('triangle', hz * 4, v);
			o.start(at);
			end(o, at + 0.95);
		}
		length = 0.95;
	} else {
		const filter = ctx.createBiquadFilter();
		filter.type = 'lowpass';
		filter.Q.value = 2;
		filter.frequency.setValueAtTime(6000, at);
		filter.frequency.exponentialRampToValueAtTime(kind === 'drop' ? 500 : 1800, at + s.ring);
		nodes.push(filter);
		const v = gain(0);
		v.gain.setValueAtTime(0, at);
		v.gain.linearRampToValueAtTime(s.gain * 0.4, at + 0.008);
		v.gain.setTargetAtTime(s.gain * 0.4 * (kind === 'stab' ? 0.55 : 0.4), at + 0.02, 0.08);
		v.gain.setTargetAtTime(0, at + s.ring * 0.6, 0.08);
		filter.connect(v);
		v.connect(out);
		for (const hz of s.notes) {
			for (const detune of [-8, 8]) {
				const o = tone('sawtooth', hz, filter);
				o.detune.value = detune;
				if (kind === 'drop') {
					o.frequency.setValueAtTime(hz, at + 0.06);
					o.frequency.exponentialRampToValueAtTime(hz * s.drop, at + 0.06 + s.fall);
				}
				o.start(at);
				end(o, at + s.ring + 0.3);
			}
		}
		if (kind === 'drop') thump(at + 0.02, s.gain * 1.2);
		length = s.ring + 0.3;
	}
	// The voice that stops last tidies up after all of them.
	const tidy = last;
	if (tidy)
		tidy.onended = () => {
			for (const v of voices) v.disconnect();
			for (const n of nodes) n.disconnect();
		};
	return length;
}
