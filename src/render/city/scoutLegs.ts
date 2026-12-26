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
	readonly knee: number;
	readonly shin: number;
	readonly foot: number;
}

/** The furthest a joint turns from how it stands, radians: thigh, out, knee and shin. */
const MOST = [1.5, 0.9, 0.9, 1.5] as const;
const ROUNDS = 16;
/** The furthest a joint goes in one of them, radians: a leg folds the way it bends, never past it. */
const LEAP = 0.25;
/** Settles a leg asked for more than it has. */
const DAMP = 0.02;
/** How much each of those would sooner stay as it stands: the knee's link the most. */
const STIFF = [0.004, 0.008, 0.02, 0.004] as const;
/** How much a knee minds rising towards the shell over it, against a toe out of its place. */
const UNDER = 0.65;
/** The shell over the knees: it rises this much a metre outwards, and they keep this far clear of how high they stand (m). */
const ROOF = { out: 1, clear: 0.14 } as const;
/** Crouched, its feet go out to the sides by this much of the drop: a leg only folds so far. */
const SPLAY = 1.2;
const NUDGE = 1e-3;

export interface ScoutLegs {
	/**
	 * `side`'s turns with its foot `ahead` of and `up` from where it stands (m),
	 * on ground that does not move with the body.
	 */
	reach(side: 'L' | 'R', body: BodyMove, ahead: number, up: number): LegTurns;
}

/** The legs of `model`: its left is worked out, its right is that in a mirror. */
export function createScoutLegs(model: Pick<ScoutModel, 'rest' | 'toe'>): ScoutLegs {
	const body = model.rest('Body');
	const thigh = model.rest('Thigh.L');
	const knee = model.rest('Knee.L');
	const shin = model.rest('Shin.L');
	const foot = model.rest('Foot.L');
	const turn = new Quaternion();
	const way = new Quaternion();
	const along = new Vector3();
	const at = new Vector3();
	/** How high each end of the knee's link stands under the shell. */
	const under = [-9, -9];
	const roof = (p: Vector3) => p.y - ROOF.out * p.x;
	/**
	 * With its joints at `t` (thigh, out, knee, shin) and the body `nose` down: how far
	 * the toe is from `goal`, then how far each end of the knee is over where it stands.
	 * The foot keeps its pitch to the ground.
	 */
	const miss = (t: readonly number[], nose: number, goal: Vector3, out: number[]) => {
		const [x, z, k, s] = t as [number, number, number, number];
		at.copyFrom(thigh.at);
		Quaternion.RotationYawPitchRollToRef(0, x, z, turn);
		thigh.turned.multiplyToRef(turn, way);
		at.addInPlace(knee.at.rotateByQuaternionToRef(way, along));
		out[3] = UNDER * Math.max(0, roof(at) - under[0]!);
		Quaternion.RotationYawPitchRollToRef(0, k, 0, turn);
		way.multiplyInPlace(knee.turned).multiplyInPlace(turn);
		at.addInPlace(shin.at.rotateByQuaternionToRef(way, along));
		out[4] = UNDER * Math.max(0, roof(at) - under[1]!);
		Quaternion.RotationYawPitchRollToRef(0, s, 0, turn);
		way.multiplyInPlace(shin.turned).multiplyInPlace(turn);
		at.addInPlace(foot.at.rotateByQuaternionToRef(way, along));
		Quaternion.RotationYawPitchRollToRef(0, -(x + k + s + nose), 0, turn);
		way.multiplyInPlace(foot.turned).multiplyInPlace(turn);
		at.addInPlace(model.toe.rotateByQuaternionToRef(way, along));
		out[0] = at.x - goal.x;
		out[1] = at.y - goal.y;
		out[2] = at.z - goal.z;
	};
	const goal = new Vector3();
	const off = [0, 0, 0, 0, 0];
	miss([0, 0, 0, 0], 0, goal, off);
	const stands = at.clone();
	under[0] = -9 + off[3]! / UNDER - ROOF.clear;
	under[1] = -9 + off[4]! / UNDER - ROOF.clear;
	const by = [0, 1, 2, 3].map(() => [0, 0, 0, 0, 0]);
	const sums = [0, 1, 2, 3].map(() => [0, 0, 0, 0, 0]);
	const lean = new Quaternion();
	return {
		reach(side, move, ahead, up) {
			const mirror = side === 'R' ? -1 : 1;
			// Where the toe is to be, as the body that has moved sees it.
			stands.rotateByQuaternionToRef(body.turned, goal);
			goal.y += up - move.up;
			goal.z += ahead - move.ahead;
			// In the file its left is +x.
			goal.x += SPLAY * Math.max(0, up - move.up);
			Quaternion.RotationYawPitchRollToRef(move.yaw * mirror, move.pitch, move.roll * mirror, lean);
			body.turned.multiplyToRef(lean, way).conjugateInPlace();
			goal.rotateByQuaternionToRef(way, goal);
			const t = [0, 0, 0, 0];
			for (let round = 0; round < ROUNDS; round++) {
				miss(t, move.pitch, goal, off);
				// How all that goes with each joint, then the step that closes most of the gap.
				t.forEach((v, j) => {
					t[j] = v + NUDGE;
					miss(t, move.pitch, goal, by[j]!);
					t[j] = v;
					for (let i = 0; i < 5; i++) by[j]![i] = (by[j]![i]! - off[i]!) / NUDGE;
				});
				for (let i = 0; i < 4; i++) {
					for (let j = 0; j < 4; j++) sums[i]![j] = dot(by[i]!, by[j]!);
					sums[i]![i]! += DAMP + STIFF[i]!;
					sums[i]![4] = -dot(by[i]!, off) - STIFF[i]! * t[i]!;
				}
				const step = solve(sums);
				const most = Math.max(...step.map(Math.abs));
				const part = Math.min(1, LEAP / most);
				for (let i = 0; i < 4; i++)
					t[i] = Math.min(MOST[i]!, Math.max(-MOST[i]!, t[i]! + step[i]! * part));
				if (most < 1e-3) break;
			}
			const [x, z, k, s] = t as [number, number, number, number];
			return { thigh: x, out: z, knee: k, shin: s, foot: -(x + k + s + move.pitch) };
		}
	};
}

const dot = (a: readonly number[], b: readonly number[]) =>
	a.reduce((sum, v, i) => sum + v * b[i]!, 0);

/** `m` as rows of a symmetric positive set of equations, each with its right side last: their answer. */
function solve(m: number[][]): number[] {
	const n = m.length;
	for (let i = 0; i < n; i++)
		for (let r = i + 1; r < n; r++) {
			const by = m[r]![i]! / m[i]![i]!;
			for (let c = i; c <= n; c++) m[r]![c]! -= by * m[i]![c]!;
		}
	const out = new Array<number>(n).fill(0);
	for (let i = n - 1; i >= 0; i--) {
		let v = m[i]![n]!;
		for (let c = i + 1; c < n; c++) v -= m[i]![c]! * out[c]!;
		out[i] = v / m[i]![i]!;
	}
	return out;
}
