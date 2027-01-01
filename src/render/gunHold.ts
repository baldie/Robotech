/**
 * How a Battloid holds its gun in both hands (#4077), solved once on the rig's
 * own joints in its stood pose: the gun drawn in across the chest, the left
 * hand under its barrel. All in the torso's frame, the glTF's: the nose is -z,
 * up is y, its right +x, in the model's own units (0.73 m).
 *
 * The hold is one rigid thing. To aim, the arms and the gun tilt together about
 * the line through both shoulders and the torso turns under them, so no hand
 * leaves the gun, and the merged draws (render/craftPose `letBodyTurn`) stand
 * while it swings.
 */
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

const RAD = Math.PI / 180;

type Three = readonly [number, number, number];

/** Where a hold puts the gun and the hands. */
export interface HoldAt {
	readonly across: number;
	readonly gun: Three;
	readonly under: { readonly along: number; readonly down: number; readonly out?: number };
	readonly palm: number;
	readonly elbow: { readonly gun: Three; readonly free: Three };
}

/** Taste guesses (silhouettes), held clear of the chest and the gun by ./transform.aim.test. */
export const GUN_HOLD: HoldAt = {
	/** Radians the barrel crosses the chest to the left: the torso turns this far right to point it ahead. */
	across: 36 * RAD,
	/** Where the gun's own pivot goes. */
	gun: [-0.3, -0.25, -5.65],
	/** The left palm: this far along the barrel from the gun's pivot, this far under it, and `out` from under it to the left. */
	under: { along: 1.3, down: 0.72 },
	/** The left hand's roll about its forearm: its palm up. */
	palm: 90 * RAD,
	/** Which way each elbow falls. */
	elbow: { gun: [0.7, -1, 0.2], free: [-0.6, -1, 0.1] }
};

/** The New Veritech's (#4386): its GU-11 is thicker, its hands and chest are others. Held by ./transform.grip.test. */
export const GU11_HOLD: HoldAt = {
	...GUN_HOLD,
	gun: [-0.25, 0.05, -6.52],
	// The barrel lies in the palm, not on a fingertip (#4479).
	under: { along: 1.11, down: 0.9, out: -0.16 },
	palm: 125 * RAD,
	elbow: { ...GUN_HOLD.elbow, gun: [1, -1, 0] }
};

/** How far it goes after the aim. */
export const AIM_REACH = {
	/** Radians the torso turns over the hips after an aim to either side, past the hold's own turn. */
	turn: 45 * RAD,
	/** Radians the arms tilt about the shoulders, up and down. */
	up: 62 * RAD,
	down: 48 * RAD,
	/** The share of the aim's height the torso leans by, and the most it leans back or forward. */
	lean: 0.32,
	back: 18 * RAD,
	fore: 9 * RAD,
	/** Seconds the gun takes after an aim that jumps. */
	tau: 0.035,
	/** This close (radians) it is there. */
	there: 0.0004,
	/** Metres ahead of the gun the point is at least: one against the muzzle never folds the arms. */
	nearest: 14
} as const;

/** What a full kick does: the arms back along the barrel (units), the torso round and back (radians). */
export const AIM_KICK = { back: 0.32, turn: 2.2 * RAD, lean: 1.6 * RAD } as const;

/** The feet planted wide: each leg out from the hip (radians). */
export const WIDE_FEET = 9 * RAD;

/** One arm's joints: shoulder, elbow, wrist. */
export interface Joints {
	readonly shoulder: Vector3;
	readonly elbow: Vector3;
	readonly wrist: Vector3;
}

/** The turns off the stood pose of an arm's three pieces, each about the joint above it. */
export interface ArmTurns {
	readonly upper: Quaternion;
	readonly fore: Quaternion;
	readonly hand: Quaternion;
}

export interface GunHold {
	readonly gun: ArmTurns;
	readonly free: ArmTurns;
	/** The barrel's line in the hold: a point on it and which way it runs. */
	readonly from: Vector3;
	readonly along: Vector3;
	/** How far it crosses the chest (`HoldAt.across`). */
	readonly across: number;
}

const vec = ([x, y, z]: Three) => new Vector3(x, y, z);
const spun = (v: Vector3, q: Quaternion) => v.rotateByQuaternionToRef(q, new Vector3());
const between = (a: Vector3, b: Vector3) =>
	Quaternion.FromUnitVectorsToRef(a.normalizeToNew(), b.normalizeToNew(), new Quaternion());

/** The upper arm's and forearm's turns that put the wrist at `to`, the elbow falling toward `pole`. */
function bendTo({ shoulder: s, elbow: e, wrist: w }: Joints, to: Vector3, pole: Vector3) {
	const a = Vector3.Distance(s, e);
	const b = Vector3.Distance(e, w);
	const line = to.subtract(s);
	const far = Math.min(Math.max(line.length(), Math.abs(a - b) + 1e-3), a + b - 1e-3);
	const u = line.normalize();
	const v = pole.subtract(u.scale(Vector3.Dot(pole, u))).normalize();
	const cos = (a * a + far * far - b * b) / (2 * a * far);
	const sin = Math.sqrt(Math.max(0, 1 - cos * cos));
	const elbow = s.add(u.scale(cos * a)).add(v.scale(sin * a));
	const wrist = s.add(u.scale(far));
	return {
		upper: between(e.subtract(s), elbow.subtract(s)),
		fore: between(w.subtract(e), wrist.subtract(elbow)),
		/** What the arm's length leaves undone. */
		short: Vector3.Distance(wrist, to)
	};
}

/**
 * The hold, off the stood pose's joints, the gun's pivot and the left palm
 * there. `short` is how far (units) either hand stops from where it should be:
 * nothing, or the hold is out of the arms' reach.
 */
export function solveHold(
	gunArm: Joints,
	freeArm: Joints,
	gunAt: Vector3,
	palmAt: Vector3,
	hold: HoldAt = GUN_HOLD
): GunHold & { readonly short: number } {
	const turn = Quaternion.RotationAxis(Vector3.Up(), hold.across);
	const along = spun(Vector3.Forward().scale(-1), turn);
	const from = vec(hold.gun);
	const wristR = from.add(spun(gunArm.wrist.subtract(gunAt), turn));
	const right = bendTo(gunArm, wristR, vec(hold.elbow.gun));
	// Out to the left hand's own side, level, square to the barrel.
	const side = new Vector3(along.z, 0, -along.x).scale(hold.under.out ?? 0);
	const palm = from
		.add(along.scale(hold.under.along))
		.add(new Vector3(0, -hold.under.down, 0))
		.add(side);
	// The left hand goes with its forearm, rolled palm up, so its wrist waits on the forearm's line.
	const inHand = palmAt.subtract(freeArm.wrist);
	const pole = vec(hold.elbow.free);
	let left = bendTo(freeArm, palm, pole);
	let hand = left.fore;
	for (let i = 0; i < 8; i++) {
		const roll = Quaternion.RotationAxis(
			freeArm.wrist.subtract(freeArm.elbow).normalize(),
			-hold.palm
		);
		hand = left.fore.multiply(roll);
		left = bendTo(freeArm, palm.subtract(spun(inHand, hand)), pole);
	}
	return {
		gun: { upper: right.upper, fore: right.fore, hand: turn },
		free: { upper: left.upper, fore: left.fore, hand },
		from,
		along,
		across: hold.across,
		short: Math.max(right.short, left.short)
	};
}
