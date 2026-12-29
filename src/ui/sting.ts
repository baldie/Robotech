/**
 * The sting when a Zentraedi spots you (#449): "a sharp musical sting... on
 * foot the sting should feel like your heart dropping" (David, PR #429).
 *
 * The Heartbeat, David's pick on #469: two low heartbeats under a thin, high,
 * clashing shimmer. A placeholder synthesised in the page, like the shield's
 * warning and the pickup's chime, so no file is needed; David may want to
 * supply a wav.
 */

/*
 * Taste call (taste:audio), a guess: loud enough to cut through the engine
 * (the shield hit is 0.45), short enough not to bury what follows.
 */
export const STING = {
	gain: 0.32,
	/** The shimmer: two notes a minor ninth apart (E5 over D#4), two octaves up. */
	notes: [311.13, 659.25],
	/** The heartbeats' thump, and the gap between the two beats: Hz, s. */
	thumpHz: 55,
	beat: 0.32
} as const;

/** Plays the sting into `out` at `at` (the context's time) scaled by `scale` (0..1); its length in seconds. */
export function playSting(ctx: BaseAudioContext, out: AudioNode, at: number, scale = 1): number {
	const s = STING;
	const level = Math.min(1, Math.max(0, scale));
	if (!(level > 0)) return 0;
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
	// What a voice dies away to: always under its peak, however faint a far one is (#3692).
	const hush = (peak: number) => Math.min(0.0005, peak / 10);
	const thump = (when: number, peak: number) => {
		const v = gain(0);
		v.gain.setValueAtTime(0, when);
		v.gain.linearRampToValueAtTime(peak, when + 0.006);
		v.gain.exponentialRampToValueAtTime(hush(peak), when + 0.28);
		v.connect(out);
		const o = tone('sine', s.thumpHz * 2, v);
		o.frequency.setValueAtTime(s.thumpHz * 2, when);
		o.frequency.exponentialRampToValueAtTime(s.thumpHz, when + 0.12);
		o.start(when);
		end(o, when + 0.3);
	};
	const base = s.gain * level;
	thump(at, base * 1.7);
	thump(at + 0.16, base * 1.3);
	thump(at + s.beat + 0.16, base * 1.2);
	thump(at + s.beat + 0.32, base * 0.9);
	// A thin shimmer: two clashing notes two octaves up, quiet, swelling and gone.
	const v = gain(0);
	v.gain.setValueAtTime(0, at);
	const shimmer = base * 0.18;
	v.gain.linearRampToValueAtTime(shimmer, at + 0.05);
	v.gain.exponentialRampToValueAtTime(hush(shimmer), at + 0.9);
	v.connect(out);
	for (const hz of s.notes) {
		const o = tone('triangle', hz * 4, v);
		o.start(at);
		end(o, at + 0.95);
	}
	const length = 0.95;
	// The voice that stops last tidies up after all of them.
	const tidy = last;
	if (tidy)
		tidy.onended = () => {
			for (const v of voices) v.disconnect();
			for (const n of nodes) n.disconnect();
		};
	return length;
}
