/**
 * Attention in a run (#4059): each Invid's own (./attention), a tick on from what it sensed at
 * the end of the last, and what a Scout does about it (./curiosity) while nothing older has a
 * claim on it. A tool puts it on a run that keeps evidence, with `withCuriosity`; without it
 * the Invid sense and do nothing about it (./index).
 */
import type { Run, RunRules } from '../../run';
import type { Rumble } from '../houseHarm';
import type { Heed, Scout } from '../scout';
import type { Act, Ended, Focus } from './attention';
import type { Curious, Option } from './curiosity';

/** What has a claim on one before any curiosity of its own, the first there is. */
export type Hold =
	'down' | 'sky' | 'knocked' | 'alert' | 'order' | 'falling house' | 'claw' | 'flight' | 'busy';

/** What one had its mind on in one step and did about it, where a tool asks (`CuriousPlan.tells`). */
export interface CuriousTold {
	readonly id: number;
	readonly kind: NonNullable<Scout['kind']> | 'scout';
	readonly focus: Focus | null;
	readonly hold: Hold | null;
	/** What it could have done, where it came to a choice this step. */
	readonly options?: readonly (Option & { readonly worth: number })[];
	/** What it settled on this step. */
	readonly chose?: Act;
	/** By its own senses alone, or because of others it saw: it would have done something else without them. */
	readonly by?: 'direct' | 'social';
	/** What it is about, and whether its body did that. */
	readonly doing: Act | null;
	readonly executed: boolean;
	readonly ended?: Ended;
	/** Where it really went, m on plan, and how far round it turned. */
	readonly moved: { readonly x: number; readonly z: number };
	readonly turned: number;
}

export interface CuriousPlan {
	/** A `CuriousTable` as a file has it. Absent: the hand-set reference. */
	readonly table?: unknown;
	readonly tells?: true;
}
export interface Curiosity {
	readonly weights: Curious;
	readonly tells: boolean;
	readonly code: typeof CURIOUS_CODE;
}

/** Everybody's attention for one step. */
export interface Attending {
	/** The Invid with theirs a tick on, in the order they came. */
	readonly scouts: readonly Scout[];
	/** What each Scout is to do about it, for ../scout `stepScout`. */
	readonly heeds: readonly (Heed | undefined)[];
	/** Number `k` as its own step left it, turned to what it looks at: for those that are no Scout. */
	turned(k: number, now: Scout): Scout;
	/** What each went by, given how the step left them. */
	told(now: readonly Scout[]): readonly CuriousTold[] | undefined;
}

function attending(
	run: Run,
	rules: RunRules,
	rumbles: readonly Rumble[] | undefined,
	fallen: ((building: number) => boolean) | undefined
): Attending | undefined {
	void [run, rules, rumbles, fallen];
	return undefined;
}

export const CURIOUS_CODE = { attending } as const;

/** `rules`, which must keep evidence (./index `withColony`), with `plan`; the same `rules`, and why, where it is not right. */
export function withCuriosity(
	rules: RunRules,
	plan: CuriousPlan = {}
): { readonly rules: RunRules; readonly why: string | null } {
	void plan;
	return { rules, why: null };
}
