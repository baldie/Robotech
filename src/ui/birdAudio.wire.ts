/**
 * Page wiring for rooftop birds bursting up on Earth (#3467, #3721): loaded
 * only where the run has birds, so never in Macross City, space or `?birds=off`.
 */
import { lazySound } from './lazySound';
import type { SoundWire, SoundWireDeps } from './soundWire';

export default function wireBirdAudio(deps: SoundWireDeps): SoundWire {
	const birds = lazySound(
		() =>
			import('./birdAudio').then(({ createBirdAudio }) =>
				createBirdAudio(deps.engine, { lowPower: deps.lowPower() })
			),
		'Earth bird sounds are unavailable:',
		{ onReady: (audio) => audio.warm() }
	);
	return {
		step({ step, ear }) {
			if (step.birds?.startled.length) birds.want()?.step(step.birds, ear);
		},
		frame({ run }) {
			if (run.birds) birds.want()?.warm();
		},
		reset() {
			birds.current?.stop();
		}
	};
}
