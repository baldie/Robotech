// What each pre-built building's collision bake is told beyond its model (#1525):
// read by the bake (tools/assets/prefab-collision.ts) and by the check that holds
// the result to the model (tools/assets/bakedCollision.checks.ts).
import type { PrefabId } from '../../src/core/city/kits';

/** A box in a model's own frame (the pack's metres). */
export interface Room {
	readonly min: readonly [number, number, number];
	readonly max: readonly [number, number, number];
}

/**
 * What each pre-built building's bake is told, beyond its model, in the pack's
 * metres (measured off the model):
 *  - `sealed`: rooms solid, besides the ones its kit bake cut away
 *    (PREFAB_HOLLOW): a sealed building has no inside, so a stair house on its
 *    roof is shut too, its door no way in. The parking garage's stair core is
 *    sealed as its hand-made boxes had it (its stair inside).
 *  - `leave`: what is no part of it: a sign, a flag, an awning, a terrace's furniture.
 */
export const PREFAB_BAKE: Readonly<Record<PrefabId, { sealed?: Room[]; leave?: Room[] }>> = {
	bank: {},
	// Its stair tower's room over the roof; its two flags over the steps.
	city_hall: {
		sealed: [{ min: [-10.35, 9.6, -0.34], max: [-7.95, 12.3, 5.45] }],
		leave: [
			{ min: [-13.2, 9, 11.2], max: [-8.8, 12.6, 11.8] },
			{ min: [8.8, 9, 11.2], max: [13.2, 12.6, 11.8] }
		]
	},
	// The stair house on its roof; its shops' awnings over the pavement (thin slanted sheets, as
	// its hand-made boxes had them: no part).
	shops_row: {
		sealed: [{ min: [24.7, 8, 0.22], max: [27.1, 10.6, 5.41] }],
		leave: [{ min: [-28, 2, 6.25], max: [28, 3.7, 8] }]
	},
	// The stair headhouse on its roof.
	apartments: { sealed: [{ min: [-1.2, 13.9, 1.6], max: [1.1, 16.5, 6.41] }] },
	warehouse: {},
	// Its terrace's tables, chairs and parasols round two sides (furniture, as its hand-made
	// boxes had them: no part).
	cafe_pavilion: {
		leave: [
			{ min: [7.45, -0.1, -5.5], max: [10, 3, 5.45] },
			{ min: [-7.5, -0.1, 5.45], max: [10, 3, 9.4] }
		]
	},
	// Its stair core, sealed (its stair inside); its sign over the entrance, and the ticket barrier's
	// arm across the ramp lane's mouth (drawn down: left out, so a car drives in, as its hand-made
	// boxes had it).
	parking_garage: {
		sealed: [{ min: [-9.6, 0.1, 10.48], max: [-6.9, 6.35, 15.45] }],
		leave: [
			{ min: [-2.3, 7.85, 15.8], max: [2.3, 10.6, 16.4] },
			{ min: [7.5, 0.8, 14], max: [7.9, 1.4, 17.6] }
		]
	}
};
