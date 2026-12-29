/**
 * Page wiring for the Cyclone's two warnings (#3462, #3721): its tank nearly
 * empty, and badly hurt, loaded with its hum on Earth.
 */
import { lazySound } from './lazySound';
import type { SoundWire, SoundWireDeps } from './soundWire';

export default function wireCycloneWarningAudio(deps: SoundWireDeps): SoundWire {
	const warning = lazySound(
		() =>
			import('./cycloneWarningAudio').then(({ createCycloneWarningAudio }) =>
				createCycloneWarningAudio(deps.engine)
			),
		'The Cyclone warnings are unavailable:'
	);
	return {
		step({ step }) {
			warning.current?.step(step);
		},
		frame({ run, rules }) {
			if (run.tank && rules.drive) warning.want()?.warm();
		}
	};
}
