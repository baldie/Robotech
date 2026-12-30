/**
 * Page wiring for the Cyclone armour's back jets on Earth (#3449, #3721): the
 * glide loop at a sprint, the jump kick and its burn. `?armourjets=off` is its `view`
 * kill switch.
 */
import { armourBurnGain, armourGlideGain, pickArmourJetsSound } from '../core/audio/armourJets';
import { lazySound } from './lazySound';
import { frameSoundEnded, type SoundWire, type SoundWireDeps } from './soundWire';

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
		frame(ctx) {
			const { run, rules, paused } = ctx;
			if (!run.tank || !rules.drive) {
				jets.current?.frame(0, 0);
				return;
			}
			if (!on) return;
			if (paused || frameSoundEnded(ctx)) {
				jets.current?.frame(0, 0);
				return;
			}
			jets
				.want()
				?.frame(
					armourGlideGain(run.drive, rules.drive.code.ARMOUR.legs.jog),
					armourBurnGain(run.drive)
				);
		},
		reset() {
			jets.current?.frame(0, 0);
		}
	};
}
