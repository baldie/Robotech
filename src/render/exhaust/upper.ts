/**
 * Guardian's upper nozzles (#2245): the two rear-facing FAST pack boosters on
 * its back, which fire backwards while the stick drives it forward in the air
 * (core/guardian upperThrust); the feet (./feet) keep showing the lift.
 *
 * Found on the model by name and position: the burner hangs on the torso's
 * own pivot (`Transform:Bone.Torsel_*`), so it rides the transform wherever
 * the clip puts the back, and the exits are where the `FastPackBoostNozzle`
 * mesh under that pivot ends aft, measured on public/assets/vermillion/
 * battloid (the lite form merges its materials but keeps the pivot): the
 * rear-most ring of each booster, in the pivot's frame, firing along its +z
 * (aft in the fighter). The model is 0.08 m off-centre, as the tail is
 * (core/craft), so the two are kept as measured. Re-measure if the model
 * changes (upper.test pins them to the mesh's bounds).
 */
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Nozzle } from '../../core/exhaust/nozzles';
import type { CraftPlume } from '../../core/exhaust/plume';
import { BACK_NOZZLES } from '../newVeritech';
import { isNewVeritech } from '../partSwap';
import type { CraftBurner, Exhaust } from './index';

/** The torso's pivot, which carries the FAST pack on the back (not its cannon's child pivot). */
export const UPPER_PIVOT = /^Transform:Bone\.Torsel_\d+$/;

/**
 * The two exits in the pivot's frame. Group `foot`: like the feet, they grow
 * out of nothing from zero thrust, with no idle glow, so hovering shows none.
 */
export const UPPER_NOZZLES: readonly Nozzle[] = [
	{
		position: { x: -1.63, y: 2.32, z: 1.27 },
		direction: { x: 0, y: 0, z: 1 },
		radius: 0.45,
		group: 'foot'
	},
	{
		position: { x: 1.76, y: 2.28, z: 1.3 },
		direction: { x: 0, y: 0, z: 1 },
		radius: 0.45,
		group: 'foot'
	}
];

/** One burner for both upper nozzles, on the torso's pivot; null without the pivot (the slice) or the burner. */
export function createUpperBurner(
	exhaust: Exhaust,
	nodes: readonly TransformNode[]
): CraftBurner | null {
	const look: CraftPlume | undefined = exhaust.look?.veritech;
	if (!look) return null;
	const pivot = nodes.find((node) => UPPER_PIVOT.test(node.name));
	if (!pivot) return null;
	const nozzles = isNewVeritech(nodes) ? BACK_NOZZLES : UPPER_NOZZLES;
	const burner = exhaust.craft(`${pivot.name} upper`, pivot, nozzles, look);
	burner.mesh.setEnabled(false);
	return burner;
}
