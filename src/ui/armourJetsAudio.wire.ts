/**
 * Page wiring for the Cyclone armour's back jets on Earth (#3449, #3721): the
 * glide loop at a sprint and the jump kick. `?armourjets=off` is its `view`
 * kill switch.
 */
import { armourGlideGain, pickArmourJetsSound } from '../core/audio/armourJets';
import { lazySound } from './lazySound';
import type { SoundWire, SoundWireDeps } from './soundWire';

export interface ArmourJetsWire extends SoundWire {
	/** Plays the jump kick for step `pick`; false when switched off, so the caller plays the old hop. */
	jump(pick: number): boolean;
}

export function wireArmourJetsAudio(deps: SoundWireDeps): ArmourJetsWire {
	const on = pickArmourJetsSound(deps.search);
	const jets = lazySound(
		() =>
			import('./armourJetsAudio').then(({ createArmourJetsAudio }) =>
				createArmourJetsAudio(deps.engine)
			),
		'The armour jets sound is unavailable:',
		{ onReady: (audio) => audio.warm() }
	);
	return {
		jump(pick) {
			if (!on) return false;
			jets.want()?.jump(pick);
			return true;
		},
		frame({ run, rules, paused, ended }) {
			if (!run.tank || !rules.drive) {
				jets.current?.frame(0);
				return;
			}
			if (!on) return;
			jets
				.want()
				?.frame(
					paused || ended !== null
						? 0
						: armourGlideGain(run.drive, rules.drive.code.ARMOUR.legs.jog)
				);
		}
	};
}
