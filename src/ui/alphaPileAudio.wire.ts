/** Page wiring for the Alpha Fighter's pile and its better parts (#4368, ./alphaPileAudio): in the one town that has them. */
import { lazySound } from './lazySound';
import { runSoundEnded, type SoundWire, type SoundWireDeps } from './soundWire';

export default function wireAlphaPileAudio({ engine }: SoundWireDeps): SoundWire {
	const pile = lazySound(
		() =>
			import('./alphaPileAudio').then(({ createAlphaPileAudio }) => createAlphaPileAudio(engine)),
		'The hangar’s pile is silent:'
	);
	return {
		step({ step, run, rules, ear }) {
			if (!rules.alphaHangar || runSoundEnded(run, rules)) return;
			if (step.alphaHangar) pile.want()?.play(step.alphaHangar, ear);
			const shots = step.gun?.shots.length ?? 0;
			const level = run.alphaHangar?.levels?.guns ?? 0;
			if (shots && level && rules.alphaHangar.flight.inAlpha(run)) pile.want()?.fire(shots, level);
		},
		frame({ rules }) {
			if (rules.alphaHangar) pile.want();
		}
	};
}
