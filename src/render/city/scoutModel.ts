// The Invid Scout (#3119): jaimezegpi's (CREDITS.md), put together, painted and
// slimmed by tools/assets/blender/invid_scout.py. Its shell is one skinned mesh
// and its eye another, on one skeleton: two draws, and one more a shadow pass.
//
// Every piece that moves is a joint, turned here by name from how it stands in
// the file: y = 0 the ground, front +z, its left +x. There is no clip: what it
// does with them, and when, is the caller's (#2909).
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import '../gltf';
import { celCraft } from '../craftCel';
import { INVID_SCOUT_MODEL, modelRoot } from '../gameAssets';
import { tagWorld } from '../groups';
import { casting, castShadow } from '../shadowPolicy';
import { cityHaze } from './hazePlugin';
import { harmable, wearHarm, type Harm } from './scoutHarm';

const PAIRED = ['Arm', 'Claw', 'Thumb', 'Thigh', 'Knee', 'Shin', 'Foot'] as const;
/**
 * What turns, each about where it is jointed. `Body` carries all the rest. A
 * `Knee` is the short link between thigh and shin, a hinge at both its ends:
 * those, the `Shin` and the `Foot` turn about their own x and no other way;
 * the rest are balls.
 */
export type ScoutJoint = 'Body' | 'Eye' | `${(typeof PAIRED)[number]}.${'L' | 'R'}`;
export const SCOUT_JOINTS: readonly ScoutJoint[] = [
	'Body',
	'Eye',
	...(['L', 'R'] as const).flatMap((s) => PAIRED.map((n) => `${n}.${s}` as const))
];

export const SCOUT_URL = `${modelRoot(INVID_SCOUT_MODEL)}scout.glb`;

/** Room for any reach or fall (m): the skin leaves the mesh's own box. */
const REACH = { lo: [-3, -1, -3], hi: [3, 4, 3.5] } as const;
/** The eye's paint with its light out, against 1 with it lit. */
const EYE_DARK = 0.16;

/** The file; `url` is a test's. */
export const loadScout = (scene: Scene, url = SCOUT_URL): Promise<AssetContainer> =>
	LoadAssetContainerAsync(url, scene, { pluginExtension: '.glb' });

export interface ScoutModel {
	readonly root: TransformNode;
	readonly meshes: readonly AbstractMesh[];
	/** The eye alone. */
	readonly eye: AbstractMesh;
	/**
	 * Turns a joint from how it stands, radians about its own axes (x, then y,
	 * then z). A right joint's `y` and `z` are its left's the other way.
	 */
	turn(joint: ScoutJoint, x: number, y?: number, z?: number): void;
	/** Where a joint sits on the one that carries it (m), and how it is turned there, standing. */
	rest(joint: ScoutJoint): { readonly at: Vector3; readonly turned: Quaternion };
	/** The tip of its left foot, as its `Foot.L` carries it (m): what it stands on. */
	readonly toe: Vector3;
	/**
	 * Moves the body, and all of it with it, from where it stands (m), then presses all of it
	 * down towards the ground to `tall` of its height: 1 unless told.
	 */
	shift(x: number, y: number, z: number, tall?: number): void;
	/** The eye's light: 0 out .. 1 lit. Each Scout has its own. */
	glow(k: number): void;
	/** The damage its shell wears (#4097). Each Scout has its own. */
	wear(harm: Harm): void;
	dispose(): void;
}

/** The lowest corner `joint` holds, in its own frame. */
function lowest(meshes: readonly AbstractMesh[], joint: TransformNode): Vector3 {
	const least = new Vector3(0, Infinity, 0);
	for (const mesh of meshes) {
		const bones = mesh.skeleton!.bones;
		const bone = bones.findIndex((b) => b.name === joint.name);
		const at = mesh.getVerticesData(VertexBuffer.PositionKind)!;
		const by = mesh.getVerticesData(VertexBuffer.MatricesIndicesKind)!;
		const own = bones[bone]!.getAbsoluteInverseBindMatrix();
		let low = -1;
		for (let i = 0; i < at.length / 3; i++)
			if (by[i * 4] === bone && (low < 0 || at[i * 3 + 1]! < at[low * 3 + 1]!)) low = i;
		if (low < 0 || at[low * 3 + 1]! >= least.y) continue;
		least.copyFrom(Vector3.TransformCoordinates(Vector3.FromArray(at, low * 3), own));
	}
	return least;
}

/** One Scout from the file. They share the shell's paint and geometry. */
export function createScoutModel(scene: Scene, from: AssetContainer): ScoutModel {
	const root = new TransformNode('Invid Scout', scene);
	const made = from.instantiateModelsToScene((name) => name, false, { doNotInstantiate: true });
	for (const node of made.rootNodes) node.parent = root;
	const meshes = root.getChildMeshes(false).filter((m) => m.getTotalVertices() > 0);
	const eye = meshes.find((m) => m.name.endsWith('eye'));
	if (!eye) throw new Error('The Invid Scout has no eye');
	for (const mesh of meshes) {
		mesh.isPickable = false;
		mesh.buildBoundingInfo(new Vector3(...REACH.lo), new Vector3(...REACH.hi));
	}
	tagWorld(meshes);
	const shell = meshes.filter((m) => m !== eye);
	for (const mesh of shell) if (mesh.material) harmable(cityHaze(mesh.material));
	celCraft(shell);
	castShadow(scene, shell);
	// Sunk in its ring, the eye's shadow lies inside the shell's.
	casting([eye]);
	// Its own light, whatever falls on it: the file's sheet, as bright as `glow` says.
	const lens = cityHaze(new StandardMaterial('Invid Scout eye', scene));
	lens.disableLighting = true;
	lens.diffuseTexture = (eye.material as PBRMaterial).albedoTexture;
	lens.specularColor = Color3.Black();
	eye.material = lens;

	const nodes = new Map(root.getChildTransformNodes(false).map((n) => [n.name, n]));
	const joints = new Map(
		SCOUT_JOINTS.map((name) => {
			const node = nodes.get(name);
			if (!node) throw new Error(`The Invid Scout has no joint ${name}`);
			const rest = node.rotationQuaternion?.clone() ?? Quaternion.Identity();
			node.rotationQuaternion = rest.clone();
			return [name, { node, rest }] as const;
		})
	);
	const body = joints.get('Body')!.node;
	const stands = body.position.clone();
	const places = new Map([...joints].map(([name, { node }]) => [name, node.position.clone()]));
	const toe = lowest(shell, joints.get('Foot.L')!.node);
	const turned = new Quaternion();
	const glow = (k: number) => {
		const lit = EYE_DARK + (1 - EYE_DARK) * Math.min(1, Math.max(0, k));
		lens.emissiveColor.set(lit, lit, lit);
	};
	glow(1);
	return {
		root,
		meshes,
		eye,
		turn(name, x, y = 0, z = 0) {
			const { node, rest } = joints.get(name)!;
			const side = name.endsWith('.R') ? -1 : 1;
			Quaternion.RotationYawPitchRollToRef(y * side, x, z * side, turned);
			rest.multiplyToRef(turned, node.rotationQuaternion!);
		},
		rest: (name) => ({ at: places.get(name)!, turned: joints.get(name)!.rest }),
		toe,
		shift(x, y, z, tall = 1) {
			body.position.copyFromFloats(stands.x + x, (stands.y + y) * tall, stands.z + z);
			// Its own y is straight up as it stands. A joint's scale, not the root's: that would compile its paint again.
			body.scaling.y = tall;
		},
		glow,
		wear: (harm) => shell.forEach((mesh) => wearHarm(mesh, harm)),
		dispose() {
			made.dispose();
			lens.dispose(false, false);
			root.dispose();
		}
	};
}
