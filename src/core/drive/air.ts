/**
 * A car off the ground on its own speed (#3267). David, 2026-12-26: "if the
 * physics allows it car should be able to catch air when going max speed and
 * clearing the ramp from the tunnel. But only if the physics allows it. It
 * shouldn't be forced".
 *
 * A car climbing a slope is carried up at its speed times the slope. Where the
 * slope ends it goes on along that arc, under its own gravity, and is off the
 * ground if the arc clears it. Nothing here knows a ramp from its top: the
 * ground behind the car is read for a slope and where it ended.
 *
 * What the wheels stand on is a staircase of small risers (core/world/flight
 * `walkSurface`), so a slope is read over metres of it, never off one step: it
 * climbs bit by bit, where a kerb or a lump of rubble comes up all at once.
 *
 * Engine-free, as the rest of core.
 */

/** How far apart the ground behind is read (m): under half a slice of a ramp's walk surface. */
const LOOK = 0.125;
/** The stretch a slope is read over (m behind the car): clear of its end, which the car passes within a step. */
const NEAR = 8;
const FAR = 28;
/** How far behind (m) the ground is read, so what `floor` must know. */
export const SLOPE_REACH = LOOK * FAR;
/** The most of a slope's climb one look may take: a kerb takes it all, a ramp's slice an eighth. */
const LUMP = 0.25;

/** A car leaving the ground: its height now, and how fast it still rises (m/s). */
export interface TakeOff {
	readonly y: number;
	readonly vy: number;
}

/**
 * Whether a car on the ground at (x, y, z), going (vx, vz), leaves it here:
 * the arc the slope behind it threw it on, by now, or null when that is not
 * clear of the ground. `ground` is the floor under it (-Infinity for none),
 * `floor` the floor at or under a height, `gravity` its own.
 */
export function takeOff(
	at: { readonly x: number; readonly y: number; readonly z: number },
	vx: number,
	vz: number,
	ground: number,
	floor: (x: number, y: number, z: number) => number,
	kerb: number,
	gravity: number
): TakeOff | null {
	const speed = Math.hypot(vx, vz);
	if (!(speed > 0)) return null;
	const behind = (i: number, y: number) =>
		floor(at.x - (vx / speed) * LOOK * i, y + kerb, at.z - (vz / speed) * LOOK * i);
	// Level or downhill behind, as nearly always: nothing threw it up.
	if (!(behind(FAR, at.y) < at.y - LOOK * 0.1)) return null;
	// Back along the ground from the car: over a drop it has just passed, still at the height it left.
	const h = [ground];
	let from = at.y;
	for (let i = 1; i <= FAR; i++) {
		const y = behind(i, from);
		h.push(y);
		if (y >= from - kerb) from = y;
	}
	if (h[FAR]! < from) return null;
	const climb = h[NEAR]! - h[FAR]!;
	let step = 0;
	for (let i = NEAR; i < FAR; i++) {
		const up = h[i]! - h[i + 1]!;
		if (up < -1e-6) return null;
		step = Math.max(step, up);
	}
	const half = h[(NEAR + FAR) / 2]! - h[FAR]!;
	if (step > climb * LUMP || half < climb / 3 || half > (climb * 2) / 3) return null;
	// The slope's line, by least squares: its rise a metre forward, and its height `s` metres behind.
	const n = FAR - NEAR + 1;
	const mid = (NEAR + FAR) / 2;
	let mean = 0,
		over = 0,
		across = 0;
	for (let i = NEAR; i <= FAR; i++) {
		mean += h[i]! / n;
		over += (mid - i) * h[i]!;
		across += (mid - i) ** 2;
	}
	const grade = over / across / LOOK;
	const line = (s: number) => mean + grade * (mid * LOOK - s);
	// Where it ended: where its line meets the ground here or, off a drop, the last of it behind.
	let end = (line(0) - ground) / grade;
	if (ground < line(0) - kerb) {
		let i = 0;
		while (i < NEAR && h[i]! < line(i * LOOK) - step) i++;
		end = i * LOOK;
	}
	if (end <= 0) return null;
	const time = end / speed;
	const rising = grade * speed;
	const y = line(end) + rising * time - (gravity * time * time) / 2;
	// Not clear of it by more than the ground's own steps, it is still on them.
	return y > ground + step ? { y, vy: rising - gravity * time } : null;
}
