/**
 * The hero's cockpit (#398): while the pilot is out on foot the canopy swings
 * open and the seat is empty. Both are found by name in the baked kit
 * (tools/assets/config.ts never splits them out, so this reads what the
 * source rig's nodes became):
 *
 * - the seated pilot is the meshes `Object_360` (body and helmet),
 *   `Object_361`, `Object_363` and `Object_364` (suit trim, visor and straps);
 * - the canopy's glass is `Object_366`, which hinges at its rear edge, the
 *   nose being glTF -z. The black canopy frame behind it stays put.
 *
 * The `guardian` and `battloid` variants keep these as their own nodes; the
 * `-lite` ones fold them into the airframe, so there the cockpit stays as it
 * was and `createCockpitView` returns null.
 */
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';

/** The seated pilot's nodes, in the baked kit. */
export const PILOT_NODES = ['Object_360', 'Object_361', 'Object_363', 'Object_364'] as const;
/** The canopy glass's node. */
export const GLASS_NODE = 'Object_366';
/** How far the canopy swings open (radians): about 62 degrees. */
export const CANOPY_OPEN = 1.08;

export interface CockpitView {
	/** `open` 0 shut .. 1 open, eased by the caller; `pilotSeated` false hides the figure. */
	pose(open: number, pilotSeated: boolean): void;
}

export function createCockpitView(meshes: readonly AbstractMesh[]): CockpitView | null {
	const named = (name: string) => meshes.find((m) => m.name === name) ?? null;
	const glass = named(GLASS_NODE);
	const pilot = PILOT_NODES.map(named).filter((m): m is AbstractMesh => m !== null);
	if (!glass || pilot.length === 0) return null;
	// Hinged on the glass's rear lower edge, in the mesh's own frame.
	glass.refreshBoundingInfo({});
	const box = glass.getBoundingInfo().boundingBox;
	const hinge = new Vector3((box.minimum.x + box.maximum.x) / 2, box.minimum.y, box.maximum.z);
	const home = glass.position.clone();
	const homeTurn = glass.rotationQuaternion?.clone() ?? null;
	const turn = new Quaternion();
	const spun = new Vector3();
	let last = -1;
	let seated = true;
	return {
		pose(open, pilotSeated) {
			if (pilotSeated !== seated) {
				seated = pilotSeated;
				for (const mesh of pilot) mesh.setEnabled(pilotSeated);
			}
			if (open === last) return;
			last = open;
			if (open <= 0) {
				glass.position.copyFrom(home);
				glass.rotationQuaternion = homeTurn ? homeTurn.clone() : null;
				return;
			}
			// Turned about the wing axis (+x) so the front of the glass, glTF -z,
			// lifts and its rear edge stays on the hinge.
			Quaternion.RotationAxisToRef(Vector3.Right(), CANOPY_OPEN * open, turn);
			hinge.rotateByQuaternionToRef(turn, spun);
			glass.rotationQuaternion = turn.clone();
			glass.position.copyFromFloats(hinge.x - spun.x, hinge.y - spun.y, hinge.z - spun.z);
		}
	};
}
