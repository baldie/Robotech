/**
 * Drawing another seat's craft (#1556, spec section 10): its poses arrive in
 * bursts, late and jittered; it is drawn 100 ms behind the newest, in its
 * sender's own ticks, so the motion between poses is interpolated rather
 * than guessed. When the poses run dry (a stall) it holds the newest, never
 * extrapolating, and afterwards plays a little fast until it is 100 ms behind
 * again: continuous, and converging. Too far behind, it jumps to the present;
 * a car it follows for longer (#2675), for whoever sits in it.
 */
import { STEP_MS } from '../../loop';
import { blendArms } from './arms';
import type { Pose } from './messages';

export interface PoseTrack {
	push(pose: Pose): void;
	/** The pose to draw at render time `atMs`; null before any pose. */
	sample(atMs: number): Pose | null;
}

export interface TrackOptions {
	/** How far behind the newest pose it draws (100 ms). */
	readonly delayMs?: number;
}

/** Poses kept: two seconds of a 20 Hz snapshot, and some. */
const KEEP = 64;
/** Ticks behind the target at which the track gives up following and jumps (a rejoin, a long hidden tab). */
const JUMP = 60;
/** The same for a car (#2675): past a 2 s stall and the trip, so its passenger rides on through one. Inside `KEEP`. */
const CAR_JUMP = 150;
/** Ticks between two of a car's poses past which some are missing (#2675): two snapshots lost. */
const HOLE = 9;
/** How hard the playback rate chases the target: 1 + error / FOLLOW, between half and twice real time. */
const FOLLOW = 20;

export function createPoseTrack(options: TrackOptions = {}): PoseTrack {
	const delay = ((options.delayMs ?? 100) * 60) / 1000;
	const poses: Pose[] = [];
	/** Where the drawing is, in the sender's ticks; null before the first sample. */
	let at: number | null = null;
	let lastMs = 0;
	return {
		push(pose) {
			const newest = poses.at(-1);
			if (newest && pose.tick <= newest.tick) return;
			poses.push(pose);
			if (poses.length > KEEP) poses.shift();
		},
		sample(atMs) {
			const newest = poses.at(-1);
			if (!newest) return null;
			const target = newest.tick - delay;
			if (at === null || Math.abs(target - at) > (newest.car ? CAR_JUMP : JUMP)) at = target;
			else {
				const rate = Math.min(2, Math.max(0.5, 1 + (target - at) / FOLLOW));
				at += (((atMs - lastMs) * 60) / 1000) * rate;
			}
			lastMs = atMs;
			at = Math.max(at, poses[0]!.tick);
			if (at >= newest.tick) {
				at = newest.tick;
				return newest;
			}
			let i = poses.length - 1;
			while (i > 0 && poses[i - 1]!.tick > at) i--;
			const a = poses[i - 1] ?? poses[0]!;
			const b = poses[i]!;
			if (a === b) return b;
			return blend(a, b, (at - a.tick) / (b.tick - a.tick), at);
		}
	};
}

/** Between two poses: the position straight, the turn the short way, normalised. */
function blend(a: Pose, b: Pose, t: number, tick: number): Pose {
	// Out of the craft or back in it (#1607): the body it has reached, where it is, never halfway.
	if (a.body !== b.body) return { ...b, tick };
	// Into a car or out of it (#2489): as the body, never halfway to its door.
	if (a.car?.key !== b.car?.key) return { ...b, tick };
	const dot = a.qx * b.qx + a.qy * b.qy + a.qz * b.qz + a.qw * b.qw;
	const s = dot < 0 ? -1 : 1;
	const qx = a.qx + (s * b.qx - a.qx) * t;
	const qy = a.qy + (s * b.qy - a.qy) * t;
	const qz = a.qz + (s * b.qz - a.qz) * t;
	const qw = a.qw + (s * b.qw - a.qw) * t;
	const n = Math.hypot(qx, qy, qz, qw) || 1;
	const arms = blendArms(a.arms, b.arms, t, (b.tick - tick) * STEP_MS);
	const look = (a.look ?? 0) + ((b.look ?? 0) - (a.look ?? 0)) * t;
	const crouch = (a.crouch ?? 0) + ((b.crouch ?? 0) - (a.crouch ?? 0)) * t;
	const { x, z } = a.car && b.tick - a.tick > HOLE ? steered(a, b, t) : straight(a, b, t);
	return {
		tick,
		body: b.body,
		// The form it is headed for, and the transform played between (#1644).
		form: b.form,
		progress: a.progress + (b.progress - a.progress) * t,
		stand: a.stand + (b.stand - a.stand) * t,
		// The feet coming down onto the street, or lifting (#2244).
		park: a.park + (b.park - a.park) * t,
		x,
		y: a.y + (b.y - a.y) * t,
		z,
		qx: qx / n,
		qy: qy / n,
		qz: qz / n,
		qw: qw / n,
		// Where they left their craft (#1737): it stands still, so the newer pose's.
		...(b.parked && { parked: b.parked }),
		// A pilot's crouch or jump (#2348): the newer pose's, eased on the page that draws it.
		...(b.stance && { stance: b.stance }),
		// What they hold (#3037): the newer pose's.
		...(b.held && { held: b.held }),
		// Suit radar cuff press (#1158, #3646): the newer pose's, eased on the page that draws it.
		...(b.radar && { radar: b.radar }),
		// Where the helmet looks (#4080), turned between the two.
		...(look && { look }),
		// What the body reacts to (#4082): the newer pose's, eased on the page that draws it.
		...(b.reacts && { reacts: b.reacts }),
		...(b.shove !== undefined && { shove: b.shove }),
		...(b.job && { job: b.job }),
		// Its hull's smoke (#3038): the newer pose's.
		...(b.smokes && { smokes: b.smokes }),
		// Thrusters boosting (#2978, #3646) and Guardian/Battloid airborne (#3646): the newer pose's.
		...(b.boost && { boost: b.boost }),
		...(b.air && { air: b.air }),
		// Battloid kneeling on one knee (#689, #3646): blended smoothly between poses.
		...(crouch > 0 && { crouch }),
		// The last blow on it (#4079): the newer pose's.
		...(b.struck && { struck: b.struck }),
		// Their pilot lost out of it (#4084): the newer pose's.
		...(b.lost && { lost: b.lost }),
		// What a Battloid's arms are doing (#3006), at this moment.
		...(arms && { arms }),
		// The car they sit in (#2489): its lean eased, its state the newer pose's.
		...(a.car &&
			b.car && {
				car: {
					...b.car,
					pitch: a.car.pitch + (b.car.pitch - a.car.pitch) * t,
					roll: a.car.roll + (b.car.roll - a.car.roll) * t,
					lift: a.car.lift + (b.car.lift - a.car.lift) * t
				}
			})
	};
}

const straight = (a: Pose, b: Pose, t: number) => ({
	x: a.x + (b.x - a.x) * t,
	z: a.z + (b.z - a.z) * t
});

/**
 * A car's way over a hole in its poses (#2675): its driver's own link stalled,
 * and the room passed on only the newest. It left `a` and came to `b` along
 * its nose, or backing up, so it is drawn round the corner between them (a
 * cubic Hermite), where a straight line would cut through the building on it.
 */
function steered(a: Pose, b: Pose, t: number): { x: number; z: number } {
	const dx = b.x - a.x,
		dz = b.z - a.z;
	const far = Math.hypot(dx, dz);
	const along = (p: Pose) => {
		const heading = 2 * Math.atan2(p.qy, p.qw);
		const x = Math.sin(heading),
			z = Math.cos(heading);
		const k = x * dx + z * dz < 0 ? -far : far;
		return { x: x * k, z: z * k };
	};
	const from = along(a),
		to = along(b);
	const u = 1 - t;
	const [out, end, into] = [t * u * u, t * t * (3 - 2 * t), -t * t * u];
	return {
		x: a.x + dx * end + from.x * out + to.x * into,
		z: a.z + dz * end + from.z * out + to.z * into
	};
}
