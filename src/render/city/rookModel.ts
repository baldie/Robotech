// Rook's Cyclone armour (#3249): DREAMTOYS' VR-038 (CREDITS.md), taken apart, painted and
// jointed by tools/assets/blender/rook_cyclone.py as the other armoured rider is
// (./armouredRiderModel), so they share their moves (./armouredRiderMoves). The Gallant in
// her right hand is the pilot's own file (./blasterModel), put where her joint `gun` is:
// another maker's, under another licence, so it is never part of hers. One draw, one for
// the gun, and one more while it fires.
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import '../gltf';
import { celCraft } from '../craftCel';
import { PICKED_VARIANT, ROOK_CYCLONE_MODEL, variantRoot } from '../gameAssets';
import { tagWorld } from '../groups';
import { castShadow } from '../shadowPolicy';
import { RIDER_JOINTS, type RiderJoint } from './armouredRiderModel';
import type { GunFile } from './blasterModel';
import { cityHaze } from './hazePlugin';
import { createJointedModel, type JointedModel } from './jointedModel';

export type RookJoint = RiderJoint | 'gun';
export const ROOK_JOINTS: readonly RookJoint[] = [...RIDER_JOINTS, 'gun'];
export type RookModel = JointedModel<RookJoint>;

export const ROOK_URL = `${variantRoot(ROOK_CYCLONE_MODEL, PICKED_VARIANT)}rook.glb`;

/** The file; `url` is a test's. */
export const loadRook = (scene: Scene, url = ROOK_URL): Promise<AssetContainer> =>
	LoadAssetContainerAsync(url, scene, { pluginExtension: '.glb' });

export function createRookModel(scene: Scene, from: AssetContainer, gun: GunFile): RookModel {
	const model = createJointedModel<RookJoint>(scene, from, {
		name: 'Rook',
		joints: ROOK_JOINTS,
		body: 'hips',
		lights: { flash: 0 },
		room: { lo: [-1.4, -0.3, -1.2], hi: [1.4, 2.5, 1.7] }
	});
	const held = holdGun(scene, model, gun);
	return {
		...model,
		meshes: [...model.meshes, held],
		dispose() {
			// Its texture is the scene's, for the pilot's own.
			held.dispose(false, false);
			held.material?.dispose(true, false);
			model.dispose();
		}
	};
}

/** The gun as one mesh on her skeleton, held whole by the joint `gun`. */
function holdGun(scene: Scene, model: RookModel, { prims, map }: GunFile): Mesh {
	const shell = model.meshes.find((m) => m.name.endsWith('shell'))!;
	const bone = shell.skeleton!.bones.findIndex((b) => b.name === 'gun');
	const { at, turned } = model.stands('gun');
	const data = new VertexData();
	const [positions, normals, uvs, indices]: number[][] = [[], [], [], []];
	for (const p of prims) {
		const first = positions!.length / 3;
		for (let i = 0; i < p.positions.length; i += 3) {
			const read = (a: ArrayLike<number>) =>
				new Vector3(a[i]!, a[i + 1]!, a[i + 2]!).applyRotationQuaternionInPlace(turned);
			positions!.push(...read(p.positions).addInPlace(at).asArray());
			normals!.push(...read(p.normals).asArray());
		}
		for (let i = 0; i < p.uvs.length; i++) uvs!.push(p.uvs[i]!);
		for (let i = 0; i < p.indices.length; i++) indices!.push(first + p.indices[i]!);
	}
	Object.assign(data, { positions, normals, uvs, indices });
	const corners = positions!.length / 3;
	const mesh = new Mesh('Rook gun', scene);
	data.applyToMesh(mesh);
	const four = (first: number) =>
		Float32Array.from({ length: corners * 4 }, (_, i) => (i % 4 ? 0 : first));
	mesh.setVerticesData(VertexBuffer.MatricesIndicesKind, four(bone), false, 4);
	mesh.setVerticesData(VertexBuffer.MatricesWeightsKind, four(1), false, 4);
	mesh.numBoneInfluencers = 1;
	mesh.skeleton = shell.skeleton;
	mesh.parent = shell.parent;
	mesh.isPickable = false;
	const { minimum, maximum } = shell.getBoundingInfo();
	mesh.buildBoundingInfo(minimum, maximum);
	const paint = new PBRMaterial('Rook gun', scene);
	paint.albedoTexture = map;
	paint.metallic = 0;
	paint.roughness = 0.55;
	paint.sideOrientation = shell.material!.sideOrientation;
	mesh.material = paint;
	tagWorld([mesh]);
	cityHaze(paint);
	celCraft([mesh]);
	castShadow(scene, [mesh]);
	return mesh;
}
