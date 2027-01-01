// The Beta Fighter (#3252): BrunoJavierLorenzaLE3's (CREDITS.md), stood level on its own
// wheels and painted by tools/assets/blender/beta_fighter.py. One body in three paints; a
// craft is the body and, while its engines burn, their light: two draws. Its landing gear
// folds away (./fighterGear); it does not change shape or fire.
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import type { Scene } from '@babylonjs/core/scene';
import '../gltf';
import { BETA_FIGHTER_MODEL, PICKED_VARIANT, variantRoot } from '../gameAssets';
import { BETA_GEAR, type BetaGear } from './fighterGear';
import { createJointedModel, type JointedModel } from './jointedModel';

/** Blue and white, as in the official stills; red and green to match the Alphas. */
export const BETA_PAINTS = ['Blue', 'Red', 'Green'] as const;
export type BetaPaint = (typeof BETA_PAINTS)[number];

export const BETA_URL = `${variantRoot(BETA_FIGHTER_MODEL, PICKED_VARIANT)}beta.glb`;

/** The file, its body in `paint`, and the other two paints let go of; `url` is a test's. */
export async function loadBeta(
	scene: Scene,
	paint: BetaPaint,
	url = BETA_URL
): Promise<AssetContainer> {
	const file = await LoadAssetContainerAsync(url, scene, { pluginExtension: '.glb' });
	const named = (end: string) => {
		const mesh = file.meshes.find((m) => m.name.endsWith(end));
		if (!mesh) throw new Error(`the Beta Fighter has no ${end}`);
		return mesh;
	};
	// Each paint's own light has its sheet, and the body is laid out the same on all three.
	const sheet = (of: BetaPaint) => named(`engines${of}`).material as PBRMaterial;
	named('body').material = sheet(paint);
	for (const other of BETA_PAINTS) if (other !== paint) sheet(other).albedoTexture?.dispose();
	return file;
}

export type BetaModel = JointedModel<'Body' | BetaGear>;

export const createBetaModel = (scene: Scene, from: AssetContainer, paint: BetaPaint): BetaModel =>
	createJointedModel(scene, from, {
		name: 'Beta Fighter',
		joints: ['Body', ...BETA_GEAR],
		body: 'Body',
		lights: { [`engines${paint}`]: 0 },
		without: BETA_PAINTS.filter((other) => other !== paint).map((other) => `engines${other}`),
		room: { lo: [-9.9, 0, -5.3], hi: [9.9, 5, 5.3] }
	});
