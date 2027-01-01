/**
 * Page wiring for the Alpha Fighter's hangar (#4362, ./alphaHangarAudio): fetched once
 * its cloth is being pulled, in the one town that has it.
 */
import { lazySound } from './lazySound';
import { runSoundEnded, type SoundWire, type SoundWireDeps } from './soundWire';

export default function wireAlphaHangarAudio({ engine }: SoundWireDeps): SoundWire {
	const hangar = lazySound(
		() =>
			import('./alphaHangarAudio').then(({ createAlphaHangarAudio }) =>
				createAlphaHangarAudio(engine)
			),
		'The hangar’s sounds are unavailable:'
	);
	return {
		step({ step, run, rules, ear }) {
			if (step.alphaHangar && !runSoundEnded(run, rules))
				hangar.want()?.play(step.alphaHangar, ear);
		},
		frame({ rules }) {
			if (rules.alphaHangar) hangar.want();
		}
	};
}
