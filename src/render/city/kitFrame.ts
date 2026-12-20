// The pack's frame to the world, as render/city/kitView draws a kit item
// (#1413): its vertices with the pack's x negated (glTF's right hand to
// Babylon's left), then each instance's matrix. Engine-free, so the checks
// that hold what core measured in a pack's frame to the drawn model
// (tools/assets/prefabFrame.checks) use the render's own transform.
import type { Placement } from '../../core/city/dressing';

/**
 * A kit item's vertex positions as the game draws them: the pack's (glTF's,
 * right-handed) x negated into Babylon's left-handed frame. Everything
 * measured in a pack's frame lands on the model through the same negation
 * (core/city/prefabs placeRect, #1413; core/city/roofPlant drawnExtent).
 */
export function drawnPositions(positions: ArrayLike<number>): Float32Array {
	const out = Float32Array.from(positions);
	for (let i = 0; i < out.length; i += 3) out[i] = -out[i]!;
	return out;
}

/**
 * Row-major, as Babylon's: the yaw about +y, a uniform scale, then the
 * position. `stretch` scales the item's own x on top (a wall panel cut to its
 * run, #417), and `tall` its own y (a tower's fin run up its storeys, #1052).
 */
export function instanceMatrix(
	out: Float32Array,
	at: number,
	x: number,
	y: number,
	z: number,
	yaw: number,
	scale: number,
	stretch = 1,
	tip = 0,
	tall = 1,
	roll = 0
): void {
	if (roll) {
		rolledMatrix(out, at, x, y, z, yaw, scale, stretch, tip, tall, roll);
		return;
	}
	const o = at * 16;
	const c = Math.cos(yaw) * scale;
	const s = Math.sin(yaw) * scale;
	if (!tip) {
		out[o] = c * stretch;
		out[o + 1] = 0;
		out[o + 2] = -s * stretch;
		out[o + 3] = 0;
		out[o + 4] = 0;
		out[o + 5] = scale * tall;
		out[o + 6] = 0;
		out[o + 7] = 0;
		out[o + 8] = s;
		out[o + 9] = 0;
		out[o + 10] = c;
		out[o + 11] = 0;
		out[o + 12] = x;
		out[o + 13] = y;
		out[o + 14] = z;
		out[o + 15] = 1;
		return;
	}
	// Knocked over (#531): turned about its own x by `tip`, then by the yaw.
	const ct = Math.cos(tip),
		st = Math.sin(tip);
	out[o] = c * stretch;
	out[o + 1] = 0;
	out[o + 2] = -s * stretch;
	out[o + 3] = 0;
	out[o + 4] = s * st * tall;
	out[o + 5] = scale * ct * tall;
	out[o + 6] = c * st * tall;
	out[o + 7] = 0;
	out[o + 8] = s * ct;
	out[o + 9] = -scale * st;
	out[o + 10] = c * ct;
	out[o + 11] = 0;
	out[o + 12] = x;
	out[o + 13] = y;
	out[o + 14] = z;
	out[o + 15] = 1;
}

/**
 * The general case (#1280): turned about its own z by `roll`, then about its
 * own x by `tip`, then about +y by `yaw`; scaled first, its own x by `stretch`
 * and its own y by `tall`. Each row is one of its own axes in the world.
 */
function rolledMatrix(
	out: Float32Array,
	at: number,
	x: number,
	y: number,
	z: number,
	yaw: number,
	scale: number,
	stretch: number,
	tip: number,
	tall: number,
	roll: number
): void {
	const o = at * 16;
	const cy = Math.cos(yaw),
		sy = Math.sin(yaw),
		ct = Math.cos(tip),
		st = Math.sin(tip),
		cr = Math.cos(roll),
		sr = Math.sin(roll);
	// Own x axis: (cr, sr, 0) tipped about x then turned by yaw, times scale * stretch.
	const kx = scale * stretch;
	const rzx = sr * st;
	out[o] = (cr * cy + rzx * sy) * kx;
	out[o + 1] = sr * ct * kx;
	out[o + 2] = (-cr * sy + rzx * cy) * kx;
	out[o + 3] = 0;
	// Own y axis: (-sr, cr, 0) tipped about x then turned by yaw, times scale * tall.
	const ky = scale * tall;
	const rzy = cr * st;
	out[o + 4] = (-sr * cy + rzy * sy) * ky;
	out[o + 5] = cr * ct * ky;
	out[o + 6] = (sr * sy + rzy * cy) * ky;
	out[o + 7] = 0;
	// Own z axis: untouched by the roll, tipped to (0, -st, ct), turned.
	out[o + 8] = ct * sy * scale;
	out[o + 9] = -st * scale;
	out[o + 10] = ct * cy * scale;
	out[o + 11] = 0;
	out[o + 12] = x;
	out[o + 13] = y;
	out[o + 14] = z;
	out[o + 15] = 1;
}

/** A placement's matrix into `out` slot `at`: its yaw, scale, stretch and tall (#1052), (#531) its tip and rise, and (#1280) its roll. */
export function placementMatrix(out: Float32Array, at: number, p: Placement): void {
	instanceMatrix(
		out,
		at,
		p.x,
		p.y + (p.rise ?? 0),
		p.z,
		p.yaw,
		p.scale,
		p.stretch,
		p.tip,
		p.tall,
		p.roll
	);
}
