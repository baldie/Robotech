/**
 * Page wiring for the Invid Scouts' own voice (#3433, Experimental, #3721):
 * loaded only on Earth when a voice is picked. What they show of something they
 * noticed (#4064) goes through it too: core/audio/invidReactions says which.
 */
import { pickInvidVoice } from '../core/audio/invidPick';
import type { ReactionHearing } from '../core/audio/invidReactions';
import type { InvidAct } from '../core/earth/invidActs';
import type { RunStep } from '../core/run';
import { lazySound } from './lazySound';
import { frameSoundEnded, setDataset, type SoundWire, type SoundWireDeps } from './soundWire';

export interface InvidAudioWire extends SoundWire {
	stepVoiced(step: RunStep): readonly InvidAct[] | null;
}

export function wireInvidAudio(deps: SoundWireDeps): InvidAudioWire {
	const voice = deps.onEarth ? pickInvidVoice(deps.search) : null;
	let reacting: typeof import('../core/audio/invidReactions') | null = null;
	let reactions: ReactionHearing | null = null;
	const invid = lazySound(async () => {
		// Both behind the pick: the hearing brings the voices with it.
		const [{ createInvidAudio }, hearing] = await Promise.all([
			import('./invidAudio'),
			import('../core/audio/invidReactions')
		]);
		reacting = hearing;
		return createInvidAudio(deps.engine, voice!, { lowPower: deps.lowPower() });
	}, 'The Invid voice is unavailable:');
	if (voice) invid.want();
	return {
		stepVoiced(step) {
			const audio = invid.current;
			const voiced = audio?.ready ? (step.invidActs ?? []) : null;
			if (voiced) audio?.step(voiced);
			return voiced;
		},
		step({ step, run, ear }) {
			const audio = invid.current;
			if (!audio?.ready || !reacting) return;
			const { invidCues: cues, invidActs: acts, scouts, invidWeapons } = step;
			const told = { cues, acts, warned: !!(scouts?.spotted || invidWeapons) };
			const heard = reacting.hearReactions(
				reactions ?? reacting.REACTIONS_UNHEARD,
				run.clock,
				told,
				ear,
				voice
			);
			reactions = heard.state;
			if (heard.play) audio.step([heard.play]);
		},
		reset() {
			reactions = null;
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
