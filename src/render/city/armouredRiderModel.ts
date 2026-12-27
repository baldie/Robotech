// The rider in Cyclone armour who isn't you (#3248): DREAMTOYS' (CREDITS.md), taken apart
// along its plates, painted and jointed by tools/assets/blender/armoured_rider.py. One draw,
// and one more while its launchers fire. Its joints have the names of the player's own
// rider, so what moves that armour (./cycloneStance) moves this one (./armouredRiderMoves).
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import type { Scene } from '@babylonjs/core/scene';
import '../gltf';
import { ARMOURED_RIDER_MODEL, PICKED_VARIANT, variantRoot } from '../gameAssets';
import { createJointedModel, type JointedModel } from './jointedModel';

const MIDDLE = ['hips', 'spine', 'chest', 'neck', 'head'] as const;
const PAIRED = [
	'upper_arm',
	'lower_arm',
	'hand',
	'upper_leg',
	'lower_leg',
	'kneecap',
	'foot'
] as const;
export type RiderJoint = (typeof MIDDLE)[number] | `${(typeof PAIRED)[number]}_${'L' | 'R'}`;
/** All balls; `kneecap` rides on the shin. `spine`, `neck` and `hand` hold nothing of their own. */
export const RIDER_JOINTS: readonly RiderJoint[] = [
	...MIDDLE,
	...(['L', 'R'] as const).flatMap((s) => PAIRED.map((n) => `${n}_${s}` as const))
];

export const ARMOURED_RIDER_URL = `${variantRoot(ARMOURED_RIDER_MODEL, PICKED_VARIANT)}rider.glb`;

/** The file; `url` is a test's. */
export const loadArmouredRider = (
	scene: Scene,
	url = ARMOURED_RIDER_URL
): Promise<AssetContainer> => LoadAssetContainerAsync(url, scene, { pluginExtension: '.glb' });

export type ArmouredRiderModel = JointedModel<RiderJoint>;

export const createArmouredRiderModel = (scene: Scene, from: AssetContainer): ArmouredRiderModel =>
	createJointedModel(scene, from, {
		name: 'Armoured rider',
		joints: RIDER_JOINTS,
		body: 'hips',
		lights: { flash: 0 },
		room: { lo: [-1.6, -0.3, -1.4], hi: [1.6, 2.9, 1.9] }
	});
