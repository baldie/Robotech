/**
 * The camera on foot (#222): over the right shoulder, as a third-person
 * shooter's, the street at eye level. It turns with the look at once (the
 * mouse is the camera), and its height eases over steps so a stair does not
 * jolt it. A wall between the shoulder and the eye pulls it in; a door's
 * leaf, closed to the camera only, keeps it on the pilot's side of a doorway
 * so the pilot is never behind a facade. A doorway between two rooms is closed
 * to it the same way (#3288), but eases it in, and out again (#3305), when the
 * pilot walks through.
 *
 * Engine-free. The numbers are taste guesses (pacing, ship-and-log).
 */
import type { ChaseView } from '../camera/chase';
import { fpOf, type CameraZoom } from '../camera/zoom';
import type { Partition } from '../city/interior';
import { floorBelow } from '../collision/floor';
import type { Box } from '../collision/proxy';
import { approach, rotateVector, type Vec3 } from '../math';
import { lookFrom, rightOf, type Pilot, type PilotTuning } from './pilot';

export const SHOULDER = {
	/** Metres behind the head along the look. */
	back: 3.2,
	/** Metres to the right: the pilot stands left of centre. */
	right: 0.7,
	/** Metres over the head. */
	up: 0.3,
	/** ...and further, all the way off the ground in a jump of the Cyclone's armour (#3299): back along the look, so the sight stays on what it was on. A guess, not yet seen by David. */
	aloft: 4,
	/** How far ahead the eye aims (m). */
	aim: 12,
	/** Seconds for the eye's height to follow a step. */
	stepLag: 0.12,
	/** The eye keeps this far (m) off a wall. */
	clear: 0.2,
	/** Seconds the eye takes to come through a doorway after the pilot (#3288), or back out past one (#3305). A guess, not yet seen by David. */
	doorLag: 0.08,
	/** ...and this far over the ground under the feet, looking up (#397). */
	floorClear: 0.4
} as const;

/**
 * How far from the feet `footCamera`'s boom may go (m), its clearance with it:
 * across the ground, and up. The boxes it is given must be all there are in
 * that, or the eye goes into one it was not told of (#3396).
 */
export function footReach(tuning: PilotTuning, zoom?: CameraZoom, further = 0) {
	const back = (SHOULDER.back + further) * (zoom?.scale ?? 1);
	return {
		reach: Math.hypot(back, SHOULDER.right) + SHOULDER.clear,
		// The eased floor may stand a step over the feet.
		up: tuning.height + tuning.stepUp + SHOULDER.up + back + SHOULDER.clear,
		// Looking steeply up in the air, the boom swings below the feet (#4578).
		down: Math.max(2, back + SHOULDER.clear + SHOULDER.floorClear)
	};
}

/** Where the boom's line from the shoulder to the eye first meets a box, 0..1; 1 when clear. */
export function boomClear(from: Vec3, to: Vec3, boxes: readonly Box[], pad: number): number {
	let t = 1;
	const dx = to.x - from.x,
		dy = to.y - from.y,
		dz = to.z - from.z;
	// In plain numbers: every wall near the pilot is asked, every frame (#4032).
	for (const b of boxes) {
		const { center, half, orientation: q } = b;
		const x = from.x - center.x,
			y = from.y - center.y,
			z = from.z - center.z;
		// `from` and the boom in the box's own frame: `rotateVector` by its turn undone.
		const qx = -q.x,
			qy = -q.y,
			qz = -q.z,
			qw = q.w;
		const ax = 2 * (qy * z - qz * y),
			ay = 2 * (qz * x - qx * z),
			az = 2 * (qx * y - qy * x);
		const bx = 2 * (qy * dz - qz * dy),
			by = 2 * (qz * dx - qx * dz),
			bz = 2 * (qx * dy - qy * dx);
		// Slab test against the box grown by the pad.
		let t0 = 0,
			t1 = t;
		let hit = true;
		for (let k = 0; k < 3 && hit; k++) {
			const h = (k === 0 ? half.x : k === 1 ? half.y : half.z) + pad;
			const o =
				k === 0
					? x + qw * ax + qy * az - qz * ay
					: k === 1
						? y + qw * ay + qz * ax - qx * az
						: z + qw * az + qx * ay - qy * ax;
			const v =
				k === 0
					? dx + qw * bx + qy * bz - qz * by
					: k === 1
						? dy + qw * by + qz * bx - qx * bz
						: dz + qw * bz + qx * by - qy * bx;
			if (Math.abs(v) < 1e-12) {
				if (Math.abs(o) > h) hit = false;
				continue;
			}
			const one = (-h - o) / v,
				two = (h - o) / v;
			t0 = Math.max(t0, one > two ? two : one);
			t1 = Math.min(t1, one > two ? one : two);
			if (t0 > t1) hit = false;
		}
		// A box the shoulder is already inside (grown by the pad) does not count.
		if (hit && t0 > 0) t = Math.min(t, t0);
	}
	return t;
}

/** Whether `p` is inside one of the boxes grown by the pad: the ones `boomClear` leaves out. */
function within(p: Vec3, boxes: readonly Box[], pad: number): boolean {
	return boxes.some((b) => {
		const q = b.orientation;
		const o = rotateVector(
			{ x: -q.x, y: -q.y, z: -q.z, w: q.w },
			{ x: p.x - b.center.x, y: p.y - b.center.y, z: p.z - b.center.z }
		);
		return (['x', 'y', 'z'] as const).every((a) => Math.abs(o[a]) <= b.half[a] + pad);
	});
}

export interface FootView extends ChaseView {
	/** The feet's height as the eye follows it, eased over steps. */
	readonly floor: number;
	/** How much of the boom is out, 0..1 (#3288): what a doorway the pilot walked through eases in from. */
	readonly reach?: number;
	/** How far a doorway lets the boom out, 0..1 (#3305): what it eases out from once the doorway lets go. */
	readonly door?: number;
	/** The boom's root, the head (#1152): the hold's clip brings the eye in from here, never from the aim point. */
	pivot: Vec3;
}

/**
 * The camera this frame. `pilot` is drawn where it is between steps;
 * `boxes` are the walls round it (world near, with the doors' leaves);
 * `doorways` the ones between its rooms (world doorways), closed to the eye too.
 */
export function footCamera(
	pilot: Pilot,
	previous: FootView | null,
	dtMs: number,
	tuning: PilotTuning,
	boxes: readonly Box[],
	doorways: readonly Box[] = [],
	/** Metres further back than `SHOULDER.back`. */
	further = 0,
	/** Mouse-wheel camera distance scale and first-person flag (#3396). */
	zoom?: CameraZoom
): FootView {
	const { head, dir } = lookFrom(pilot, tuning);
	// The feet step at once; the eye's height follows over a moment, never
	// more than a step behind.
	const feet = pilot.position.y;
	const eased = previous ? approach(previous.floor, feet, dtMs, SHOULDER.stepLag) : feet;
	const floor = Math.max(feet - tuning.stepUp, Math.min(feet + tuning.stepUp, eased));
	const y = head.y - feet + floor;
	const from = { x: head.x, y, z: head.z };
	const fp = fpOf(zoom);
	const first: FootView = {
		eye: from,
		target: {
			x: from.x + dir.x * SHOULDER.aim,
			y: from.y + dir.y * SHOULDER.aim,
			z: from.z + dir.z * SHOULDER.aim
		},
		up: { x: 0, y: 1, z: 0 },
		boomOrientation: { x: 0, y: 0, z: 0, w: 1 },
		pivot: from,
		reach: 0,
		door: 0,
		floor
	};
	if (fp >= 1) return first;
	const r = rightOf(pilot.yaw);
	const shoulder = {
		x: head.x + r.x * SHOULDER.right,
		y: y + SHOULDER.up,
		z: head.z + r.z * SHOULDER.right
	};
	const back = (SHOULDER.back + further) * (zoom?.scale ?? 1);
	const want = {
		x: shoulder.x - dir.x * back,
		y: shoulder.y - dir.y * back,
		z: shoulder.z - dir.z * back
	};
	// The boom runs from the head, so a wall at the right shoulder pulls it in too.
	const wall = boomClear(from, want, boxes, SHOULDER.clear);
	// The next room is not seen past a doorway's edge (#3288). A boom swung toward one is
	// already in at the wall beside it, so it never opens; one the pilot has just walked
	// through is still out behind them, and follows over a moment rather than jumping.
	const door = boomClear(from, want, doorways, SHOULDER.clear);
	const out = previous?.reach ?? door;
	// A pilot backing through one is let go of all at once, by the doorway as the head comes to
	// it and by the wall beside it from inside (#3305): the boom then follows out over the same
	// moment. Never past `door`, so never into the next room.
	const held = within(from, doorways, SHOULDER.clear) ? out : (previous?.door ?? door);
	const doorOut = approach(door < out ? out : Math.min(door, held), door, dtMs, SHOULDER.doorLag);
	const t = Math.min(wall, doorOut);
	const rawX = from.x + (want.x - from.x) * t;
	const rawY = from.y + (want.y - from.y) * t;
	const rawZ = from.z + (want.z - from.z) * t;
	// Looking steeply up (#397), the boom swings under the shoulder: keep it over
	// the floor when standing, or over whatever solid lies underneath mid-air (#4578).
	const ground = pilot.grounded ? floor : floorBelow(boxes, rawX, from.y, rawZ);
	const eye = {
		x: rawX,
		y: Math.max(ground + SHOULDER.floorClear, rawY),
		z: rawZ
	};
	// Shift the aim point with the eye (#4578), so wall pull-in or floor lift moves
	// the camera closer without swinging the view off `dir`.
	const aimSpan = SHOULDER.aim + back;
	const target = {
		x: eye.x + dir.x * aimSpan,
		y: eye.y + dir.y * aimSpan,
		z: eye.z + dir.z * aimSpan
	};
	const third: FootView = {
		eye,
		target,
		up: { x: 0, y: 1, z: 0 },
		boomOrientation: { x: 0, y: 0, z: 0, w: 1 },
		// The boom's root, the head: always the pilot's side of a wall (#1152).
		pivot: from,
		reach: t,
		door: doorOut,
		floor
	};
	if (fp <= 0) return third;
	return {
		...blendViews(third, first, fp),
		reach: t * (1 - fp),
		door: doorOut * (1 - fp)
	};
}

/**
 * In a lift car (#634), where a camera over the shoulder has no room and the
 * pilot's helmet hid the buttons: the eye is the pilot's own, at the head,
 * looking along the look (the model is hidden), so the reticle in the
 * screen's middle rests on what the pilot is looking at. A guess, not yet
 * seen by David.
 */
export function carCamera(pilot: Pilot, tuning: PilotTuning): FootView {
	const { head, dir } = lookFrom(pilot, tuning);
	return {
		eye: { ...head },
		target: {
			x: head.x + dir.x * SHOULDER.aim,
			y: head.y + dir.y * SHOULDER.aim,
			z: head.z + dir.z * SHOULDER.aim
		},
		up: { x: 0, y: 1, z: 0 },
		boomOrientation: { x: 0, y: 0, z: 0, w: 1 },
		pivot: { ...head },
		floor: pilot.position.y
	};
}

/** Seconds the camera takes to swing in to the eyes as the pilot steps into a car (#634), and back out. */
export const CAR_SWING = 0.2;

/** `a` and `b` mixed, `k` of the way to `b`: the swing in and out of a lift car (#634). */
export function blendViews(a: FootView, b: FootView, k: number): FootView {
	if (k <= 0) return a;
	if (k >= 1) return b;
	const mix = (p: Vec3, q: Vec3) => ({
		x: p.x + (q.x - p.x) * k,
		y: p.y + (q.y - p.y) * k,
		z: p.z + (q.z - p.z) * k
	});
	return {
		eye: mix(a.eye, b.eye),
		target: mix(a.target, b.target),
		up: { x: 0, y: 1, z: 0 },
		boomOrientation: { x: 0, y: 0, z: 0, w: 1 },
		pivot: mix(a.pivot, b.pivot),
		floor: a.floor + (b.floor - a.floor) * k
	};
}

/**
 * The doorways between a building's rooms, as the camera meets them (#3288):
 * each filled flush with its wall, so to the eye the wall runs on unbroken. Not
 * a lift's: its car has its own camera, at the pilot's eyes.
 */
export function roomDoorways(floors: readonly { readonly walls: readonly Partition[] }[]): Box[] {
	return floors.flatMap((f) =>
		f.walls
			.filter((w) => w.kind !== 'lift')
			.flatMap((w) => {
				const dx = w.b[0] - w.a[0],
					dz = w.b[1] - w.a[1];
				const l = Math.hypot(dx, dz);
				// The box's own x runs along the wall.
				const psi = Math.atan2(-dz, dx);
				return w.gaps.map((g) => {
					const m = (g.from + g.to) / 2 / l;
					return {
						center: { x: w.a[0] + dx * m, y: (w.y0 + g.top) / 2, z: w.a[1] + dz * m },
						half: { x: (g.to - g.from) / 2, y: (g.top - w.y0) / 2, z: w.thickness / 2 },
						orientation: { x: 0, y: Math.sin(psi / 2), z: 0, w: Math.cos(psi / 2) }
					};
				});
			})
	);
}

/**
 * Each street door's leaf, as the camera meets it (not the pilot): a doorway
 * is closed to the eye, so it stays on the pilot's side of a facade.
 */
export function doorLeaves(
	doors: readonly {
		a: readonly [number, number];
		b: readonly [number, number];
		out: readonly [number, number];
		y0: number;
		y1: number;
	}[]
): Box[] {
	return doors.map((d) => {
		const cx = (d.a[0] + d.b[0]) / 2,
			cz = (d.a[1] + d.b[1]) / 2;
		const w = Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]);
		// The leaf's own x runs along the door; z is through it, along `out`.
		const psi = Math.atan2(d.out[0], d.out[1]);
		return {
			center: { x: cx, y: (d.y0 + d.y1) / 2, z: cz },
			half: { x: w / 2 + 0.3, y: (d.y1 - d.y0) / 2 + 0.3, z: 0.05 },
			orientation: { x: 0, y: Math.sin(psi / 2), z: 0, w: Math.cos(psi / 2) }
		};
	});
}
