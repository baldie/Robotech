/**
 * Page wiring for the Regis's voice (#3917): nothing of it is fetched but in a run
 * she is in (every one on Earth, #4340), and only once it is under way. Earth's opening has one
 * line of hers before she takes anybody over (#4330), and fetches that alone.
 */
import { lazySound } from './lazySound';
import { frameSoundEnded, setDataset, type SoundWire, type SoundWireDeps } from './soundWire';

export interface RegisAudioWire extends SoundWire {
	/** The level of all other sound under her (0 to 1), once a frame. */
	duck(): number;
}

export function wireRegisAudio(deps: SoundWireDeps): RegisAudioWire {
	const voice = lazySound(
		() => import('./regisAudio').then(({ createRegisAudio }) => createRegisAudio(deps.engine)),
		"The Regis's voice is unavailable:"
	);
	return {
		step({ step, ear }) {
			if (step.regis?.length) voice.current?.step(step.regis, ear);
		},
		frame(ctx) {
			const { run, paused } = ctx;
			// Heard from where the picture is: her first line's is by her (#4164).
			const ear = ctx.seenEar ?? ctx.ear;
			// The engine's bus is there from the press that starts play.
			const order = run.opening?.phase === 'land' && !run.regis;
			if ((run.regis || order) && run.clock > 0 && deps.engine.bus()) voice.want()?.warm(order);
			const audio = voice.current;
			if (!audio) return;
			if (!(run.regis || run.opening) || frameSoundEnded(ctx)) audio.stop();
			audio.frame((who) => run.scouts?.find((s) => s.id === who)?.position, ear, paused);
			const { plays, clip } = audio.heard;
			setDataset('regisVoice', `${plays}:${clip ?? ''}`);
			setDataset('regisDuck', String(audio.duck));
		},
		reset() {
			voice.current?.stop();
		},
		duck: () => voice.current?.duck ?? 1
	};
}
