/**
 * Page wiring for a cracked cell's hum (#2900) and a torn Flower of Life's
 * (#3227, #3721), and of a Cyclone rolling on by itself (#3816): its own hum,
 * from where each pulse is.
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
				...(rules.flowers?.code.tornPulses(run, rules) ?? []),
				// A Cyclone rolling on with nobody on it (#3816).
				...(run.cars ?? []).filter((c) => rules.drive?.code.runsLoose(c)).map((at) => ({ at }))
			];
			if (calling.length) decoy.want();
			const live = inCity && !frameSoundEnded(ctx) && !paused;
			decoy.current?.frame(live ? calling.map((p) => p.at) : null, seenEar);
		}
	};
}
