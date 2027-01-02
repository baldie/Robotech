import type { FlightState } from '../flight/model';
import {
	CHAMFER_NORMALS,
	chamferCut,
	rayBox,
	raycast,
	slopePlane,
	underSlope,
	type Box
} from '../collision/proxy';
import { decay, dot, rotateVector, slerp, type Quat, type Vec3 } from '../math';
import type { CameraZoom } from './zoom';

export function interpolatePose(
	previous: FlightState,
	current: FlightState,
	alpha: number
): FlightState {
	const a = previous.position;
	const b = current.position;
	return {
		position: {
			x: a.x + (b.x - a.x) * alpha,
			y: a.y + (b.y - a.y) * alpha,
			z: a.z + (b.z - a.z) * alpha
		},
		orientation: slerp(previous.orientation, current.orientation, alpha),
		speed: previous.speed + (current.speed - previous.speed) * alpha
	};
}

export interface ChaseView {
	eye: Vec3;
	target: Vec3;
	up: Vec3;
	boomOrientation: Quat;
	/**
	 * How far the lens is zoomed in: the field of view is the scene's own
	 * divided by this. Absent is 1. Only the arrival's hold sets it (#343).
	 */
	zoom?: number;
	/**
	 * The point the boom hangs from, on the eye's side of every wall (#1152):
	 * the hold's clip (core/camera/hull keepInHull) brings the eye in from
	 * here. Absent, the target is. On foot the target is an aim point 12 m
	 * ahead, which can be through a wall, so the foot camera sets the head.
	 */
	pivot?: Vec3;
	/**
	 * The elevated / over-the-shoulder anchor `clipBoom` pulls the eye toward
	 * before collapsing to `from` (#4579): Guardian keeps its height above the
	 * fuselage and Battloid keeps its right-shoulder framing when backed up to
	 * a wall, rather than collapsing straight into the pivot. Absent: `from`.
	 */
	shoulder?: Vec3;
}

/**
 * The chase seat: the eye sits this far behind the craft along the boom and
 * this far above it along the camera's up. The intro's deck move ends here
 * (core/intro/launch SEAT), so the throw needs no cut.
 */
export const CHASE_BOOM = { back: 32, up: 8 } as const;

/**
 * First-person Fighter cockpit eye (#3396): ahead along the nose and up over
 * the craft's pivot, looking straight down the nose along `pose.orientation`.
 * Taste guess (pacing, Taste.md).
 */
export const FIGHTER_COCKPIT = { ahead: 2.5, up: 1.4, aimAhead: 100 } as const;

/** First-person view from the Fighter's cockpit (#3396): moves rigidly with the craft. */
export function cockpitCamera(pose: FlightState): ChaseView {
	const forward = rotateVector(pose.orientation, { x: 0, y: 0, z: 1 });
	const up = rotateVector(pose.orientation, { x: 0, y: 1, z: 0 });
	const { x, y, z } = pose.position;
	const { ahead, up: lift, aimAhead } = FIGHTER_COCKPIT;
	const eye = {
		x: x + ahead * forward.x + lift * up.x,
		y: y + ahead * forward.y + lift * up.y,
		z: z + ahead * forward.z + lift * up.z
	};
	return {
		eye,
		target: {
			x: eye.x + aimAhead * forward.x,
			y: eye.y + aimAhead * forward.y,
			z: eye.z + aimAhead * forward.z
		},
		up,
		boomOrientation: pose.orientation,
		pivot: { x, y, z }
	};
}

export function chaseCamera(
	pose: FlightState,
	previous: ChaseView | null,
	dtMs: number,
	lagSeconds: number,
	zoom?: CameraZoom
): ChaseView {
	if (zoom?.firstPerson) return cockpitCamera(pose);
	// Damp the boom around the ship. Translating the ship always translates the camera
	// immediately, preserving framing even at full boost.
	// Limit the initial arc before damping. This bounds framing through high-rate loops
	// and preserves the exponential response when a display frame is subdivided.
	const remaining = decay(dtMs, lagSeconds);
	const boomOrientation = previous
		? slerp(pose.orientation, previous.boomOrientation, remaining, Math.PI / 20)
		: pose.orientation;
	const forward = rotateVector(boomOrientation, { x: 0, y: 0, z: 1 });
	const craftUp = rotateVector(pose.orientation, { x: 0, y: 1, z: 0 });
	// The world rolls (#84 = A): the camera's up is the craft's own, squared to
	// the boom, so a roll turns the horizon and the airframe stays upright on screen.
	const along = dot(craftUp, forward);
	const projected = {
		x: craftUp.x - along * forward.x,
		y: craftUp.y - along * forward.y,
		z: craftUp.z - along * forward.z
	};
	const length = Math.hypot(projected.x, projected.y, projected.z);
	const up =
		length > 0.00001
			? { x: projected.x / length, y: projected.y / length, z: projected.z / length }
			: craftUp;
	const { x, y, z } = pose.position;
	const scale = zoom?.scale ?? 1;
	const back = CHASE_BOOM.back * scale;
	const lift = CHASE_BOOM.up * scale;
	return {
		eye: {
			x: x - back * forward.x + lift * up.x,
			y: y - back * forward.y + lift * up.y,
			z: z - back * forward.z + lift * up.z
		},
		target: pose.position,
		up,
		boomOrientation
	};
}

/**
 * How far along a ray (`direction` a unit vector) it first meets something
 * solid, up to `maxDistance`; null if nothing. As core/collision/proxy's raycast.
 */
export type BoomCast = (origin: Vec3, direction: Vec3, maxDistance: number) => number | null;

export interface BoomClipTuning {
	/** How far short of the wall the eye stops, metres: the near plane stays out of it. */
	readonly margin: number;
	/** The eye comes no nearer the craft than this, metres, so the craft stays readable. */
	readonly nearest: number;
	/** How slowly the boom eases back out once the space opens, seconds (a time constant). Taste call. */
	readonly easeOutSeconds: number;
}

/**
 * The boom at walls (#864). The ease out is a pacing guess (Taste.md): long
 * enough not to pump along a row of pillars, short enough to have the seat
 * back within a second or so of leaving a canyon.
 */
export const BOOM_CLIP: BoomClipTuning = { margin: 1.5, nearest: 3, easeOutSeconds: 0.45 };

/**
 * Clip tuning when the cast already carries its own perpendicular wall
 * clearance (padded `boxCaster` + `hullCast`, #4579): no extra along-ray
 * margin and no nearest floor that could push the eye back into a wall.
 */
export const PADDED_BOOM_CLIP: BoomClipTuning = {
	margin: 0,
	nearest: 0,
	easeOutSeconds: BOOM_CLIP.easeOutSeconds
};

export interface BoomClip {
	readonly view: ChaseView;
	/** The boom's reach this frame, craft to eye, metres: hand it back next frame. */
	readonly reach: number;
}

/**
 * The chase camera kept out of the city (#864): when something solid lies on
 * the line from `from` (the craft) to the eye, the eye comes in along that
 * line to just short of it. In at once, so it never sits inside a wall even
 * for a frame; back out eased, so a row of pillars does not pump it. `held`
 * is last frame's reach, null after a cut (the eye then takes the line as it
 * is). The target shifts by the same offset as the eye (#4578), so pulling in
 * moves the camera closer without swinging the view or magnifying jolts, and
 * `pivot` keeps `from` so `keepInHull` never marches from a shifted target.
 */
export function clipBoom(
	view: ChaseView,
	from: Vec3,
	cast: BoomCast,
	held: number | null,
	dtMs: number,
	t: BoomClipTuning = BOOM_CLIP
): BoomClip {
	// If the seat names a shoulder anchor (#4579), keep the anchor clear of walls
	// from `from`, then shorten only the boom behind `anchor`.
	const shoulder = view.shoulder ?? from;
	let anchor = shoulder;
	if (view.shoulder) {
		const sdx = shoulder.x - from.x;
		const sdy = shoulder.y - from.y;
		const sdz = shoulder.z - from.z;
		const sLen = Math.hypot(sdx, sdy, sdz);
		if (sLen > 1e-6) {
			const sDir = { x: sdx / sLen, y: sdy / sLen, z: sdz / sLen };
			const sHit = cast(from, sDir, sLen + t.margin);
			if (sHit !== null) {
				const keep = Math.min(sLen, Math.max(0, sHit - t.margin));
				if (keep < sLen - 1e-9) {
					anchor = {
						x: from.x + sDir.x * keep,
						y: from.y + sDir.y * keep,
						z: from.z + sDir.z * keep
					};
				}
			}
		}
	}
	const dx = view.eye.x - shoulder.x;
	const dy = view.eye.y - shoulder.y;
	const dz = view.eye.z - shoulder.z;
	const full = Math.hypot(dx, dy, dz);
	if (full < 1e-6) {
		if (anchor === shoulder) return { view, reach: full };
		const sx = anchor.x - view.eye.x;
		const sy = anchor.y - view.eye.y;
		const sz = anchor.z - view.eye.z;
		return {
			view: {
				...view,
				eye: anchor,
				target: { x: view.target.x + sx, y: view.target.y + sy, z: view.target.z + sz },
				pivot: view.pivot ?? from,
				...(view.shoulder ? { shoulder: anchor } : {})
			},
			reach: 0
		};
	}
	const direction = { x: dx / full, y: dy / full, z: dz / full };
	const hit = cast(anchor, direction, full + t.margin);
	// When pulling toward a shoulder anchor, `anchor` is already off the pivot, so
	// `t.nearest` must not push the eye past the wall behind the shoulder (#4579).
	const floor = view.shoulder ? 0 : Math.min(t.nearest, full);
	const allowed = hit === null ? full : Math.min(full, Math.max(floor, hit - t.margin));
	const reach =
		held === null || allowed <= held
			? allowed
			: allowed - (allowed - held) * decay(dtMs, t.easeOutSeconds);
	if (anchor === shoulder && reach >= full - 1e-9) return { view, reach: full };
	const eye = {
		x: anchor.x + direction.x * reach,
		y: anchor.y + direction.y * reach,
		z: anchor.z + direction.z * reach
	};
	const sx = eye.x - view.eye.x;
	const sy = eye.y - view.eye.y;
	const sz = eye.z - view.eye.z;
	return {
		view: {
			...view,
			eye,
			target: {
				x: view.target.x + sx,
				y: view.target.y + sy,
				z: view.target.z + sz
			},
			pivot: view.pivot ?? from,
			...(view.shoulder ? { shoulder: anchor } : {})
		},
		reach
	};
}

/** Grid cell for boxCaster, metres: a boom is about 32 m, so a cast reads a few cells. */
const CAST_CELL = 50;
/** A box wider than this many cells (the hold's slabs) is read by every cast. */
const CAST_WIDE = 8;
const BOX_AXES = ['x', 'y', 'z'] as const;

/**
 * Ray against a single box grown outward by `pad` perpendicular to every face
 * (including sloped roofs, chamfered corners and planar cuts, #4579). Keeps
 * grazing rays a full `pad` metres square off the wall instead of only along
 * the ray. When `origin` already lies in the pad shell without entering the
 * unpadded box (e.g. a landed craft over the street), a ray moving strictly
 * away from the box is allowed to leave it.
 */
function rayBoxPadded(
	b: Box,
	origin: Vec3,
	direction: Vec3,
	maxDistance: number,
	pad: number
): number | null {
	const q = b.orientation;
	const inv = { x: -q.x, y: -q.y, z: -q.z, w: q.w };
	const o = rotateVector(inv, {
		x: origin.x - b.center.x,
		y: origin.y - b.center.y,
		z: origin.z - b.center.z
	});
	const d = rotateVector(inv, direction);
	let near = -Infinity;
	let far = maxDistance;
	for (const a of BOX_AXES) {
		const h = b.half[a] + pad;
		if (Math.abs(d[a]) < 1e-12) {
			if (o[a] < -h || o[a] > h) return null;
			continue;
		}
		let t0 = (-h - o[a]) / d[a];
		let t1 = (h - o[a]) / d[a];
		if (t0 > t1) [t0, t1] = [t1, t0];
		if (t0 > near) near = t0;
		if (t1 < far) far = t1;
		if (near > far) return null;
	}
	const plane = slopePlane(b);
	if (plane) {
		const [lo, hi] = underSlope({ normal: plane.normal, offset: plane.offset + pad }, o, d);
		near = Math.max(near, lo);
		far = Math.min(far, hi);
		if (near > far) return null;
	}
	const cut = chamferCut(b);
	if (cut > 0) {
		const offset = (b.half.x + b.half.z - cut) * Math.SQRT1_2 + pad;
		for (const normal of CHAMFER_NORMALS) {
			const [lo, hi] = underSlope({ normal, offset }, o, d);
			near = Math.max(near, lo);
			far = Math.min(far, hi);
			if (near > far) return null;
		}
	}
	for (const c of b.cuts ?? []) {
		const [lo, hi] = underSlope({ normal: c.normal, offset: c.offset + pad }, o, d);
		near = Math.max(near, lo);
		far = Math.min(far, hi);
		if (near > far) return null;
	}
	if (far < 0) return null;
	if (near > 0) return near <= maxDistance ? near : null;
	if (rayBox(b, origin, direction, maxDistance) !== null) return 0;
	const gap = (p: Vec3) => {
		let out = Math.hypot(
			Math.max(-b.half.x - p.x, 0, p.x - b.half.x),
			Math.max(-b.half.y - p.y, 0, p.y - b.half.y),
			Math.max(-b.half.z - p.z, 0, p.z - b.half.z)
		);
		if (plane) out = Math.max(out, dot(plane.normal, p) - plane.offset);
		if (cut > 0) {
			const off = (b.half.x + b.half.z - cut) * Math.SQRT1_2;
			for (const n of CHAMFER_NORMALS) out = Math.max(out, dot(n, p) - off);
		}
		for (const c of b.cuts ?? []) out = Math.max(out, dot(c.normal, p) - c.offset);
		return out;
	};
	const d0 = gap(o);
	const d1 = gap({ x: o.x + d.x * 0.01, y: o.y + d.y * 0.01, z: o.z + d.z * 0.01 });
	return d1 < d0 - 1e-6 ? 0 : null;
}

/**
 * A BoomCast over fixed boxes (the city's solids). Hundreds of boxes are too
 * many to test every frame, so they are filed once by the grid cells their
 * footprint covers, and a cast tests only the boxes in the cells its segment
 * crosses. A box is read live at each cast, so one sunk in place (a fallen
 * building, #581) is seen sunk: its footprint, the filing, does not move.
 * With `pad > 0` (#4579), every face is grown outward by `pad` metres so a
 * ray keeps that clearance square to walls even at grazing angles.
 */
export function boxCaster(boxes: readonly Box[], pad = 0): BoomCast {
	const cells = new Map<number, Box[]>();
	const wide: Box[] = [];
	const key = (i: number, k: number) => (i + 32768) * 65536 + (k + 32768);
	const AXES = ['x', 'z'] as const;
	for (const b of boxes) {
		const ax = rotateVector(b.orientation, { x: b.half.x, y: 0, z: 0 });
		const ay = rotateVector(b.orientation, { x: 0, y: b.half.y, z: 0 });
		const az = rotateVector(b.orientation, { x: 0, y: 0, z: b.half.z });
		const [rx, rz] = AXES.map((a) => Math.abs(ax[a]) + Math.abs(ay[a]) + Math.abs(az[a]) + pad) as [
			number,
			number
		];
		const i0 = Math.floor((b.center.x - rx) / CAST_CELL);
		const i1 = Math.floor((b.center.x + rx) / CAST_CELL);
		const k0 = Math.floor((b.center.z - rz) / CAST_CELL);
		const k1 = Math.floor((b.center.z + rz) / CAST_CELL);
		if (i1 - i0 >= CAST_WIDE || k1 - k0 >= CAST_WIDE) {
			wide.push(b);
			continue;
		}
		for (let i = i0; i <= i1; i++)
			for (let k = k0; k <= k1; k++) {
				const at = key(i, k);
				const list = cells.get(at);
				if (list) list.push(b);
				else cells.set(at, [b]);
			}
	}
	const picked = new Set<Box>();
	const candidates: Box[] = [];
	return (origin, direction, maxDistance) => {
		const ex = origin.x + direction.x * maxDistance;
		const ez = origin.z + direction.z * maxDistance;
		const i0 = Math.floor(Math.min(origin.x, ex) / CAST_CELL);
		const i1 = Math.floor(Math.max(origin.x, ex) / CAST_CELL);
		const k0 = Math.floor(Math.min(origin.z, ez) / CAST_CELL);
		const k1 = Math.floor(Math.max(origin.z, ez) / CAST_CELL);
		picked.clear();
		candidates.length = 0;
		for (const b of wide) candidates.push(b);
		for (let i = i0; i <= i1; i++)
			for (let k = k0; k <= k1; k++) {
				const list = cells.get(key(i, k));
				if (!list) continue;
				for (const b of list)
					if (!picked.has(b)) {
						picked.add(b);
						candidates.push(b);
					}
			}
		if (pad <= 0) return raycast(candidates, origin, direction, maxDistance);
		let best = maxDistance;
		let found = false;
		for (const b of candidates) {
			const hit = rayBoxPadded(b, origin, direction, best, pad);
			if (hit !== null) {
				best = hit;
				found = true;
			}
		}
		return found ? best : null;
	};
}

/** The boom's pull-in (#864), standard: `?camclip=off` is its kill switch. */
export function pickCamClip(search: string): boolean {
	const word = new URLSearchParams(search).get('camclip')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(word === 'off' || word === '0' || word === 'false');
}
