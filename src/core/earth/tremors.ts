/**
 * What the Invid do to the ground (#3421). David: "Their beams have a slow wind
 * up and should shake the ground if you're near where a beam hits. Enforcers
 * also shake the ground as it walks. The others only shake the ground when
 * landing hard unless it's sand - no shaking".
 *
 * So a steady beat in the ground is an Enforcer, and it is felt before it is
 * seen. That holds only while nothing else shakes it by walking: the rule is
 * here, by which of them it is, and nowhere else.
 *
 * Core says what came down where (`RunStep.tremors`); how much of it the player
 * feels is worked out from that, by the city's own falling-off
 * (onfoot/footShake), and goes into the one shake the view has. That keeps the
 * strongest and never adds, and is quartered under reduced motion.
 *
 * The Enforcer's step (#3426, ./enforcerStep) hands over a `step` for each foot, a `land`, and a `beam` on every tick its beam is on a
 * spot, which keeps the view rumbling for just as long.
 *
 * Engine-free. Taste call (pacing): every number is a guess, not yet seen by
 * David (Taste.md).
 */
import type { Vec3 } from '../math';
import { STOMP } from '../body/stomp';
import { inArmour } from '../drive/armour';
import { CAR_NEAR, defaultFootShake, footfallShake, hitShake } from '../onfoot/footShake';
import type { Run } from '../run';
import { sandAt } from './land';

/** Which of the Invid it was. */
export type InvidKind = 'scout' | 'soldier' | 'shockTrooper' | 'enforcer' | 'royalCommand';

/** Something of theirs coming down on the ground, `at` where it did. */
export type Tremor =
	| { readonly kind: 'step'; readonly who: InvidKind; readonly at: Vec3 }
	/** Feet, or a wreck, down out of the air at `speed` (m/s). */
	| {
			readonly kind: 'land';
			readonly who: InvidKind;
			readonly at: Vec3;
			readonly speed: number;
	  }
	/** An Enforcer's body, killed, hits the ground (#4167). */
	| { readonly kind: 'crash'; readonly who: 'enforcer'; readonly at: Vec3 }
	/** A beam is on the ground here, this tick. */
	| { readonly kind: 'beam'; readonly who: 'enforcer'; readonly at: Vec3 };

export const TREMOR = {
	/** An Enforcer's foot (28 t): how hard (m of aim) inside `near`, and out to where it is felt at all (m). */
	step: { heavy: 1.4, near: 10, range: 320 },
	/** ...and its landing is this many times that. */
	land: 1.5,
	/** ...and all of it falling over, killed (#4167). */
	crash: 2.2,
	/** Any other's hard landing: one thump, for whoever is close by. */
	thump: { heavy: 1.3, near: 6, range: 45 },
	/** A landing is hard from this fast (m/s down): a drop of about a metre. */
	hard: 6,
	/** Its beam, right beside where it hits, and out to where it is felt (m): as near as a car feels a Destroid's round (#1735). */
	beam: { hit: 1.8, range: CAR_NEAR },
	/** What the Cyclone's armour feels of it all, against somebody on foot. */
	armour: 0.4
} as const;

/** Whether the ground there is sand: where the land has already turned to it. */
const onSand = ({ x, z }: Vec3) => sandAt(x, z) > 0.5;

/** How hard `t` shakes somebody on foot at `ear` (m of aim), before reduced motion. */
export function tremorShake(ear: Vec3, t: Tremor): number {
	const from = ({ heavy, near, range }: typeof TREMOR.step | typeof TREMOR.thump) =>
		footfallShake(ear, t.at, {
			...defaultFootShake,
			heavy,
			heavyRange: near,
			stepRange: range
		});
	if (t.kind === 'beam') {
		const { hit, range: hitRange } = TREMOR.beam;
		return hitShake(ear, t.at, false, { ...defaultFootShake, hit, hitRange });
	}
	if (t.kind === 'crash') return from(TREMOR.step) * TREMOR.crash;
	if (t.who === 'enforcer') return from(TREMOR.step) * (t.kind === 'land' ? TREMOR.land : 1);
	if (t.kind === 'step' || t.speed < TREMOR.hard || onSand(t.at)) return 0;
	return from(TREMOR.thump) * (1 + STOMP.landBoost * Math.min(1, t.speed / STOMP.landSpeed));
}

/**
 * The strongest of `tremors` as the player feels it: all of it on foot, all of
 * it fainter in the Cyclone's armour, and on the Cyclone only a beam (#1498, #1735)
 * and an Enforcer crashing down, one of the town's big moments (#1628, #4167).
 */
export function tremorFelt(
	run: Pick<Run, 'drive'>,
	ear: Vec3,
	tremors: readonly Tremor[] | undefined
): number {
	if (!tremors) return 0;
	const armoured = inArmour(run.drive);
	const riding = !!run.drive && !armoured;
	const felt = tremors
		.filter((t) => !riding || t.kind === 'beam' || t.kind === 'crash')
		.map((t) => tremorShake(ear, t));
	return Math.max(0, ...felt) * (armoured ? TREMOR.armour : 1);
}
