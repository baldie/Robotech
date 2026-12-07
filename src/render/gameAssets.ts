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
export const GAME_VARIANT = 'slice';
/** Everything a player's browser can load: the scene's models, every craft's and the fleet's. */
export const LOADED_MODELS: readonly string[] = [
	...new Set([...GAME_MODELS, ...Object.values(CRAFTS).map((craft) => craft.model), FLEET_MODEL])
];

export function modelRoot(id: string): string {
	return `/assets/${id}/${GAME_VARIANT}/`;
}
