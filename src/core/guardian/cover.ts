/**
 * Battloid takes cover (#689, slice 1). David: "Battloid mode is the full
 * expression of having transformed ... crouching, taking cover". Up against
 * a wall, a podium, a pylon or a building's corner, the context button (G,
 * the pad's B, the Get out slot on a phone: one Use button, David's comment
 * on #689) drops it to one knee behind it; the same press, or moving, stands
 * it up again. Firing from cover brings it up to shoot, and it ducks back
 * down `peekMs` after the trigger is let go: that is the core move.
 *
 * The cover is real. Kneeling lowers the pivot (`footHeight`), and the pivot
 * is what the enemies look at and shoot at (guide/alert sees, guide/roam
 * through, core/mind/regult look and onTarget), so the city's own boxes
 * between them and the machine hide it and stop its rounds. While it kneels,
 * a round that stopped short of it on the way in does not count as a hit
 * (core/death fireOnMachine), nor does a shell that bursts on the far side of
 * the wall.
 *
 * A parked car is 1.6 m tall and a kneeling Battloid nearly 10 m: no car hides
 * it, so a car is not offered as cover. Car cover is flipping one onto its
 * side (#704, ./flipCar): the button reads Flip car facing one.
 *
 * Ships standard; `?crouch=off` is the kill switch. Every number is a taste
 * guess (pacing, silhouettes), logged in Taste.md. Engine-free.
 */
import type { Box } from '../collision/proxy';
import type { InputIntent } from '../input/intent';
import { groundInput } from '../input/strafe';
import { rotateVector, type Vec3 } from '../math';
import type { ModeState } from './mode';

export interface CoverTuning {
	/** The pivot over the soles kneeling, off the `battloid` asset's legs as render/transform kneels them. */
	readonly footHeight: number;
	/** Seconds down onto the knee, and back up. */
	readonly downSeconds: number;
	readonly upSeconds: number;
	/** After the trigger is let go, ms before it ducks back down. */
	readonly peekMs: number;
	/** How near (m, pivot to the nearest face, level) cover must be to be taken. */
	readonly reach: number;
	/** Within this many degrees of where it faces: the one in front is what Use takes (David). */
	readonly facing: number;
	/** Cover stands at least this tall over the soles, metres: enough to hide a knee and a chest. */
	readonly minHeight: number;
	/** And at least this wide one way, metres: a lamp post or a signal pole is not cover; a pylon is. */
	readonly minWidth: number;
}

export const defaultCoverTuning: CoverTuning = {
	footHeight: 7.66,
	downSeconds: 0.45,
	upSeconds: 0.3,
	peekMs: 600,
	reach: 11,
	facing: 80,
	minHeight: 6,
	minWidth: 2.5
};

/** `?crouch=off` (#689): the kill switch. Cover is on unless it says off. */
export function pickCrouch(search: string): boolean {
	const raw = new URLSearchParams(search).get('crouch')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/** A box's half extents along the world axes (exact for level boxes, generous for turned ones). */
function extent(b: Box): Vec3 {
	const along = (axis: Vec3) => {
		const v = rotateVector(b.orientation, axis);
		return { x: Math.abs(v.x), y: Math.abs(v.y), z: Math.abs(v.z) };
	};
	const ax = along({ x: b.half.x, y: 0, z: 0 });
	const ay = along({ x: 0, y: b.half.y, z: 0 });
	const az = along({ x: 0, y: 0, z: b.half.z });
	return { x: ax.x + ay.x + az.x, y: ax.y + ay.y + az.y, z: ax.z + ay.z + az.z };
}

/**
 * Whether something solid to take cover behind stands in front of a machine
 * whose pivot is at `at`, soles at `soles`, facing `forward` (level, unit):
 * a box standing on its street (from no higher than a step over the soles),
 * at least `minHeight` tall over them and `minWidth` across, its nearest face inside `reach` and
 * inside `facing` degrees of the nose.
 */
export function coverAhead(
	boxes: readonly Box[],
	at: Vec3,
	soles: number,
	forward: { readonly x: number; readonly z: number },
	tuning: CoverTuning
): boolean {
	return coverFacing(boxes, at, soles, forward, tuning) !== null;
}

/**
 * As `coverAhead`, how squarely the machine faces its best cover: the cosine
 * off its nose of the nearest, most nearly ahead, or null for none. Weighed
 * against a car to flip (#704): the one faced wins (David).
 */
export function coverFacing(
	boxes: readonly Box[],
	at: Vec3,
	soles: number,
	forward: { readonly x: number; readonly z: number },
	tuning: CoverTuning
): number | null {
	const cos = Math.cos((tuning.facing * Math.PI) / 180);
	let best: number | null = null;
	for (const b of boxes) {
		const r = extent(b);
		if (b.center.y + r.y < soles + tuning.minHeight || b.center.y - r.y > soles + 2) continue;
		if (2 * Math.max(r.x, r.z) < tuning.minWidth) continue;
		// The nearest point of its footprint.
		const nx = Math.max(b.center.x - r.x, Math.min(at.x, b.center.x + r.x));
		const nz = Math.max(b.center.z - r.z, Math.min(at.z, b.center.z + r.z));
		const dx = nx - at.x;
		const dz = nz - at.z;
		const d = Math.hypot(dx, dz);
		if (d > tuning.reach) continue;
		// Standing inside its footprint is not cover; it is a roof or a floor.
		if (d < 1e-6) continue;
		const c = (dx * forward.x + dz * forward.z) / d;
		if (c >= cos && (best === null || c > best)) best = c;
	}
	return best;
}

/** Battloid, stood all the way up, on its feet: the only form that takes cover. */
export function canKneel(mode: ModeState | null): boolean {
	return !!mode && mode.form === 'battloid' && mode.stand >= 1 && mode.grounded;
}

/**
 * What the context button does about cover now: take it, stand up out of it,
 * flip the car in front onto its side for cover (#704, run coverNow), or nothing.
 */
export type CoverOffer = 'cover' | 'rise' | 'flip' | null;

/**
 * The context button's cover offer (#689) for a machine at `at` (its pivot)
 * facing as `orientation`'s nose: `rise` while it is in cover, `cover` with
 * cover in front of a Battloid on its feet, else null.
 */
export function coverOffer(
	mode: ModeState | null,
	at: Vec3,
	forward: Vec3,
	boxes: readonly Box[],
	footHeight: number,
	tuning: CoverTuning | null | undefined
): CoverOffer {
	if (!tuning || !canKneel(mode)) return null;
	if (mode!.cover) return 'rise';
	const flat = Math.hypot(forward.x, forward.z);
	if (flat < 1e-6) return null;
	const f = { x: forward.x / flat, z: forward.z / flat };
	return coverAhead(boxes, at, at.y - footHeight, f, tuning) ? 'cover' : null;
}

/** Whether the player is moving the machine: walking, strafing or boosting. Turning is not: it aims. */
export function moving(intent: InputIntent): boolean {
	const steer = groundInput(intent);
	return Math.abs(intent.pitch) > 0.05 || Math.abs(steer.strafe) > 0.05 || intent.boost;
}

/**
 * The cover state after a step's input (#689): the press takes cover (or
 * leaves it); moving, or no longer a Battloid on its feet, leaves it; firing
 * brings it up, and it ducks back `peekMs` after the trigger is let go.
 */
export function stepCover(
	mode: ModeState,
	input: { readonly press: CoverOffer; readonly firing: boolean; readonly intent: InputIntent },
	dtMs: number,
	tuning: CoverTuning
): ModeState {
	let cover = !!mode.cover;
	// Flipping a car (#704) braces down onto the knee beside it, as taking cover does.
	if (input.press === 'cover' || input.press === 'flip') cover = true;
	else if (input.press === 'rise') cover = false;
	if (cover && (moving(input.intent) || !canKneel(mode))) cover = false;
	let peekMs = cover ? Math.max(0, (mode.peekMs ?? 0) - dtMs) : 0;
	if (cover && input.firing) peekMs = tuning.peekMs;
	if (cover === !!mode.cover && peekMs === (mode.peekMs ?? 0)) return mode;
	return { ...mode, cover, peekMs };
}

/**
 * Whether it wants to be down on its knee: in cover and not coming up to
 * shoot, reaching in low (#701, ./reach: a doorway, rubble), or bracing for a
 * car it picks up (#702, ./throwCar).
 */
export function kneelWanted(mode: ModeState): boolean {
	const covered = !!mode.cover && (mode.peekMs ?? 0) <= 0;
	return (covered || !!mode.reach?.low || !!mode.lift?.kneel) && canKneel(mode);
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
 * In cover (#689): a Battloid down on its knee behind something. The query
 * the shield's recharge (#692) can read: being in cover may count as being
 * out of the fight.
 */
export function inCover(mode: ModeState | null | undefined): boolean {
	return !!mode?.cover && (mode.crouch ?? 0) >= 0.95;
}
