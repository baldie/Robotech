/**
 * Page wiring for Protoculture canisters and droplets on Earth (#3457, #3721):
 * David's pickup, droplet, pour, throw and crack recordings, and the whoosh of
 * a canister lifting off.
 */
import { isPouring, tankFullChimeDue } from '../core/audio/earthPour';
import type { Ear } from '../core/audio/intruder';
import type { RunStep } from '../core/run';
import { lazySound } from './lazySound';
import type { SoundWire, SoundWireDeps } from './soundWire';

/** What one step's `cells` events still need from the synthesised sounds. */
export interface EarthCellsLeft {
	/** The Protoculture chime: every pour until the loop decodes, then only a full tank. */
	readonly chime: boolean;
	/** The gather tone for a canister, and for droplets, David's clips did not cover. */
	readonly cans: boolean;
	readonly beads: boolean;
}

export interface EarthCellWire extends SoundWire {
	stepCells(step: RunStep, pick: number, ear: Ear | null): EarthCellsLeft;
}

export function wireEarthCellAudio(deps: SoundWireDeps): EarthCellWire {
	const cells = lazySound(
		() =>
			import('./earthCellAudio').then(({ createEarthCellAudio }) =>
				createEarthCellAudio(deps.engine)
			),
		'Earth Protoculture sounds are unavailable:',
		{ onReady: (audio) => audio.warm() }
	);
	return {
		stepCells(step, pick, ear) {
			const audio = step.cells ? cells.want() : cells.current;
			const played = audio?.step(step.cells, pick, ear);
			const gathered = step.cells?.gathered;
			return {
				chime: tankFullChimeDue(step, !!audio?.pourReady),
				cans: !!gathered && gathered.cans > 0 && !played?.pickup,
				beads: !!gathered && gathered.beads > 0 && !played?.droplet
			};
		},
		frame({ run, rules, paused, ended }) {
			if (!run.tank || !rules.drive) {
				cells.current?.frame(null);
				return;
			}
			const audio = cells.want();
			audio?.warm();
			const pouring = isPouring(run, rules, !paused && ended === null);
			audio?.frame(pouring ? run.tank.level / run.tank.max : null);
		},
		reset() {
			cells.current?.stop();
		}
	};
}
