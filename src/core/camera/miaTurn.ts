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
import { MIA_TIMELINE, type Mia, type MiaTimeline } from '../death/death';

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

/**
 * Ms of what the player sees since the blow (#460): the first `slowMs` of
 * run clock play at `slowScale`, then the frame holds and real time runs on.
 */
export function miaScreenMs(ms: number, t: MiaTimeline = MIA_TIMELINE): number {
	return ms < t.slowMs ? ms / t.slowScale : t.slowMs / t.slowScale + (ms - t.slowMs);
}

/** How far through the swing, 0 to 1, eased; `reduced` (reduced motion) is a cut: all of it at once. */
export function miaTurnProgress(
	ms: number | null,
	reduced = false,
	tuning: MiaTurnTuning = MIA_TURN,
	t: MiaTimeline = MIA_TIMELINE
): number {
	if (ms === null) return 0;
	if (reduced) return 1;
	const k = Math.min(1, Math.max(0, miaScreenMs(ms, t) / tuning.turnMs));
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
