/**
 * Page wiring for David's non-Scout Invid footstep sound on Earth (#4382,
 * #3721): fetched only on Earth once Soldiers, Shock Troopers or Enforcers can
 * appear, never in Macross City or space.
 */
import type { InvidStepPlay } from '../core/audio/invidSteps';
import { lazySound } from './lazySound';
import { frameSoundEnded, setDataset, type SoundWire, type SoundWireDeps } from './soundWire';

export interface InvidStepWire extends SoundWire {
	/** Plays one frame's paced non-Scout Invid footsteps (`invid_step`). */
	play(plays: readonly InvidStepPlay[]): void;
}

export function wireInvidStepAudio(deps: SoundWireDeps): InvidStepWire {
	if (!deps.onEarth) return { play() {} };
	const steps = lazySound(
		() =>
			import('./invidStepAudio').then(({ createInvidStepAudio }) =>
				createInvidStepAudio(deps.engine, { lowPower: deps.lowPower() })
			),
		'Invid footstep sound is unavailable:',
		{ onReady: (audio) => audio.warm() }
	);
	return {
		play(plays) {
			if (!plays.length) return;
			steps.want()?.play(plays);
		},
		frame(ctx) {
			const { rules, paused } = ctx;
			const kinds = rules.scouts;
			if (kinds?.soldiers || kinds?.troopers || kinds?.enforcers) steps.want()?.warm();
			const audio = steps.current;
			if (!audio) return;
			if (paused || frameSoundEnded(ctx)) audio.stop();
			const { played, sounding } = audio.heard;
			setDataset('invidStep', `${played}:${sounding}`);
		},
		reset() {
			steps.current?.stop();
		}
	};
}
