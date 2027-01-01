// Rand's Cyclone armour (#3250): DREAMTOYS' print (CREDITS.md), taken apart, painted and
// jointed by tools/assets/blender/rand_cyclone.py as the other armoured riders are
// (./armouredRiderModel), so they share their moves (./armouredRiderMoves). A blade on his
// right arm and a gun on his left, both part of the armour. One draw, and one more while
// the gun fires. It is what the player's Cyclone changes into (#3428, ./cycloneSwapModel): the
// bake (tools/assets/backPack.ts) puts what is on its back on a joint of its own, `pack`.
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import type { Scene } from '@babylonjs/core/scene';
import '../gltf';
import { EARTH_VARIANT, RAND_CYCLONE_MODEL, variantRoot } from '../gameAssets';
import { RIDER_JOINTS, type ArmouredRiderModel, type RiderJoint } from './armouredRiderModel';
import { dressCyclonePaint } from './cyclonePaint';
import { dressEarthHelmet } from './earthHelmet';
import { createJointedModel, type JointedSpec } from './jointedModel';

export const RAND_URL = `${variantRoot(RAND_CYCLONE_MODEL, EARTH_VARIANT)}rand.glb`;

/** The file; `url` is a test's. */
export const loadRand = (scene: Scene, url = RAND_URL): Promise<AssetContainer> =>
	LoadAssetContainerAsync(url, scene, { pluginExtension: '.glb' });

/** `own`: the player's (#3428), ./jointedModel. */
export const createRandModel = (
	scene: Scene,
	from: AssetContainer,
	{ own }: Pick<JointedSpec<RiderJoint>, 'own'> = {}
): ArmouredRiderModel => {
	const model = createJointedModel(scene, from, {
		...(own ? { own } : {}),
		name: 'Rand',
		joints: RIDER_JOINTS,
		body: 'hips',
		lights: { flash: 0 },
		room: { lo: [-1.6, -0.3, -1.4], hi: [1.6, 2.9, 1.9] }
	});
	dressCyclonePaint(model.meshes, 'rand');
	dressEarthHelmet(model.meshes, 'head');
	return model;
};
