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
import { BOOM_CLIP, type BoomCast } from './chase';
import type { Box } from '../collision/proxy';
import { boomClear, SHOULDER } from '../onfoot/camera';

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

/** How far (m) from `from` the eye may stand on its way out to `to`, short of whatever is solid between them. */
export type Reach = (from: Vec3, to: Vec3) => number;

export interface MiaClearTuning {
	/** The swing goes on only where the eye keeps this far (m) from the wreck, so the wreck stays in the frame, not faded (#1090). */
	readonly nearest: number;
}

/** The machine is drawn whole from about 14 m off its middle (BODY_FADE.craft), the pilot from about 1.2 m, a car clears its own body at 4 m. */
export const MIA_CLEAR = {
	craft: { nearest: 14 },
	foot: { nearest: 1.2 },
	car: { nearest: 4 }
} as const satisfies Record<string, MiaClearTuning>;

/** A seat that starts nearer than `nearest` may come in to this share of its own boom on the way round. */
export const CLOSE_SLACK = 0.7;

/** The arc is checked every so many radians: 1.7 m of the chase seat's 33 m circle. */
const ARC_STEP = Math.PI / 60;

/**
 * `turnToKiller` kept out of the walls (#3090): the eye's whole way round is
 * checked against what is solid (`reach`) before it moves. Where a wall leaves
 * room, the eye comes in toward the wreck ahead of it and goes back out past
 * it, along a steady slope, so it never jumps. Where the wall would bring it
 * nearer than `nearest`, the swing stops short of it: the wreck stays in the
 * frame, with the killer's side as far round as there is room to look.
 *
 * It keeps no state: the way round is worked out from the view each frame.
 */
export function clearTurn<V extends TurnView & { pivot?: Vec3; shoulder?: Vec3 }>(
	view: V,
	mia: Mia | null,
	progress: number,
	reach: Reach,
	{ nearest }: MiaClearTuning
): V {
	if (!mia?.from || progress <= 0) return view;
	const full = killerAngle(view, mia.at, mia.from);
	if (Math.abs(full) < 1e-9) return view;
	const up = unitOf(view.up);
	const swing = (p: Vec3, angle: number): Vec3 => add(mia.at, turned(sub(p, mia.at), up, angle));
	// The boom's root: the walker's shoulder anchor (#4579), else the pilot's head on foot (#1152), else the machine.
	const root = view.shoulder ?? view.pivot ?? mia.at;
	const boom = length(sub(view.eye, swing(root, 0)));
	if (boom < 1e-6) return turnToKiller(view, mia, progress);
	const roomAt = (angle: number) =>
		Math.min(boom, reach(swing(root, angle), swing(view.eye, angle)));
	// A seat a wall had already brought in close may come in a little more, not stop where it is.
	const least = Math.min(nearest, boom * CLOSE_SLACK);

	// How far round there is room, and the room at each step of the way there.
	const steps = Math.ceil(Math.abs(full) / ARC_STEP);
	const rooms: number[] = [];
	while (rooms.length < steps) {
		const room = roomAt((full * (rooms.length + 1)) / steps);
		if (room < least) break;
		rooms.push(room);
	}
	const stop = (full * rooms.length) / steps;
	const angle = stop * Math.min(1, progress);

	// In to each narrow spot and out again on one slope, steep enough that the
	// swing starts from the seat as it is.
	const slope = Math.max(boom, ...rooms.map((room, i) => ((boom - room) * steps) / (i + 1)));
	const step = (Math.abs(angle / full) || 0) * steps;
	let out = boom;
	rooms.forEach((room, i) => {
		out = Math.min(out, room + (slope * Math.abs(i + 1 - step)) / steps);
	});
	// Between two steps a wall's edge may stand nearer than at either.
	out = Math.min(out, Math.max(least, roomAt(angle)));

	const pivot = swing(root, angle);
	const eye = swing(view.eye, angle);
	return {
		...view,
		eye: add(pivot, scale(sub(eye, pivot), out / boom)),
		target: swing(view.target, angle)
	};
}

/** The machine's reach: along a boom's cast, short of what it meets by the chase boom's margin (#864). */
export function boomReach(cast: BoomCast): Reach {
	return (from, to) => {
		const d = sub(to, from);
		const full = length(d);
		if (full < 1e-6) return full;
		const hit = cast(from, scale(d, 1 / full), full + BOOM_CLIP.margin);
		return hit === null ? full : Math.max(0, Math.min(full, hit - BOOM_CLIP.margin));
	};
}

/** The pilot's reach: the shoulder camera's own boom against the walls round them (core/onfoot/camera). */
export function wallReach(walls: readonly Box[], clear: number = SHOULDER.clear): Reach {
	return (from, to) => boomClear(from, to, walls, clear) * length(sub(to, from));
}
