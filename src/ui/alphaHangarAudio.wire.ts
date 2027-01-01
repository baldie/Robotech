/**
 * Page wiring for the Alpha Fighter's hangar (#4362, ./alphaHangarAudio): fetched in
 * the one town that has it, ahead of its cloth being pulled.
 */
import { lazySound } from './lazySound';
import { frameSoundEnded, runSoundEnded, type SoundWire, type SoundWireDeps } from './soundWire';

export default function wireAlphaHangarAudio({ engine }: SoundWireDeps): SoundWire {
	const hangar = lazySound(
		() =>
			import('./alphaHangarAudio').then(({ createAlphaHangarAudio }) =>
				createAlphaHangarAudio(engine)
			),
		'The hangar’s sounds are unavailable:',
		{ onReady: (audio) => audio.warm() }
	);
	return {
		step({ step, run, rules, ear }) {
			if (step.alphaHangar && !runSoundEnded(run, rules))
				hangar.want()?.play(step.alphaHangar, ear);
		},
		frame(ctx) {
			if (!ctx.rules.alphaHangar) return;
			const audio = hangar.want();
			if (frameSoundEnded(ctx)) return audio?.stop();
			audio?.warm();
			audio?.frame(ctx.ear);
		},
		reset() {
			hangar.current?.stop();
		}
	};
}
