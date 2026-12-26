// The Invid Enforcer (#3247): BrunoJavierLorenzaLE3's (CREDITS.md), put together, painted
// and jointed by tools/assets/blender/enforcer.py. Three draws, its shell, its eye and the
// two small guns under its chin, and three more, a light each, as its big guns charge.
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import type { Scene } from '@babylonjs/core/scene';
import '../gltf';
import { INVID_ENFORCER_MODEL, PICKED_VARIANT, variantRoot } from '../gameAssets';
import { createJointedModel, type JointedModel } from './jointedModel';

const PAIRED = [
	'Gun',
	'Arm',
	'Fore',
	'Claw1',
	'Claw2',
	'Claw3',
	'Thigh',
	'Shin',
	'Heel',
	'Toe'
] as const;
/**
 * What turns, each about where it is jointed; `Body` carries all the rest. `Shin`, `Heel`,
 * `Toe` and each claw are hinges, about their own x; the rest are balls. A `Toe` is the
 * whole front of a foot, a `Heel` the block it stands on.
 */
export type EnforcerJoint = 'Body' | 'Eye' | `${(typeof PAIRED)[number]}.${'L' | 'R'}`;
export const ENFORCER_JOINTS: readonly EnforcerJoint[] = [
	'Body',
	'Eye',
	...(['L', 'R'] as const).flatMap((s) => PAIRED.map((n) => `${n}.${s}` as const))
];
/** The three rounds in each big gun's mouth, in the order they light. */
export const PORTS = ['port1', 'port2', 'port3'] as const;

export const ENFORCER_URL = `${variantRoot(INVID_ENFORCER_MODEL, PICKED_VARIANT)}enforcer.glb`;

/** The file; `url` is a test's. */
export const loadEnforcer = (scene: Scene, url = ENFORCER_URL): Promise<AssetContainer> =>
	LoadAssetContainerAsync(url, scene, { pluginExtension: '.glb' });

export type EnforcerModel = JointedModel<EnforcerJoint>;

export const createEnforcerModel = (scene: Scene, from: AssetContainer): EnforcerModel =>
	createJointedModel(scene, from, {
		name: 'Invid Enforcer',
		joints: ENFORCER_JOINTS,
		body: 'Body',
		lights: { eye: 0.12, chin: 0, port1: 0, port2: 0, port3: 0 },
		// Down, it lies a whole length ahead of where it stood.
		room: { lo: [-8, -1, -7], hi: [8, 12, 16] }
	});
