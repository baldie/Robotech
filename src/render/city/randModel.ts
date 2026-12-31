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
const shared = new WeakMap<Scene, { readonly file: Promise<AssetContainer>; users: number }>();
/** The file, one for all in a scene who ask (#4277): each lets go of it with `release`, and the last disposes of it. */
export function shareRand(scene: Scene): {
	readonly file: Promise<AssetContainer>;
	release(): void;
} {
	let on = shared.get(scene);
	if (!on) shared.set(scene, (on = { file: loadRand(scene), users: 0 }));
	const mine = on;
	// One that failed is asked for again.
	mine.file.catch(() => shared.get(scene) === mine && shared.delete(scene));
	mine.users++;
	let held = true;
	return {
		file: mine.file,
		release() {
			if (!held) return;
			held = false;
			if (--mine.users) return;
			if (shared.get(scene) === mine) shared.delete(scene);
			void mine.file.then(
				(file) => file.dispose(),
				() => {}
			);
		}
	};
}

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
