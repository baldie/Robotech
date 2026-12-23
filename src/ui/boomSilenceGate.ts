// Silence before the boom (#2741, core/audio/boomSilence): a gain of its own
// after a sound master, so its dip is timed on the audio clock and never
// fights the mute or the MIA hush over one param. Built only with the
// experiment on: off, the masters play straight out as they always did.
import { BOOM_SILENCE } from '../core/audio/boomSilence';

export interface SilenceGate {
	/** The master plays into this. */
	readonly input: AudioNode;
	/** Falls to nothing now, and is back `returnS` after `backAt` (context time). */
	dip(backAt: number, returnS: number): void;
	/** Opens at once: the silence is cut short. */
	lift(): void;
}

export function createSilenceGate(ctx: BaseAudioContext, out: AudioNode): SilenceGate {
	const gate = ctx.createGain();
	gate.gain.value = 1;
	gate.connect(out);
	/** Drops what was planned, and holds the level where it is. */
	const hold = () => {
		const t = ctx.currentTime;
		const now = gate.gain.value;
		gate.gain.cancelScheduledValues(t);
		gate.gain.setValueAtTime(now, t);
		return t;
	};
	return {
		input: gate,
		dip(backAt, returnS) {
			const t = hold();
			gate.gain.linearRampToValueAtTime(0, t + BOOM_SILENCE.fallS);
			gate.gain.setValueAtTime(0, backAt);
			gate.gain.linearRampToValueAtTime(1, backAt + returnS);
		},
		lift() {
			gate.gain.linearRampToValueAtTime(1, hold() + BOOM_SILENCE.liftS);
		}
	};
}
