/**
 * Page wiring for being killed on foot on Earth (#3461, #3721): David's takes,
 * loaded on Earth only. main.ts asks `killed` at the killing blow, because the
 * take stands in for the Zentraedi explosion or plays under a blast.
 */
import type { RunStep } from '../core/run';
import { lazySound } from './lazySound';
import type { SoundWire, SoundWireDeps } from './soundWire';

export interface PilotDownWire extends SoundWire {
	/** Plays the next take if this step killed the player on foot; false when none started, so the caller plays the explosion. */
	killed(step: Pick<RunStep, 'pilotDown'>): boolean;
}

export function wirePilotDownAudio(deps: SoundWireDeps): PilotDownWire {
	const down = lazySound(
		() =>
			import('./pilotDownAudio').then(({ createPilotDownAudio }) =>
				createPilotDownAudio(deps.engine)
			),
		'The Earth pilot down sound is unavailable:',
		{ onReady: (audio) => audio.warm() }
	);
	return {
		killed({ pilotDown }) {
			return pilotDown ? (down.current?.play(pilotDown.blast) ?? false) : false;
		},
		frame() {
			// Every frame, so the takes decode as soon as the bus exists.
			if (deps.onEarth) down.want()?.warm();
		},
		reset() {
			down.current?.stop();
		}
	};
}
