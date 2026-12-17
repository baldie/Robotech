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
 *    roof is shut too, its door no way in.
 *  - `leave`: what is no part of it: a sign, a flag, an awning, a terrace's furniture.
 *  - `apart`: baked on its own (#1858), the triangles whose middle lies in it,
 *    and laid beside the rest: a stair, whose treads the bake would otherwise
 *    merge with the slab beside them into a ledge too high to step onto.
 *  - `fill`: solid laid in as it is, beside the bake (#1858): a strip of slab the
 *    bake leaves open where it snaps a box's face in onto the model's plane
 *    across a face exposed in part only (a slab's edge beside an opening).
 */
export const PREFAB_BAKE: Readonly<
	Record<PrefabId, { sealed?: Room[]; leave?: Room[]; apart?: Room[]; fill?: Room[] }>
> = {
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
	// Its sign over the entrance, and the ticket barrier's arm across the ramp lane's mouth (drawn
	// down: left out, so a car drives in, as its hand-made boxes had it). Its stair core walked as
	// drawn (#1858): the flights, landings and the wall between the flights inside the decks'
	// stairwell opening (x -9.62..-6.88, z 10.48..14.3), baked apart, from the ground to the top of
	// the wall between the flights (6.75 m), under the roof's railing; the stairwell's walls, the decks' edges round it and the roof's railing are
	// the rest's.
	parking_garage: {
		leave: [
			{ min: [-2.3, 7.85, 15.8], max: [2.3, 10.6, 16.4] },
			{ min: [7.5, 0.8, 14], max: [7.9, 1.4, 17.6] }
		],
		apart: [{ min: [-9.58, 0.05, 10.5], max: [-6.95, 7, 14.29] }],
		// The roof deck's slab along the ramp lane's head (z 10.9..11), and deck 2's beside the lane's
		// handrail (x 6.3..6.4), each snapped back off by the box beside the opening.
		fill: [
			{ min: [-6.9, 6.351, 10.9], max: [6.4, 6.7, 10.999] },
			{ min: [6.3, 3.049, 10.45], max: [6.4, 3.2, 10.999] }
		]
	}
};
