/**
 * Page wiring for the Cyclone's badly-hurt warning (#3462, #3721): one blow
 * from its last, loaded with its hum on Earth.
 */
import { lazySound } from './lazySound';
import type { SoundWire, SoundWireDeps } from './soundWire';

export default function wireCycloneWarningAudio(deps: SoundWireDeps): SoundWire {
	const warning = lazySound(
		() =>
			import('./cycloneWarningAudio').then(({ createCycloneWarningAudio }) =>
				createCycloneWarningAudio(deps.engine)
			),
		'The Cyclone warning is unavailable:'
	);
	return {
		step({ step }) {
			warning.current?.step(step);
		},
		frame({ run, rules }) {
			if (run.tank && rules.drive) warning.want()?.warm();
		},
		reset() {
			warning.current?.stop();
		}
	};
}
