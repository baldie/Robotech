/**
 * One other player's Veritech from the loaded model (#1556): its nodes under a
 * pivot posed in the flight frame, its transform (#1644) and its landing gear
 * (#2501) wired as the player's own craft's are (render/scene.ts `fit`).
 */
import type { InstantiatedEntries } from '@babylonjs/core/assetContainer';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { GEAR_PARTS } from '../../core/gear/gear';
import { MUZZLE_REACH, type Pod } from '../../core/gun/casings';
import type { Quat } from '../../core/math';
import { barrelOf } from '../craftPose';
import { createCockpitView, GLASS_NODE, PILOT_NODES } from '../cockpit';
import { createGearView } from '../gear';
import { createTransformView } from '../transform';
import { leanOver, type CarriedGait } from '../weight';
import type { ArmPose } from './remoteArms';
import type { CraftCopy } from './remoteCraft';

/** The legs at rest when no walking gait is passed. */
const STILL: CarriedGait = { right: 0, left: 0, bob: 0 };
const COCKPIT_PARTS: readonly string[] = [GLASS_NODE, ...PILOT_NODES];
const PREFIX = 'mp-';

/** Where `gun`'s barrels end and point (#3007), as render/scene `muzzle` has the player's own, posed this frame. */
function podOf(gun: TransformNode): Pod {
	const chain: TransformNode[] = [];
	for (let n: TransformNode | null = gun; n; n = n.parent as TransformNode | null) chain.push(n);
	for (const n of chain.reverse()) n.computeWorldMatrix(true);
	const { x, y, z } = barrelOf(gun, new Vector3());
	const at = gun.getAbsolutePosition();
	const size = gun.scaling.x;
	const reach = MUZZLE_REACH * size;
	return {
		barrel: { x, y, z },
		muzzle: { x: at.x + x * reach, y: at.y + y * reach, z: at.z + z * reach },
		size
	};
}

/** A fresh copy of `container`'s Veritech, turned by the craft's `alignment`. */
export function veritechCopy(scene: Scene, container: AssetContainer, a: Quat): CraftCopy {
	const entries: InstantiatedEntries = container.instantiateModelsToScene(
		(n) => PREFIX + n,
		false,
		{ doNotInstantiate: true }
	);
	// Held at the clip's first frame, the Fighter, until the transform view scrubs it.
	for (const g of entries.animationGroups) {
		g.start(false, 0, g.from, g.from);
		g.goToFrame(g.from);
	}
	const unprefixed = (n: string) => (n.startsWith(PREFIX) ? n.slice(PREFIX.length) : n);
	// The copy's clips keep their own names (the transform view finds its clip by name),
	// though the name function above prefixed them with the nodes.
	for (const g of entries.animationGroups) g.name = unprefixed(g.name);
	const root = new TransformNode('mp-craft', scene);
	const align = new TransformNode('mp-align', scene);
	align.parent = root;
	align.rotationQuaternion = new Quaternion(a.x, a.y, a.z, a.w);
	for (const node of entries.rootNodes) node.parent = align;
	// The gear's pivots too (#2501): the gear view and the legs (craftPose `legOf`) know them by name.
	const nodes = root.getChildTransformNodes();
	const parts: readonly string[] = GEAR_PARTS;
	for (const node of nodes)
		if (parts.includes(unprefixed(node.name))) node.name = unprefixed(node.name);
	const meshes = root.getChildMeshes();
	for (const mesh of meshes)
		if (COCKPIT_PARTS.includes(unprefixed(mesh.name))) mesh.name = unprefixed(mesh.name);
	// The local Veritech's own transform (#1644): the seat's form, partway too. With no
	// clip it stays a Fighter, and the remote seats hide it in any other form.
	const forms = createTransformView(entries.animationGroups);
	const gear = createGearView(nodes);
	const cockpit = createCockpitView(meshes);
	const gun = nodes.find((node) => /GUN_Bone/.test(node.name));
	return {
		root,
		meshes,
		...(forms && {
			form: (
				progress: number,
				stand: number,
				park: number,
				arms?: ArmPose,
				gait: CarriedGait = STILL,
				crouch = 0,
				airStrafe?: number
			) => {
				// Leaning as it moves (#4078) and in after the hand (#701) before the pose, bobbing onto footfalls after (#3646),
				// matching render/scene.ts.
				leanOver(align, a, gait.lean);
				align.position.z += arms?.reach?.lean ?? 0;
				forms.pose(
					progress,
					gait,
					stand,
					park,
					crouch,
					arms?.reach,
					arms?.rest,
					airStrafe,
					arms?.aim
				);
				align.position.y += gait.bob - forms.sink();
			},
			sweep: (angle: number) => forms.sweep(angle)
		}),
		...(gear && { gear: gear.pose }),
		...(cockpit && { cockpit: (open: number, seated: boolean) => cockpit.pose(open, seated) }),
		...(gun && { pod: () => podOf(gun) }),
		dispose() {
			entries.dispose();
			root.dispose();
		}
	};
}
