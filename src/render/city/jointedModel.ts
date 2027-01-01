// A model made of rigid pieces on joints (#3246), as tools/assets/blender/printed.py
// writes them: skinned meshes on one skeleton, every corner held by one joint, so each
// mesh is one draw however many pieces it has. Joints are turned by name from how the
// model stands in its file: y = 0 the ground, front +z, its left +x. A joint named `X.R`
// is the mirror of `X.L`. There is no clip: what moves, and when, is the caller's.
//
// The Invid Scout (./scoutModel) came first and has a loader of its own.
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { celCraft } from '../craftCel';
import { tagWorld } from '../groups';
import { casting, castShadow } from '../shadowPolicy';
import { cityHaze } from './hazePlugin';

export interface JointedSpec<J extends string> {
	/** What it is called in the scene and in errors. */
	readonly name: string;
	readonly joints: readonly J[];
	/** The joint that carries all the rest. */
	readonly body: J;
	/** Meshes that are lights, by the end of their names, and their paint with the light out (0 to 1; 0 hides it). */
	readonly lights?: Readonly<Record<string, number>>;
	/** Meshes this one goes without, by the end of their names: a gun it does not carry. */
	readonly without?: readonly string[];
	/** One of a player's (#3428): its paint its own, which this makes of the file's, and whoever draws it sees to its shadow (./cycloneShadow). */
	readonly own?: (paint: PBRMaterial) => PBRMaterial;
	/** Room for any reach or fall (m), as the skin leaves the mesh's own box. */
	readonly room: {
		readonly lo: readonly [number, number, number];
		readonly hi: readonly [number, number, number];
	};
}

export interface JointedModel<J extends string> {
	readonly root: TransformNode;
	/** What it draws: a draw each. */
	readonly meshes: readonly AbstractMesh[];
	/** Turns a joint from how it stands, radians about its own axes (x, then y, then z). A right joint's `y` and `z` are its left's the other way. */
	turn(joint: J, x: number, y?: number, z?: number): void;
	/** Turns a joint to `to`, as the joint that carries it has it. */
	set(joint: J, to: Quaternion): void;
	/** Slides a joint in its seat, from where it stands (m), as the joint that carries it has it. */
	slide(joint: J, by: Vector3): void;
	/** Sizes a joint and what it carries along its own axes: 1 as it is in the file, 0 gone. */
	size(joint: J, x: number, y: number, z: number): void;
	/** How a joint is turned now, as the joint that carries it has it. */
	joint(joint: J): Quaternion;
	/** How a joint stands in the model's own frame: where (m), and how it is turned. */
	stands(joint: J): { readonly at: Vector3; readonly turned: Quaternion };
	/** The lowest corner a joint holds as it stands, in the model's own frame. */
	lowest(joint: J): Vector3;
	/** Every corner a joint holds as it stands, in the model's own frame, but for meshes named in `but`, by the end of their names. */
	corners(joint: J, but?: readonly string[]): Vector3[];
	/** Moves the body, and all of it with it, from where it stands (m). */
	shift(x: number, y: number, z: number): void;
	/** One of its lights: 0 out .. 1 lit. Each model has its own. */
	glow(light: string, k: number): void;
	dispose(): void;
}

/** One model from its file. They share its paint and geometry. */
export function createJointedModel<J extends string>(
	scene: Scene,
	from: AssetContainer,
	spec: JointedSpec<J>
): JointedModel<J> {
	const { name, joints: names, body: bodyName, lights = {}, without = [], room } = spec;
	const root = new TransformNode(name, scene);
	const made = from.instantiateModelsToScene((n) => n, false, { doNotInstantiate: true });
	for (const node of made.rootNodes) node.parent = root;
	const meshes: AbstractMesh[] = [];
	for (const mesh of root.getChildMeshes(false)) {
		if (mesh.getTotalVertices() === 0) continue;
		if (without.some((end) => mesh.name.endsWith(end))) mesh.dispose();
		else meshes.push(mesh);
	}
	for (const mesh of meshes) {
		mesh.isPickable = false;
		mesh.buildBoundingInfo(new Vector3(...room.lo), new Vector3(...room.hi));
	}
	tagWorld(meshes);

	const lamps = new Map<string, { mesh: AbstractMesh; paint: StandardMaterial; dark: number }>();
	for (const [end, dark] of Object.entries(lights)) {
		const mesh = meshes.find((m) => m.name.endsWith(end));
		if (!mesh) continue;
		// Its own light, whatever falls on it: the file's sheet, as bright as `glow` says.
		const paint = cityHaze(new StandardMaterial(`${name} ${end}`, scene));
		paint.disableLighting = true;
		paint.diffuseTexture = (mesh.material as PBRMaterial).albedoTexture;
		paint.specularColor = Color3.Black();
		mesh.material = paint;
		lamps.set(end, { mesh, paint, dark });
	}
	const shell = meshes.filter((m) => ![...lamps.values()].some((l) => l.mesh === m));
	const paints: PBRMaterial[] = [];
	for (const mesh of shell) {
		if (!mesh.material) continue;
		if (spec.own)
			paints.push((mesh.material = spec.own(mesh.material as PBRMaterial)) as PBRMaterial);
		cityHaze(mesh.material);
	}
	celCraft(shell);
	if (spec.own) casting(shell);
	else castShadow(scene, shell);
	// A light sits in its ring, so its shadow lies inside the shell's.
	casting([...lamps.values()].map((l) => l.mesh));

	const nodes = new Map(root.getChildTransformNodes(false).map((n) => [n.name, n]));
	const joints = new Map(
		names.map((joint) => {
			const node = nodes.get(joint);
			if (!node) throw new Error(`${name} has no joint ${joint}`);
			const rest = node.rotationQuaternion?.clone() ?? Quaternion.Identity();
			node.rotationQuaternion = rest.clone();
			return [joint, { node, rest, at: node.position.clone() }] as const;
		})
	);
	const stands = (joint: J): { at: Vector3; turned: Quaternion } => {
		const { node, rest, at } = joints.get(joint)!;
		const up = node.parent?.name as J;
		if (!joints.has(up)) return { at: at.clone(), turned: rest.clone() };
		const by = stands(up);
		return {
			at: at.rotateByQuaternionToRef(by.turned, new Vector3()).addInPlace(by.at),
			turned: by.turned.multiply(rest)
		};
	};
	const corners = (joint: J, but: readonly string[] = []) => {
		const all: Vector3[] = [];
		for (const mesh of meshes) {
			if (but.some((end) => mesh.name.endsWith(end))) continue;
			const bone = mesh.skeleton!.bones.findIndex((b) => b.name === joint);
			const at = mesh.getVerticesData(VertexBuffer.PositionKind)!;
			const by = mesh.getVerticesData(VertexBuffer.MatricesIndicesKind)!;
			for (let i = 0; i < at.length / 3; i++)
				if (by[i * 4] === bone) all.push(Vector3.FromArray(at, i * 3));
		}
		return all;
	};
	const lowest = (joint: J) =>
		corners(joint).reduce(
			(least, at) => (at.y < least.y ? at : least),
			new Vector3(0, Infinity, 0)
		);
	const body = joints.get(bodyName)!;
	const turned = new Quaternion();
	const glow = (light: string, k: number) => {
		const lamp = lamps.get(light);
		if (!lamp) return;
		const lit = lamp.dark + (1 - lamp.dark) * Math.min(1, Math.max(0, k));
		lamp.paint.emissiveColor.set(lit, lit, lit);
		lamp.mesh.isVisible = lit > 0;
	};
	for (const [light, { dark }] of lamps) glow(light, dark > 0 ? 1 : 0);
	return {
		root,
		meshes,
		turn(joint, x, y = 0, z = 0) {
			const { node, rest } = joints.get(joint)!;
			const side = joint.endsWith('.R') ? -1 : 1;
			Quaternion.RotationYawPitchRollToRef(y * side, x, z * side, turned);
			rest.multiplyToRef(turned, node.rotationQuaternion!);
		},
		set: (joint, to) => void joints.get(joint)!.node.rotationQuaternion!.copyFrom(to),
		slide(joint, by) {
			const { node, at } = joints.get(joint)!;
			at.addToRef(by, node.position);
		},
		size: (joint, x, y, z) => void joints.get(joint)!.node.scaling.copyFromFloats(x, y, z),
		joint: (joint) => joints.get(joint)!.node.rotationQuaternion!,
		stands,
		lowest,
		corners,
		shift: (x, y, z) =>
			void body.node.position.copyFromFloats(body.at.x + x, body.at.y + y, body.at.z + z),
		glow,
		dispose() {
			made.dispose();
			for (const { paint } of lamps.values()) paint.dispose(false, false);
			for (const paint of paints) paint.dispose(false, false);
			root.dispose();
		}
	};
}
