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
import { createGearView } from '../gear';
import { createTransformView } from '../transform';
import type { ArmPose } from './remoteArms';
import type { CraftCopy } from './remoteCraft';

/** The legs at rest: a remote seat's walk does not cross the wire yet (#1644). */
const STILL = { right: 0, left: 0, bob: 0 } as const;
const PREFIX = 'mp-';

/** Where `gun`'s barrels end and point (#3007), as render/scene `muzzle` has the player's own, posed this frame. */
function podOf(gun: TransformNode, root: TransformNode): Pod {
	const chain: TransformNode[] = [];
	for (let n: TransformNode | null = gun; n; n = n.parent as TransformNode | null) chain.push(n);
	for (const n of chain.reverse()) n.computeWorldMatrix(true);
	const { x, y, z } = Vector3.TransformNormal(Vector3.Forward(), root.getWorldMatrix()).normalize();
	const at = gun.getAbsolutePosition();
	return {
		barrel: { x, y, z },
		muzzle: { x: at.x + x * MUZZLE_REACH, y: at.y + y * MUZZLE_REACH, z: at.z + z * MUZZLE_REACH }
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
	// The local Veritech's own transform (#1644): the seat's form, partway too. With no
	// clip it stays a Fighter, and the remote seats hide it in any other form.
	const forms = createTransformView(entries.animationGroups);
	const gear = createGearView(nodes);
	const gun = nodes.find((node) => /GUN_Bone/.test(node.name));
	return {
		root,
		meshes: root.getChildMeshes(),
		...(forms && {
			form: (progress: number, stand: number, park: number, arms?: ArmPose, airStrafe?: number) =>
				forms.pose(progress, STILL, stand, park, 0, arms?.reach, arms?.rest, airStrafe)
		}),
		...(gear && { gear: gear.pose }),
		...(gun && { pod: () => podOf(gun, root) }),
		dispose() {
			entries.dispose();
			root.dispose();
		}
	};
}
