/**
 * The Earth town's street doors (#3366): two wooden leaves hung at the jambs,
 * with no latch and no motor. They stand shut however near anybody is, swing
 * off whoever runs into them, whichever side they come from, and fall shut
 * behind them on their springs.
 *
 * A leaf never stops a body: it is the leaf that gives way, so nobody is
 * slowed or turned in a doorway. Swinging on its own it stops at the house: a
 * wall, a stair or a cupboard. Pinned between one and somebody, it goes into
 * the wall sooner than through them.
 *
 * Its hinges are the kind that throw a leaf clear of its opening: as it swings
 * inwards it is carried in along the jamb, to the wall's inside face. So it
 * folds back past square on either side, and whoever turns hard at the door
 * has no leaf in the way.
 *
 * Engine-free: plain records, stepped on the fixed tick by ./swingDoorStep.
 * Every number is a guess (taste:pacing), not yet seen by David.
 */
import type { StreetDoor } from '../city/interior';
import { SKIN } from '../city/stairFrame';
import type { Box } from '../collision/proxy';
import type { Vec3 } from '../math';

export const SWING = {
	/** A leaf's thickness, and how far its hinge stands in from the jamb and proud of the facade (m). */
	thick: 0.05,
	jamb: 0.035,
	proud: 0.07,
	/** Half the crack between the two leaves, shut (m). */
	crack: 0.005,
	/** How far a leaf folds back, either way (radians). */
	most: (165 * Math.PI) / 180,
	/** The springs that shut it: the pull (1/s²) and the drag (1/s). Under-damped: it flaps once or twice. */
	spring: 13,
	drag: 3.4,
	/** The fastest a shove leaves it turning (radians/s), and what is left of that off a stop. */
	fling: 7,
	bounce: 0.2,
	/** Slower and nearer shut than this (radians/s, radians), it is shut. */
	still: { speed: 0.12, angle: 0.015 },
	/** A leaf turning slower than this (radians/s) as it meets the other, or a wall, makes no sound. */
	heard: 0.5,
	/** How far ahead of somebody on the move their arms, and what they carry, meet a leaf (m). */
	reach: 0.3,
	/** What it is kept off the house by (m), beyond its own half thickness. */
	clear: 0.005
} as const;

/** One leaf: how far it stands open (radians, 0 shut, + swung out of the house, - into it), and its turning. */
export interface Leaf {
	readonly angle: number;
	readonly speed: number;
}

/** A door on the move: which of the town's (`TownDoor`), its leaves at the doorway's `a` side and `b` side. */
export interface SwingDoor {
	readonly at: number;
	readonly leaves: readonly [Leaf, Leaf];
}

/** A street door of the town: its doorway and the house it opens into. */
export interface TownDoor {
	readonly building: number;
	readonly door: StreetDoor;
}

/** Somebody at a door: where they are and were a step ago (on plan), their feet, height and half width (m). */
export interface Body {
	readonly x: number;
	readonly z: number;
	readonly wasX: number;
	readonly wasZ: number;
	readonly y: number;
	readonly tall: number;
	readonly radius: number;
}

/** What a door did in a step, for the ear: pushed off shut, met its other leaf again, or hit a stop. */
export interface DoorSwing {
	readonly kind: 'push' | 'shut' | 'stop';
	readonly at: Vec3;
	/** How fast the leaf turned (radians/s). */
	readonly speed: number;
}

export const SHUT: Leaf = { angle: 0, speed: 0 };
const isShut = (l: Leaf) => l.angle === 0 && l.speed === 0;
/** Leaf 0 is hung at `a`, leaf 1 at `b`. */
const SIDES = [0, 1] as const;

type Plan = readonly [number, number];

/** Where a leaf stands on plan at `angle`: its hinge, the way it points from there, and its length (m). */
export interface LeafPose {
	readonly hinge: Plan;
	readonly along: Plan;
	/** The way its tip goes as its angle grows. */
	readonly turn: Plan;
	readonly long: number;
}

export function leafPose(d: StreetDoor, side: 0 | 1, angle: number): LeafPose {
	const [from, to] = side ? [d.b, d.a] : [d.a, d.b];
	const wide = Math.hypot(to[0] - from[0], to[1] - from[1]);
	const u: Plan = [(to[0] - from[0]) / wide, (to[1] - from[1]) / wide];
	// Swung in, it is carried from the facade to the wall's inside face by the time it is square.
	const t = Math.min(1, Math.max(0, -angle / (Math.PI / 2)));
	const out = SWING.proud - (SKIN + 2 * SWING.proud) * t * t * (3 - 2 * t);
	const [c, s] = [Math.cos(angle), Math.sin(angle)];
	return {
		hinge: [
			from[0] + u[0] * SWING.jamb + d.out[0] * out,
			from[1] + u[1] * SWING.jamb + d.out[1] * out
		],
		along: [u[0] * c + d.out[0] * s, u[1] * c + d.out[1] * s],
		turn: [d.out[0] * c - u[0] * s, d.out[1] * c - u[1] * s],
		long: wide / 2 - SWING.jamb - SWING.crack
	};
}

/** How far (x, z) is from the middle line of a leaf (m), and how far on its `out` side of it: negative, on the other. */
export function fromLeaf(d: StreetDoor, side: 0 | 1, angle: number, x: number, z: number) {
	const { hinge, along, turn, long } = leafPose(d, side, angle);
	const [dx, dz] = [x - hinge[0], z - hinge[1]];
	const on = Math.min(long, Math.max(0, dx * along[0] + dz * along[1]));
	return {
		off: Math.hypot(dx - along[0] * on, dz - along[1] * on),
		side: dx * turn[0] + dz * turn[1]
	};
}

/** The notches the search goes in for how far a leaf must turn (radians): under a body's width at its tip. */
const NOTCH = Math.PI / 60;

/**
 * How far `angle` is turned `way` (+1 or -1) by a body at (x, z): just clear of
 * it, or, squeezed past the very hinge, as clear as turning gets it.
 */
function shoved(d: StreetDoor, side: 0 | 1, angle: number, way: number, b: Body): number {
	const apart = b.radius + SWING.thick / 2;
	const off = (a: number) => fromLeaf(d, side, a, b.x, b.z).off;
	let from = angle;
	let room = off(from);
	if (room >= apart) return angle;
	for (;;) {
		const to = Math.min(SWING.most, Math.max(-SWING.most, from + NOTCH * way));
		const more = off(to);
		if (more <= room + 1e-6) return from;
		if (more >= apart) {
			let [short, clear] = [from, to];
			for (let i = 0; i < 12; i++) {
				const mid = (short + clear) / 2;
				if (off(mid) >= apart) clear = mid;
				else short = mid;
			}
			return clear;
		}
		[from, room] = [to, more];
	}
}

/** Whether a leaf at `angle` is in any of `solids`. */
export function leafIn(d: StreetDoor, side: 0 | 1, angle: number, solids: readonly Box[]): boolean {
	const { hinge, along, long } = leafPose(d, side, angle);
	const apart = SWING.thick / 2 + SWING.clear;
	const steps = Math.ceil(long / 0.1);
	return solids.some((b) => {
		const { w, y } = b.orientation;
		const [c, s] = [w * w - y * y, 2 * w * y];
		for (let i = 0; i <= steps; i++) {
			const dx = hinge[0] + (along[0] * long * i) / steps - b.center.x;
			const dz = hinge[1] + (along[1] * long * i) / steps - b.center.z;
			const u = Math.abs(dx * c - dz * s) - b.half.x;
			const v = Math.abs(dx * s + dz * c) - b.half.z;
			if (Math.hypot(Math.max(0, u), Math.max(0, v)) < apart) return true;
		}
		return false;
	});
}

/** As far from `from` toward `to` as a leaf can turn before it meets `solids`. */
function free(d: StreetDoor, side: 0 | 1, from: number, to: number, solids: readonly Box[]) {
	if (from === to || !solids.length) return to;
	const steps = Math.ceil(Math.abs(to - from) / NOTCH);
	let at = from;
	for (let i = 1; i <= steps; i++) {
		const next = from + ((to - from) * i) / steps;
		// One already in something (a wardrobe thrown down on it) may still turn out of it.
		if (leafIn(d, side, next, solids) && !leafIn(d, side, at, solids)) return at;
		at = next;
	}
	return to;
}

/** Whether a body is at the height of a door. */
const level = (d: StreetDoor, b: Body) => b.y < d.y1 && b.y + b.tall > d.y0;

/** How near its doorway's middle (m, on plan) a body can touch a leaf, however it stands. */
export const doorReach = (d: StreetDoor, radius: number): number => {
	const wide = Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]);
	return wide + SKIN + SWING.proud + radius + SWING.thick;
};

/** Whether anybody of `bodies` touches a leaf of `d` as it stands. */
export function touched(
	d: StreetDoor,
	leaves: SwingDoor['leaves'],
	bodies: readonly Body[]
): boolean {
	return bodies.some(
		(b) =>
			level(d, b) &&
			SIDES.some(
				(side) => fromLeaf(d, side, leaves[side].angle, b.x, b.z).off < b.radius + SWING.thick / 2
			)
	);
}

/**
 * A door's leaves `dtMs` on: their springs (not with `pushOnly`, a second
 * player's step of the same tick), then off everybody who is in their way.
 * `solids` are what stops one on its own swing.
 */
export function stepLeaves(
	d: StreetDoor,
	was: SwingDoor['leaves'],
	bodies: readonly Body[],
	solids: readonly Box[],
	dtMs: number,
	pushOnly = false
): { leaves: SwingDoor['leaves']; did: DoorSwing[] } {
	const dt = dtMs / 1000;
	const did: DoorSwing[] = [];
	const near = bodies.filter((b) => level(d, b));
	const said = (kind: DoorSwing['kind'], side: 0 | 1, angle: number, speed: number) => {
		const { hinge, along, long } = leafPose(d, side, angle);
		const at = {
			x: hinge[0] + along[0] * long,
			y: (d.y0 + d.y1) / 2,
			z: hinge[1] + along[1] * long
		};
		did.push({ kind, at, speed: Math.abs(speed) });
	};
	const step = (side: 0 | 1): Leaf => {
		const leaf = was[side];
		let { angle, speed } = leaf;
		if (!pushOnly && !isShut(leaf)) {
			speed += (-SWING.spring * angle - SWING.drag * speed) * dt;
			const want = Math.min(SWING.most, Math.max(-SWING.most, angle + speed * dt));
			const to = free(d, side, angle, want, solids);
			if (to !== angle + speed * dt) {
				if (Math.abs(speed) > SWING.heard) said('stop', side, to, speed);
				speed *= -SWING.bounce;
			} else if (angle * to < 0 && Math.abs(speed) > SWING.heard) said('shut', side, 0, speed);
			angle = to;
		}
		/** The pace (m/s) of whoever holds it, 0 with nobody: at arm's length, the turn they shove it with. */
		let held = 0;
		for (const b of near) {
			// The side of the leaf they came from is the side they push.
			const way = fromLeaf(d, side, leaf.angle, b.wasX, b.wasZ).side > 0 ? -1 : 1;
			const to = shoved(d, side, angle, way, b);
			if (to === angle) continue;
			held = Math.max(held, Math.hypot(b.x - b.wasX, b.z - b.wasZ) / dt, 1e-6);
			const turned = (to - leaf.angle) / dt;
			speed = Math.min(SWING.fling, Math.max(-SWING.fling, turned));
			angle = to;
		}
		if (held && isShut(leaf)) said('push', side, angle, held);
		const { still } = SWING;
		return !held && Math.abs(angle) < still.angle && Math.abs(speed) < still.speed
			? SHUT
			: { angle, speed };
	};
	return { leaves: [step(0), step(1)], did };
}

/** Whether both of a door's leaves are shut and at rest. */
export const doorShut = ({ leaves }: SwingDoor): boolean => leaves.every(isShut);
