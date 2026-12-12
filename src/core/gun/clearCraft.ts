/**
 * The mouse's gun reticle kept off the player's own Veritech (#891, David:
 * "reticle should not appear 'over' veritech").
 *
 * In Guardian and Battloid the cursor is the gun's reticle (#397), free in a
 * cone 30 degrees up and down round the view's centre. The chase seat puts the
 * machine low in the middle of that cone, so aiming a little low, looking down
 * (#546) or the camera close in a street (#864) put the reticle on its back:
 * the gun then "aims" at whatever is hidden behind the craft.
 *
 * So each part of the craft, as last drawn, is a rectangle on the screen (in
 * the aim's tangents, core/gun/aim), and an aim inside one is lifted to just
 * over it: over the shoulder, the side-to-side kept. The rounds follow the
 * reticle, so they never go for what the craft hides. Engine-free;
 * render/scene measures the parts, main.ts applies it.
 */
import type { Vec3 } from '../math';
import type { AimPoint } from './aim';

/** A part of the craft on the screen: tangents off the view's centre, right and up. */
export interface AimRect {
	readonly left: number;
	readonly right: number;
	readonly bottom: number;
	readonly top: number;
}

/** Nearer than this (m) ahead of the eye, a part is not measured: the camera is in it. */
const NEAR = 0.2;

/**
 * The screen rectangle round a part's bounding box, its corners in the
 * camera's view space (x right, y up, z ahead). Null if any corner is at or
 * behind the eye: a part the camera sits in covers no sensible rectangle.
 */
export function rectOfCorners(corners: readonly Vec3[]): AimRect | null {
	let left = Infinity;
	let right = -Infinity;
	let bottom = Infinity;
	let top = -Infinity;
	for (const c of corners) {
		if (!(c.z > NEAR)) return null;
		const x = c.x / c.z;
		const y = c.y / c.z;
		if (x < left) left = x;
		if (x > right) right = x;
		if (y < bottom) bottom = y;
		if (y > top) top = y;
	}
	return corners.length ? { left, right, bottom, top } : null;
}

/**
 * The aim lifted clear of the craft's parts: while it (grown by `pad`, the
 * reticle's half width and height in tangents) overlaps a part, it rises to
 * just over that part, up to the cone's top (`limits.y`). Side to side it
 * never moves, so the turn the model and machine take after it (#397, #768)
 * is unchanged.
 */
export function clearOfCraft(
	point: AimPoint,
	rects: readonly AimRect[],
	pad: AimPoint,
	limits: AimPoint
): AimPoint {
	let y = point.y;
	// Each pass clears at least one part, so as many passes as parts suffice.
	for (let pass = 0; pass <= rects.length; pass++) {
		const on = rects.find(
			(r) =>
				point.x + pad.x > r.left &&
				point.x - pad.x < r.right &&
				y + pad.y > r.bottom &&
				y - pad.y < r.top
		);
		if (!on) break;
		y = on.top + pad.y;
		if (y >= limits.y) return { x: point.x, y: limits.y };
	}
	return y === point.y ? point : { x: point.x, y };
}

/** `?clearaim=off` (#891): the debug kill switch, the reticle free over the craft as before. */
export function pickClearAim(search: string): boolean {
	const v = new URLSearchParams(search).get('clearaim')?.trim().toLowerCase();
	return v !== 'off' && v !== '0';
}
