// Boulevard tunnel acoustics (#2225, core/audio/tunnel): a lightweight parallel
// slapback delay (~35 ms with low feedback) + low-mid body shelf on the
// player/SFX bus, bypassed outside the tunnel and gliding over ~0.18 s on entry
// and exit. Built only when the experiment is enabled.
import { TUNNEL_AUDIO, TUNNEL_AUDIO_TAU, tunnelMix } from '../core/audio/tunnel';

export interface TunnelBus {
	/** Player and SFX sounds play into this. */
	readonly input: AudioNode;
	/** Inside or outside the tunnel, gliding over TUNNEL_AUDIO.glideS, or at once when `glide` is false. */
	set(inside: boolean, glide?: boolean): void;
}

/** Builds the tunnel acoustics bus on `ctx`, feeding `out`. */
export function createTunnelBus(ctx: BaseAudioContext, out: AudioNode): TunnelBus {
	const input = ctx.createGain();
	input.gain.value = 1;
	const dry = ctx.createGain();
	input.connect(dry);
	dry.connect(out);

	let wet: GainNode | null = null;
	let shelf: BiquadFilterNode | null = null;
	if (typeof ctx.createDelay === 'function') {
		const delay = ctx.createDelay(0.2);
		delay.delayTime.value = TUNNEL_AUDIO.delayS;
		const feedback = ctx.createGain();
		feedback.gain.value = TUNNEL_AUDIO.feedback;
		input.connect(delay);
		delay.connect(feedback);
		feedback.connect(delay);

		wet = ctx.createGain();
		if (typeof ctx.createBiquadFilter === 'function') {
			shelf = ctx.createBiquadFilter();
			shelf.type = 'lowshelf';
			shelf.frequency.value = TUNNEL_AUDIO.shelfHz;
			shelf.gain.value = 0;
			delay.connect(shelf);
			shelf.connect(wet);
		} else {
			delay.connect(wet);
		}
		wet.connect(out);
	}

	function set(inside: boolean, glide = true) {
		const mix = tunnelMix(inside);
		const t = ctx.currentTime;
		const to = (param: AudioParam, value: number) => {
			if (glide) param.setTargetAtTime(value, t, TUNNEL_AUDIO_TAU);
			else param.value = value;
		};
		to(dry.gain, wet ? mix.dry : 1);
		if (wet) to(wet.gain, mix.wet);
		if (shelf) to(shelf.gain, mix.shelfDb);
	}

	set(false, false);
	return { input, set };
}
