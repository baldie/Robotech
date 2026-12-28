/**
 * Protoculture flying to the pilot (#3436), synthesised: one soft tone that
 * climbs a step with each droplet and holds while they keep coming, so a
 * stream of them is one rising sound and never a rattle. A canister climbs
 * three. A guess until David hears it.
 */
export const GATHER = {
	/** Where it starts (Hz), and how many steps it climbs at most: a major scale's five open notes, over and over. */
	from: 440,
	most: 14,
	scale: [0, 2, 4, 7, 9],
	can: 3,
	gain: 0.07,
	/** Seconds: how long it takes to reach a step, how long it holds for the next, and how it dies. */
	glide: 0.05,
	holds: 0.16,
	dies: 0.22
} as const;

/** The tone at `step` steps up (Hz). */
export function gatherHz(step: number): number {
	const k = Math.min(GATHER.most, step);
	const { scale } = GATHER;
	const semitones = 12 * Math.floor(k / scale.length) + scale[k % scale.length]!;
	return GATHER.from * 2 ** (semitones / 12);
}

/** Its player into `out`: called at `at` (context seconds) for each one that comes, a canister or a droplet. */
export function createGather(ctx: BaseAudioContext, out: AudioNode) {
	let voice: { osc: OscillatorNode; env: GainNode; step: number; until: number } | null = null;
	return (at: number, can: boolean): void => {
		const { gain, glide, holds, dies } = GATHER;
		const over = at + holds + dies;
		if (!voice || at >= voice.until) {
			const env = ctx.createGain();
			env.gain.setValueAtTime(0.0001, at);
			env.connect(out);
			const osc = ctx.createOscillator();
			osc.type = 'sine';
			osc.frequency.setValueAtTime(gatherHz(0), at);
			osc.connect(env);
			osc.onended = () => {
				osc.disconnect();
				env.disconnect();
			};
			osc.start(at);
			voice = { osc, env, step: can ? GATHER.can : 0, until: over };
		} else voice.step += can ? GATHER.can : 1;
		const { osc, env, step } = voice;
		osc.frequency.cancelScheduledValues(at);
		osc.frequency.setTargetAtTime(gatherHz(step), at, glide / 2);
		env.gain.cancelScheduledValues(at);
		env.gain.setTargetAtTime(gain, at, 0.01);
		env.gain.setTargetAtTime(0.0001, at + holds, dies / 5);
		osc.stop(over);
		voice.until = over;
	};
}
