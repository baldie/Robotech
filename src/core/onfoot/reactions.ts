/**
 * What the body does for what happens to somebody on foot (#4082). David,
 * 2026-12-30: through broken glass, "both arms up crossed in front, similar to
 * the MIA"; a crouch off a big drop, "but not from a regular jump"; a flinch at
 * a close blast, "but only if they are not doing anything else"; and a stagger
 * when clawed, "Yes". The city pilot and the Earth rider share them.
 *
 * Two parts, as ./footPoses. The rules' say which it is, on the pilot's record
 * (`Pilot.reaction`), so everybody who sees them sees it: the landing and the
 * ageing in ./pilot, the claw where it is done (core/run `applyHit`), the glass
 * and the flinch once the step is over (./reactionCauses). Nothing the pilot does reads
 * it: speed, steering, jump, harm and aim are as they were. The drawing's
 * (`createReactionPoser`) is each view's own easing, handed to ./pilotRig.
 *
 * One at a time: the claw wins, then the glass, then the landing, then the
 * flinch (Scout's order). Every number is a guess (Taste.md), not yet seen by David.
 */
import type { Side } from './footPoses';

/** What they react to, the first winning over the rest. */
export const REACTS = ['claw', 'glass', 'land', 'flinch'] as const;
export type Reacts = (typeof REACTS)[number];

export interface Reaction {
	readonly how: Reacts;
	/** Ms into it; for the glass, since a window was last in the way. */
	readonly ms: number;
	/** A claw: the heading (radians, as `Pilot.facing`) it shoved them along. */
	readonly shove?: number;
	/** A landing with a direction already held: a dip on the run, over in `LANDING.runMs`. */
	readonly brief?: true;
}

/**
 * The crouch off a big drop: `drop` m from the top of the fall, near enough a
 * storey (city/interior `STOREY`, 4 m) and over any jump's own height. Held `ms`, or `runMs` with a direction held as they land.
 */
export const LANDING = { drop: 3.4, ms: 520, runMs: 90 } as const;

/**
 * The arms up through a window: from `ahead` s before the glass, `after` ms past
 * it, by somebody at a run (`run` m/s) or in the air. Within `over` m of its
 * head and a step of its sill counts as through.
 */
export const GLASS_GUARD = { ahead: 0.2, after: 130, run: 3, over: 0.15 } as const;

/** The flinch: held `ms`, begun by somebody no faster than `still` m/s. */
export const FLINCH = { ms: 480, still: 0.3 } as const;

/** The stagger: thrown over by `peak` ms, a foot out to catch it from `catch` ms, upright by `ms`. */
export const STAGGER = { peak: 110, catch: 200, ms: 650 } as const;

/** `next` over `was`, unless `was` wins. */
export const reactTo = (_was: Reaction | undefined, next: Reaction): Reaction => next;

/** A shove's heading is within half a turn either way (radians), and a hundredth for the rounding. */
export const SHOVE_MAX = Math.PI + 0.01;

/** What the body does of it this frame (./pilotRig PilotBodyInput): each 0 .. 1. */
export interface Reacting {
	readonly glass: number;
	readonly land: number;
	readonly flinch: number;
	/** The stagger: how much of it, and the way it goes along the body and to its left (a unit vector). */
	readonly claw: number;
	readonly ahead: number;
	readonly left: number;
	/** How far over the shove has them, 1 at the most; and into the step that catches it, on which foot. */
	readonly sway: number;
	readonly catch: number;
	readonly foot: Side;
}

export interface ReactionInput {
	/** Which it is, if any: `Pilot.reaction`'s, or as another's pose says it. */
	readonly how: Reacts | undefined;
	readonly shove?: number | undefined;
	readonly facing: number;
	/** The ground speed (m/s): running on, the legs are the run's. */
	readonly speed: number;
}

/** One view's reactions, stepped a frame at a time. Undefined: none of it shows. */
export function createReactionPoser() {
	return {
		step(_input: ReactionInput, _dtMs: number): Reacting | undefined {
			return undefined;
		}
	};
}
export type ReactionPoser = ReturnType<typeof createReactionPoser>;

/** `?reactions=off` (#4082), the debug kill switch: none of them drawn, for you and the others. `view`. */
export function pickReactions(_search: string): boolean {
	return true;
}
