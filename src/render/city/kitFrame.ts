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
	const c = Math.cos(yaw) * scale;
	const s = Math.sin(yaw) * scale;
	if (roll) {
		rolledMatrix(out, at, x, y, z, yaw, scale, stretch, tip, tall, roll);
		return;
	}
	if (!tip) {
		out.set(
			[c * stretch, 0, -s * stretch, 0, 0, scale * tall, 0, 0, s, 0, c, 0, x, y, z, 1],
			at * 16
		);
		return;
	}
	// Knocked over (#531): turned about its own x by `tip`, then by the yaw.
	const ct = Math.cos(tip),
		st = Math.sin(tip);
	out.set(
		[
			c * stretch,
			0,
			-s * stretch,
			0,
			s * st * tall,
			scale * ct * tall,
			c * st * tall,
			0,
			s * ct,
			-scale * st,
			c * ct,
			0,
			x,
			y,
			z,
			1
		],
		at * 16
	);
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
	const cy = Math.cos(yaw),
		sy = Math.sin(yaw),
		ct = Math.cos(tip),
		st = Math.sin(tip),
		cr = Math.cos(roll),
		sr = Math.sin(roll);
	// An axis (a, b, c) in its own frame, rolled, tipped, then turned, times k.
	const axis = (a: number, b: number, k: number): [number, number, number] => {
		// After the roll (z unchanged, 0 for x and y), the tip about x.
		const ry = b * ct,
			rz = b * st;
		return [(a * cy + rz * sy) * k, ry * k, (-a * sy + rz * cy) * k];
	};
	const ax = axis(cr, sr, scale * stretch);
	const ay = axis(-sr, cr, scale * tall);
	// Its own z: untouched by the roll, tipped to (0, -st, ct), turned.
	const az: [number, number, number] = [ct * sy * scale, -st * scale, ct * cy * scale];
	out.set([...ax, 0, ...ay, 0, ...az, 0, x, y, z, 1], at * 16);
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
