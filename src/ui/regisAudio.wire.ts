/**
 * Page wiring for the Regis's voice (#3917, Experimental): nothing of it is fetched but in a run
 * she is in (`?regis=on`, on Earth), and only once it is under way.
 */
import { lazySound } from './lazySound';
import { frameSoundEnded, setDataset, type SoundWire, type SoundWireDeps } from './soundWire';

export interface RegisAudioWire extends SoundWire {
	/** The music's level under her (0 to 1), once a frame. */
	music(): number;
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
			const { run, paused, ear } = ctx;
			// The engine's bus is there from the press that starts play.
			if (run.regis && run.clock > 0 && deps.engine.bus()) voice.want()?.warm();
			const audio = voice.current;
			if (!audio) return;
			if (!run.regis || frameSoundEnded(ctx)) audio.stop();
			audio.frame((who) => run.scouts?.find((s) => s.id === who)?.position, ear, paused);
			const { plays, clip } = audio.heard;
			setDataset('regisVoice', `${plays}:${clip ?? ''}`);
		},
		reset() {
			voice.current?.stop();
		},
		music: () => voice.current?.music ?? 1
	};
}
