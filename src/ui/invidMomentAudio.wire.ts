/**
 * Page wiring for David's first six Invid sounds (#3956, #3721): fetched on
 * Earth once its bigger Invid can come, never in Macross City or space. Until a
 * clip has loaded, main.ts plays that moment's stand-in (`plays` says which).
 */
import type { InvidMoment } from '../core/audio/invidMoments';
import type { RunStep } from '../core/run';
import { lazySound } from './lazySound';
import { frameSoundEnded, setDataset, type SoundWire, type SoundWireDeps } from './soundWire';

export interface InvidMomentWire extends SoundWire {
	/** Whether David's sound for `moment` plays, so its stand-in must not. */
	plays(moment: InvidMoment): boolean;
}

export function wireInvidMomentAudio(deps: SoundWireDeps): InvidMomentWire {
	if (!deps.onEarth) return { plays: () => false };
	const moments = lazySound(
		() =>
			import('./invidMomentAudio').then(({ createInvidMomentAudio }) =>
				createInvidMomentAudio(deps.engine, { lowPower: deps.lowPower() })
			),
		"David's Invid sounds are unavailable:",
		{ onReady: (audio) => audio.warm() }
	);
	return {
		plays: (moment) => moments.current?.ready(moment) ?? false,
		step({ step, run, ear }) {
			const heard: RunStep['scouts'] = step.scouts;
			if (heard?.warns || heard?.breaks || heard?.bigDown)
				moments.current?.step(heard, run.scouts ?? [], ear);
		},
		frame(ctx) {
			const { run, rules, paused, ear } = ctx;
			const kinds = rules.scouts;
			if (kinds?.troopers || kinds?.enforcers || kinds?.royals) moments.want()?.warm();
			const audio = moments.current;
			if (!audio) return;
			// Nothing moves on. Not `frozen`: a kill's hit-stop holds the picture, never the game.
			// Nor MIA: the engine's hush covers it alone (#637), and a teammate watched is heard (#3032).
			if (paused || frameSoundEnded(ctx)) audio.stop();
			else audio.frame(run.scouts ?? [], ear);
			const said = Object.entries(audio.sounding);
			setDataset('invidMoments', said.map(([k, n]) => `${k}:${n}`).join(' '));
		},
		reset() {
			moments.current?.stop();
		}
	};
}
