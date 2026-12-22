/**
 * Drawing another seat's craft (#1556, spec section 10): its poses arrive in
 * bursts, late and jittered; it is drawn 100 ms behind the newest, in its
 * sender's own ticks, so the motion between poses is interpolated rather
 * than guessed. When the poses run dry (a stall) it holds the newest, never
 * extrapolating, and afterwards plays a little fast until it is 100 ms behind
 * again: continuous, and converging.
 */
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
			if (at === null || Math.abs(target - at) > JUMP) at = target;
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
	return {
		tick,
		body: b.body,
		// The form it is headed for, and the transform played between (#1644).
		form: b.form,
		progress: a.progress + (b.progress - a.progress) * t,
		stand: a.stand + (b.stand - a.stand) * t,
		// The feet coming down onto the street, or lifting (#2244).
		park: a.park + (b.park - a.park) * t,
		x: a.x + (b.x - a.x) * t,
		y: a.y + (b.y - a.y) * t,
		z: a.z + (b.z - a.z) * t,
		qx: qx / n,
		qy: qy / n,
		qz: qz / n,
		qw: qw / n,
		// Where they left their craft (#1737): it stands still, so the newer pose's.
		...(b.parked && { parked: b.parked }),
		// A pilot's crouch or jump (#2348): the newer pose's, eased on the page that draws it.
		...(b.stance && { stance: b.stance }),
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
