/**
 * Watching a teammate while missing in action (#3032; multiplayer spec section
 * 8.2): once the MIA stamp has been seen, the view follows somebody who is still
 * up, and a press goes to the next. The page's alone: nothing of it is sent, and
 * the sim never reads it.
 */
import { clipBoom, type BoomCast, type ChaseView } from '../../camera/chase';
import { isFootPose } from '../../camera/lens';
import { add, decay, rotateVector, type Vec3 } from '../../math';
import type { View } from '../view';
import type { RemotePlayer } from './client';
import type { Pose, RosterEntry, SeatId } from './messages';

export const WATCH = {
	/** Ms into the MIA screen (core/death `msIntoMia`) the view moves on: the stamp lands at 1.5 s, and is read. */
	afterMs: 3500,
	/** The eye's place behind and above whom it follows, and how far over their middle it looks, m. */
	craft: { back: 32, up: 9, over: 0 },
	walker: { back: 26, up: 9, over: 2 },
	car: { back: 9, up: 3.2, over: 1 },
	pilot: { back: 5, up: 2.6, over: 1.4 },
	/** How slowly it swings round behind them, s. */
	lagS: 0.35
} as const;

const UP: Vec3 = { x: 0, y: 1, z: 0 };

export interface WatchFrame {
	/** How long the MIA screen has run, ms; null alive. */
	readonly ms: number | null;
	/** The other players as this frame draws them. */
	readonly others: readonly RemotePlayer[];
	/** Who of them is not missing in action (`upIn`). */
	readonly up: ReadonlySet<SeatId>;
	readonly dtMs: number;
	/** What is solid behind a craft; null for nothing. */
	readonly cast?: BoomCast | null;
	/** What is solid behind a pilot on foot or in a car (foot hold clearance); defaults to `cast`. */
	readonly footCast?: BoomCast | null;
}

export interface Watch {
	/** The view this frame, or null: nobody to watch, or not yet. */
	frame(f: WatchFrame): ChaseView | null;
	/** On to the next of them. */
	next(): void;
	/** Whom the last frame watched. */
	readonly who: RemotePlayer | null;
	/** There was more than one to choose from. */
	readonly many: boolean;
}

/** The seats whose players `view` has in the shared world (not below in a hangar) and not missing in action. */
export function upIn(
	players: View['players'],
	roster: readonly RosterEntry[]
): ReadonlySet<SeatId> {
	const up = new Set<SeatId>();
	for (const { id, player } of roster) {
		const p = player === undefined ? undefined : players?.[player];
		if (p && !('hangar' in p) && !p.mia) up.add(id);
	}
	return up;
}

function boomOf(pose: Pose): { readonly back: number; readonly up: number; readonly over: number } {
	if (pose.car) return WATCH.car;
	if (pose.body === 'pilot') return WATCH.pilot;
	return pose.progress > 0.5 ? WATCH.walker : WATCH.craft;
}

/** The way `pose` faces, over the ground: a loop or a dive never tips the eye. */
function heading({ qx, qy, qz, qw }: Pose): Vec3 | null {
	const f = rotateVector({ x: qx, y: qy, z: qz, w: qw }, { x: 0, y: 0, z: 1 });
	const flat = Math.hypot(f.x, f.z);
	return flat > 0.05 ? { x: f.x / flat, y: 0, z: f.z / flat } : null;
}

export function createWatch(): Watch {
	let who: RemotePlayer | null = null;
	/** Whom to look for, kept through a frame that had nobody. */
	let seat: SeatId | null = null;
	let many = false;
	let skip = false;
	/** The bearing the eye stands behind them on, rad; null after a cut. */
	let bearing: number | null = null;
	let reach: number | null = null;
	const stop = () => {
		who = null;
		many = false;
		skip = false;
		bearing = null;
		reach = null;
		return null;
	};
	return {
		frame({ ms, others, up, dtMs, cast = null, footCast = null }) {
			if (ms === null) seat = null;
			if (ms === null || ms < WATCH.afterMs) return stop();
			const them = others.filter((r) => up.has(r.id) && !r.held).sort((a, b) => a.id - b.id);
			if (!them.length) return stop();
			many = them.length > 1;
			const from = seat;
			// The one they have, else the next one round.
			const now =
				(from !== null && them.find((r) => (skip ? r.id > from : r.id >= from))) || them[0]!;
			skip = false;
			if (now.id !== seat) bearing = reach = null;
			seat = now.id;
			who = now;
			const { pose } = now;
			const { back, up: lift, over } = boomOf(pose);
			const ahead = heading(pose);
			const want = ahead ? Math.atan2(ahead.x, ahead.z) : (bearing ?? 0);
			const off =
				bearing === null ? 0 : Math.atan2(Math.sin(bearing - want), Math.cos(bearing - want));
			bearing = want + off * decay(dtMs, WATCH.lagS);
			const target = { x: pose.x, y: pose.y + over, z: pose.z };
			const behind = { x: -Math.sin(bearing) * back, y: lift, z: -Math.cos(bearing) * back };
			const view: ChaseView = {
				eye: add(target, behind),
				target,
				up: UP,
				boomOrientation: { x: 0, y: Math.sin(bearing / 2), z: 0, w: Math.cos(bearing / 2) }
			};
			const boomCast = isFootPose(pose) ? (footCast ?? cast) : cast;
			if (!boomCast) return view;
			const clipped = clipBoom(view, target, boomCast, reach, dtMs);
			reach = clipped.reach;
			return clipped.view;
		},
		next() {
			skip = true;
		},
		get who() {
			return who;
		},
		get many() {
			return many;
		}
	};
}
