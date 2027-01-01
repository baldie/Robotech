// The Cyclone's rider in the saddle (#2910): the maker's seated pose with both
// fists closed on the grips, however far the bars are turned. As made, the right
// hand holds its grip and the left hangs 12 cm short of the other, and neither
// follows the bars; so the right hand's hold is mirrored onto the left grip, both
// turn with the bars, and the arms bend to reach (two bones, the elbow kept on
// the side it was made on). They were made a little askew too, the left shoulder
// back and out of reach of its grip: here they sit square, and lean from the
// waist as far as both hands need. The head comes up from the tank and looks into the
// turn.
//
// Plain maths on the joints' own places, in the file's frame (glTF: the front
// +z, the rider's left +x), so a test runs it without a scene.
import {
	add,
	cross,
	dot,
	length,
	multiply,
	rotateVector,
	scale,
	slerp,
	sub
} from '../../core/math';
import type { Quat, Vec3 } from '../../core/math';

/** A joint in its parent. */
export interface JointAt {
	readonly at: Vec3;
	readonly turn: Quat;
}

export const ARM_JOINTS = ['upper_arm', 'lower_arm', 'hand'] as const;
/** From the hips up to what the arms and the head hang from. */
const SPINE = ['hips', 'spine', 'ribs', 'chest'] as const;
/** How straight an arm may be, as a share of its length, before the rider leans in to reach, and the most they lean (radians). */
const REACH = 0.97;
const LEAN = 0.6;

/** An arm let hang (#4086): the hand from the shoulder, out, down and ahead, as shares of the arm. */
const HANG = { out: 0.16, down: 0.9, ahead: 0.12 } as const;

/** How the head is held (radians): up off the tank, and into a turn at full lock. A guess (Taste.md). */
export const RIDER_HEAD = { up: 0.22, into: 0.3 } as const;

/** Turned by `b`, then `a`, as a parent and its child. */
export const within = (a: JointAt, b: JointAt): JointAt => ({
	at: add(a.at, rotateVector(a.turn, b.at)),
	turn: multiply(a.turn, b.turn)
});
export const back = ({ x, y, z, w }: Quat): Quat => ({ x: -x, y: -y, z: -z, w });
export const unit = (v: Vec3): Vec3 => scale(v, 1 / Math.max(length(v), 1e-9));
/** The same across the bike's middle. */
const mirrored = ({ at, turn }: JointAt): JointAt => ({
	at: { x: -at.x, y: at.y, z: at.z },
	turn: { x: turn.x, y: -turn.y, z: -turn.z, w: turn.w }
});

export function turnAbout(axis: Vec3, angle: number): Quat {
	const s = Math.sin(angle / 2);
	return { x: axis.x * s, y: axis.y * s, z: axis.z * s, w: Math.cos(angle / 2) };
}

/** The turn taking the unit vector `a` to `b`, and `u` (square to `a`) to `v` (square to `b`). */
export function carry(a: Vec3, u: Vec3, b: Vec3, v: Vec3): Quat {
	const half = (p: Vec3, q: Vec3, spare: Vec3): Quat => {
		const w = 1 + dot(p, q);
		// Dead opposite: half a turn about anything square to it.
		if (w < 1e-6) return { ...spare, w: 0 };
		const c = cross(p, q);
		const n = Math.hypot(c.x, c.y, c.z, w);
		return { x: c.x / n, y: c.y / n, z: c.z / n, w: w / n };
	};
	const first = half(a, b, u);
	return multiply(half(rotateVector(first, u), v, b), first);
}

export interface RiderJoints {
	/** Each joint in its parent, in the maker's seated pose, by the rig's names. */
	readonly rest: ReadonlyMap<string, JointAt>;
	/** The steering joint, in the same frame: its y is the axis. */
	readonly bars: JointAt;
}

/** How the rider moves on the bike (#4085, ./ridePose), over how they were made to sit. */
export interface RiderBody {
	/** Their hips, in the file's frame. */
	readonly hips: JointAt;
	/** The least they lean forward (radians): further where their hands need it, back below 0. */
	readonly lean: number;
	/** Their trunk's turn over that lean, about the waist. */
	readonly trunk: Quat;
	/** Their head's turn, over its look into the turn. */
	readonly head: Quat;
	/** Which way each elbow is drawn, over the side it was made on. */
	readonly elbows: Readonly<Record<'L' | 'R', Vec3>>;
	/** How far each hand has let go of its grip (#4086): 0 on it .. 1 down at their side. */
	readonly free: Readonly<Record<'L' | 'R', number>>;
	/** How little they lean in for a grip out of their reach: 0 as far as it takes .. 1 not at all. */
	readonly upright: number;
}

export interface RiderHold {
	/** Every joint the bars move, turned in its parent, with them turned `angle` (radians, positive to the left). */
	at(angle: number, k?: number, body?: RiderBody): ReadonlyMap<string, Quat>;
	/** Where a hand ought to be then, for a test: its joint, in the file's frame. */
	grip(side: 'L' | 'R', angle: number): JointAt;
}

/** The rider's hold on the bars; null where the file lacks a joint it needs. */
export function riderHold({ rest, bars }: RiderJoints): RiderHold | null {
	const chain = (names: readonly string[]): JointAt[] | null => {
		const out: JointAt[] = [];
		for (const name of names) {
			const j = rest.get(name);
			if (!j) return null;
			out.push(out.length ? within(out[out.length - 1]!, j) : j);
		}
		return out;
	};
	const arm = (side: 'L' | 'R') => {
		const names = [...SPINE, `shoulder_${side}`, ...ARM_JOINTS.map((j) => `${j}_${side}`)];
		const all = chain(names);
		if (!all) return null;
		const [shoulder, upper, lower, hand] = all.slice(SPINE.length) as [
			JointAt,
			JointAt,
			JointAt,
			JointAt
		];
		return { side, shoulder, upper, lower, hand };
	};
	const [left, right] = [arm('L'), arm('R')];
	const headAt = chain([...SPINE, 'neck', 'head']);
	if (!left || !right || !headAt) return null;
	const axis = rotateVector(bars.turn, { x: 0, y: 1, z: 0 });
	const holds = { L: mirrored(right.hand), R: right.hand };
	const grip = (side: 'L' | 'R', angle: number): JointAt => {
		const turn = turnAbout(axis, angle);
		const { at, turn: hand } = holds[side];
		return {
			at: add(bars.at, rotateVector(turn, sub(at, bars.at))),
			turn: multiply(turn, hand)
		};
	};
	const neck = headAt[headAt.length - 2]!;
	const head = headAt[headAt.length - 1]!;
	const [hips, waist] = [headAt[0]!, headAt[1]!];
	const X = { x: 1, y: 0, z: 0 };
	// What sets the shoulders square across the bike.
	const line = unit(sub(left.upper.at, right.upper.at));
	const n = cross(line, X);
	const w = 1 + dot(line, X);
	const size = Math.hypot(n.x, n.y, n.z, w);
	const square = { x: n.x / size, y: n.y / size, z: n.z / size, w: w / size };
	/** The waist in the hips. */
	const waistOn = rotateVector(back(hips.turn), sub(waist.at, hips.at));
	/** All above the waist (which is `on`), turned about it. */
	const leant = (lean: Quat, j: JointAt, on: Vec3): JointAt => ({
		at: add(on, rotateVector(lean, sub(j.at, waist.at))),
		turn: multiply(lean, j.turn)
	});
	const armLength = (a: typeof left) =>
		length(sub(a.lower.at, a.upper.at)) + length(sub(a.hand.at, a.lower.at));
	/** Where a hand goes: its grip, or as far as it is let go, down beside the shoulder at `from`. */
	const goalOf = (a: typeof left, angle: number, from: Vec3, body?: RiderBody): Vec3 => {
		const held = grip(a.side, angle).at;
		const free = body?.free[a.side] ?? 0;
		if (!free) return held;
		const by = armLength(a);
		const out = a.side === 'L' ? 1 : -1;
		const hung = add(from, {
			x: out * HANG.out * by,
			y: -HANG.down * by,
			z: HANG.ahead * by
		});
		return add(held, scale(sub(hung, held), free));
	};
	/** How they sit with the bars turned `angle`: square, and as far forward as both hands need. */
	const sit = (angle: number, on: Vec3, body?: RiderBody): Quat => {
		const by = (lean: number) => {
			const bent = turnAbout(X, lean);
			return multiply(body ? multiply(body.trunk, bent) : bent, square);
		};
		const reaches = (lean: number) =>
			[left, right].every((a) => {
				const from = leant(by(lean), a.upper, on).at;
				return length(sub(goalOf(a, angle, from, body), from)) <= armLength(a) * REACH;
			});
		const least = body?.lean ?? 0;
		if (reaches(least)) return by(least);
		let [short, enough] = [least, Math.max(LEAN, least + LEAN)];
		for (let i = 0; i < 12; i++) {
			const mid = (short + enough) / 2;
			if (reaches(mid)) enough = mid;
			else short = mid;
		}
		return by(least + (enough - least) * (1 - (body?.upright ?? 0)));
	};
	return {
		grip,
		at(angle, k = 0, body) {
			const out = new Map<string, Quat>();
			const on = body ? add(body.hips.at, rotateVector(body.hips.turn, waistOn)) : waist.at;
			const lean = sit(angle, on, body);
			out.set('spine', multiply(back((body?.hips ?? hips).turn), multiply(lean, waist.turn)));
			for (const made of [left, right]) {
				const { side } = made;
				const [shoulder, upper, lower, hand] = (
					['shoulder', 'upper', 'lower', 'hand'] as const
				).map((j) => leant(lean, made[j], on)) as [JointAt, JointAt, JointAt, JointAt];
				const goal = grip(side, angle);
				const a = sub(lower.at, upper.at);
				const b = sub(hand.at, lower.at);
				const [la, lb] = [length(a), length(b)];
				const free = body?.free[side] ?? 0;
				const to = sub(goalOf(made, angle, upper.at, body), upper.at);
				const far = Math.min(Math.max(length(to), Math.abs(la - lb) + 1e-4), la + lb - 1e-4);
				const u = unit(to);
				// The elbow, on the side of the reach it was made on.
				const pole = body ? add(add(unit(a), body.elbows[side]), { x: 0, y: 0, z: -2 * free }) : a;
				const out0 = unit(sub(pole, scale(u, dot(pole, u))));
				const along = (la * la - lb * lb + far * far) / (2 * far);
				const off = Math.sqrt(Math.max(0, la * la - along * along));
				const elbow = add(scale(u, along), scale(out0, off));
				const fore = sub(scale(u, far), elbow);
				// Square to the arm's own plane, before and after.
				const was = unit(cross(a, b));
				const now = unit(cross(elbow, fore));
				const upperTurn = multiply(carry(unit(a), was, unit(elbow), now), upper.turn);
				const lowerTurn = multiply(carry(unit(b), was, unit(fore), now), lower.turn);
				out.set(`upper_arm_${side}`, multiply(back(shoulder.turn), upperTurn));
				out.set(`lower_arm_${side}`, multiply(back(upperTurn), lowerTurn));
				const held = multiply(back(lowerTurn), goal.turn);
				// Let go, it hangs straight on from the forearm.
				const { turn: made0 } = made.hand;
				const loose = multiply(back(made.lower.turn), made0);
				out.set(`hand_${side}`, free ? slerp(held, loose, free) : held);
			}
			const look = multiply(
				turnAbout({ x: 0, y: 1, z: 0 }, -k * RIDER_HEAD.into),
				turnAbout({ x: 1, y: 0, z: 0 }, -RIDER_HEAD.up)
			);
			const looks = body ? multiply(body.head, look) : look;
			out.set('head', multiply(back(leant(lean, neck, on).turn), multiply(looks, head.turn)));
			return out;
		}
	};
}
