/**
 * Page wiring for a cracked cell's hum (#2900) and a torn Flower of Life's
 * (#3227, #3721): the Cyclone's own hum, from where each pulse is.
 */
import { lazySound } from './lazySound';
import type { SoundWire, SoundWireDeps } from './soundWire';

export default function wireDecoyHumAudio(deps: SoundWireDeps): SoundWire {
	const decoy = lazySound(
		() =>
			import('./decoyHumAudio').then(({ createDecoyHumAudio }) => createDecoyHumAudio(deps.engine)),
		'The decoy hum is unavailable:'
	);
	return {
		frame({ run, rules, inCity, paused, ended, seenEar }) {
			const calling = [
				...(rules.decoy?.code.loosePulses(run, rules) ?? []),
				...(rules.flowers?.code.tornPulses(run, rules) ?? [])
			];
			if (calling.length) decoy.want();
			const live = inCity && ended === null && !paused;
			decoy.current?.frame(live ? calling.map((p) => p.at) : null, seenEar);
		}
	};
}
