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

/**
 * Battloid down on one knee in cover (#689): turns on top of the clip's
 * Battloid pose, per leg, in STANCE's convention (a turn of -value about the
 * wing axis; negative carries the foot toward the nose). The right knee goes
 * down to the street, its shin back along it; the left foot is planted
 * forward, its thigh level, the foot turned back level on the street by
 * `ankle`. core/guardian/cover's `footHeight` is the pivot over the soles in
 * this pose, off the baked battloid asset. Taste guesses (silhouettes).
 */
export const KNEEL = {
	R: { hip: 0.1, knee: 1.5, ankle: 0 },
	L: { hip: -1.7, knee: 2.4, ankle: 0.7 }
} as const;

/**
 * Battloid airborne sideways strafe pose (#3657): turns on top of the clip's
 * Battloid pose, per role (`extended`: trailing leg out diagonally to the side;
 * `bent`: leading leg closer under the torso with a bent knee). `hip` and
 * `knee` use STANCE/KNEEL's convention (a turn of -value about the wing axis;
 * negative hip carries the thigh forward, positive knee bends the shin back);
 * `abduct` is radians outward from the body's centerline about the nose/aft
 * axis (negative pulls the leg inward beneath the torso). Taste guesses
 * (silhouettes).
 */
export const AIR_STRAFE = {
	extended: { abduct: 0.48, hip: 0.06, knee: -0.08 },
	bent: { abduct: -0.22, hip: -0.58, knee: 1.15 }
} as const;

/**
 * Battloid's feet planted flat (#2573). Each foot is a toe and a heel flap,
 * and the clip leaves all four tilted 20 to 24 degrees with the splayed legs,
 * one corner of the left toe alone on the street. Per flap, by its pivot's
 * name: `sole`, which way its sole faces in the clip's Battloid pose (the
 * glTF's frame), so it can be turned to face straight down about its own
 * pivot, and `drop`, how far (the model's own units) it then comes down to
 * the street, `footHeight` under the pivot. Measured off the baked battloid
 * asset; ./transform.feet.test holds them to it.
 */
export const SOLES = [
	{ foot: /Exhaust\.UPPER\.R_/, sole: [0.3273, -0.9299, -0.1676], drop: 0.4644 },
	{ foot: /Exhaust\.LOWER\.R_/, sole: [0.3504, -0.9165, 0.193], drop: 0.2167 },
	{ foot: /Exhaust\.UPPERx\.L_/, sole: [-0.3612, -0.932, 0.0293], drop: 0.3646 },
	{ foot: /Exhaust\.LOWERx\.L_/, sole: [-0.0371, -0.9385, 0.3432], drop: 0.2802 }
] as const;

/**
 * How far (m) a parked Guardian's soles were in the street (#4347), on today's rig and the
 * New Veritech's alike: its planted feet come up by it. ./plantedFeet.test holds them to it.
 */
export const PARKED_SOLE = 0.19;

/**
 * The walk's swing (radians) by which a foot is back on the clip's own pose
 * (#2573): flat under the body, and off it no deeper in the street than the
 * clip's. A taste guess (silhouettes).
 */
export const PLANT_SWING = 0.3;

/**
 * The left fist (#701): this far (the model's own units) past the wrist's
 * pivot along the forearm, where the knuckles are. What the reach carries to
 * the opening. A taste guess (silhouettes), measured by eye off the asset.
 */
export const FIST = 0.9;
