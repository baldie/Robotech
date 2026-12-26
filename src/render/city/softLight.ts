// The soft pink light of raw Protoculture: round a cracked cell (#2900,
// ./cellView) and at the heart of a Flower of Life (#3227, ./flowerView).
import { Constants } from '@babylonjs/core/Engines/constants';
import { Quaternion } from '@babylonjs/core/Maths/math';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import type { Vec3 } from '../../core/math';
import { WORLD_GROUP } from '../groups';

/** How strong it is at its middle. A guess. */
const STRENGTH = 0.75;

/** A soft pink light: a disc a metre across either way, strong in the middle and gone at its edge, added on. */
export function haloOf(scene: Scene, name: string): { halo: Mesh; soft: StandardMaterial } {
	const RINGS = 6;
	const SIDES = 20;
	const positions = [0, 0, 0];
	const colors = [1, 1, 1, STRENGTH];
	const indices: number[] = [];
	for (let r = 1; r <= RINGS; r++)
		for (let k = 0; k < SIDES; k++) {
			const a = (k / SIDES) * 2 * Math.PI;
			positions.push((Math.cos(a) * r) / RINGS, (Math.sin(a) * r) / RINGS, 0);
			colors.push(1, 1, 1, STRENGTH * (1 - r / RINGS) ** 2);
			const here = 1 + (r - 1) * SIDES + k;
			const next = 1 + (r - 1) * SIDES + ((k + 1) % SIDES);
			if (r === 1) indices.push(0, here, next);
			else indices.push(here - SIDES, here, next, here - SIDES, next, next - SIDES);
		}
	const halo = new Mesh(name, scene);
	const data = new VertexData();
	Object.assign(data, { positions, colors, indices });
	data.applyToMesh(halo);
	halo.hasVertexAlpha = true;
	halo.renderingGroupId = WORLD_GROUP;
	halo.isPickable = false;
	halo.alwaysSelectAsActiveMesh = true;
	halo.setEnabled(false);
	const soft = new StandardMaterial(name, scene);
	soft.diffuseColor = Color3.Black();
	soft.specularColor = Color3.Black();
	soft.emissiveColor = new Color3(1, 0.45, 0.72);
	soft.disableLighting = true;
	soft.backFaceCulling = false;
	soft.disableDepthWrite = true;
	soft.alphaMode = Constants.ALPHA_ADD;
	halo.material = soft;
	return { halo, soft };
}

/** Turns `turn` so a light at `at` faces `eye`. */
export function faceEye(at: Vec3, eye: Vec3, turn: Quaternion): void {
	Quaternion.RotationYawPitchRollToRef(
		Math.atan2(at.x - eye.x, at.z - eye.z),
		Math.atan2(eye.y - at.y, Math.hypot(eye.x - at.x, eye.z - at.z)),
		0,
		turn
	);
}
