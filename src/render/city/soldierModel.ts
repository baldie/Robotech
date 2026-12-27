// The Invid Soldier (#3255): BrunoJavierLorenzaLE3's (CREDITS.md), taken apart, painted and
// jointed by tools/assets/blender/invid_soldier.py. Two draws, its shell and its eye, and
// one more for each forearm's gun while that fires.
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import type { Scene } from '@babylonjs/core/scene';
import '../gltf';
import { INVID_SOLDIER_MODEL, PICKED_VARIANT, variantRoot } from '../gameAssets';
import { createJointedModel, type JointedModel } from './jointedModel';

const PAIRED = ['Arm', 'Fore', 'Thigh', 'Shin', 'Foot'] as const;
/** What turns, each about where it is jointed: all balls. `Body` carries all the rest. */
export type SoldierJoint = 'Body' | 'Head' | 'Eye' | `${(typeof PAIRED)[number]}.${'L' | 'R'}`;
export const SOLDIER_JOINTS: readonly SoldierJoint[] = [
	'Body',
	'Head',
	'Eye',
	...(['L', 'R'] as const).flatMap((s) => PAIRED.map((n) => `${n}.${s}` as const))
];

export const SOLDIER_URL = `${variantRoot(INVID_SOLDIER_MODEL, PICKED_VARIANT)}soldier.glb`;

/** The file; `url` is a test's. */
export const loadSoldier = (scene: Scene, url = SOLDIER_URL): Promise<AssetContainer> =>
	LoadAssetContainerAsync(url, scene, { pluginExtension: '.glb' });

export type SoldierModel = JointedModel<SoldierJoint>;

export const createSoldierModel = (scene: Scene, from: AssetContainer): SoldierModel =>
	createJointedModel(scene, from, {
		name: 'Invid Soldier',
		joints: SOLDIER_JOINTS,
		body: 'Body',
		lights: { eye: 0.12, flashL: 0, flashR: 0 },
		// Down, it lies its own length behind where it stood.
		room: { lo: [-1.8, -0.4, -3.2], hi: [1.8, 2.8, 2] }
	});
