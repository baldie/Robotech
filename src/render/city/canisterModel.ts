// The Earth town's protoculture canister (#3244): BrunoJavierLorenzaLE3's
// "Protoculture battery" (CREDITS.md, CC BY 4.0), one drum cut out of the four-pack,
// rebuilt round, slimmed and painted by tools/assets/canister.ts.
//
// In its file: metres, y = 0 its foot, y = 0.155 its top (CELL_SIZE.tall), two
// primitives sharing one 256 px atlas: `Canister` (the closed drum, dark upper groove
// included) and `CanisterBand` (the glowing ring nested in that groove). Loaded once
// a scene on Earth only, shared by cellView and the Cyclone's tank fill.
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import '../gltf';
import { celCraft } from '../craftCel';
import { CANISTER_MODEL, modelRoot } from '../gameAssets';
import { cityHaze } from './hazePlugin';

export const CANISTER_URL = `${modelRoot(CANISTER_MODEL)}canister.glb`;

export interface CanisterPart {
	readonly positions: Float32Array;
	readonly normals: Float32Array;
	readonly uvs: Float32Array;
	readonly indices: Uint32Array;
}

export interface CanisterFile {
	readonly body: CanisterPart;
	readonly band: CanisterPart;
	readonly map: BaseTexture;
	/** Middle of the glowing band along y (m), so calling bands can puff about it. */
	readonly bandMidY: number;
}

const loads = new WeakMap<Scene, Promise<CanisterFile>>();

/** Extracts a loaded mesh's geometry baked into the scene's handedness and scale. */
export function extractPart(mesh: AbstractMesh): CanisterPart | null {
	const rawPos = mesh.getVerticesData('position');
	const rawNrm = mesh.getVerticesData('normal');
	const rawUv = mesh.getVerticesData('uv');
	const rawIdx = mesh.getIndices();
	if (!rawPos || !rawNrm || !rawUv || !rawIdx) return null;
	const world = mesh.computeWorldMatrix(true);
	const positions = new Float32Array(rawPos.length);
	const normals = new Float32Array(rawNrm.length);
	const tmp = new Vector3();
	const out = new Vector3();
	for (let i = 0; i < rawPos.length; i += 3) {
		tmp.set(rawPos[i]!, rawPos[i + 1]!, rawPos[i + 2]!);
		Vector3.TransformCoordinatesToRef(tmp, world, out);
		positions[i] = out.x;
		positions[i + 1] = out.y;
		positions[i + 2] = out.z;
		tmp.set(rawNrm[i]!, rawNrm[i + 1]!, rawNrm[i + 2]!);
		Vector3.TransformNormalToRef(tmp, world, out);
		out.normalize();
		normals[i] = out.x;
		normals[i + 1] = out.y;
		normals[i + 2] = out.z;
	}
	return {
		positions,
		normals,
		uvs: new Float32Array(rawUv),
		indices: new Uint32Array(rawIdx)
	};
}

/** Applies a `CanisterPart` onto a Babylon mesh, optionally puffed radially & vertically about `yMid`. */
export function applyCanisterPart(
	mesh: Mesh,
	part: CanisterPart,
	puff?: { readonly radial: number; readonly vertical: number; readonly yMid: number }
): void {
	let positions = part.positions;
	if (puff) {
		positions = new Float32Array(part.positions.length);
		for (let i = 0; i < part.positions.length; i += 3) {
			positions[i] = part.positions[i]! * puff.radial;
			positions[i + 1] = puff.yMid + (part.positions[i + 1]! - puff.yMid) * puff.vertical;
			positions[i + 2] = part.positions[i + 2]! * puff.radial;
		}
	}
	// Drop any vertex colour buffer left over from a stand-in mesh (e.g. Cyclone tank cell).
	if (mesh.isVerticesDataPresent('color')) mesh.removeVerticesData('color');
	const data = new VertexData();
	data.positions = positions;
	data.normals = part.normals;
	data.uvs = part.uvs;
	data.indices = part.indices;
	data.applyToMesh(mesh, false);
}

/** Cel-shaded painted PBR material for the canister body and the mine (./mineModel), hazed with the city. */
export function canisterBodyMaterial(scene: Scene, map: BaseTexture, name: string): PBRMaterial {
	const mat = cityHaze(new PBRMaterial(name, scene));
	mat.albedoTexture = map;
	mat.metallic = 0;
	mat.roughness = 0.6;
	return mat;
}

/** Faint sealed rose-pink glow material for the canister's upper band. */
export function canisterBandMaterial(
	scene: Scene,
	map: BaseTexture,
	name: string
): StandardMaterial {
	const mat = cityHaze(new StandardMaterial(name, scene));
	mat.diffuseTexture = map;
	mat.emissiveTexture = map;
	mat.diffuseColor = new Color3(0.45, 0.3, 0.38);
	mat.emissiveColor = new Color3(0.62, 0.34, 0.48);
	mat.specularColor = Color3.Black();
	return mat;
}

/** Applies cel shading to a mesh using `canisterBodyMaterial`. */
export function celCanister(mesh: Mesh): void {
	celCraft([mesh]);
}

/** The canister's file, fetched once a scene, which keeps its texture; `url` is a test's. */
export function loadCanister(scene: Scene, url = CANISTER_URL): Promise<CanisterFile> {
	const already = loads.get(scene);
	if (already) return already;
	// Plain texels, not sRGB buffers: the band's StandardMaterial works in display values, and
	// the drum's PBR converts the paint itself.
	const load = LoadAssetContainerAsync(url, scene, {
		pluginExtension: '.glb',
		pluginOptions: { gltf: { useSRGBBuffers: false } }
	}).then((file): CanisterFile => {
		let body: CanisterPart | null = null;
		let band: CanisterPart | null = null;
		let map: BaseTexture | null = null;
		for (const mesh of file.meshes) {
			if (mesh.getTotalVertices() === 0) continue;
			const paint = mesh.material as { albedoTexture?: BaseTexture | null } | null;
			if (!paint?.albedoTexture) continue;
			const part = extractPart(mesh);
			if (!part) continue;
			map ??= paint.albedoTexture;
			if (mesh.material!.name === 'CanisterBand') band = part;
			else body = part;
		}
		if (!body || !band || !map) throw new Error('the canister has no body, band, or paint');
		let yLo = Infinity;
		let yHi = -Infinity;
		for (let i = 1; i < band.positions.length; i += 3) {
			const y = band.positions[i]!;
			if (y < yLo) yLo = y;
			if (y > yHi) yHi = y;
		}
		// Its geometry is copied into the thin-instanced/fill meshes: only its texture stays on the scene.
		file.textures.splice(file.textures.indexOf(map), 1);
		scene.addTexture(map);
		file.dispose();
		return { body, band, map, bandMidY: (yLo + yHi) / 2 };
	});
	loads.set(scene, load);
	load.catch(() => loads.delete(scene));
	return load;
}
