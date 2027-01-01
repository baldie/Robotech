/**
 * Guardian's foot thrusters (#398). In Guardian and Battloid the fighter's
 * four tail nozzles, two to a leg, are the feet: the clip carries each on its
 * own pivot (`Transform:Exhaust.*`), so a plume hung on that pivot follows the
 * leg wherever the rig puts it, standing pose included. Each nozzle's exit is
 * read off its mesh: the rear face of its bounds, firing along the pivot's +z
 * (aft in the fighter).
 */
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Nozzle } from '../../core/exhaust/nozzles';
import type { CraftPlume } from '../../core/exhaust/plume';
import { bootNozzle } from '../newVeritech';
import { isNewVeritech } from '../partSwap';
import type { CraftBurner, Exhaust } from './index';

/** The feet burn in the hero's own colours, shorter: the nozzles are smaller than the tail's. */
const FOOT_LENGTH = 20;

/** The nozzle of one exhaust pivot, in the pivot's frame, or null with no mesh to measure. */
export function footNozzle(node: TransformNode): Nozzle | null {
	const meshes = node.getChildMeshes(true);
	if (meshes.length === 0) return null;
	let lo = { x: Infinity, y: Infinity, z: Infinity };
	let hi = { x: -Infinity, y: -Infinity, z: -Infinity };
	for (const mesh of meshes) {
		const box = mesh.getBoundingInfo().boundingBox;
		lo = {
			x: Math.min(lo.x, box.minimum.x),
			y: Math.min(lo.y, box.minimum.y),
			z: Math.min(lo.z, box.minimum.z)
		};
		hi = {
			x: Math.max(hi.x, box.maximum.x),
			y: Math.max(hi.y, box.maximum.y),
			z: Math.max(hi.z, box.maximum.z)
		};
	}
	return {
		position: { x: (lo.x + hi.x) / 2, y: (lo.y + hi.y) / 2, z: hi.z },
		direction: { x: 0, y: 0, z: 1 },
		radius: Math.min(hi.x - lo.x, hi.y - lo.y) / 2,
		group: 'foot'
	};
}

/** One burner per exhaust pivot of the hero's rig; none if the rig has none (the slice). */
export function createFootBurners(
	exhaust: Exhaust,
	nodes: readonly TransformNode[]
): CraftBurner[] {
	const look = exhaust.look?.veritech;
	if (!look) return [];
	const plume: CraftPlume = { ...look, length: FOOT_LENGTH };
	// The New Veritech's (#4282) are in the soles of its boots, not at the end of a mesh.
	const boots = isNewVeritech(nodes);
	const burners: CraftBurner[] = [];
	for (const node of nodes) {
		if (!/^Transform:Exhaust\./.test(node.name)) continue;
		const nozzle = boots ? bootNozzle(node.name) : footNozzle(node);
		if (nozzle) burners.push(exhaust.craft(`${node.name} foot`, node, [nozzle], plume));
	}
	return burners;
}
