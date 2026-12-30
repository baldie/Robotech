/**
 * A heap of old rubble as a ramp for the Cyclone (#3827). Slowly it rolls over
 * one with its wheels on it; faster, the slope throws it off the crest, with no
 * jump pressed, and it rides on from where it comes down.
 *
 * A heap (../earth/land) is steep and has slabs of wall standing out of it, which
 * stopped the bike dead. So what it rides on there is the heap with each slab run
 * out at `LEAN`: a front wheel is up on a slab's edge before the saddle is.
 * Only the open land's heaps, cut solids. The terraces of a building that has just
 * come down are not, and a car takes none of it: rubble throws no car (./air).
 *
 * Read from where it is and how it goes, with no state of its own: once thrown it
 * is in the air as off any ramp (`Drive.air`). Every number is a guess
 * (taste:pacing), to change by riding it.
 */
import { cutTop } from '../collision/cuts';
import { floorBelow } from '../collision/floor';
import type { Box } from '../collision/proxy';
import { reachOf } from '../collision/reach';

/** Slower than this (m/s) nothing throws it: it is held down on the heap, up and over. */
export const RUBBLE_FROM = 10;
/** The most of its speed a heap turns upward (rise over run), however steep, and the fastest it goes up (m/s). */
const LIFT = 0.3;
const MOST = 12;
/** The least slope that throws it. */
const LEAST = 0.1;
/** How steeply a slab's edge is run out (rise over run): steeper than any heap's own sides. */
const LEAN = 1.2;
/** The climb behind is read over this (m), and the way ahead in looks this far apart, as far as this. */
const BEHIND = 1.2;
const LOOK = 0.5;
const AHEAD = 3;
/** The most air it needs under it by the end of that (m): under this its springs keep the wheels down. */
const SPRINGS = 0.15;
/** A floor this near one (m) is it. */
const SAME = 0.02;

/** The heaps among `boxes`, slabs and all. */
export const heapsIn = (boxes: readonly Box[]): Box[] => boxes.filter((b) => b.rubble && b.cuts);

/** How high the way over the heap solid `b` is at (x, z). */
function wayOver(b: Box, x: number, z: number): number {
	const { yaw } = reachOf(b);
	if (!yaw) return -Infinity;
	const dx = x - b.center.x,
		dz = z - b.center.z;
	const lx = dx * yaw.cos - dz * yaw.sin,
		lz = dx * yaw.sin + dz * yaw.cos;
	// From the nearest of its own top, run out.
	const nx = Math.min(Math.max(lx, -b.half.x), b.half.x),
		nz = Math.min(Math.max(lz, -b.half.z), b.half.z);
	const top = cutTop(b, nx, nz);
	return top === null ? -Infinity : b.center.y + top - LEAN * Math.hypot(lx - nx, lz - nz);
}

/** The floor under a point (`floorBelow`), and the way over the `heaps` where that is higher. */
export function rideFloor(
	boxes: readonly Box[],
	heaps: readonly Box[],
	x: number,
	y: number,
	z: number
): number {
	let best = floorBelow(boxes, x, y, z);
	for (const b of heaps) {
		const top = wayOver(b, x, z);
		if (top <= y && top > best) best = top;
	}
	return best;
}

/** Whether it stands on one of the `heaps` at (x, y, z). */
export const onHeap = (heaps: readonly Box[], x: number, y: number, z: number): boolean =>
	heaps.some((b) => Math.abs(wayOver(b, x, z) - y) < SAME);

/**
 * How fast (m/s, up) a heap throws the Cyclone off here, its wheels at `at` and
 * going (vx, vz); 0, it does not. It does where it has been climbing and the arc
 * that gives it clears the way ahead: on the steep of a heap it never does, so it
 * climbs on up to the crest. `floor`: the ground it rides on under a point.
 */
export function crestThrow(
	at: { readonly x: number; readonly y: number; readonly z: number },
	vx: number,
	vz: number,
	gravity: number,
	floor: (x: number, y: number, z: number) => number
): number {
	const speed = Math.hypot(vx, vz);
	if (speed < RUBBLE_FROM) return 0;
	const [ux, uz] = [vx / speed, vz / speed];
	const over = (off: number) => floor(at.x + ux * off, at.y + LEAN * AHEAD, at.z + uz * off);
	const climb = (at.y - over(-BEHIND)) / BEHIND;
	if (!(climb >= LEAST)) return 0;
	const up = Math.min(speed * Math.min(climb, LIFT), MOST);
	let clear = 0;
	for (let off = LOOK; off <= AHEAD; off += LOOK) {
		const time = off / speed;
		clear = at.y + up * time - (gravity * time * time) / 2 - over(off);
		if (clear < 0) return 0;
	}
	return clear > SPRINGS ? up : 0;
}

/** How far down (m) it is held to a heap as it goes `far` m over it slowly: its steepest side. */
export const heldDown = (far: number): number => far * LEAN * 1.2;
