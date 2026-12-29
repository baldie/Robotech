/**
 * Page wiring for the Earth town's wooden doors (#3366, #3456, #3721).
 */
import { lazySound } from './lazySound';
import type { SoundWire, SoundWireDeps } from './soundWire';

export default function wireSwingDoorAudio(deps: SoundWireDeps): SoundWire {
	const swingDoor = lazySound(
		() =>
			import('./swingDoorAudio').then(({ createSwingDoorAudio }) =>
				createSwingDoorAudio(deps.engine)
			),
		'Swing door sounds could not load',
		{ warn: (message, error) => console.error(message, error) }
	);
	return {
		step({ step, ear }) {
			if (step.swings) swingDoor.current?.play(step.swings, ear);
		},
		frame({ run, rules }) {
			if (rules.swingDoors) swingDoor.want();
			if (run.foot) swingDoor.current?.warm();
		}
	};
}
