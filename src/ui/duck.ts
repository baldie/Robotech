// The last fader before the speakers (#4164): what plays into `input` goes down under the
// Regis's voice and comes back when she is done. Apart from the mute, the MIA hush and the
// world cover, which have faders of their own above it, so neither can undo the other.
import { REGIS_VOICE } from '../core/audio/regisVoice';

export interface Duck {
	readonly input: AudioNode;
	/** To `level` (0 to 1), gliding from wherever it is: asked every frame, it only starts anew for a new one. */
	to(level: number): void;
}

export function createDuck(ctx: BaseAudioContext, out: AudioNode): Duck {
	const input = ctx.createGain();
	input.gain.value = 1;
	input.connect(out);
	let now = 1;
	return {
		input,
		to(level) {
			if (level === now) return;
			const { downS, upS } = REGIS_VOICE.duck;
			input.gain.setTargetAtTime(level, ctx.currentTime, (level < now ? downS : upS) / 3);
			now = level;
		}
	};
}
