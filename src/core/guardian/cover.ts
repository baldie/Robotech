/**
 * Battloid crouches (#689, #1108). David: "Battloid mode is the full
 * expression of having transformed ... crouching, taking cover", then (#1108)
 * "remove the take cover option near buildings in battloid mode and just
 * allow the [player] to 'c' crouch". So the crouch is the pilot's own (#416):
 * C held, the pad's left stick pressed in (its LB turns a Battloid), the
 * thumb's Crouch button held on a phone. Held, it drops to one knee anywhere;
 * let go, or moving, stands it up again. Firing from the knee brings it up to
 * shoot, and it ducks back down `peekMs` after the trigger is let go: that is
 * the core move.
 *
 * The cover is whatever is really there. Kneeling lowers the pivot
 * (`footHeight`), and the pivot is what the enemies look at and shoot at
 * (guide/alert sees, guide/roam through, core/mind/regult look and onTarget),
 * so the city's own boxes between them and the machine hide it and stop its
 * rounds. While it kneels, a round that stopped short of it on the way in
 * does not count as a hit (core/death fireOnMachine), nor does a shell that
 * bursts on the far side of a wall. No wall need be near: nothing looks for
 * one (#1108 cut the take-cover prompt and its search, CutList.md).
 *
 * Ships standard; `?crouch=off` is the kill switch. Every number is a taste
 * guess (pacing, silhouettes), logged in Taste.md. Engine-free.
 */
import type { InputIntent } from '../input/intent';
import { groundInput } from '../input/strafe';
import type { ModeState } from './mode';

export interface CoverTuning {
	/** The pivot over the soles kneeling, off the `battloid` asset's legs as render/transform kneels them. */
	readonly footHeight: number;
	/** Seconds down onto the knee, and back up. */
	readonly downSeconds: number;
	readonly upSeconds: number;
	/** After the trigger is let go, ms before it ducks back down. */
	readonly peekMs: number;
}

export const defaultCoverTuning: CoverTuning = {
	footHeight: 7.66,
	downSeconds: 0.45,
	upSeconds: 0.3,
	peekMs: 600
};

/** `?crouch=off` (#689, #1108): the kill switch. Battloid's crouch is on unless it says off. */
export function pickCrouch(search: string): boolean {
	const raw = new URLSearchParams(search).get('crouch')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/** Battloid, stood all the way up, on its feet: the only form that kneels. */
export function canKneel(mode: ModeState | null): boolean {
	return !!mode && mode.form === 'battloid' && mode.stand >= 1 && mode.grounded;
}

/** Whether the player is moving the machine: walking, strafing or boosting. Turning is not: it aims. */
export function moving(intent: InputIntent): boolean {
	const steer = groundInput(intent);
	return Math.abs(intent.pitch) > 0.05 || Math.abs(steer.strafe) > 0.05 || intent.boost;
}

/**
 * The crouch after a step's input (#689, #1108): down while the crouch is
 * held, as on foot (#416); moving, letting go, or no longer a Battloid on its
 * feet stands it up; firing brings it up, and it ducks back `peekMs` after
 * the trigger is let go.
 */
export function stepCover(
	mode: ModeState,
	input: { readonly crouch: boolean; readonly firing: boolean; readonly intent: InputIntent },
	dtMs: number,
	tuning: CoverTuning
): ModeState {
	const cover = input.crouch && !moving(input.intent) && canKneel(mode);
	let peekMs = cover ? Math.max(0, (mode.peekMs ?? 0) - dtMs) : 0;
	if (cover && input.firing) peekMs = tuning.peekMs;
	if (cover === !!mode.cover && peekMs === (mode.peekMs ?? 0)) return mode;
	return { ...mode, cover, peekMs };
}

/**
 * Whether it wants to be down on its knee: crouched and not coming up to
 * shoot, or reaching in low (#701, ./reach: a doorway, rubble).
 */
export function kneelWanted(mode: ModeState): boolean {
	const covered = !!mode.cover && (mode.peekMs ?? 0) <= 0;
	return (covered || !!mode.reach?.low) && canKneel(mode);
}

/** The kneel's progress after `dt` seconds, 0 stood .. 1 on its knee. */
export function stepKneel(
	mode: ModeState,
	dt: number,
	tuning: CoverTuning | null | undefined
): number {
	const k = mode.crouch ?? 0;
	if (!tuning) return 0;
	return kneelWanted(mode)
		? Math.min(1, k + dt / tuning.downSeconds)
		: Math.max(0, k - dt / tuning.upSeconds);
}

/**
 * In cover (#689): a Battloid down on its knee, behind whatever is there. The
 * query the shield's recharge (#692) can read: being down may count as being
 * out of the fight.
 */
export function inCover(mode: ModeState | null | undefined): boolean {
	return !!mode?.cover && (mode.crouch ?? 0) >= 0.95;
}
