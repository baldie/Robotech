// The red light of an Invid's eye as it looks for you (#2913): a soft shaft from
// the eye to where it looks, added to what is behind it, that fades along its
// way, and the light it leaves there. Two draws while it looks, none otherwise.
//
// Render only reads: from where to where is core's (core/earth/opening gazeAt).
// Taste call (colour-lighting): the colour and strength a guess, not yet seen by David.
import { Constants } from '@babylonjs/core/Engines/constants';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import type { Vec3 } from '../../core/math';
import { WORLD_GROUP } from '../groups';
import { noShadow } from '../shadowPolicy';

/**
 * Metres from its middle to its edge where it ends; how strong each of its `layers`
 * is as it leaves the eye and where it lands: one inside another, so its edge is soft.
 */
const LOOK = {
	wide: 0.95,
	layers: 5,
	near: 0.12,
	far: 0.022,
	pool: 0.4,
	colour: [1, 0.12, 0.07]
} as const;
const SIDES = 24;

export interface GazeView {
	/** The light this frame, or null for none; it lies on the ground only where that is what it meets. */
	frame(gaze: { readonly from: Vec3; readonly to: Vec3; readonly ground: boolean } | null): void;
	dispose(): void;
}

export function createGazeView(scene: Scene): GazeView {
	const paint = new StandardMaterial('Invid gaze', scene);
	paint.diffuseColor = Color3.Black();
	paint.specularColor = Color3.Black();
	paint.emissiveColor = new Color3(...LOOK.colour);
	paint.disableLighting = true;
	paint.backFaceCulling = false;
	paint.disableDepthWrite = true;
	paint.alphaMode = Constants.ALPHA_ADD;
	const made = (name: string, positions: number[], colors: number[], indices: number[]) => {
		const mesh = new Mesh(name, scene);
		const data = new VertexData();
		Object.assign(data, { positions, colors, indices });
		data.applyToMesh(mesh);
		mesh.material = paint;
		mesh.hasVertexAlpha = true;
		mesh.renderingGroupId = WORLD_GROUP;
		mesh.isPickable = false;
		mesh.alwaysSelectAsActiveMesh = true;
		mesh.setEnabled(false);
		return mesh;
	};
	const ring = Array.from({ length: SIDES }, (_, k) => {
		const a = (k / SIDES) * 2 * Math.PI;
		return [Math.cos(a), Math.sin(a)] as const;
	});
	const layers = Array.from({ length: LOOK.layers }, (_, k) => (k + 1) / LOOK.layers);
	const round = ring.map((_, k) => [0, 1 + k, 1 + ((k + 1) % SIDES)]).flat();
	/** One along z and a metre from its middle to its edge: from the eye out. */
	const shaft = made(
		'Invid gaze: shaft',
		layers.flatMap((k) => [0, 0, 0, ...ring.flatMap(([x, y]) => [x * k, y * k, 1])]),
		layers.flatMap(() => [1, 1, 1, LOOK.near, ...ring.flatMap(() => [1, 1, 1, LOOK.far])]),
		layers.flatMap((_, n) => round.map((i) => i + n * (SIDES + 1)))
	);
	/** Flat on the ground there, gone at its edge. */
	const pool = made(
		'Invid gaze: pool',
		[0, 0, 0, ...ring.flatMap(([x, z]) => [x, 0, z])],
		[1, 1, 1, LOOK.pool, ...ring.flatMap(() => [1, 1, 1, 0])],
		round
	);
	noShadow([shaft, pool], 'vfx');
	// Stretched before it first shows (#3283): Babylon builds another shader for a mesh
	// scaled unevenly, and the load's precompile pass must see the one it will draw with.
	shaft.scaling.set(LOOK.wide, LOOK.wide, 1);
	pool.scaling.set(LOOK.wide * 1.6, 1, LOOK.wide * 1.6);
	for (const mesh of [shaft, pool]) mesh.computeWorldMatrix(true);
	shaft.rotationQuaternion = new Quaternion();
	const along = new Vector3();
	return {
		frame(gaze) {
			shaft.setEnabled(!!gaze);
			pool.setEnabled(!!gaze?.ground);
			if (!gaze) return;
			const { from, to } = gaze;
			along.set(to.x - from.x, to.y - from.y, to.z - from.z);
			const flat = Math.hypot(along.x, along.z);
			Quaternion.RotationYawPitchRollToRef(
				Math.atan2(along.x, along.z),
				-Math.atan2(along.y, flat),
				0,
				shaft.rotationQuaternion!
			);
			shaft.position.set(from.x, from.y, from.z);
			shaft.scaling.set(LOOK.wide, LOOK.wide, along.length());
			pool.position.set(to.x, 0.04, to.z);
		},
		dispose() {
			shaft.dispose();
			pool.dispose();
			paint.dispose();
		}
	};
}
