/**
 * The models the game loads, and which pipeline variant of each. Craft models
 * are named in the craft table (`src/core/craft.ts`):
 * `scene.ts` and `mission.ts` read these, and a test checks that neither names
 * an asset itself.
 *
 * Its own module so a test can check what actually ships against what the files
 * contain (`tools/assets/committed-output.test.ts`): issue #6 is the hero rig's
 * 90-joint skin, and the guard that keeps it dormant is that the game loads the
 * baked, skinless `slice` variants.
 */
import { CRAFTS, PLAYER_CRAFT } from '../core/craft';
import type { PilotModel } from '../core/onfoot/pilotModel';

/**
 * Loaded by `createScene` before the first frame: the player's craft. The SDF-1
 * is sealed (core/sealed.ts, render/sealedModel.ts) and loads beside it.
 */
export const GAME_MODELS: readonly string[] = [CRAFTS[PLAYER_CRAFT].model];
/** The New Veritech (#4282, ./newVeritech), what everyone flies, loaded instead of it but for `?newveritech=off` (#4342). */
export const NEW_VERITECH_MODEL = 'new-veritech';
/** The backdrop battle's Zentraedi flagship (#155), loaded by src/render/battle. */
export const FLEET_MODEL = 'flagship';
/** The battle's hero warships (#212): David's download, at the flagship's canon length. */
export const HERO_FLEET_MODEL = 'nupetiet';
export const GAME_VARIANT = 'slice';
/**
 * The pilot on foot, skinned (23 joints), loaded by render/city/pilotView in
 * the city only, the first time on foot is built: David's TRELLIS pilot
 * (#649), or with `?pilot=old` (core/onfoot/pilotModel) the one it replaced
 * (#421).
 */
export const PILOT_MODELS: Readonly<Record<PilotModel, string>> = {
	trellis: 'pilot-trellis',
	old: 'pilot',
	// On Earth, in CVR-3 armour (#2911, #3401).
	cvr3: 'earth-pilot'
};
/** Its file: the pipeline keeps the source's name, a .glb. */
export const PILOT_FILE = 'pilot.glb';
/**
 * The Cyclone (#3068) and its rider, the pilot's own body again (#3401), skinned, loaded
 * by render/city/cycloneModel on Earth only.
 */
export const CYCLONE_MODEL = 'cyclone';
export const CYCLONE_RIDER_MODEL = 'earth-rider';
/** The Invid Scout (#3119), skinned, loaded by render/city/scoutModel on Earth only. */
export const INVID_SCOUT_MODEL = 'invid-scout';
/**
 * A model nobody loads unless they pick it (#3246): Options > Experimental > Model
 * preview (render/city/modelPreview), on Earth. The first load's budget leaves it out.
 */
export const PICKED_VARIANT = 'picked';
/** A model loaded in the Earth biome alone (#3428), weighed with the rest of what Earth loads (tools/assets/run `checkEarthBudget`). */
export const EARTH_VARIANT = 'earth';
/** The Invid Shock Trooper (#3246), skinned: render/city/shockTrooperModel. */
export const INVID_SHOCK_TROOPER_MODEL = 'invid-shock-trooper';
/** The Invid Enforcer (#3247), skinned: render/city/enforcerModel. */
export const INVID_ENFORCER_MODEL = 'invid-enforcer';
/** The Royal Command Battloid (#3427), skinned: render/city/royalModel. */
export const ROYAL_COMMAND_BATTLOID_MODEL = 'royal-command-battloid';
/** The rider in Cyclone armour who isn't you (#3248), skinned: render/city/armouredRiderModel. */
export const ARMOURED_RIDER_MODEL = 'armoured-rider';
/** Rook's Cyclone armour (#3249), skinned: render/city/rookModel. */
export const ROOK_CYCLONE_MODEL = 'rook-cyclone';
/** Rand's Cyclone armour (#3250), what the player's Cyclone changes into (#3428), skinned: render/city/randModel. */
export const RAND_CYCLONE_MODEL = 'rand-cyclone';
/** The Alpha Fighter (#3251), parked, in three paints: render/city/alphaModel. */
export const ALPHA_FIGHTER_MODEL = 'alpha-fighter';
/** The same craft in all three forms (#4361). */
export const ALPHA_VERITECH_MODEL = 'alpha-veritech';
/** The Beta Fighter (#3252), parked, in three paints: render/city/betaModel. */
export const BETA_FIGHTER_MODEL = 'beta-fighter';
/** The Veritech in Rick Hunter's white and red (#4281), in captures only until #4282: render/city/vf1jModel. */
export const VF1J_BATTLOID_MODEL = 'vf1j-battloid';
export const VF1J_FIGHTER_MODEL = 'vf1j-fighter';
/** The Invid Soldier (#3255), man-shaped, in "Model preview" only: render/city/soldierModel. */
export const INVID_SOLDIER_MODEL = 'invid-soldier';
/** The Gallant H-90 (#3245), the pilot's hand blaster, loaded by render/city/blasterModel on Earth only. */
export const GALLANT_MODEL = 'gallant';
/** The protoculture canister (#3244), loaded by render/city/canisterModel on Earth only. */
export const CANISTER_MODEL = 'canister';
/** The proximity mine (#4482), loaded by render/city/mineModel on Earth only. */
export const MINE_MODEL = 'mine';
/** Lunk's truck, the shop (#3151), loaded by render/city/truckModel on Earth only. */
export const LUNK_TRUCK_MODEL = 'lunk-truck';
/** The hero with the whole transform, Guardian and Battloid (#218, #219), loaded instead of its slice in the city. */
export const BATTLOID_VARIANT = 'battloid';
/** What a low-power device loads instead of a model's slice, where the model has one (#212). */
export const LOW_POWER_VARIANT = 'lite';

/**
 * The hero's transformable variant, the whole transform to Battloid (#219), or
 * on a low-power device (devices/phone.ts isLowPower) its lite form (#258): the
 * same pivots and clip, with its flat-colour materials folded into one
 * (tools/assets mergeByVertexColour), so fewer draws.
 */
export function transformVariant(lite: boolean): string {
	return lite ? `${BATTLOID_VARIANT}-lite` : BATTLOID_VARIANT;
}

/**
 * Which file of `model` is the player's own craft: its slice where it never changes form
 * (`?guardian=off`), but the New Veritech has none, being one file for space and the city alike.
 */
export function heroVariant(model: string, transforms: boolean, lite: boolean): string {
	return transforms || model === NEW_VERITECH_MODEL ? transformVariant(lite) : GAME_VARIANT;
}
/** Everything a player's browser can load: the scene's models, every craft's and the fleet's. */
export const LOADED_MODELS: readonly string[] = [
	...new Set([
		...GAME_MODELS,
		...Object.values(CRAFTS).map((craft) => craft.model),
		FLEET_MODEL,
		HERO_FLEET_MODEL
	])
];

export function modelRoot(id: string): string {
	return variantRoot(id, GAME_VARIANT);
}

/** A model's folder for a named variant, such as its low-power form. */
export function variantRoot(id: string, variant: string): string {
	return `/assets/${id}/${variant}/`;
}
