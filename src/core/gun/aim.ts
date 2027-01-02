/**
 * Aiming the gun pod with the mouse (#397, David: "in guardian and battroid
 * mode the player should be able to control the gun reticle (and the way the
 * model is facing to a degree) with the mouse").
 *
 * In Guardian or Battloid with the gun ready, the cursor is the gun's
 * reticle: a point on the screen, clamped to a cone round the view's centre.
 * Rounds fly from the camera's eye down the ray through it, so the windows
 * above and below the street's line (#363) can be hit. The model turns toward
 * the aim within a limit, and near the cone's side edges the machine itself
 * turns slowly after it (`edgeTurn`); the camera follows the machine as it
 * always has. The cursor alone never swings the view, and the arrows still
 * turn. Fighter never reads it (#360 stands), nor touch, nor the pilot on foot.
 *
 * An aim is a point on the plane one metre ahead of the eye: `x` right and
 * `y` up, in tangents of the angles off the view's centre, so a ray through
 * it is simply `forward + right * x + up * y`. Engine-free.
 *
 * Every number in AIM_CONE and AIM_ARC (#929, the gun's own reach, which holds
 * the reticle off the street behind the machine) is a taste guess (pacing).
 */
import { clamp, cross, dot, sub, type Vec3 } from '../math';

export const AIM_CONE = {
	/** Degrees either side of the view's centre the reticle may go: about the width of a 16:9 screen. */
	yawDeg: 35,
	/** Degrees up or down. A landscape screen reaches about 24 first; a portrait one is held here. */
	pitchDeg: 30,
	/** Past this share of the side limit the machine starts turning after the aim (#768: 0.35, was 0.5)... */
	edgeStart: 0.35,
	/** ...up to this share of its turn rate at the edge: the full rate, Guardian 95 deg/s (#768: was 0.4). */
	edgeTurn: 1,
	/** Degrees the model turns toward the aim, at most, before the machine has to turn. */
	bodyYawDeg: 25,
	/** Seconds: how quickly the model's turn follows the aim. */
	bodyTau: 0.12
} as const;

export type AimCone = { readonly [K in keyof typeof AIM_CONE]: number };

/** `?mouseturn=old` (#768): the edge turn as #397 shipped it, a 0.4 cap and a zone from 0.5. */
export const AIM_CONE_OLD: AimCone = { ...AIM_CONE, edgeStart: 0.5, edgeTurn: 0.4 };

/** The cone the mouse turns by: today's, or `?mouseturn=old` (#768, the debug kill switch). */
export function pickMouseTurn(search: string): AimCone {
	return new URLSearchParams(search).get('mouseturn')?.trim() === 'old' ? AIM_CONE_OLD : AIM_CONE;
}

/** A point on the screen as the gun sees it: tangents right and up off the view's centre. */
export interface AimPoint {
	readonly x: number;
	readonly y: number;
}

/**
 * How far the reticle can actually go each way from the view's centre
 * (tangents, all positive): the cone's limits, unless something holds it
 * nearer, as the play area above the HUD's bottom band does (#983) or the
 * gun's arc (#929). The edge turn and tilt measure against it (#1025).
 */
export interface AimReach {
	readonly left: number;
	readonly right: number;
	readonly up: number;
	readonly down: number;
}

/** A cone's limits as a reach: the same each way. */
export function reachOf(bound: AimPoint | AimReach): AimReach {
	if ('up' in bound) return bound;
	return { left: bound.x, right: bound.x, up: bound.y, down: bound.y };
}

/**
 * The reach of a reticle held by `hold` (#1025): where the cone's own edges,
 * straight across from the aim `a`, end up once held. Measured from `a`'s row
 * and column, so a hold that bends with the aim (the gun's arc) is read where
 * the reticle is.
 */
export function heldReach(
	a: AimPoint,
	limits: AimPoint,
	hold: (p: AimPoint) => AimPoint
): AimReach {
	return {
		left: Math.max(0, -hold({ x: -limits.x, y: a.y }).x),
		right: Math.max(0, hold({ x: limits.x, y: a.y }).x),
		up: Math.max(0, hold({ x: a.x, y: limits.y }).y),
		down: Math.max(0, -hold({ x: a.x, y: -limits.y }).y)
	};
}

/** What the run reads each step: the clamped aim, and the limits it was clamped to. */
export interface Sight {
	readonly point: AimPoint;
	readonly limits: AimPoint;
	/** How far the held reticle reaches each way (#1025); the limits, each way, when absent. */
	readonly reach?: AimReach;
	/** The cone's edge-turn numbers (#768); `AIM_CONE` when absent. */
	readonly cone?: AimCone;
}

/**
 * The camera's lens: its field of view (radians), width over height, and
 * whether the fov is the vertical one (a landscape screen, render/scene) or
 * the horizontal one (portrait).
 */
export interface Lens {
	readonly fov: number;
	readonly aspect: number;
	readonly vertical: boolean;
}

/** Tangents of the screen's half width and half height. */
function halfExtent(lens: Lens): AimPoint {
	const t = Math.tan(lens.fov / 2);
	const aspect = Math.max(lens.aspect, 1e-6);
	return lens.vertical ? { x: t * aspect, y: t } : { x: t, y: t / aspect };
}

/** A point on the screen (-1..1 each way, y down, as the HUD's reticle) to an aim. */
export function screenToAim(p: { x: number; y: number }, lens: Lens): AimPoint {
	const h = halfExtent(lens);
	return { x: p.x * h.x, y: -p.y * h.y };
}

/** An aim back to the screen (-1..1 each way, y down), where the reticle draws. */
export function aimToScreen(a: AimPoint, lens: Lens): { x: number; y: number } {
	const h = halfExtent(lens);
	return { x: a.x / h.x, y: -a.y / h.y };
}

/** How far the aim may go each way on this lens: the cone, or the screen's edge if nearer. */
export function aimLimits(lens: Lens, cone: AimCone = AIM_CONE): AimPoint {
	const h = halfExtent(lens);
	const rad = Math.PI / 180;
	return {
		x: Math.min(h.x, Math.tan(cone.yawDeg * rad)),
		y: Math.min(h.y, Math.tan(cone.pitchDeg * rad))
	};
}

export function clampAim(a: AimPoint, limits: AimPoint): AimPoint {
	return { x: clamp(a.x, -limits.x, limits.x), y: clamp(a.y, -limits.y, limits.y) };
}

const unit = (v: Vec3): Vec3 => {
	const n = Math.hypot(v.x, v.y, v.z) || 1;
	return { x: v.x / n, y: v.y / n, z: v.z / n };
};

/**
 * The ray through the aim, from a camera at `eye` looking at `target` (world
 * up): where the reticle sits on the screen is where the round goes.
 */
export function aimRay(eye: Vec3, target: Vec3, a: AimPoint): { origin: Vec3; direction: Vec3 } {
	const forward = unit(sub(target, eye));
	const right = unit(cross({ x: 0, y: 1, z: 0 }, forward));
	const up = cross(forward, right);
	return {
		origin: eye,
		direction: unit({
			x: forward.x + right.x * a.x + up.x * a.y,
			y: forward.y + right.y * a.x + up.y * a.y,
			z: forward.z + right.z * a.x + up.z * a.y
		})
	};
}

/**
 * Where a ray along `direction` sits on the aim plane of a camera at `eye`
 * looking at `target` (world up): the inverse of `aimRay` (#4580).
 * Null when the direction is not ahead of the camera.
 */
export function rayAim(eye: Vec3, target: Vec3, direction: Vec3): AimPoint | null {
	const forward = unit(sub(target, eye));
	const along = dot(direction, forward);
	if (along <= 1e-6) return null;
	const right = unit(cross({ x: 0, y: 1, z: 0 }, forward));
	const up = cross(forward, right);
	return {
		x: dot(direction, right) / along,
		y: dot(direction, up) / along
	};
}

/**
 * How far toward the edge it can reach the aim's tangent `t` is, 0..1, on a
 * side whose reach is `most` (a tangent): the angle out of the angle there is.
 * A side the reticle cannot leave the centre toward has none (#1025).
 */
export function edgeShare(t: number, most: number): number {
	const reach = Math.atan(most);
	if (!(reach > 1e-9)) return 0;
	return Math.min(1, Math.abs(Math.atan(t)) / reach);
}

/**
 * The machine's turn after the aim, as a share of its turn rate (-1..1, plus
 * right): none in the middle of the cone, growing, eased in, toward its side
 * edge, so the view drifts round only when the reticle is pushed out wide.
 * Measured against how far the reticle can go that way (`AimReach`, #1025).
 */
export function edgeTurn(
	a: AimPoint,
	bound: AimPoint | AimReach,
	cone: AimCone = AIM_CONE
): number {
	const r = reachOf(bound);
	const share = edgeShare(a.x, a.x >= 0 ? r.right : r.left);
	if (share <= cone.edgeStart) return 0;
	const k = (share - cone.edgeStart) / (1 - cone.edgeStart);
	return Math.sign(a.x) * cone.edgeTurn * k * k;
}

/**
 * The model's turn toward the aim (radians, plus right), eased by `dtMs`:
 * as far as the aim, up to `bodyYawDeg`; square again with no aim.
 */
export function bodyYawToward(
	current: number,
	a: AimPoint | null,
	dtMs: number,
	cone: AimCone = AIM_CONE
): number {
	const limit = (cone.bodyYawDeg * Math.PI) / 180;
	const target = a ? clamp(Math.atan(a.x), -limit, limit) : 0;
	const blend = -Math.expm1(-dtMs / 1000 / cone.bodyTau);
	return current + (target - current) * blend;
}

/** `?mouseaim=off` (#397): the debug kill switch. The mouse aims unless it says off. */
export function pickMouseAim(search: string): boolean {
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return new URLSearchParams(search).get('mouseaim')?.trim() !== 'off';
}

/**
 * `?mousefire=off` (#855): the debug kill switch for the gun in space. On
 * unless it says off: the left button and Q fire the Fighter's gun there too.
 */
export function pickMouseFire(search: string): boolean {
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return new URLSearchParams(search).get('mousefire')?.trim() !== 'off';
}

/**
 * Where the gun pod can point (#929, David: "the player is able to shoot
 * behind them. we should limit the reticle radius to where the gun can
 * actually point"). The cone above is the camera's; with the chase seat high
 * and behind, its bottom lands on the street between the camera and the
 * machine. This arc is the machine's: measured from its gun mount and facing,
 * it never reaches behind the mount, nor further either side than `yawDeg`,
 * nor more than `depressionDeg` below level, which keeps the ground under and
 * just ahead of its feet out of reach. The reticle stops at the arc's edge;
 * to aim further the player turns or moves the machine.
 *
 * Both numbers are a taste guess (pacing, Taste.md).
 */
export const AIM_ARC = {
	/** Degrees either side of the machine's facing the gun can point. */
	yawDeg: 75,
	/** Degrees below level, from the mount, the gun can point: Guardian reaches the street 6.5 m ahead, Battloid 11.4 m. */
	depressionDeg: 45
} as const;

export type AimArc = { readonly [K in keyof typeof AIM_ARC]: number };

/**
 * The machine behind the gun, as the arc reads it: the camera the reticle's
 * ray leaves (`eye` looking at `target`), the gun's mount, the machine's
 * facing (flat), and the height of the ground under its feet.
 */
export interface Gunner {
	readonly eye: Vec3;
	readonly target: Vec3;
	readonly mount: Vec3;
	readonly facing: Vec3;
	readonly ground: number;
}

/**
 * Whether the gun can point where the reticle's ray lands. A ray that meets
 * the ground lands there; one level or rising runs on far off, so only its
 * heading counts.
 */
export function reachable(direction: Vec3, g: Gunner, arc: AimArc = AIM_ARC): boolean {
	const rad = Math.PI / 180;
	const flat = Math.hypot(g.facing.x, g.facing.z) || 1;
	const fx = g.facing.x / flat;
	const fz = g.facing.z / flat;
	const within = (x: number, z: number): boolean => {
		const ahead = x * fx + z * fz;
		const side = Math.abs(x * fz - z * fx);
		return ahead > 0 && Math.atan2(side, ahead) <= arc.yawDeg * rad;
	};
	const drop = g.eye.y - g.ground;
	if (direction.y >= 0 || drop <= 0) {
		const across = Math.hypot(direction.x, direction.z);
		return across < 1e-9 ? direction.y > 0 : within(direction.x, direction.z);
	}
	const t = drop / -direction.y;
	const v = {
		x: g.eye.x + direction.x * t - g.mount.x,
		y: g.ground - g.mount.y,
		z: g.eye.z + direction.z * t - g.mount.z
	};
	if (!within(v.x, v.z)) return false;
	return Math.atan2(v.y, Math.hypot(v.x, v.z)) >= -arc.depressionDeg * rad;
}

/**
 * The aim held inside the gun's arc (#929): unchanged where the gun can point
 * there; otherwise moved straight up the screen (or, if the top of the cone is
 * out of reach too, toward its middle) to the arc's edge, so the reticle stops
 * where the gun stops.
 */
export function arcAim(a: AimPoint, limits: AimPoint, g: Gunner, arc: AimArc = AIM_ARC): AimPoint {
	const ok = (p: AimPoint) => reachable(aimRay(g.eye, g.target, p).direction, g, arc);
	if (ok(a)) return a;
	const anchor = [
		{ x: a.x, y: limits.y },
		{ x: 0, y: limits.y },
		{ x: 0, y: 0 }
	].find(ok);
	if (!anchor) return a;
	// Bisect from the unreachable aim toward the anchor: `lo` out of reach, `hi` in it.
	let lo = 0;
	let hi = 1;
	const at = (k: number): AimPoint => ({
		x: a.x + (anchor.x - a.x) * k,
		y: a.y + (anchor.y - a.y) * k
	});
	for (let i = 0; i < 24; i++) {
		const mid = (lo + hi) / 2;
		if (ok(at(mid))) hi = mid;
		else lo = mid;
	}
	return at(hi);
}

/** `?aimarc=off` (#929): the debug kill switch. The arc holds unless it says off. */
export function pickAimArc(search: string): boolean {
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return new URLSearchParams(search).get('aimarc')?.trim() !== 'off';
}
