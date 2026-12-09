// The evacuation's signs on screen (#336): painted cel smoke rising from a few
// small fires, and the things left behind, drawn in the prop shader's bands,
// ink and haze (propShader.ts). Options > Experimental > Evacuation signs.
//
// Nothing moves but the smoke's slow drift (its three groups sway on their own
// slow beats, the sheet under the ceiling most) and the fires' flicker.
//
// Every puff has an ink hull: the same blob a little bigger, turned inside out
// and drawn dark, so only its far side shows round the puff, a painted outline.
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import type { Evacuation } from '../../core/city/evacuation';
import { WORLD_GROUP } from '../groups';
import { fireGeometry, propGeometry, smokeGeometry, type Soup } from './evacuationGeometry';
import { inkGeometry } from './ink';
import { propMaterial } from './kitView';
import type { CityLook } from './looks';

export interface EvacuationView {
	readonly meshes: readonly Mesh[];
	/** Triangles drawn when all of it is in view. */
	readonly triangles: number;
	dispose(): void;
}

/** Past this a prop's shader would dissolve it: the evacuation is never faded out. */
const NEVER = 1e7;
/** Seconds each smoke group takes for one sway, and how far (m) it goes either way. */
const DRIFT = [
	{ period: 31, reach: 0.7 },
	{ period: 24, reach: 2.2 },
	{ period: 43, reach: 5 }
] as const;

function toMesh(scene: Scene, name: string, soup: Soup, crease: number): Mesh | null {
	if (!soup.indices.length) return null;
	const g = inkGeometry(
		{ positions: soup.positions, indices: soup.indices, colors: soup.colors },
		crease
	);
	const mesh = new Mesh(name, scene);
	const data = new VertexData();
	data.positions = g.positions;
	data.normals = g.normals;
	data.uvs = g.uvs;
	data.colors = g.colors;
	data.indices = g.indices;
	data.applyToMesh(mesh, false);
	mesh.setVerticesData('bary', g.bary, false, 3);
	mesh.geometry?.clearCachedData();
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	mesh.alwaysSelectAsActiveMesh = true;
	mesh.doNotSyncBoundingInfo = true;
	return mesh;
}

export function createEvacuationView(
	scene: Scene,
	evac: Evacuation,
	{ look }: { look: CityLook; lowPower: boolean }
): EvacuationView {
	const white = RawTexture.CreateRGBATexture(
		new Uint8Array([255, 255, 255, 255]),
		1,
		1,
		scene,
		false
	);
	const materials: ShaderMaterial[] = [];
	const material = (name: string, shaded: boolean) => {
		const m = propMaterial(scene, name, white, look, NEVER, 0, false, shaded);
		materials.push(m);
		return m;
	};
	// Smoke and fire take no cast shadows and no contact band: they hang in the air.
	const air = material('Evacuation air', false);
	const ground = material('Evacuation things', true);
	// The ink hulls: only the puffs' far sides are drawn.
	const inkMat = material('Evacuation ink', false);
	inkMat.backFaceCulling = true;
	ground.zOffset = -2;

	const meshes: Mesh[] = [];
	const add = (mesh: Mesh | null, m: ShaderMaterial) => {
		if (!mesh) return null;
		mesh.material = m;
		meshes.push(mesh);
		return mesh;
	};

	const smoke = smokeGeometry(evac.smokes);
	// No creases inked inside a puff or its hull: the outline is the hull's.
	const puffMeshes = smoke.puffs.map((s, i) =>
		add(toMesh(scene, `Evacuation smoke ${i}`, s, 180), air)
	);
	const hullMeshes = smoke.hulls.map((s, i) =>
		add(toMesh(scene, `Evacuation ink ${i}`, s, 180), inkMat)
	);
	const props = add(toMesh(scene, 'Evacuation things', propGeometry(evac), 40), ground);
	if (props) props.freezeWorldMatrix();

	const fires = evac.smokes.map((s, i) => {
		const mesh = add(toMesh(scene, `Evacuation fire ${i}`, fireGeometry(i), 40), air);
		mesh?.position.set(s.fire.x, s.fire.y, s.fire.z);
		return mesh;
	});

	const triangles = meshes.reduce((n, m) => n + m.getTotalIndices() / 3, 0);
	const eye = new Vector3();
	let seconds = 0;
	const observer = scene.onBeforeRenderObservable.add(() => {
		seconds += Math.min(scene.getEngine().getDeltaTime(), 250) / 1000;
		const camera = scene.activeCamera;
		if (camera) {
			eye.copyFrom(camera.globalPosition);
			for (const m of materials) m.setVector3('eye', eye);
		}
		DRIFT.forEach(({ period, reach }, k) => {
			const a = (seconds / period) * Math.PI * 2 + k * 1.7;
			const dx = Math.sin(a) * reach,
				dz = Math.cos(a * 0.8 + 1) * reach * 0.6;
			for (const m of [puffMeshes[k], hullMeshes[k]]) m?.position.set(dx, 0, dz);
		});
		fires.forEach((mesh, i) => {
			if (!mesh) return;
			const a = seconds * 9 + i * 2.3;
			const sy = 1 + 0.16 * Math.sin(a) + 0.09 * Math.sin(a * 1.9 + 1);
			mesh.scaling.set(1 - 0.35 * (sy - 1), sy, 1 - 0.35 * (sy - 1));
		});
	});

	return {
		meshes,
		triangles,
		dispose() {
			scene.onBeforeRenderObservable.remove(observer);
			for (const m of meshes) m.dispose(false, false);
			for (const m of materials) m.dispose();
			white.dispose();
		}
	};
}
