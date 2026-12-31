// Where the rider's big boots are on the Cyclone (#4277, ./bigBoots), for ./ridePose to bend the
// legs to: flat and level beside it as it rides along, the inside one laid along the road in a
// fast corner, down flat at a stop, on their toes pushing off, and over the seat getting on and
// off. Half as wide again as the rider's own, they are set further out, clear of the engine's
// covers and the rear wheel, and none of either boot is ever under the road.
//
// Plain maths in the file's frame. Every number is a guess (Taste.md), not yet seen by David.
import {
	add,
	cross,
	dot,
	length,
	multiply,
	rotateVector,
	scale,
	slerp,
	sub,
	type Quat,
	type Vec3
} from '../../core/math';
import { heldOver, outOf, pointed, sunk, type Boot, type Side } from './bigBoots';
import { carry, turnAbout, unit, type JointAt } from './cycloneRider';
import type { RidePose, Road } from './ridePose';

/** Out from the bike's middle, up and ahead (m): the middle of a sole. */
export const BOOT_RIDE = {
	/** Riding along: level, its toes this far out (radians). */
	peg: { out: 0.4, up: 0.26, ahead: -0.13, toes: 0.1 },
	/** Hung off the inside: laid back beside the road as the knee goes down, its toes turned out (radians, about ahead, across and up). */
	hung: {
		...{ out: 0.62, up: 0.83, ahead: -1.25, roll: -0.02, pitch: 1.53, yaw: -0.61 },
		...{ early: 0.71, swing: 0.92, clear: 0.02 }
	},
	/** Down on the road, at a stop and skimming it in a slide. */
	stop: { out: 0.46, ahead: -0.12, toes: 0.25 },
	slide: { out: 0.56, ahead: 0.2 },
	/** Pushing off, on their toes. */
	push: { out: 0.42, ahead: -0.02, heel: 0.45 },
	/** Getting on: stood beside it, from the hips, and the one going over the seat on its way there. */
	beside: {
		planted: { out: 0.24, ahead: 0.02 },
		swung: { out: -0.1, ahead: 0 },
		toes: 0.2,
		/** At its highest its sole is turned out from the hip, and its toes down (radians). */
		tip: 1.1,
		back: 0.54,
		yaw: 0,
		over: [
			[-0.74, 1.0, -0.69],
			[-0.02, 1.6, -1.12],
			[0.6, 1.14, -0.92]
		]
	},
	/** The furthest an ankle bends (radians). */
	ankle: 0.78,
	/** The bike's covers and its rear wheel are inside this, up to there (m). */
	flank: { out: 0.215, up: 0.6 }
} as const;

const X: Vec3 = { x: 1, y: 0, z: 0 };
const Y: Vec3 = { x: 0, y: 1, z: 0 };
const Z: Vec3 = { x: 0, y: 0, z: 1 };
const mixed = (a: Vec3, b: Vec3, k: number): Vec3 => add(a, scale(sub(b, a), k));

export interface BootRide {
	readonly side: Side;
	readonly boot: Boot;
	readonly pose: RidePose;
	readonly road: Road;
	/** How far this boot is hung on the inside, and down on the road (0 .. 1). */
	readonly hung: number;
	readonly down: number;
	/** Stood beside it (m), the way the file's x goes to there, and how far this one has come: planted there, or over the seat. */
	readonly beside: { readonly near: number; readonly out: number; readonly ahead: number };
	readonly planted: boolean;
	readonly gone: number;
	/** Further out, over the saddle (m, ./saddleDrop). */
	readonly wide: number;
	/** Along a smooth line through all of `points`. */
	through(points: readonly Vec3[], k: number): Vec3;
}

/** Where one boot is held. */
export function bootRide(
	at: BootRide,
	/** The knee, and where the shin ends, with the boot held there. */
	bent: (at: Vec3) => { readonly knee: Vec3; readonly end: Vec3 }
): JointAt {
	const { side, boot, pose, road, hung, down, beside, planted, gone } = at;
	const B = BOOT_RIDE;
	const out = outOf(side);
	const { up } = road;
	/** The road at (x, z). */
	const onRoad = (x: number, z: number): Vec3 => ({
		x,
		y: -(road.over + up.x * x + up.z * z) / Math.max(0.3, up.y),
		z
	});
	const level = carry(Y, X, up, unit(sub(X, scale(up, up.x))));
	const flat = (toes: number) => multiply(level, pointed(side, toes));

	let sole: Vec3 = { x: out * (B.peg.out + at.wide), y: B.peg.up, z: B.peg.ahead };
	let turn: Quat = pointed(side, B.peg.toes);
	let clear = B.hung.clear;
	if (hung > 0) {
		const H = B.hung;
		const laid = multiply(
			multiply(turnAbout(Z, out * H.roll), turnAbout(X, H.pitch)),
			multiply(turnAbout(Y, out * H.yaw), pointed(side, 0))
		);
		sole = mixed(sole, { x: out * H.out, y: H.up, z: H.ahead }, hung);
		turn = slerp(turn, laid, hung ** H.early);
	}
	if (down > 0) {
		const k = pose.slide;
		const spot = onRoad(
			out * (B.stop.out + (B.slide.out - B.stop.out) * k),
			B.stop.ahead + (B.slide.ahead - B.stop.ahead) * k
		);
		sole = mixed(sole, spot, down);
		turn = slerp(turn, flat(B.stop.toes), down);
		clear *= 1 - down;
	}
	if (pose.push > 0) {
		const P = B.push;
		sole = mixed(sole, onRoad(out * P.out, P.ahead - pose.stroke), pose.push);
		turn = slerp(turn, multiply(turnAbout(X, P.heel), flat(B.peg.toes)), pose.push);
		clear *= 1 - pose.push;
	}
	if (gone > 0) {
		const W = B.beside;
		const { near } = beside;
		const to = planted ? W.planted : W.swung;
		const spot = onRoad(
			near * (beside.out + to.out),
			beside.ahead + to.ahead - (planted ? pose.stroke : 0)
		);
		sole = planted
			? mixed(sole, spot, gone)
			: at.through([sole, ...W.over.map(([a, b, c]) => ({ x: near * a, y: b, z: c })), spot], gone);
		turn = slerp(turn, flat(W.toes), gone);
		if (!planted) {
			const high = Math.sin(gone * Math.PI);
			const tipped = multiply(
				multiply(turnAbout(Z, -near * high * W.tip), turnAbout(X, high * W.back)),
				turnAbout(Y, -near * high * W.yaw)
			);
			turn = multiply(tipped, turn);
		}
		clear *= 1 - gone;
	}
	/** How much of its turn is given: on the road and hung off. The rest goes with the leg. */
	const given = Math.min(1, Math.max(down, planted ? gone : gone ** 6, hung * 2.5));
	let held = heldOver(boot, sole, turn);
	for (let n = 0; n < 4; n++) {
		// No further over than an ankle bends: past that, the boot goes with the shin.
		const { knee, end } = bent(held.at);
		const shin = unit(sub(knee, end));
		const top = rotateVector(held.turn, Y);
		const off = Math.acos(Math.min(1, Math.max(-1, dot(top, shin))));
		const over = Math.max(0, off - B.ankle) * (1 - given);
		const axis = cross(top, shin);
		held = {
			at: end,
			turn:
				over && length(axis) > 1e-6 ? multiply(turnAbout(unit(axis), over), held.turn) : held.turn
		};
		// Out of the bike's side...
		const { flank } = B;
		const toward = !planted && gone > 0.5 ? -out : out;
		let inside = 0;
		for (const p of boot.round) {
			const c = add(held.at, rotateVector(held.turn, p));
			if (c.y < flank.up && c.x * toward > -0.1)
				inside = Math.max(inside, flank.out - c.x * toward);
		}
		if (inside > 0) held = { ...held, at: add(held.at, { x: toward * inside, y: 0, z: 0 }) };
		// ...and up out of the road.
		const short = sunk(boot, held, up, clear - road.over);
		if (short > 0) held = { ...held, at: add(held.at, scale(up, short)) };
	}
	return held;
}
