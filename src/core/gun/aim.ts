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
 * Every number in AIM_CONE is a taste guess (pacing), in this one place.
 */
import { clamp, cross, sub, type Vec3 } from '../math';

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

/** What the run reads each step: the clamped aim, and the limits it was clamped to. */
export interface Sight {
	readonly point: AimPoint;
	readonly limits: AimPoint;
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
 * The machine's turn after the aim, as a share of its turn rate (-1..1, plus
 * right): none in the middle of the cone, growing, eased in, toward its side
 * edge, so the view drifts round only when the reticle is pushed out wide.
 */
export function edgeTurn(a: AimPoint, limits: AimPoint, cone: AimCone = AIM_CONE): number {
	const reach = Math.atan(limits.x);
	if (reach <= 0) return 0;
	const share = Math.min(1, Math.abs(Math.atan(a.x)) / reach);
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
	return new URLSearchParams(search).get('mouseaim')?.trim() !== 'off';
}

/**
 * `?mousefire=off` (#855): the debug kill switch for the gun in space. On
 * unless it says off: the left button and Q fire the Fighter's gun there too.
 */
export function pickMouseFire(search: string): boolean {
	return new URLSearchParams(search).get('mousefire')?.trim() !== 'off';
}
