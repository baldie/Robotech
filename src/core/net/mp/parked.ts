/**
 * The parked craft on the wire, sent when it changes (#1758). A craft left
 * parked (#1737) stands still, so sending it with every pose (20 a second up,
 * every snapshot down) is bytes for nothing: a pose carries it only when it
 * differs from the last one sent, and now and then again in case that one was
 * lost or a seat joined since. A pilot's pose without it means the craft is
 * where the last one said; a pose in the seat means nothing is parked.
 */
import type { ParkedCraft, Pose } from './messages';

/**
 * Every this many messages up (one a second at 20 a second), and every this
 * many snapshots down for a seat (staggered by its id, so a snapshot carries
 * about one seat's), the parked craft rides again even unchanged.
 */
export const PARKED_AGAIN = 20;

/** The same parked craft, number for number (core sends it fresh each tick). */
export function sameParked(a: ParkedCraft | null | undefined, b: ParkedCraft | null | undefined) {
	if (!a || !b) return !a && !b;
	return (
		a.form === b.form &&
		a.progress === b.progress &&
		a.stand === b.stand &&
		a.park === b.park &&
		a.x === b.x &&
		a.y === b.y &&
		a.z === b.z &&
		a.qx === b.qx &&
		a.qy === b.qy &&
		a.qz === b.qz &&
		a.qw === b.qw &&
		a.smokes === b.smokes
	);
}

/** The pose without its parked craft. */
export function withoutParked(pose: Pose): Pose {
	if (!pose.parked) return pose;
	const rest: { -readonly [K in keyof Pose]?: Pose[K] } = { ...pose };
	delete rest.parked;
	return rest as Pose;
}

/** The pose carrying `parked` when it has one, for a pilot on foot. */
export function withParked(pose: Pose, parked: ParkedCraft | null | undefined): Pose {
	return pose.body === 'pilot' && parked ? { ...pose, parked } : withoutParked(pose);
}

/** To the millimetre: a parked craft drawn a millimetre off is drawn where it is. */
const mm = (n: number) => Math.round(n * 1000) / 1000;
/** To a ten-thousandth: an orientation (or a settled unfolding) that close is the same to the eye. */
const tenk = (n: number) => Math.round(n * 10000) / 10000;

/**
 * The parked craft packed tighter (#1758): it is only drawn, never flown, so
 * full floats (17 digits each) are bytes for nothing.
 */
export function packParked(k: ParkedCraft): ParkedCraft {
	return {
		form: k.form,
		progress: tenk(k.progress),
		stand: tenk(k.stand),
		park: tenk(k.park),
		x: mm(k.x),
		y: mm(k.y),
		z: mm(k.z),
		qx: tenk(k.qx),
		qy: tenk(k.qy),
		qz: tenk(k.qz),
		qw: tenk(k.qw),
		...(k.smokes && { smokes: k.smokes })
	};
}

/**
 * One sender's side (#1758): what the last pose it sent said was parked.
 * `wire` is the pose to send: its parked craft, packed, only when it changed
 * or when `due` (the now-and-then send again).
 */
export function createParkedSender() {
	let sent: ParkedCraft | null = null;
	return {
		wire(pose: Pose, due: boolean): Pose {
			const now = pose.body === 'pilot' ? (pose.parked ?? null) : null;
			if (!now) {
				sent = null;
				return withoutParked(pose);
			}
			if (!due && sameParked(now, sent)) return withoutParked(pose);
			sent = now;
			return { ...pose, parked: packParked(now) };
		},
		/** Forget what was sent: the next pose carries it (a new seat in the room). */
		reset() {
			sent = null;
		}
	};
}

/**
 * One receiver's side (#1758): the parked craft each sender's poses last
 * carried, filled back into a pilot's pose that came without it.
 */
export function createParkedMemory<K>() {
	const known = new Map<K, ParkedCraft>();
	return {
		/** The pose whole: a pilot's with the last parked craft heard if it came without one. */
		fill(key: K, pose: Pose): Pose {
			if (pose.body !== 'pilot') {
				known.delete(key);
				return pose;
			}
			if (pose.parked) {
				known.set(key, pose.parked);
				return pose;
			}
			return withParked(pose, known.get(key));
		},
		forget(key: K) {
			known.delete(key);
		}
	};
}
