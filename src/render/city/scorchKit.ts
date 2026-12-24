/**
 * Macross City's scorch marks (#414): the pool, the surfaces the jets can
 * reach (the city's collision boxes: buildings, streets, decks, cars) and the
 * view, together. main.ts fetches this the first time the run is in the city,
 * so a space run never downloads it.
 */
import type { Scene } from '@babylonjs/core/scene';
import type { Box } from '../../core/collision/proxy';
import {
	clearScorch,
	createScorchPool,
	dropGoneScorch,
	SCORCH_CAP,
	SCORCH_CAP_LOW_POWER,
	scorchJets,
	scorchSurfaces,
	type Jet,
	type ScorchPool
} from '../../core/exhaust/scorch';
import { createScorchView, SCORCH_LOOK, type ScorchView } from '../scorchView';
import { cityLookOf } from './haze';

export interface ScorchKit {
	readonly pool: ScorchPool;
	readonly view: ScorchView;
	/** Scorches what `jets` reach and draws the marks, at `now` seconds on the scorch clock. */
	frame(jets: readonly Jet[], now: number): void;
	/** A new run: every mark gone. */
	clear(): void;
	dispose(): void;
}

export function createScorchKit(
	scene: Scene,
	boxes: readonly Box[],
	{ lowPower }: { lowPower: boolean },
	/** Whether box `i` of `boxes` has left the world (#2388): a blown-up car. */
	gone?: (i: number) => boolean
): ScorchKit {
	const cap = lowPower ? SCORCH_CAP_LOW_POWER : SCORCH_CAP;
	const pool = createScorchPool(cap);
	const surfaces = scorchSurfaces(boxes, gone);
	const view = createScorchView(scene, cap, {
		...SCORCH_LOOK,
		hazeRange: cityLookOf(scene).hazeRange
	});
	return {
		pool,
		view,
		frame(jets, now) {
			dropGoneScorch(pool, surfaces);
			if (jets.length > 0) scorchJets(pool, surfaces, jets, now);
			view.frame(pool, now);
		},
		clear() {
			clearScorch(pool);
			view.frame(pool, 0);
		},
		dispose() {
			view.dispose();
		}
	};
}
