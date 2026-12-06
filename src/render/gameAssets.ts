/**
 * The models the game loads, and which pipeline variant of each.
 *
 * Its own module so a test can check what actually ships against what the files
 * contain (`tools/assets/committed-output.test.ts`): issue #6 is the hero rig's
 * 90-joint skin, and the guard that keeps it dormant is that the game loads the
 * baked, skinless `slice` variants. A test reading this list fails the day the
 * game starts loading a skinned model, rather than a test reading the manifest
 * passing while the game loads something else.
 */
export const GAME_MODELS = ['vermillion', 'sdf1'] as const;
export const GAME_VARIANT = 'slice';
