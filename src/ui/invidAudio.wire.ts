/**
 * Page wiring for the Invid Scouts' own voice (#3433, Experimental, #3721):
 * loaded only on Earth when a voice is picked.
 */
import { pickInvidVoice } from '../core/audio/invidPick';
import type { InvidAct } from '../core/earth/invidActs';
import type { RunStep } from '../core/run';
import { lazySound } from './lazySound';
import { frameSoundEnded, setDataset, type SoundWire, type SoundWireDeps } from './soundWire';

export interface InvidAudioWire extends SoundWire {
	stepVoiced(step: RunStep): readonly InvidAct[] | null;
}

export function wireInvidAudio(deps: SoundWireDeps): InvidAudioWire {
	const voice = deps.onEarth ? pickInvidVoice(deps.search) : null;
	const invid = lazySound(
		() =>
			import('./invidAudio').then(({ createInvidAudio }) =>
				createInvidAudio(deps.engine, voice!, { lowPower: deps.lowPower() })
			),
		'The Invid voice is unavailable:'
	);
	if (voice) invid.want();
	return {
		stepVoiced(step) {
			const audio = invid.current;
			const voiced = audio?.ready ? (step.invidActs ?? []) : null;
			if (voiced) audio?.step(voiced);
			return voiced;
		},
		frame(ctx) {
			const { run, inCity, paused, ear } = ctx;
			const audio = invid.current;
			if (!audio) return;
			audio.frame(
				run.clock,
				inCity && !frameSoundEnded(ctx) && !paused ? (run.scouts ?? []) : null,
				ear
			);
			const { plays, loops } = audio.heard;
			const said = `${Object.entries(plays)
				.map(([k, n]) => `${k}:${n}`)
				.join(' ')} loops:${loops}`;
			setDataset('invidVoice', said);
		}
	};
}
