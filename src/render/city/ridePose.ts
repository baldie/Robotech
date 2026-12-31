// The rider works the Cyclone (#4085): tucked low flat out, up under the brake, off
// the inside of the seat with a knee on the road in a fast corner, a boot down
// in a brake slide and at a stop, up on the pegs in the air and folding as it lands.
//
// Over the pose cycloneRider.ts holds the bars in. The legs are two bones each, so
// a foot stays on its peg: the knee can only swing round the line from hip to
// ankle, and it is swung out till its puck meets the road, wherever that is. So it
// touches on the flat and on a slope alike, and never goes in.
//
// Plain maths in the file's frame (glTF: the front +z, the rider's left +x), so a
// test runs it without a scene. Every number is a guess (Taste.md), not yet seen
// by David.
import {
	add,
	clamp,
	cross,
	dot,
	length,
	multiply,
	scale,
	slerp,
	smoothstep,
	sub
} from '../../core/math';
import type { Quat, Vec3 } from '../../core/math';
import { back, carry, turnAbout, unit, within, type JointAt, type RiderBody } from './cycloneRider';
import { BOOT_RIDE, bootRide } from './bootRide';
import { heldAt, type Boots } from './bigBoots';
import { overSaddle } from './saddleDrop';

export const RIDE = {
	/** Flat out: back in the seat and down behind the screen (m), and folded forward (radians). */
	tuck: { back: 0.1, down: 0.03, lean: 0.62 },
	/** Braking: up and forward against the tank (m), back straight and head high (radians). */
	sit: { ahead: 0.1, up: 0.05, lean: -0.2, head: 0.12 },
	/** Hung off the inside: over, down and back (m); folded, rolled and turned into the corner (radians). */
	hang: {
		out: 0.18,
		down: 0.14,
		back: 0.04,
		lean: 0.3,
		roll: 0.06,
		yaw: 0.2,
		/** ...and their shoulders a little back from it, so the outside hand still reaches at full lock. */
		shoulders: -0.1,
		/** How far round the knee is swung out if the road does not stop it (radians). */
		swing: 0.45,
		/** The inside boot, drawn up clear of the road (m): level with it, and at least this far off it. */
		heel: { out: 0.02, up: 0.13, ahead: 0.08, clear: 0.03 }
	},
	/** From the knee's joint to the face of its puck, and from the ankle to its sole (m). */
	puck: 0.125,
	/** A foot down (m, from the bike's middle): skimming ahead in a slide, or under the hip at a stop; and the hips over to it. */
	foot: {
		slide: { out: 0.52, ahead: 0.16 },
		stop: { out: 0.43, ahead: -0.2 },
		over: 0.07,
		down: 0.02
	},
	/** In the air: up off the seat (m), bent at the waist (radians). */
	rise: { up: 0.15, back: 0.05, lean: 0.12 },
	/** Landing: folded down over the tank (radians, m). */
	fold: { lean: 0.5, down: 0.03 },
	/**
	 * Pushing off (#4086): both boots on their toes this far out, from this far ahead (m), left behind
	 * as the bike goes; the heels up (radians, m); and the rider heaving forward over the bars.
	 */
	push: { out: 0.3, ahead: 0.08, heel: 0.6, up: 0.115, down: 0.04, forward: 0.09, lean: 0.48 },
	/**
	 * A leg over (#4086). Stood beside it, the hips this far out and ahead of its middle (m); the
	 * standing boot and the one swung over, from there; and that one's way over the seat, on
	 * the bike (m: out to the side they stand on, up, ahead).
	 */
	mount: {
		out: 0.5,
		ahead: -0.22,
		boot: { out: 0.04, ahead: 0.06 },
		swung: { out: -0.1, ahead: -0.12 },
		over: [
			[-0.26, 1.1, -0.86],
			[-0.02, 1.42, -0.84],
			[0.3, 1.1, -0.78]
		],
		/** Stood up straight from how they sit (radians), and the hip lifted on the leg going over. */
		lean: -0.72,
		hip: 0.42
	}
} as const;

/** What the rider is doing, each eased (./rideLook). Sides are -1 the left .. 1 the right. */
export interface RidePose {
	readonly tuck: number;
	readonly sit: number;
	readonly hang: number;
	/** The boot on the road, and how much of that is a slide's: 0 at a stop .. 1. */
	readonly foot: number;
	readonly slide: number;
	readonly rise: number;
	readonly fold: number;
	/** How far the bike is down on its wheels (m); under 0, up off them. */
	readonly squash: number;
	/** Pushing off with both boots (#4086), and how far the road has gone by since they went down (m). */
	readonly push: number;
	readonly stroke: number;
	/** Getting on or off (#4086): 0 sat on it .. 1 stood beside it, on `side`, this much further out and ahead than `RIDE.mount` (m). */
	readonly beside: number;
	readonly side: number;
	readonly out: number;
	readonly ahead: number;
	/** Coming down into the saddle (#4263, ./saddleDrop): this far over it still, to its right and ahead (m). */
	readonly drop: number;
	readonly dropRight: number;
	readonly dropAhead: number;
}
export const SEATED: RidePose = {
	...{ tuck: 0, sit: 0, hang: 0, foot: 0, slide: 0, rise: 0, fold: 0, squash: 0 },
	...{ push: 0, stroke: 0, beside: 0, side: -1, out: 0, ahead: 0 },
	...{ drop: 0, dropRight: 0, dropAhead: 0 }
};

/** The road under the bike, in the file's frame: `up` off it, and how far the bike's own origin is over it (m). */
export interface Road {
	readonly up: Vec3;
	readonly over: number;
}

export const LEVEL_ROAD: Road = { up: { x: 0, y: 1, z: 0 }, over: 0 };

export interface RiderLegs {
	/** Each leg's joints and the hips in their parents, and the rest for the hold on the bars. */
	at(
		pose: RidePose,
		road: Road,
		/** The armour's boots on them (#4277, ./bigBoots), each held at its foot's joint. Absent: their own. */
		boots?: Boots | null
	): { readonly body: RiderBody; readonly joints: ReadonlyMap<string, JointAt> };
}

const X = { x: 1, y: 0, z: 0 };
const Y = { x: 0, y: 1, z: 0 };
const Z = { x: 0, y: 0, z: 1 };
const SIDES = ['L', 'R'] as const;
const mixed = (a: Vec3, b: Vec3, k: number): Vec3 => add(a, scale(sub(b, a), k));
/** Along a smooth line through all of `points`, 0 the first .. 1 the last. */
function through(points: readonly Vec3[], k: number): Vec3 {
	const last = points.length - 1;
	const i = Math.min(last - 1, Math.floor(clamp(k, 0, 1) * last));
	const t = clamp(k, 0, 1) * last - i;
	const [b, c] = [points[i]!, points[i + 1]!];
	const [a, d] = [points[i - 1] ?? b, points[i + 2] ?? c];
	const [t2, t3] = [t * t, t * t * t];
	return add(
		add(scale(a, (-t3 + 2 * t2 - t) / 2), scale(b, (3 * t3 - 5 * t2 + 2) / 2)),
		add(scale(c, (-3 * t3 + 4 * t2 + t) / 2), scale(d, (t3 - t2) / 2))
	);
}
/** How far the rider's own soles are under their ankles (m, measured). */
export const RIDER_SOLE = 0.154;
const LEG = ['upper_leg', 'lower_leg', 'foot'] as const;
/** The joints the pose moves that the hold on the bars does not. */
export const RIDE_JOINTS: readonly string[] = [
	'hips',
	...SIDES.flatMap((s) => LEG.map((j) => `${j}_${s}`))
];

/** The rider's legs, from the seat they were made in (`rest`) and stood as bound (`stood`); null where the file lacks a joint. */
export function riderLegs(
	rest: ReadonlyMap<string, JointAt>,
	stood: ReadonlyMap<string, JointAt>
): RiderLegs | null {
	const chain = (from: ReadonlyMap<string, JointAt>, side: 'L' | 'R'): JointAt[] | null => {
		const out: JointAt[] = [];
		for (const name of ['hips', ...LEG.map((j) => `${j}_${side}`)]) {
			const j = from.get(name);
			if (!j) return null;
			out.push(out.length ? within(out[out.length - 1]!, j) : j);
		}
		return out;
	};
	const legs = SIDES.map((side) => ({ side, sat: chain(rest, side), up: chain(stood, side) }));
	if (legs.some((l) => !l.sat || !l.up)) return null;
	const hipsAt = rest.get('hips')!;
	const stoodHips = stood.get('hips')!;
	return {
		at(pose, road, boots) {
			const { tuck, sit, hang, foot, rise, fold } = pose;
			const [off, down] = [Math.abs(hang), Math.abs(foot)];
			// Hung off, they are as low as they go: none of the tuck on top.
			const low = tuck * (1 - off);
			const { push, stroke, beside } = pose;
			/** The file's x toward the side they get on and off (#4086). */
			const near = pose.side > 0 ? -1 : 1;
			const { mount } = RIDE;
			const falls = overSaddle(pose);
			/** How far their weight has gone over to the leg they stand on. */
			const stands = smoothstep(0.1, 0.85, beside);
			/** How far the other has come over the seat; and at its highest there. */
			const comes = smoothstep(0.1, 0.9, beside);
			const high = Math.sin(comes * Math.PI);
			const place = { out: mount.out + pose.out, ahead: mount.ahead + pose.ahead };
			/** `up` over the road at (x, z), square to it. */
			const onRoad = (x: number, z: number, up: number): Vec3 =>
				add(
					{ x, y: -(road.over + road.up.x * x + road.up.z * z) / Math.max(0.3, road.up.y), z },
					scale(road.up, up)
				);
			/** How far the bike lies over to its right (radians). */
			const over = Math.atan2(road.up.x, road.up.y);
			// The rider's right is -x.
			const sat: JointAt = {
				at: add(hipsAt.at, {
					x: -hang * RIDE.hang.out - foot * RIDE.foot.over,
					y:
						sit * RIDE.sit.up +
						rise * RIDE.rise.up -
						low * RIDE.tuck.down -
						off * RIDE.hang.down -
						down * RIDE.foot.down -
						push * RIDE.push.down -
						fold * RIDE.fold.down,
					z:
						sit * RIDE.sit.ahead +
						push * RIDE.push.forward -
						low * RIDE.tuck.back -
						off * RIDE.hang.back -
						rise * RIDE.rise.back
				}),
				turn: multiply(
					multiply(turnAbout(Y, -hang * RIDE.hang.yaw), turnAbout(Z, hang * RIDE.hang.roll)),
					hipsAt.turn
				)
			};
			const hips: JointAt = beside
				? {
						at: mixed(
							sat.at,
							onRoad(near * place.out, place.ahead, stoodHips.at.y - 0.015),
							stands
						),
						turn: multiply(
							// Upright, whatever the bike does, with the hip of the leg going over drawn up.
							turnAbout(Z, -over * stands - near * high * mount.hip),
							slerp(sat.turn, stoodHips.turn, stands)
						)
					}
				: falls
					? { ...sat, at: falls.hips(sat.at) }
					: sat;
			const heightOf = (p: Vec3) => dot(p, road.up) + road.over;
			const joints = new Map<string, JointAt>([['hips', hips]]);
			for (const { side, sat: made, up } of legs) {
				const [, hip0, knee0, ankle0] = made as [JointAt, JointAt, JointAt, JointAt];
				const out = side === 'L' ? 1 : -1;
				const mine = (v: number) => clamp(-v * out, 0, 1);
				const [h, f] = [mine(hang), mine(foot)];
				const thigh = within(hips, rest.get(`upper_leg_${side}`)!);
				const a = sub(knee0.at, hip0.at);
				const b = sub(ankle0.at, knee0.at);
				const la = length(a);
				let lb = length(b);

				// ---- the ankle: on its peg, or its sole flat on the road ----
				const { heel } = RIDE.hang;
				let ankle = add(ankle0.at, {
					x: out * heel.out * h,
					y: heel.up * h,
					z: heel.ahead * h
				});
				if (falls) ankle = falls.ankle(ankle, out);
				let tread = ankle0.turn;
				const boot = up![3]!;
				const level = carry(Y, X, road.up, unit(sub(X, scale(road.up, road.up.x))));
				const flat = multiply(level, boot.turn);
				if (h > 0) {
					tread = slerp(tread, flat, Math.min(1, h * 3));
					const short = boot.at.y + heel.clear - heightOf(ankle);
					if (short > 0) ankle = add(ankle, scale(road.up, short * Math.min(1, h * 3)));
				}
				if (f > 0) {
					const { slide, stop } = RIDE.foot;
					const spot = {
						x: out * (stop.out + (slide.out - stop.out) * pose.slide),
						y: 0,
						z: stop.ahead + (slide.ahead - stop.ahead) * pose.slide
					};
					// Straight up or down the bike to the road there, and up by the boot.
					const lift = (boot.at.y - heightOf(spot)) / Math.max(0.3, road.up.y);
					ankle = add(ankle, scale(sub({ ...spot, y: lift }, ankle), f));
					tread = slerp(tread, flat, f);
				}
				if (push > 0) {
					// On its toes where it was put, and the bike gone on from there.
					const { push: p } = RIDE;
					const spot = onRoad(out * p.out, p.ahead - stroke, boot.at.y + p.up);
					ankle = mixed(ankle, spot, push);
					tread = slerp(tread, multiply(turnAbout(X, p.heel), flat), push);
				}
				/** Which way the knee points, over how it was made to. */
				let ahead = 0;
				const planted = out === near;
				if (beside > 0) {
					const [x, z] = planted
						? [place.out + mount.boot.out, place.ahead + mount.boot.ahead - stroke]
						: [place.out + mount.swung.out, place.ahead + mount.swung.ahead];
					const spot = onRoad(near * x, z, boot.at.y);
					const on = planted ? smoothstep(0, 0.25, beside) : comes;
					ankle = planted
						? mixed(ankle, spot, on)
						: through(
								[ankle, ...mount.over.map(([a, b, c]) => ({ x: near * a, y: b, z: c })), spot],
								on
							);
					tread = slerp(tread, flat, on);
					ahead = on;
				}

				// ---- the knee: on the ring it can swing round, out till it meets the road ----
				let pole = ahead ? add(unit(a), scale(Z, 1.5 * ahead)) : a;
				/** The knee with the foot held at `at`, and how much of the way there the leg goes. */
				const bent = (at: Vec3) => {
					const to = sub(at, thigh.at);
					const far = clamp(length(to), Math.abs(la - lb) + 1e-3, (la + lb) * 0.998);
					const u = unit(to);
					const e1 = unit(sub(pole, scale(u, dot(pole, u))));
					let e2 = cross(u, e1);
					if (e2.x * out < 0) e2 = scale(e2, -1);
					const along = (la * la - lb * lb + far * far) / (2 * far);
					const ring = Math.sqrt(Math.max(0, la * la - along * along));
					const mid = add(thigh.at, scale(u, along));
					const kneeAt = (by: number) =>
						add(mid, add(scale(e1, ring * Math.cos(by)), scale(e2, ring * Math.sin(by))));
					const [n1, n2] = [dot(road.up, e1), dot(road.up, e2)];
					const swing = ring * Math.hypot(n1, n2);
					// Where, going out and down, the puck comes to the road; or the lowest it goes.
					const meets =
						Math.atan2(n2, n1) +
						Math.acos(clamp((RIDE.puck - heightOf(mid)) / Math.max(swing, 1e-6), -1, 1));
					const touch = Math.atan2(Math.sin(meets), Math.cos(meets));
					let by = (boots ? BOOT_RIDE.hung : RIDE.hang).swing * smoothstep(0, 1, h);
					if (heightOf(kneeAt(by)) < RIDE.puck) by = touch;
					return { knee: kneeAt(by), end: add(thigh.at, scale(u, far)) };
				};
				/** How much of the shin is over where the foot is held. */
				let share = 1;
				if (boots) {
					share = heldAt(lb, RIDER_SOLE);
					lb *= share;
					// The outside leg, its boot out on its peg: up over the tank.
					pole = add(pole, scale({ x: out * 0.6, y: 1.2, z: 0.3 }, mine(-hang)));
					const held = bootRide(
						{
							...{ side, boot: boots[side], pose, road, hung: h, down: f, planted, through },
							beside: { near, ...place },
							gone: beside > 0 ? (planted ? smoothstep(0, 0.25, beside) : comes) : 0,
							wide: falls ? falls.ankle({ x: 0, y: 0, z: 0 }, 1).x : 0
						},
						bent
					);
					[ankle, tread] = [held.at, held.turn];
				}
				const { knee, end } = bent(ankle);
				const shin = sub(end, knee);
				const bone = sub(knee, thigh.at);
				const was = unit(cross(a, b));
				const now = unit(cross(bone, shin));
				const upper = multiply(carry(unit(a), was, unit(bone), now), hip0.turn);
				const lower = multiply(carry(unit(b), was, unit(shin), now), knee0.turn);
				const inside = (parent: Quat, turn: Quat, name: string, share = 1): JointAt => ({
					at: scale(rest.get(name)!.at, share),
					turn: multiply(back(parent), turn)
				});
				joints.set(`upper_leg_${side}`, inside(hips.turn, upper, `upper_leg_${side}`));
				joints.set(`lower_leg_${side}`, inside(upper, lower, `lower_leg_${side}`));
				joints.set(`foot_${side}`, inside(lower, tread, `foot_${side}`, share));
			}
			const drawn = (side: number): Vec3 => {
				const h = clamp(hang * side, 0, 1);
				// The inside elbow low toward the road; both in and down behind the screen.
				return add(scale(road.up, -1.1 * h), { x: -side * 0.5 * h, y: -0.5 * low, z: 0 });
			};
			return {
				joints,
				body: {
					hips,
					lean:
						low * RIDE.tuck.lean +
						sit * RIDE.sit.lean +
						off * RIDE.hang.lean +
						rise * RIDE.rise.lean +
						push * RIDE.push.lean +
						stands * mount.lean +
						// Bent over the bars as the leg goes over.
						high * 0.45 +
						fold * RIDE.fold.lean +
						(falls?.lean ?? 0),
					trunk: multiply(
						turnAbout(Y, -hang * RIDE.hang.shoulders),
						turnAbout(Z, hang * RIDE.hang.roll - over * stands)
					),
					// Eyes up over the screen, and nearer level than the bike.
					head: multiply(
						turnAbout(Z, -0.4 * over * off),
						multiply(turnAbout(Y, -hang * 0.35), turnAbout(X, -sit * RIDE.sit.head))
					),
					elbows: { L: drawn(-1), R: drawn(1) },
					upright: falls?.k ?? stands,
					// The hand by the bike keeps its grip the longest.
					free: falls
						? { L: falls.free, R: falls.free }
						: {
								L: near > 0 ? smoothstep(0.55, 1, beside) : smoothstep(0.15, 0.6, beside),
								R: near < 0 ? smoothstep(0.55, 1, beside) : smoothstep(0.15, 0.6, beside)
							}
				}
			};
		}
	};
}
