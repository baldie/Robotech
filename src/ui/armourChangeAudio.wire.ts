/**
 * Page wiring for the Cyclone's armour change sound on Earth (#3447, #3721):
 * plays David's recording when available, else falls back to the Veritech fold.
 */
import type { ArmourChangeWay } from '../core/audio/armourChange';
import type { EngineAudio } from './engineAudio';
import { lazySound } from './lazySound';
import type { SoundWire } from './soundWire';

export interface ArmourChangeWire extends SoundWire {
	change(ms: number, way: ArmourChangeWay, changeMs: number): void;
	/** Cuts the recording short: a new run, or Earth's ending falling silent (#3411). */
	stop(): void;
}

export function wireArmourChangeAudio(engine: EngineAudio): ArmourChangeWire {
	const armourChange = lazySound(
		() =>
			import('./armourChangeAudio').then(({ createArmourChangeAudio }) =>
				createArmourChangeAudio(engine)
			),
		'The Cyclone armour change sound is unavailable:',
		{ onReady: (audio) => audio.warm() }
	);
	const stop = () => armourChange.current?.stop();
	return {
		change(ms, way, changeMs) {
			const audio = armourChange.want();
			if (audio?.play(way)) {
				engine.film.stopFold();
				return;
			}
			audio?.stop();
			engine.film.fold(ms, changeMs);
		},
		frame({ run, rules }) {
			if (run.tank && rules.drive) armourChange.want()?.warm();
		},
		stop,
		reset: stop
	};
}
