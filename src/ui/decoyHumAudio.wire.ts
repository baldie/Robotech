/**
 * Page wiring for a cracked cell's hum (#2900) and a torn Flower of Life's
 * (#3227, #3721), from where each pulse is. A Cyclone rolling on by itself
 * (#3816) sounds its own engine: ./cycloneEngineAudio.wire.
 */
import { lazySound } from './lazySound';
import { frameSoundEnded, type SoundWire, type SoundWireDeps } from './soundWire';

export default function wireDecoyHumAudio(deps: SoundWireDeps): SoundWire {
	const decoy = lazySound(
		() =>
			import('./decoyHumAudio').then(({ createDecoyHumAudio }) => createDecoyHumAudio(deps.engine)),
		'The decoy hum is unavailable:'
	);
	return {
		frame(ctx) {
			const { run, rules, inCity, paused, seenEar } = ctx;
			const calling = [
				...(rules.decoy?.code.loosePulses(run, rules) ?? []),
				...(rules.flowers?.code.tornPulses(run, rules) ?? [])
			];
			if (calling.length) decoy.want();
			const live = inCity && !frameSoundEnded(ctx) && !paused;
			decoy.current?.frame(live ? calling.map((p) => p.at) : null, seenEar);
		}
	};
}
