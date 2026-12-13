/**
 * Facing what you use (#1175). David, 2026-12-13: "the 'get in' indicator for
 * the veritech should appear only when facing the veritech, same with the
 * repair option. currently when facing away it still shows it".
 *
 * Every Use on foot that acts on a thing beside the pilot (get in, repair,
 * take a repair kit, pick up, the tape and the stereo, the beacon's shelf,
 * boarding the classic tram) asks this one question as well as its reach:
 * does the thing lie in the cone in front of the pilot? The prompt and the
 * press both read it (core/run `useOffer` and `stepBody`), so no prompt means
 * the press does nothing for that thing.
 *
 * The cone is on the look's heading (pilot `yaw`), the way the camera looks:
 * the body turns to the look as it moves (#657), and standing still the
 * screen shows what the look sees, which is what David judges "facing" by. A
 * thing counts as in front when any part of its footprint on plan lies in the
 * cone, so beside the Veritech's long hull, looking along it, it is in front;
 * with it behind or out to the side, it is not. Planting the beacon (on the
 * roof underfoot) and Get out face nothing, so they ask nothing.
 *
 * The half-angle is a ui guess not yet seen by David (Taste.md); `?usefacing=off`
 * (`sim`: it changes what the Use does) takes the rule away. Engine-free.
 */

/** Half the cone's angle (radians): 50°, a 100° cone in front (#1175, a ui guess). */
export const USE_FACING = (50 * Math.PI) / 180;

/** A point-like thing's half size on plan (m): a dropped kit, a rack, the stereo. */
export const USE_SPOT = 0.5;

/**
 * A thing on plan: its middle, half its size along its own x and z, and its
 * heading (as the pilot's: 0 has its z along world +z, turning toward +x).
 */
export interface Footprint {
	readonly x: number;
	readonly z: number;
	readonly hx: number;
	readonly hz: number;
	readonly heading?: number;
}

/** A point-like thing at `at`, `half` (m) round. */
export const spot = (at: { x: number; z: number }, half = USE_SPOT): Footprint => ({
	x: at.x,
	z: at.z,
	hx: half,
	hz: half
});

/**
 * Whether any part of `thing` lies in the cone `half` (radians) either side
 * of `heading` from `at`. Standing inside it counts. A half-angle of a right
 * angle or more takes everything in front and beside; π or more, everything.
 */
export function faces(
	at: { x: number; z: number },
	heading: number,
	half: number,
	thing: Footprint
): boolean {
	if (half >= Math.PI) return true;
	const psi = thing.heading ?? 0;
	const c = Math.cos(psi),
		s = Math.sin(psi);
	// Into the thing's own frame: the rectangle is axis-aligned at the origin.
	const dx = at.x - thing.x,
		dz = at.z - thing.z;
	const px = c * dx - s * dz,
		pz = s * dx + c * dz;
	const { hx, hz } = thing;
	if (Math.abs(px) <= hx && Math.abs(pz) <= hz) return true;
	const h = heading - psi;
	const cosHalf = Math.cos(Math.min(half, Math.PI / 2));
	const fx = Math.sin(h),
		fz = Math.cos(h);
	// A corner in the cone.
	const corners: readonly (readonly [number, number])[] = [
		[hx, hz],
		[hx, -hz],
		[-hx, hz],
		[-hx, -hz]
	];
	for (const [cx, cz] of corners) {
		const vx = cx - px,
			vz = cz - pz;
		const len = Math.hypot(vx, vz);
		if (len < 1e-9 || vx * fx + vz * fz >= len * cosHalf - 1e-9) return true;
	}
	// Else an edge of the cone, or its axis, crosses the rectangle.
	const edge = Math.min(half, Math.PI / 2);
	for (const a of [h - edge, h, h + edge])
		if (rayMeetsBox(px, pz, Math.sin(a), Math.cos(a), hx, hz)) return true;
	return false;
}

/** The ray from (px, pz) along (ux, uz) meets the box |x| ≤ hx, |z| ≤ hz (slab test). */
function rayMeetsBox(
	px: number,
	pz: number,
	ux: number,
	uz: number,
	hx: number,
	hz: number
): boolean {
	let near = 0,
		far = Infinity;
	const slabs: readonly (readonly [number, number, number])[] = [
		[px, ux, hx],
		[pz, uz, hz]
	];
	for (const [p, u, h] of slabs) {
		if (Math.abs(u) < 1e-12) {
			if (Math.abs(p) > h) return false;
			continue;
		}
		let t0 = (-h - p) / u,
			t1 = (h - p) / u;
		if (t0 > t1) [t0, t1] = [t1, t0];
		near = Math.max(near, t0);
		far = Math.min(far, t1);
		if (near > far) return false;
	}
	return true;
}

/**
 * Facing what you use (#1175, standard): the cone's half-angle, or null with
 * `?usefacing=off` (a `sim` switch: it changes what the Use does), when reach
 * alone decides as before.
 */
export function pickUseFacing(search: string): number | null {
	const word = new URLSearchParams(search).get('usefacing')?.trim().toLowerCase();
	return word === 'off' || word === '0' || word === 'false' ? null : USE_FACING;
}
