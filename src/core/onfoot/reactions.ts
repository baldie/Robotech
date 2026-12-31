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
import { approach, smoothstep } from '../math';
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

const LASTS: Readonly<Record<Reacts, number>> = {
	claw: STAGGER.ms,
	glass: GLASS_GUARD.after,
	land: LANDING.ms,
	flinch: FLINCH.ms
};

const rank = (r: Reaction) => REACTS.indexOf(r.how);

/** `next` over `was`, unless `was` wins. */
export const reactTo = (was: Reaction | undefined, next: Reaction): Reaction =>
	was && rank(was) < rank(next) ? was : next;

/** `was` a step on. `pushes`: a direction is pressed, which ends a landing or a flinch at once. */
export function reactionOn(
	was: Reaction | undefined,
	grounded: boolean,
	pushes: boolean,
	dtMs: number
): Reaction | undefined {
	if (!was) return undefined;
	const { how, brief } = was;
	if ((how === 'land' || how === 'flinch') && (!grounded || (pushes && !brief))) return undefined;
	const ms = was.ms + dtMs;
	return ms < (brief ? LANDING.runMs : LASTS[how]) ? { ...was, ms } : undefined;
}

/** What a landing `fell` m down does: nothing, off an ordinary jump. */
export const landingOf = (fell: number | null, pushes: boolean): Reaction | undefined =>
	fell !== null && fell >= LANDING.drop
		? { how: 'land', ms: 0, ...(pushes ? { brief: true as const } : {}) }
		: undefined;

/** A shove's heading is within half a turn either way (radians), and a hundredth for the rounding. */
export const SHOVE_MAX = Math.PI + 0.01;

/** `r` as others are told of it (core/net): which it is, and a claw's shove, to a hundredth. */
export const reactionSeen = (
	r: Reaction | undefined
): { readonly reacts?: Reacts; readonly shove?: number } =>
	r
		? {
				reacts: r.how,
				...(r.how === 'claw' ? { shove: Math.round((r.shove ?? 0) * 100) / 100 } : {})
			}
		: {};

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

/** Seconds each goes in and out over, about a third of the way. */
const EASE: Readonly<Record<Reacts, { readonly in: number; readonly out: number }>> = {
	claw: { in: 0.025, out: 0.07 },
	glass: { in: 0.035, out: 0.07 },
	land: { in: 0.03, out: 0.08 },
	flinch: { in: 0.035, out: 0.1 }
};
/** A landing on the run goes this much of the way down. */
const ON_THE_RUN = 0.45;

/** One view's reactions, stepped a frame at a time. Undefined: none of it shows. */
export function createReactionPoser() {
	const k: Record<Reacts, number> = { claw: 0, glass: 0, land: 0, flinch: 0 };
	let was: Reacts | undefined;
	let shove = 0;
	let ms = 0;
	return {
		step(input: ReactionInput, dtMs: number): Reacting | undefined {
			const { how, facing, speed } = input;
			if (how === 'claw' && was !== 'claw') ms = 0;
			else ms += dtMs;
			if (how === 'claw') shove = input.shove ?? shove;
			was = how;
			for (const r of REACTS) {
				const to = r !== how ? 0 : r === 'land' && speed > 1.5 ? ON_THE_RUN : 1;
				k[r] = approach(k[r], to, dtMs, to > k[r] ? EASE[r].in : EASE[r].out);
				if (k[r] < 0.005 && !to) k[r] = 0;
			}
			if (!REACTS.some((r) => k[r] > 0)) return undefined;
			const S = STAGGER;
			const ahead = Math.cos(shove - facing);
			// The left is against ./pilot rightOf, as ./footPoses has it.
			const left = -Math.sin(shove - facing);
			const falls = smoothstep(0, S.peak, ms) * (1 - smoothstep(S.peak, S.catch + 160, ms));
			const caught =
				smoothstep(S.catch, S.catch + 130, ms) * (1 - smoothstep(S.ms - 170, S.ms, ms));
			return {
				...k,
				ahead,
				left,
				sway: falls,
				catch: caught * (1 - smoothstep(2.5, 4.5, speed)),
				foot: Math.abs(left) > 0.4 ? (left > 0 ? 'L' : 'R') : 'L'
			};
		}
	};
}
export type ReactionPoser = ReturnType<typeof createReactionPoser>;

/** `?reactions=off` (#4082), the debug kill switch: none of them drawn, for you and the others. `view`. */
export function pickReactions(search: string): boolean {
	const raw = new URLSearchParams(search).get('reactions')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}
