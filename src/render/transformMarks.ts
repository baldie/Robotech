/**
 * Where the forms sit in the hero's transform clips (#218, #219), shared by the
 * asset pipeline (tools/assets/config.ts) and the game (./transform), with no
 * engine import so the pipeline can read it.
 */

/** The Fighter-to-Guardian clip's name (the `guardian` variant, #218). */
export const GUARDIAN_CLIP = 'Guardian';

/** The whole clip's name, Fighter to Guardian to Battloid (the `battloid` variant, #219). */
export const BATTLOID_CLIP = 'Battloid';

/**
 * Output seconds in the Battloid clip: Guardian is reached at `guardian`, held
 * until `stand`, when the machine starts standing up, and Battloid is reached
 * at `battloid`, the clip's end. The source clip's 6.3 s is output 0.4 s (the
 * Guardian clip's `lead`), so these are source 10.8 s, 12.4 s and 16.0 s.
 */
export const BATTLOID_MARKS = { guardian: 4.9, stand: 6.5, battloid: 10.1 } as const;

/**
 * The standing pose a parked Guardian puts its legs in (#398), as turns on top
 * of the clip's Guardian pose, in radians, applied as a turn of -value about
 * the wing axis (the gait's own convention), so a negative one carries the foot
 * toward the nose: the whole leg about the hip, and the shin on from there
 * about the knee. Worked out from the baked battloid asset's leg geometry
 * (tools/assets/stance.test.ts): the shin comes out vertical and the soles
 * level, whatever the clip's own angles. Taste guesses (silhouettes).
 */
export const STANCE = { hip: -0.68, knee: 1.5 } as const;
