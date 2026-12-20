/**
 * Synthesised Web Audio discharge pulse for the SDF-1's pinpoint barrier (#2141):
 * a distant-filtered energy crackle and low thump, zero external assets,
 * disconnected cleanly on `onended`.
 */

/** Plays one barrier discharge pulse into `out` at `at` (context seconds); returns its length in seconds. */
export function playBarrierCrackle(
	ctx: BaseAudioContext,
	out: AudioNode,
	at: number,
	gain: number
): number {
	const voices: AudioScheduledSourceNode[] = [];
	const nodes: AudioNode[] = [];
	let last: AudioScheduledSourceNode | null = null;
	let lastStop = -Infinity;

	const trackStop = (osc: AudioScheduledSourceNode, when: number) => {
		osc.stop(when);
		if (when >= lastStop) {
			lastStop = when;
			last = osc;
		}
	};

	const makeGain = () => {
		const g = ctx.createGain();
		g.gain.value = 0;
		g.connect(out);
		nodes.push(g);
		return g;
	};

	// Low hull-conducted thump: soft sine drop 110 Hz -> 42 Hz.
	const thumpGain = makeGain();
	thumpGain.gain.setValueAtTime(0, at);
	thumpGain.gain.linearRampToValueAtTime(gain * 0.85, at + 0.008);
	thumpGain.gain.exponentialRampToValueAtTime(0.0005, at + 0.26);
	const thump = ctx.createOscillator();
	thump.type = 'sine';
	thump.frequency.value = 110;
	thump.frequency.setValueAtTime(110, at);
	thump.frequency.exponentialRampToValueAtTime(42, at + 0.18);
	thump.connect(thumpGain);
	voices.push(thump);
	thump.start(at);
	trackStop(thump, at + 0.28);

	// Crisp distant energy crackle: two detuned triangle sweeps that flare and die fast.
	for (const [startHz, endHz, offset, level] of [
		[620, 240, 0, 0.42],
		[940, 360, 0.035, 0.3]
	] as const) {
		const t0 = at + offset;
		const crackleGain = makeGain();
		crackleGain.gain.setValueAtTime(0, t0);
		crackleGain.gain.linearRampToValueAtTime(gain * level, t0 + 0.004);
		crackleGain.gain.exponentialRampToValueAtTime(0.0005, t0 + 0.18);
		const osc = ctx.createOscillator();
		osc.type = 'triangle';
		osc.frequency.value = startHz;
		osc.frequency.setValueAtTime(startHz, t0);
		osc.frequency.exponentialRampToValueAtTime(endHz, t0 + 0.14);
		osc.connect(crackleGain);
		voices.push(osc);
		osc.start(t0);
		trackStop(osc, t0 + 0.2);
	}

	const tidy = last as AudioScheduledSourceNode | null;
	if (tidy) {
		tidy.onended = () => {
			for (const v of voices) v.disconnect();
			for (const n of nodes) n.disconnect();
		};
	}
	return 0.28;
}
