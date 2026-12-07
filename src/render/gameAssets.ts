/**
 * The models the game loads, and which pipeline variant of each. The only place
 * they are named: `scene.ts` and `mission.ts` read these, and a test checks
 * that neither names an asset itself.
 *
 * Its own module so a test can check what actually ships against what the files
 * contain (`tools/assets/committed-output.test.ts`): issue #6 is the hero rig's
 * 90-joint skin, and the guard that keeps it dormant is that the game loads the
 * baked, skinless `slice` variants.
 */
/** Loaded by `createScene`, in this order: [hero, carrier]. */
export const GAME_MODELS = ['vermillion', 'sdf1'] as const;
/** The Queadluun-Rau (Canon.md), loaded by the mission when it starts. */
export const INTRUDER_MODEL = 'meltrandi';
/** The backdrop battle's Zentraedi flagship (#155), loaded by src/render/battle. */
export const FLEET_MODEL = 'flagship';
export const GAME_VARIANT = 'slice';
/** Everything a player's browser can load. */
export const LOADED_MODELS: readonly string[] = [...GAME_MODELS, INTRUDER_MODEL, FLEET_MODEL];

export function modelRoot(id: string): string {
	return `/assets/${id}/${GAME_VARIANT}/`;
}
