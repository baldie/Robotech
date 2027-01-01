// The Royal Command Battloid (#3427): ComunidadMacrossRT's (CREDITS.md), rounded, cut at its
// joints and painted by tools/assets/blender/royal_command_battloid.py. Two draws as it
// stands, its shell and its eye, and one more for each of its other lights while it is lit:
// the cannon, the missiles in its open pods, and the balls of thrust it flies on. One body
// in three paints: Sera's and Corg's (#3429), laid out alike on a sheet each, and the rank
// and file's black and purple (#4359), which is Sera's sheet recoloured (./royalBlack).
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import type { Scene } from '@babylonjs/core/scene';
import '../gltf';
import { PICKED_VARIANT, ROYAL_COMMAND_BATTLOID_MODEL, variantRoot } from '../gameAssets';
import { celCraft } from '../craftCel';
import { cityHaze } from './hazePlugin';
import { createJointedModel, type JointedModel } from './jointedModel';
import { royalBlack } from './royalBlack';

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

/** The paints, and the end of the name of the mesh whose material brings each one's sheet: navy and pink, dark green and orange, and black and purple, which has Sera's. */
const SHEETS = { Sera: 'shell', Corg: 'thrust', Black: 'shell' } as const;
export type RoyalPaint = keyof typeof SHEETS;
export const ROYAL_PAINTS = Object.keys(SHEETS) as readonly RoyalPaint[];

/** The black paint made of each file with Sera's sheet on it, one for all the black ones drawn from that. */
const blacks = new WeakMap<AssetContainer, PBRMaterial>();
/** Made as the file comes, for a paint in the cel bands can no longer be cloned. */
function blackOf(file: AssetContainer): PBRMaterial {
	const shell = file.meshes.find((m) => m.name.endsWith(SHEETS.Black))!;
	const hers = shell.material as PBRMaterial;
	// Without its sheet, which a clone would load a second time.
	const sheet = hers.albedoTexture;
	hers.albedoTexture = null;
	const own = hers.clone(`${hers.name}Black`);
	hers.albedoTexture = own.albedoTexture = sheet;
	royalBlack(cityHaze(own));
	// It goes when the file does.
	file.materials.push(own);
	return own;
}

/** The file, all of it in `paint`, and the other paint let go of; `url` is a test's. */
export async function loadRoyal(
	scene: Scene,
	paint: RoyalPaint,
	url = ROYAL_URL
): Promise<AssetContainer> {
	const file = await LoadAssetContainerAsync(url, scene, { pluginExtension: '.glb' });
	const from = file.meshes.find((m) => m.name.endsWith(SHEETS[paint]))?.material;
	const own = (from as PBRMaterial | undefined)?.albedoTexture;
	if (!own) throw new Error(`the Royal Command Battloid has no paint of ${paint}’s`);
	for (const material of file.materials) (material as PBRMaterial).albedoTexture = own;
	// Each material came with a texture of its own, some of them the paint not wanted.
	for (const other of file.textures.filter((t) => t !== own)) other.dispose();
	if (SHEETS[paint] === SHEETS.Black) blacks.set(file, blackOf(file));
	return file;
}

export type RoyalModel = JointedModel<RoyalJoint>;

/** One from `from`, a file `loadRoyal` read in that paint; a black one may come of Sera's file too. */
export function createRoyalModel(
	scene: Scene,
	from: AssetContainer,
	paint: RoyalPaint = 'Sera'
): RoyalModel {
	const model = createJointedModel(scene, from, {
		name: 'Royal Command Battloid',
		joints: ROYAL_JOINTS,
		body: 'Body',
		lights: { eye: 0.15, muzzle: 0, rounds: 0, thrust: 0 },
		// Down, it lies a whole length ahead of where it stood; in the air, half its height up.
		room: { lo: [-7, -1, -9], hi: [7, 16, 14] }
	});
	if (paint === 'Black') {
		const shell = model.meshes.filter((m) => m.name.endsWith(SHEETS.Black));
		for (const mesh of shell) mesh.material = blacks.get(from)!;
		celCraft(shell);
	}
	return model;
}
