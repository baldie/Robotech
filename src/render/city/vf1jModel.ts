// The Veritech in Rick Hunter's white and red (#4281), as a fighter and as a Battloid:
// Crusty Bread's and Southern Mountain's by way of CANDYBARS (CREDITS.md), painted by
// tools/assets/blender/vf1j.py. Each is one rigid body in three draws: its paint, whose
// red trim takes a pilot's colour (../craftAccent), its glass and its lamps, which do not.
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import type { Scene } from '@babylonjs/core/scene';
import { accentCraft } from '../craftAccent';
import '../gltf';
import {
	PICKED_VARIANT,
	VF1J_BATTLOID_MODEL,
	VF1J_FIGHTER_MODEL,
	variantRoot
} from '../gameAssets';
import { createJointedModel, type JointedModel } from './jointedModel';

export type Vf1jShape = 'fighter' | 'battloid';

const SHAPES = {
	fighter: {
		url: `${variantRoot(VF1J_FIGHTER_MODEL, PICKED_VARIANT)}fighter.glb`,
		room: { lo: [-6.1, -2.8, -7.2], hi: [6.1, 2.8, 7.2] }
	},
	battloid: {
		url: `${variantRoot(VF1J_BATTLOID_MODEL, PICKED_VARIANT)}battloid.glb`,
		room: { lo: [-5.2, 0, -4], hi: [5.3, 16.3, 4.2] }
	}
} as const;

export const vf1jUrl = (shape: Vf1jShape): string => SHAPES[shape].url;

export const loadVf1j = (
	scene: Scene,
	shape: Vf1jShape,
	url = vf1jUrl(shape)
): Promise<AssetContainer> => LoadAssetContainerAsync(url, scene, { pluginExtension: '.glb' });

/** One of them, its trim in `colour` (`#rrggbb`) or, with none, red. The fighter's origin is its middle, the Battloid's the ground. */
export function createVf1jModel(
	scene: Scene,
	from: AssetContainer,
	shape: Vf1jShape,
	colour: string | null
): JointedModel<'Body'> {
	const model = createJointedModel(scene, from, {
		name: `Vf1j ${shape}`,
		joints: ['Body'],
		body: 'Body',
		lights: { lamps: 1 },
		room: SHAPES[shape].room
	});
	accentCraft(model.meshes, colour);
	return model;
}
