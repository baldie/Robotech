/**
 * How something as big as a house gets about in the air (#3432, ./royal): on two balls of
 * thrust, fast over what stands there and wide in its turns. It is given somewhere to
 * hang and how fast it may go, and this is its body: it speeds up and slows down by
 * `ROYAL.accel`, climbs over whatever is ahead of it, and is never let into anything.
 *
 * What it flies over is ./scoutFly's sky, with everything in it as far off as this one's
 * own arms reach. Engine-free, nothing random.
 */
import { clamp, type Vec3 } from '../math';
import type { Sky } from './scoutFly';
import type { Spot } from './openGround';

/** How a body flies: m/s and m/s². */
export interface Wings {
	readonly accel: number;
	readonly climb: number;
	readonly sink: number;
	/** It clears what it goes over by this (m). */
	readonly clear: number;
}

const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
/** `v` moved to `to`, by no more than `most`. */
const eased = (v: number, to: number, most: number) => v + clamp(to - v, -most, most);

/** One step from `here` at `v` toward `goal`, its feet to be `up` high there, no faster than `top`. */
export function flyStep(
	sky: Sky,
	here: Vec3,
	v: Vec3,
	goal: Spot & { readonly up: number },
	top: number,
	t: Wings,
	dtMs: number
): { readonly position: Vec3; readonly v: Vec3 } {
	const dt = dtMs / 1000;
	const far = apart(here, goal);
	const [ux, uz] = far > 1e-6 ? [(goal.x - here.x) / far, (goal.z - here.z) / far] : [0, 0];
	const wish = far < 0.03 ? 0 : Math.min(top, Math.sqrt(1.6 * t.accel * far), far / dt);
	// Its speed as a whole is turned round to that: so flat out it goes wide.
	const [dx, dz] = [ux * wish - v.x, uz * wish - v.z];
	const off = Math.hypot(dx, dz);
	const by = off > 0 ? Math.min(1, (t.accel * dt) / off) : 0;
	let [vx, vz] = [v.x + dx * by, v.z + dz * by];

	// Over whatever is on the way, seen from as far off as it needs to climb it.
	const speed = Math.hypot(vx, vz);
	const look = Math.min(far, Math.max(6, speed * 1.5));
	const ahead = { x: here.x + ux * look, z: here.z + uz * look };
	const over = sky.over(here, ahead);
	const under = sky.over(here, here);
	const low = over > goal.up + 1e-6 || look < far ? over + t.clear : goal.up;
	const wants = Math.max(goal.up, low);
	const vy = eased(
		v.y,
		clamp((wants - here.y) * 2, -t.sink, t.climb),
		t.accel * (wants > here.y ? 2 : 1.5) * dt
	);
	let y = here.y + vy * dt;
	let to = { x: here.x + vx * dt, z: here.z + vz * dt };
	// Not high enough for what is there yet: it hangs where it is and climbs.
	if (sky.over(here, to) > Math.max(y, under) + 1e-6) {
		to = here;
		vx = vz = 0;
	}
	// Something is where it is after all: up out of it, no faster than it climbs.
	y = Math.max(y, Math.min(sky.over(to, to), here.y + t.climb * dt));
	return { position: { x: to.x, y, z: to.z }, v: { x: vx, y: (y - here.y) / dt, z: vz } };
}
