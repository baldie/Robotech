/**
 * The models the game loads, and which pipeline variant of each. Craft models
 * are named in the craft table (`src/core/craft.ts`), the carrier here:
 * `scene.ts` and `mission.ts` read these, and a test checks that neither names
 * an asset itself.
 *
 * Its own module so a test can check what actually ships against what the files
 * contain (`tools/assets/committed-output.test.ts`): issue #6 is the hero rig's
 * 90-joint skin, and the guard that keeps it dormant is that the game loads the
 * baked, skinless `slice` variants.
 */
import { CRAFTS, PLAYER_CRAFT } from '../core/craft';

/** The SDF-1. */
export const CARRIER_MODEL = 'sdf1';
/** Loaded by `createScene` before the first frame: the player's craft and the carrier. */
export const GAME_MODELS: readonly string[] = [CRAFTS[PLAYER_CRAFT].model, CARRIER_MODEL];
/** The backdrop battle's Zentraedi flagship (#155), loaded by src/render/battle. */
export const FLEET_MODEL = 'flagship';
/** The battle's hero warships (#212): David's download, at the flagship's canon length. */
export const HERO_FLEET_MODEL = 'nupetiet';
export const GAME_VARIANT = 'slice';
/** The hero with its transformation kept (#218), loaded instead of its slice in the city. */
export const GUARDIAN_VARIANT = 'guardian';
/** The hero with the whole transform, Battloid too (#219), loaded instead of guardian with Battloid mode on. */
export const BATTLOID_VARIANT = 'battloid';
/** What a low-power device loads instead of a model's slice, where the model has one (#212). */
export const LOW_POWER_VARIANT = 'lite';

/**
 * The hero's transformable variant (#218, #219), or its lite form (#258): the
 * same pivots and clip, with its flat-colour materials folded into one
 * (tools/assets mergeByVertexColour), so 83 draws instead of guardian's 151.
 */
export function transformVariant(battloid: boolean, lite: boolean): string {
	const variant = battloid ? BATTLOID_VARIANT : GUARDIAN_VARIANT;
	return lite ? `${variant}-lite` : variant;
}

/**
 * Whether the hero transforms in its lite form (#258): on a low-power device
 * (devices/phone.ts isLowPower), or anywhere with its Experimental switch
 * (`?herolite=on`). `?herolite=off` is the debug kill switch.
 */
export function pickHeroLite(search: string, lowPower: boolean): boolean {
	const said = new URLSearchParams(search).get('herolite')?.trim().toLowerCase();
	if (said === 'on') return true;
	if (said === 'off') return false;
	return lowPower;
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
