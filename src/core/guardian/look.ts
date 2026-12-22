/**
 * Looking up and down in Guardian and Battloid (#546, David: "we need the
 * ability to look (tilt camera) up and down when in guardian/battroid/on
 * foot. it should probably just follow the mouse which it already does left
 * and right").
 *
 * The street seat's camera tilts about its own eye, so the eye never moves:
 * it cannot be pushed into the road, a wall or anything over it by looking.
 * The tilt follows the mouse the way the machine's turn already does
 * (core/gun/aim edgeTurn): the reticle near the top or bottom of its cone
 * tilts the view after it, faster the nearer the edge, and the view stays
 * where it was left. The pad's right stick tilts it at a rate. The gun's line
 * tilts with it, through the reticle or, with no mouse, down the middle.
 * Back in the fighter it eases level; on foot the parked machine keeps it.
 *
 * On foot, the pilot's look already tilts (core/input/foot, #397).
 * `?looktilt=off` (debug) is the kill switch: the view stays level.
 *
 * Every number in LOOK is a taste guess (pacing, ship-and-log). Engine-free.
 */
import { clamp } from '../math';
import { edgeShare, reachOf, type AimPoint, type AimReach } from '../gun/aim';

export const LOOK = {
	/** Degrees the view may tilt up from the seat's own line: roofs, and the sky over the street. */
	upDeg: 40,
	/** Degrees down: the street at the machine's feet, without staring at its own back. */
	downDeg: 25,
	/** Degrees a second at full stick, and at the very edge of the reticle's cone. */
	rateDeg: 55,
	/** Past this share of the cone's top or bottom the view starts tilting after the reticle. */
	edgeStart: 0.6,
	/** Degrees a second it eases back level once the machine is a fighter again. */
	relaxDeg: 90
} as const;

export type LookTuning = typeof LOOK;

const RAD = Math.PI / 180;

/**
 * The tilt the mouse's reticle asks for, as a share of the rate (-1..1, up
 * positive): none in the middle of the cone, growing, eased in, toward its
 * top or bottom, as edgeTurn does for the sides.
 *
 * Measured against how far the reticle can actually go that way (#1025): the
 * play area stops it above the HUD's bottom band, well short of the cone's
 * bottom, and measured against the cone the bottom of the play area asked for
 * almost no tilt, so the view barely looked down.
 */
export function edgeTilt(
	a: AimPoint,
	bound: AimPoint | AimReach,
	tuning: LookTuning = LOOK
): number {
	const r = reachOf(bound);
	const share = edgeShare(a.y, a.y >= 0 ? r.up : r.down);
	if (share <= tuning.edgeStart) return 0;
	const k = (share - tuning.edgeStart) / (1 - tuning.edgeStart);
	return Math.sign(a.y) * k * k;
}

/** The tilt's limits, radians: down (negative), then up. */
export function lookLimits(tuning: LookTuning = LOOK): { min: number; max: number } {
	return { min: -tuning.downDeg * RAD, max: tuning.upDeg * RAD };
}

/** One step of tilt (radians, up positive) at `share` of the rate (-1..1), held in its limits. */
export function stepLook(
	current: number,
	share: number,
	dtMs: number,
	tuning: LookTuning = LOOK
): number {
	const { min, max } = lookLimits(tuning);
	const rate = tuning.rateDeg * RAD * clamp(share, -1, 1);
	return clamp(current + (rate * dtMs) / 1000, min, max);
}

/** One step back toward level, at the relax rate: the fighter flies on its own line. */
export function relaxLook(current: number, dtMs: number, tuning: LookTuning = LOOK): number {
	const most = (tuning.relaxDeg * RAD * dtMs) / 1000;
	return Math.abs(current) <= most ? 0 : current - Math.sign(current) * most;
}

/**
 * A line from an eye toward a target, tilted `tilt` radians up about the
 * eye (positive up), its length kept and its pitch held short of straight
 * up or down: the street seat's camera target, tilted.
 */
export function tiltTarget(
	eye: { x: number; y: number; z: number },
	target: { x: number; y: number; z: number },
	tilt: number
): { x: number; y: number; z: number } {
	if (tilt === 0) return target;
	const d = { x: target.x - eye.x, y: target.y - eye.y, z: target.z - eye.z };
	const flat = Math.hypot(d.x, d.z);
	const length = Math.hypot(flat, d.y);
	if (flat < 1e-9 || length < 1e-9) return target;
	const limit = Math.PI / 2 - 0.05;
	const pitch = clamp(Math.atan2(d.y, flat) + tilt, -limit, limit);
	const c = Math.cos(pitch) * length;
	return {
		x: eye.x + (d.x / flat) * c,
		y: eye.y + Math.sin(pitch) * length,
		z: eye.z + (d.z / flat) * c
	};
}

/** `?looktilt=off` (#546): the debug kill switch. The view tilts unless it says off. */
export function pickLookTilt(search: string): boolean {
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return new URLSearchParams(search).get('looktilt')?.trim() !== 'off';
}
