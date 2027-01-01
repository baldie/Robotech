// The Alpha Fighter in all three forms (#4361): David's fighter (#3251) and his Battloid,
// VertexNebula's (CREDITS.md), cut at their joints and put on one skeleton by
// tools/assets/blender/alpha_veritech.py. Each joint holds the fighter's part (`F.<joint>`)
// and the Battloid's (`B.<joint>`), laid one over the other, and ./alphaChange shows one of
// the two. The red one has the Battloid's own head; the blue and the green keep the
// fighter's, unfolded. Six draws a craft at most, and five while its engines are out.
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import type { Scene } from '@babylonjs/core/scene';
import '../gltf';
import { ALPHA_VERITECH_MODEL, PICKED_VARIANT, variantRoot } from '../gameAssets';
import { ALPHA_PAINTS, type AlphaPaint } from './alphaModel';
import { ALL_JOINTS, type AnyAlphaJoint } from './alphaForms';
import { createJointedModel, type JointedModel } from './jointedModel';

export const ALPHA_VERITECH_URL = `${variantRoot(ALPHA_VERITECH_MODEL, PICKED_VARIANT)}alpha.glb`;

/** The mesh whose material carries the Battloid's sheet in each paint. */
const SHEETS: Readonly<Record<AlphaPaint, string>> = {
	Red: 'battloid',
	Blue: 'gun',
	Green: 'visor'
};

/** The file, all of it in `paint`, and the other two paints let go of; `url` is a test's. */
export async function loadAlphaVeritech(
	scene: Scene,
	paint: AlphaPaint,
	url = ALPHA_VERITECH_URL
): Promise<AssetContainer> {
	const file = await LoadAssetContainerAsync(url, scene, { pluginExtension: '.glb' });
	const named = (end: string) => {
		const mesh = file.meshes.find((m) => m.name.endsWith(` ${end}`));
		if (!mesh) throw new Error(`the Alpha Fighter has no ${end}`);
		return mesh;
	};
	const sheet = (end: string) => named(end).material as PBRMaterial;
	const heads = ALPHA_PAINTS.map((p) => [p, sheet(`head${p}`)] as const);
	const suits = ALPHA_PAINTS.map((p) => [p, sheet(SHEETS[p])] as const);
	const own = (of: typeof heads) => of.find(([p]) => p === paint)![1];
	(named('engines').material as PBRMaterial).albedoTexture = own(heads).albedoTexture;
	named('fighter').material = own(heads);
	for (const end of Object.values(SHEETS)) named(end).material = own(suits);
	for (const [p, other] of [...heads, ...suits]) if (p !== paint) other.albedoTexture?.dispose();
	return file;
}

export type AlphaVeritechModel = JointedModel<AnyAlphaJoint>;

export const createAlphaVeritechModel = (
	scene: Scene,
	from: AssetContainer,
	paint: AlphaPaint
): AlphaVeritechModel =>
	createJointedModel(scene, from, {
		name: 'Alpha Fighter',
		joints: ALL_JOINTS,
		body: 'Body',
		lights: { engines: 0 },
		without: [
			...ALPHA_PAINTS.filter((other) => other !== paint).map((other) => `head${other}`),
			...(paint === 'Red' ? [] : ['visor'])
		],
		room: { lo: [-6, -2, -6], hi: [6, 10.5, 6] }
	});
