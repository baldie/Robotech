// Where an Invid Scout's legs go (#2909): given a place for a foot, how its
// thigh, shin and foot turn to put it there. The foot is the grey toe and the
// grey heel under the shin (#3186), so the shin lies as the ground has it and
// the thigh and the knee's link do the rest. All it knows of the leg it reads
// off the model's own joints, so another bake of it, with other lengths or
// another stance, walks as it is.
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { ScoutModel } from './scoutModel';

/** What a body does with itself: moved (m: ahead and up) and turned (radians), from how it stands. */
export interface BodyMove {
	readonly up: number;
	readonly ahead: number;
	/** Nose down is up from 0; then to its left; then its left side up. */
	readonly pitch: number;
	readonly yaw: number;
	readonly roll: number;
}

/** Where a foot is, from where it stands, on ground that does not move with the body. */
export interface FootPlace {
	/** m. `up` is its lowest point's, whichever way it tilts. */
	readonly ahead: number;
	readonly up: number;
	/** Out to its own side, m. */
	readonly out?: number;
	/** Radians: the heel raised about the ankle, and the toe dropped. */
	readonly heel?: number;
	readonly toe?: number;
	/** Radians, the whole foot: its toe turned further out, and toppled over outwards. `up` leaves this last out. */
	readonly turn?: number;
	readonly topple?: number;
}

/** A leg's turns, for `ScoutModel.turn`: x, y and z. */
export type Turns = readonly [x: number, y: number, z: number];
export interface LegTurns {
	readonly thigh: Turns;
	readonly knee: Turns;
	readonly shin: Turns;
	readonly foot: Turns;
	/** How far the heel is off the ground, radians about the ankle: more than was asked if the leg would not reach. */
	readonly heel: number;
}

/** A leg is never pulled quite straight. */
const TAUT = 0.995;
/** The heel comes up in steps this small (radians) until the leg reaches, and no further than this. */
const PEEL = { step: 0.02, most: 1.2 } as const;
/** The furthest a thigh turns out or in at the hip from how it stands (radians). */
const HIP = 0.5;

/**
 * In the air (#3301): its legs straight out behind it, long and stiff, one each side of
 * its ball. Radians: how far the thigh swings back from straight down, how far below level
 * the rest lies, and how far out to its own side it all points.
 */
const TRAIL = { thigh: 0.75, below: 0.06, out: 0.12 } as const;

export interface ScoutLegs {
	/** Either side's turns `k` of the way from how it stands to straight out behind its body. */
	trail(k: number): LegTurns;
	/** `side`'s turns with its foot at `foot`, flat unless told, its heel up only if the leg is too short. */
	reach(side: 'L' | 'R', body: BodyMove, foot: FootPlace): LegTurns;
}

/** The legs of `model`: its left is worked out, its right is that in a mirror. */
export function createScoutLegs(model: Pick<ScoutModel, 'rest' | 'toe'>): ScoutLegs {
	const body = model.rest('Body');
	const thigh = model.rest('Thigh.L');
	const knee = model.rest('Knee.L');
	const shin = model.rest('Shin.L');
	const foot = model.rest('Foot.L');

	// How each stands, as the ground has it.
	const stands = { thigh: body.turned.multiply(thigh.turned) } as Record<string, Quaternion>;
	stands.knee = stands.thigh!.multiply(knee.turned);
	stands.shin = stands.knee.multiply(shin.turned);
	stands.foot = stands.shin.multiply(foot.turned);
	const turnedBy = (v: Vector3, q: Quaternion) => v.rotateByQuaternionToRef(q, new Vector3());
	const ankle = body.at
		.add(turnedBy(thigh.at, body.turned))
		.addInPlace(turnedBy(knee.at, stands.thigh!))
		.addInPlace(turnedBy(shin.at, stands.knee))
		.addInPlace(turnedBy(foot.at, stands.shin));
	/** From the ankle up to the knee, in the shin's own frame. */
	const shank = foot.at.negate();
	/** The way the foot points, out from straight ahead. */
	const side = turnedBy(new Vector3(1, 0, 0), stands.shin);
	const points = Math.atan2(-side.z, side.x);
	const toeUnder = turnedBy(model.toe, stands.foot).y;

	// The thigh and the link turn in one plane, this far out from the ball of the hip...
	const beside = knee.at.x + shin.at.x;
	// ...which stands turned out by this much. In it, each is a length and an angle of its own.
	// It turns about the body's own upright, so the thigh's flat top stays level under the
	// shell (#3226), and tips only past `HIP`.
	const own = turnedBy(new Vector3(1, 0, 0), stands.thigh!);
	const yaw = Math.atan2(-own.z, own.x);
	const upper = Math.hypot(knee.at.y, knee.at.z);
	const upperAt = Math.atan2(knee.at.z, knee.at.y);
	const lower = Math.hypot(shin.at.y, shin.at.z);
	const lowerAt = Math.atan2(shin.at.z, shin.at.y);
	const longest = TAUT * (upper + lower);
	const facing = Quaternion.RotationYawPitchRoll(yaw, 0, 0);

	const hip = new Vector3();
	const at = new Vector3();
	const to = new Vector3();
	const lean = new Quaternion();
	const held = body.turned.clone();
	const unheld = new Quaternion();
	const shinTo = new Quaternion();
	const pitch = new Quaternion();
	/** The whole foot, turned about the ankle from how it lies standing. */
	const laid = Quaternion.Identity();
	/** `q` pitched `by` more about the ground's own side-to-side as that piece faces: its own x. */
	const pitched = (q: Quaternion, by: number, out: Quaternion) =>
		q.multiplyToRef(Quaternion.RotationYawPitchRollToRef(0, by, 0, pitch), out);
	/** The knee as the hip sees it, by how the body is held, with the heel up by `heel`. */
	const kneeFrom = (heel: number) => {
		laid.multiplyToRef(pitched(stands.shin!, heel, shinTo), shinTo);
		shank.rotateByQuaternionToRef(shinTo, to).addInPlace(at).subtractInPlace(hip);
		return to.rotateByQuaternionToRef(held.conjugateToRef(unheld), to);
	};
	/** How far the thigh's plane turns out to have the knee in it. */
	const outTo = ({ x, z }: Vector3) => {
		const round = Math.acos(Math.min(1, beside / Math.max(1e-6, Math.hypot(x, z))));
		const [a, b] = [round, -round].map((by) => wrap(by - Math.atan2(z, x) - yaw)) as [
			number,
			number
		];
		const by = Math.abs(a) < Math.abs(b) ? a : b;
		return yaw + Math.min(HIP, Math.max(-HIP, by));
	};
	const far = (v: Vector3) => {
		const flat = v.x * v.x + v.y * v.y - beside * beside;
		return Math.hypot(Math.sqrt(Math.max(0, flat)), v.z);
	};
	// Which way the knee bends: as it does standing.
	at.copyFrom(ankle);
	body.at.addToRef(turnedBy(thigh.at, body.turned), hip);
	const rest = kneeFrom(0).applyRotationQuaternion(facing.conjugate());
	const bends = Math.sign(
		wrap(
			pitchOf(stands.thigh!, facing) +
				upperAt -
				Math.atan2(rest.z, -Math.sqrt(Math.max(0, rest.x ** 2 + rest.y ** 2 - beside ** 2)))
		)
	);

	const turns = (from: Quaternion, stood: Quaternion, now: Quaternion): Turns => {
		const { x, y, z } = stood
			.conjugate()
			.multiplyInPlace(from.conjugate())
			.multiplyInPlace(now)
			.toEulerAngles();
		return [x, y, z];
	};
	/** `q` as a turn out to its side and a pitch, in the body's own frame: how each piece stands. */
	const stood = (q: Quaternion) => pitchOf(q, facing);
	const flat = Math.PI / 2 - TRAIL.below;
	/** The pitch that has `v`, held by it, `to` radians back from straight down. */
	const swung = (v: Vector3, to: number) => wrap(Math.PI + to - Math.atan2(v.z, v.y));
	/** Each piece's pitch as it stands and trailing, and when in the swing it goes: the knee is up out of the way first. */
	const swing = [
		[stood(stands.thigh!), swung(knee.at, TRAIL.thigh), 0, 0.45],
		[stood(stands.knee), swung(shin.at, flat), 0, 0.45],
		[stood(stands.shin), swung(foot.at, flat), 0.05, 1],
		[stood(stands.foot), swung(model.toe, flat), 0.05, 1]
	] as const;
	const trail = (k: number): LegTurns => {
		const out = yaw + (-TRAIL.out - yaw) * eased(k, 0, 0.45);
		const [a, b, c, d] = swing.map(([from, to, first, last]) =>
			Quaternion.RotationYawPitchRoll(out, from + wrap(to - from) * eased(k, first, last), 0)
		) as [Quaternion, Quaternion, Quaternion, Quaternion];
		return {
			thigh: turns(body.turned, thigh.turned, body.turned.multiply(a)),
			knee: turns(a, knee.turned, b),
			shin: turns(b, shin.turned, c),
			foot: turns(c, foot.turned, d),
			heel: 0
		};
	};
	return {
		trail,
		reach(side, move, { ahead, up, out = 0, heel: asked = 0, toe = 0, turn = 0, topple = 0 }) {
			const mirror = side === 'R' ? -1 : 1;
			Quaternion.RotationYawPitchRollToRef(move.yaw * mirror, move.pitch, move.roll * mirror, lean);
			body.turned.multiplyToRef(lean, held);
			thigh.at.rotateByQuaternionToRef(held, hip).addInPlace(body.at);
			hip.y += move.up;
			hip.z += move.ahead;
			// Toppled about the way it points, so its outer side comes down on the ground.
			Quaternion.RotationYawPitchRollToRef(points + turn, 0, -topple, laid);
			laid.multiplyInPlace(Quaternion.RotationYawPitchRollToRef(-points, 0, 0, pitch));
			const footTo = pitched(stands.foot!, toe, new Quaternion());
			// Its left is +x in the file.
			at.copyFrom(ankle).addInPlaceFromFloats(out, up, ahead);
			at.y += Math.max(0, toeUnder - turnedBy(model.toe, footTo).y);
			laid.multiplyToRef(footTo, footTo);

			let heel = asked;
			let near = heel;
			for (let h = heel, least = Infinity; h <= PEEL.most; h += PEEL.step) {
				const d = far(kneeFrom(h));
				if (d < least) [least, near] = [d, h];
				if (d > longest) continue;
				// Just as far as it has to, so the heel leaves the ground without a jump.
				for (let low = h - PEEL.step, k = 0; h > asked && k < 6; k++) {
					const middle = (low + near) / 2;
					if (far(kneeFrom(middle)) > longest) low = middle;
					else near = middle;
				}
				break;
			}
			heel = near;
			const knees = kneeFrom(heel);
			const faces = Quaternion.RotationYawPitchRoll(outTo(knees), 0, 0);
			const { x, y, z } = knees.applyRotationQuaternion(faces.conjugate());
			const down = -Math.sqrt(Math.max(0, x * x + y * y - beside * beside));
			const splay = Math.atan2(y, x) - Math.atan2(down, beside);
			const span = Math.min(longest, Math.max(Math.abs(upper - lower) * 1.01, Math.hypot(down, z)));
			const line = Math.atan2(z, down);
			const bend = Math.acos(
				Math.min(1, (upper * upper + span * span - lower * lower) / (2 * upper * span))
			);
			const first = line + bends * bend;
			const second = Math.atan2(
				span * Math.sin(line) - upper * Math.sin(first),
				span * Math.cos(line) - upper * Math.cos(first)
			);
			const plane = held
				.multiply(faces)
				.multiplyInPlace(Quaternion.RotationYawPitchRoll(0, 0, splay));
			const thighTo = pitched(plane, first - upperAt, new Quaternion());
			const kneeTo = pitched(plane, second - lowerAt, new Quaternion());
			return {
				thigh: turns(held, thigh.turned, thighTo),
				knee: turns(thighTo, knee.turned, kneeTo),
				shin: turns(kneeTo, shin.turned, shinTo),
				foot: turns(shinTo, foot.turned, footTo),
				heel
			};
		}
	};
}

/** `k` of the way from `a` to `b`, each joint the short way round. */
export function between(a: LegTurns, b: LegTurns, k: number): LegTurns {
	if (k <= 0) return a;
	if (k >= 1) return b;
	const one = (joint: 'thigh' | 'knee' | 'shin' | 'foot'): Turns => {
		const [from, to] = [a[joint], b[joint]].map(([x, y, z]) =>
			Quaternion.RotationYawPitchRoll(y, x, z)
		) as [Quaternion, Quaternion];
		const { x, y, z } = Quaternion.Slerp(from, to, k).toEulerAngles();
		return [x, y, z];
	};
	return {
		thigh: one('thigh'),
		knee: one('knee'),
		shin: one('shin'),
		foot: one('foot'),
		heel: a.heel * (1 - k)
	};
}

/** 0 up to `first`, 1 from `last`, and smooth between. */
function eased(k: number, first: number, last: number): number {
	const t = Math.min(1, Math.max(0, (k - first) / (last - first)));
	return t * t * (3 - 2 * t);
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** How far `q` is pitched about its own side-to-side, past being turned to face `facing` and tipped sideways. */
function pitchOf(q: Quaternion, facing: Quaternion): number {
	const own = facing.conjugate().multiply(q);
	const side = new Vector3(1, 0, 0).rotateByQuaternionToRef(own, new Vector3());
	const plane = Quaternion.RotationYawPitchRoll(0, 0, Math.atan2(side.y, side.x));
	const front = new Vector3(0, 0, 1).rotateByQuaternionToRef(
		plane.conjugate().multiply(own),
		new Vector3()
	);
	return Math.atan2(-front.y, front.z);
}
