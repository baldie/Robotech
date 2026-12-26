// The Invid Shock Trooper (#3246): BrunoJavierLorenzaLE3's (CREDITS.md), put together,
// painted and jointed by tools/assets/blender/shock_trooper.py. The same machine with
// its guns off, and caps over the holes they leave, is the plain Trooper. Either is
// three draws, its shell, its eye and its guns or caps, and a fourth as it fires.
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import type { Scene } from '@babylonjs/core/scene';
import '../gltf';
import { INVID_SHOCK_TROOPER_MODEL, PICKED_VARIANT, variantRoot } from '../gameAssets';
import { createJointedModel, type JointedModel } from './jointedModel';

const PAIRED = [
	'Arm',
	'Fore',
	'Claw1',
	'Claw2',
	'Claw3',
	'Gun',
	'Thigh',
	'Shin',
	'Toe',
	'Heel'
] as const;
export type Side = 'L' | 'R';
/**
 * What turns, each about where it is jointed; `Body` carries all the rest. `Shin`, `Toe`,
 * `Heel` and each claw are hinges, about their own x; a `Gun` turns about its mount's peg,
 * its own x too. The rest are balls.
 */
export type TrooperJoint = 'Body' | 'Eye' | `${(typeof PAIRED)[number]}.${Side}`;
export const TROOPER_JOINTS: readonly TrooperJoint[] = [
	'Body',
	'Eye',
	...(['L', 'R'] as const).flatMap((s) => PAIRED.map((n) => `${n}.${s}` as const))
];

export const SHOCK_TROOPER_URL = `${variantRoot(INVID_SHOCK_TROOPER_MODEL, PICKED_VARIANT)}trooper.glb`;

/** The file; `url` is a test's. */
export const loadShockTrooper = (scene: Scene, url = SHOCK_TROOPER_URL): Promise<AssetContainer> =>
	LoadAssetContainerAsync(url, scene, { pluginExtension: '.glb' });

export type TrooperModel = JointedModel<TrooperJoint>;

/** One from the file, a Shock Trooper or, without `guns`, a Trooper. */
export const createTrooperModel = (
	scene: Scene,
	from: AssetContainer,
	guns: boolean
): TrooperModel =>
	createJointedModel(scene, from, {
		name: guns ? 'Invid Shock Trooper' : 'Invid Trooper',
		joints: TROOPER_JOINTS,
		body: 'Body',
		lights: { eye: 0.16, muzzles: 0 },
		without: guns ? ['caps'] : ['guns', 'muzzles'],
		room: { lo: [-4.5, -1, -4.5], hi: [4.5, 6, 4.5] }
	});
