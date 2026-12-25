/**
 * The hand blaster's shot (#2896), synthesised: a short falling chirp over a
 * soft tick, small beside the gun pod. A guess until David hears it.
 */

/** Plays one shot into `out` at `at` (context seconds); returns its length in seconds. */
export function playBlaster(
	ctx: BaseAudioContext,
	out: AudioNode,
	at: number,
	gain = 0.16
): number {
	const length = 0.16;
	for (const [type, from, to, level, last] of [
		['sawtooth', 1500, 260, 0.45, length],
		['square', 760, 140, 0.35, 0.11],
		['sine', 170, 60, 1, 0.09]
	] as const) {
		const env = ctx.createGain();
		env.gain.setValueAtTime(0.0001, at);
		env.gain.linearRampToValueAtTime(gain * level, at + 0.004);
		env.gain.exponentialRampToValueAtTime(0.0005, at + last);
		env.connect(out);
		const osc = ctx.createOscillator();
		osc.type = type;
		osc.frequency.setValueAtTime(from, at);
		osc.frequency.exponentialRampToValueAtTime(to, at + last);
		osc.connect(env);
		osc.onended = () => {
			osc.disconnect();
			env.disconnect();
		};
		osc.start(at);
		osc.stop(at + last + 0.02);
	}
	return length;
}
