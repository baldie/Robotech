// The Alpha Fighter (#3251): Nico_3D's (CREDITS.md), painted and stood on landing legs by
// tools/assets/blender/alpha_fighter.py. One body with three heads folded away under its
// nose and a paint for each; a craft is the body, one head and, while its engines burn,
// their light: three draws. Its landing gear folds away (./fighterGear); it does not
// change shape or fire.
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import type { Scene } from '@babylonjs/core/scene';
import '../gltf';
import { ALPHA_FIGHTER_MODEL, PICKED_VARIANT, variantRoot } from '../gameAssets';
import { ALPHA_GEAR, type AlphaGear } from './fighterGear';
import { createJointedModel, type JointedModel } from './jointedModel';

/** The VFA-6Z, the officers' VFA-6H and the standard VFA-6I, by their usual paint. */
export const ALPHA_PAINTS = ['Red', 'Blue', 'Green'] as const;
export type AlphaPaint = (typeof ALPHA_PAINTS)[number];

export const ALPHA_URL = `${variantRoot(ALPHA_FIGHTER_MODEL, PICKED_VARIANT)}alpha.glb`;

/** The file, its body in `paint`, and the other two paints let go of; `url` is a test's. */
export async function loadAlpha(
	scene: Scene,
	paint: AlphaPaint,
	url = ALPHA_URL
): Promise<AssetContainer> {
	const file = await LoadAssetContainerAsync(url, scene, { pluginExtension: '.glb' });
	const named = (end: string) => {
		const mesh = file.meshes.find((m) => m.name.endsWith(end));
		if (!mesh) throw new Error(`the Alpha Fighter has no ${end}`);
		return mesh;
	};
	// Each head has its own paint's sheet, and the body is laid out the same on all three.
	const own = named(`head${paint}`).material as PBRMaterial;
	const [body, engines] = [named('body'), named('engines')];
	body.material = own;
	(engines.material as PBRMaterial).albedoTexture = own.albedoTexture;
	for (const other of ALPHA_PAINTS) {
		if (other === paint) continue;
		(named(`head${other}`).material as PBRMaterial).albedoTexture?.dispose();
	}
	return file;
}

export type AlphaModel = JointedModel<'Body' | AlphaGear>;

export const createAlphaModel = (
	scene: Scene,
	from: AssetContainer,
	paint: AlphaPaint
): AlphaModel =>
	createJointedModel(scene, from, {
		name: 'Alpha Fighter',
		joints: ['Body', ...ALPHA_GEAR],
		body: 'Body',
		lights: { engines: 0 },
		without: ALPHA_PAINTS.filter((other) => other !== paint).map((other) => `head${other}`),
		room: { lo: [-4, 0, -5.3], hi: [4, 3.9, 5.3] }
	});
