// The soft pink light of raw Protoculture: round a cracked cell (#2900,
// ./cellView), and at the heart of a Flower of Life (#3227, ./flowerView); and, in red,
// round an armed mine's display (#4482, ./mineView).
import { Constants } from '@babylonjs/core/Engines/constants';
import { Quaternion } from '@babylonjs/core/Maths/math';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import type { Vec3 } from '../../core/math';
import { WORLD_GROUP } from '../groups';

/** How strong it is at its middle: a guess. */
const STRENGTH = 0.75;
const RINGS = 6;
const SIDES = 20;

/**
 * A disc a metre from its middle to its edge, strong in the middle and gone at
 * the edge, not shown yet. Added to what is behind it; `over`, laid on it, for
 * one that must show against the low sun's sky, where added light is lost (#3185).
 * Pink, unless `colour` says.
 */
export function softLight(scene: Scene, name: string, over = false, colour?: Color3): Mesh {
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
	const light = new Mesh(name, scene);
	const data = new VertexData();
	Object.assign(data, { positions, colors, indices });
	data.applyToMesh(light);
	light.hasVertexAlpha = true;
	light.renderingGroupId = WORLD_GROUP;
	light.isPickable = false;
	light.alwaysSelectAsActiveMesh = true;
	light.setEnabled(false);
	const soft = new StandardMaterial(name, scene);
	soft.diffuseColor = Color3.Black();
	soft.specularColor = Color3.Black();
	soft.emissiveColor = colour ?? (over ? new Color3(1, 0.36, 0.64) : new Color3(1, 0.45, 0.72));
	soft.disableLighting = true;
	soft.backFaceCulling = false;
	soft.disableDepthWrite = true;
	soft.alphaMode = over ? Constants.ALPHA_COMBINE : Constants.ALPHA_ADD;
	light.material = soft;
	return light;
}

/** Turns `turn` so a light at `at` faces `eye`. */
export function faceEye(at: Vec3, eye: Vec3, turn: Quaternion): void {
	const flat = Math.hypot(eye.x - at.x, eye.z - at.z);
	const yaw = Math.atan2(at.x - eye.x, at.z - eye.z);
	Quaternion.RotationYawPitchRollToRef(yaw, Math.atan2(eye.y - at.y, flat), 0, turn);
}
