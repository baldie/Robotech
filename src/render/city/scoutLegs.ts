// Where an Invid Scout's legs go (#2909): given a place for a foot, how its
// thigh, shin and foot turn to put it there and keep the sole as it stood. All
// it knows of the leg it reads off the model's own joints, so another bake of
// it, with other lengths or another stance, walks as it is.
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

/** A leg's turns, for `ScoutModel.turn`. */
export interface LegTurns {
	readonly thigh: number;
	readonly out: number;
	readonly shin: number;
	readonly foot: number;
}

/** The furthest a joint turns from how it stands, radians. */
const MOST = { thigh: 1.5, out: 0.9, shin: 1.5 } as const;
const ROUNDS = 8;
/** Settles a leg asked for more than it has. */
const DAMP = 0.02;
/** Crouched, its feet go out to the sides by this much of the drop: a leg only folds so far. */
const SPLAY = 0.5;
const NUDGE = 1e-3;

export interface ScoutLegs {
	/**
	 * `side`'s turns with its foot `ahead` of and `up` from where it stands (m),
	 * on ground that does not move with the body.
	 */
	reach(side: 'L' | 'R', body: BodyMove, ahead: number, up: number): LegTurns;
}

/** The legs of `model`: its left is worked out, its right is that in a mirror. */
export function createScoutLegs(model: Pick<ScoutModel, 'rest'>): ScoutLegs {
	const body = model.rest('Body');
	const thigh = model.rest('Thigh.L');
	const knee = model.rest('Knee.L');
	const shin = model.rest('Shin.L');
	const foot = model.rest('Foot.L');
	const turn = new Quaternion();
	const way = new Quaternion();
	const link = new Vector3();
	/** The ankle, as the body carries it, with the joints turned so. */
	const ankle = (x: number, z: number, s: number, out: Vector3): Vector3 => {
		out.copyFrom(thigh.at);
		Quaternion.RotationYawPitchRollToRef(0, x, z, turn);
		thigh.turned.multiplyToRef(turn, way);
		out.addInPlace(knee.at.rotateByQuaternionToRef(way, link));
		way.multiplyInPlace(knee.turned);
		out.addInPlace(shin.at.rotateByQuaternionToRef(way, link));
		Quaternion.RotationYawPitchRollToRef(0, s, 0, turn);
		way.multiplyInPlace(shin.turned).multiplyInPlace(turn);
		return out.addInPlace(foot.at.rotateByQuaternionToRef(way, link));
	};
	const stands = ankle(0, 0, 0, new Vector3());
	const goal = new Vector3();
	const at = new Vector3();
	const by = [new Vector3(), new Vector3(), new Vector3()] as const;
	const cross = new Vector3();
	const off = new Vector3();
	const lean = new Quaternion();
	return {
		reach(side, move, ahead, up) {
			const mirror = side === 'R' ? -1 : 1;
			// Where the ankle is to be, as the body that has moved sees it.
			stands.rotateByQuaternionToRef(body.turned, goal);
			goal.y += up - move.up;
			goal.z += ahead - move.ahead;
			// In the file its left is +x.
			goal.x += SPLAY * Math.max(0, up - move.up);
			Quaternion.RotationYawPitchRollToRef(move.yaw * mirror, move.pitch, move.roll * mirror, lean);
			body.turned.multiplyToRef(lean, way).conjugateInPlace();
			goal.rotateByQuaternionToRef(way, goal);
			let [x, z, s] = [0, 0, 0];
			const hold = (v: number, most: number) => Math.min(most, Math.max(-most, v));
			for (let k = 0; k < ROUNDS; k++) {
				ankle(x, z, s, at);
				goal.subtractToRef(at, off);
				if (off.lengthSquared() < 1e-8) break;
				// How the ankle goes with each joint, then the step that closes most of the gap.
				ankle(x + NUDGE, z, s, by[0])
					.subtractInPlace(at)
					.scaleInPlace(1 / NUDGE);
				ankle(x, z + NUDGE, s, by[1])
					.subtractInPlace(at)
					.scaleInPlace(1 / NUDGE);
				ankle(x, z, s + NUDGE, by[2])
					.subtractInPlace(at)
					.scaleInPlace(1 / NUDGE);
				const [dx, dz, ds] = solve(by, off, cross);
				x = hold(x + dx, MOST.thigh);
				z = hold(z + dz, MOST.out);
				s = hold(s + ds, MOST.shin);
			}
			return { thigh: x, out: z, shin: s, foot: -(x + s + move.pitch) };
		}
	};
}

/** The least `d` with J d = e, near enough: (JᵀJ + damping) d = Jᵀe, by Cramer's rule. */
function solve(
	j: readonly [Vector3, Vector3, Vector3],
	e: Vector3,
	cross: Vector3
): [number, number, number] {
	const dot = Vector3.Dot;
	const [a, b, c] = j;
	const r0 = new Vector3(dot(a, a) + DAMP, dot(a, b), dot(a, c));
	const r1 = new Vector3(dot(a, b), dot(b, b) + DAMP, dot(b, c));
	const r2 = new Vector3(dot(a, c), dot(b, c), dot(c, c) + DAMP);
	const v = new Vector3(dot(a, e), dot(b, e), dot(c, e));
	const det = (p: Vector3, q: Vector3, r: Vector3) => dot(p, Vector3.CrossToRef(q, r, cross));
	const whole = det(r0, r1, r2);
	return [det(v, r1, r2) / whole, det(r0, v, r2) / whole, det(r0, r1, v) / whole];
}
