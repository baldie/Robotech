/**
 * Page wiring for an Invid wave setting out and one being over on Earth
 * (#3453, #3721): asked for on the first frame with Earth waves.
 */
import { lazySound } from './lazySound';
import { setDataset, type SoundWire, type SoundWireDeps } from './soundWire';

export default function wireWaveSoundAudio(deps: SoundWireDeps): SoundWire {
	const wave = lazySound(
		() =>
			import('./waveSoundAudio').then(({ createWaveSoundAudio }) =>
				createWaveSoundAudio(deps.engine)
			),
		"The waves' sounds are unavailable:"
	);
	return {
		step({ step, rules }) {
			if (!step.waves || !rules.invid) return;
			wave.current?.step(step);
			setDataset('waveSounds', String(wave.current?.played ?? 0));
		},
		frame({ rules }) {
			if (rules.invid) wave.want()?.warm();
		}
	};
}
