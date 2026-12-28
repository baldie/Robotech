// The Royal Command Battloid (#3427): ComunidadMacrossRT's (CREDITS.md), rounded, cut at its
// joints and painted by tools/assets/blender/royal_command_battloid.py. Two draws as it
// stands, its shell and its eye, and one more for each of its other lights while it is lit:
// the cannon, the missiles in its open pods, and the balls of thrust it flies on.
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import type { Scene } from '@babylonjs/core/scene';
import '../gltf';
import { PICKED_VARIANT, ROYAL_COMMAND_BATTLOID_MODEL, variantRoot } from '../gameAssets';
import { createJointedModel, type JointedModel } from './jointedModel';

const PAIRED = [
	'Arm',
	'Fore',
	'Hand',
	'Fingers',
	'Index',
	'LidO',
	'LidI',
	'Thigh',
	'Shin',
	'Foot'
] as const;
/**
 * What turns, each about where it is jointed; `Body` carries all the rest. `Fingers`,
 * `Index` and the two lids of each pod (`LidO` the outer) are hinges, about their own x,
 * and open above 0; the rest are balls. A `Foot` also slides in the hollow of its `Shin`.
 * The cannon is on `Fore.R`; the left arm has none.
 */
export type RoyalJoint = 'Body' | 'Head' | `${(typeof PAIRED)[number]}.${'L' | 'R'}`;
export const ROYAL_JOINTS: readonly RoyalJoint[] = [
	'Body',
	'Head',
	...(['L', 'R'] as const).flatMap((s) => PAIRED.map((n) => `${n}.${s}` as const))
];

export const ROYAL_URL = `${variantRoot(ROYAL_COMMAND_BATTLOID_MODEL, PICKED_VARIANT)}battloid.glb`;

/** The file; `url` is a test's. */
export const loadRoyal = (scene: Scene, url = ROYAL_URL): Promise<AssetContainer> =>
	LoadAssetContainerAsync(url, scene, { pluginExtension: '.glb' });

export type RoyalModel = JointedModel<RoyalJoint>;

export const createRoyalModel = (scene: Scene, from: AssetContainer): RoyalModel =>
	createJointedModel(scene, from, {
		name: 'Royal Command Battloid',
		joints: ROYAL_JOINTS,
		body: 'Body',
		lights: { eye: 0.15, muzzle: 0, rounds: 0, thrust: 0 },
		// Down, it lies a whole length ahead of where it stood; in the air, half its height up.
		room: { lo: [-7, -1, -9], hi: [7, 16, 14] }
	});
