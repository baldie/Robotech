/**
 * The MIA camera turns to the killer (#771, David: "MIA screen should always
 * turn to show where the killing blast came from if it was from an intruder").
 *
 * The run freezes on the killing blow, so the view the player was flying stays
 * put; this swings that view, rigidly, about the machine (or the pilot) that
 * died, until it faces where the intruder's shot was fired from, so the last
 * thing seen is who did it. Only about the vertical: the horizon never tilts.
 * It is a pure function of the ms since the blow, so it needs no state and
 * runs on through the freeze.
 *
 * Standard; `?miaturn=off` is the kill switch (core/death pickMiaTurn).
 * Engine-free.
 */
import { add, cross, dot, length, scale, sub, type Vec3 } from '../math';
import type { Mia } from '../death/death';
import type { BoomCast } from './chase';

/** A look: where the eye is, what it looks at, and which way is up. */
export interface TurnView {
	eye: Vec3;
	target: Vec3;
	up: Vec3;
}

export interface MiaTurnTuning {
	/** Screen time the swing takes, ms: about the slow blow and the ink draining, done as the stamp lands. */
	readonly turnMs: number;
}

export const MIA_TURN: MiaTurnTuning = { turnMs: 1400 };

/** How far through the swing, 0 to 1, eased; `reduced` (reduced motion) is a cut: all of it at once. */
export function miaTurnProgress(
	ms: number | null,
	reduced = false,
	tuning: MiaTurnTuning = MIA_TURN
): number {
	if (ms === null) return 0;
	if (reduced) return 1;
	// The sim clock is what the player sees (#1604): the slow motion is the screen's only.
	const k = Math.min(1, Math.max(0, ms / tuning.turnMs));
	return k * k * (3 - 2 * k);
}

/** The side of `v` that lies in the plane square to the unit `up`. */
function flat(v: Vec3, up: Vec3): Vec3 {
	return sub(v, scale(up, dot(v, up)));
}

/** `v` turned `angle` radians about the unit axis `up` (Rodrigues). */
function turned(v: Vec3, up: Vec3, angle: number): Vec3 {
	const c = Math.cos(angle);
	const s = Math.sin(angle);
	return add(add(scale(v, c), scale(cross(up, v), s)), scale(up, dot(up, v) * (1 - c)));
}

/**
 * The angle, about `view.up`, that points the view's heading at `from` as seen
 * from where the machine died; 0 when the heading or the shooter is straight
 * above or on top of it, where no turn means anything.
 */
export function killerAngle(view: TurnView, at: Vec3, from: Vec3): number {
	const up = unitOf(view.up);
	const heading = flat(sub(view.target, view.eye), up);
	const wanted = flat(sub(from, at), up);
	if (length(heading) < 1e-6 || length(wanted) < 1e-6) return 0;
	return Math.atan2(dot(cross(heading, wanted), up), dot(heading, wanted));
}

/**
 * The view `progress` of the way round to the killer. The eye and its target
 * swing together about the vertical through `mia.at`; no killer in `mia.from`
 * (a crash, a collapse, one's own blast) leaves the view as it is.
 */
export function turnToKiller<V extends TurnView>(view: V, mia: Mia | null, progress: number): V {
	if (!mia?.from || progress <= 0) return view;
	const angle = killerAngle(view, mia.at, mia.from) * Math.min(1, progress);
	if (Math.abs(angle) < 1e-9) return view;
	const up = unitOf(view.up);
	const swing = (p: Vec3): Vec3 => add(mia.at, turned(sub(p, mia.at), up, angle));
	return { ...view, eye: swing(view.eye), target: swing(view.target) };
}

function unitOf(v: Vec3): Vec3 {
	const n = length(v);
	return n > 1e-9 ? scale(v, 1 / n) : { x: 0, y: 1, z: 0 };
}

/** How far (m) the eye may stand from `from` on its way out to `to`, short of whatever is solid between them. */
export type Reach = (from: Vec3, to: Vec3) => number;

/** `turnToKiller` kept out of the walls (#3090). Stub: the swing is not yet checked. */
export function clearTurn<V extends TurnView & { pivot?: Vec3 }>(
	view: V,
	mia: Mia | null,
	progress: number,
	_reach: Reach,
	_tuning: { readonly nearest: number }
): V {
	return turnToKiller(view, mia, progress);
}

/** The nearest the eye comes to the wreck, metres, by what died. */
export const MIA_CLEAR = { craft: { nearest: 0 }, foot: { nearest: 0 } } as const;

/** The reach along a boom's cast (the machine's). Stub. */
export function boomReach(_cast: BoomCast): Reach {
	return () => Infinity;
}
