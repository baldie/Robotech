/**
 * Multiplayer city arrival queue, shared wall doors, and alarm events (#2215,
 * spec sections 3.5, 7.2 and 10 "Phase 2").
 *
 * Pure functions called by the room on its 60 Hz tick:
 * - Queues arriving seats 2 s apart on the same wall-door rails.
 * - Emits a positioned alarm event once per arrival so every player in the city hears it.
 * - Steps the wall doors' openness (0..1) on the tick over all arriving/queued craft.
 */
import { throughWall, type CeilingBreach } from '../../arrival/arrival';
import { DOORS, stepDoors } from '../../arrival/doors';
import { dot, sub, type Vec3 } from '../../math';
import type { ArrivalAlarm, Pose, SeatId } from './messages';

/** Minimum spacing between queued arrivals on the same rails (ms). */
export const ARRIVAL_GAP_MS = 2000;

/** Lead time before a queued craft enters the doors so they open first (ms). */
export const ARRIVAL_PREOPEN_MS = 1000;

const TICK_MS = 1000 / 60;
const GAP_TICKS = Math.round(ARRIVAL_GAP_MS / TICK_MS);
/** Safety timeout if a client never sends a pose past the doors (12 s). */
const TIMEOUT_TICKS = Math.round(12000 / TICK_MS);

export interface QueuedArrival {
	readonly id: SeatId;
	readonly startTick: number;
	readonly alarmed: boolean;
}

export interface ArrivalQueueStep {
	readonly queue: readonly QueuedArrival[];
	readonly doorsOpen: number;
	readonly alarms: readonly ArrivalAlarm[];
}

const intoWall = (breach: CeilingBreach, p: Vec3) => dot(sub(p, breach.hole), breach.heading);

/**
 * Queue a joining seat on the city's wall-door rails, spaced `ARRIVAL_GAP_MS`
 * behind any already-queued arrival.
 */
export function enqueueArrival(
	queue: readonly QueuedArrival[],
	seat: SeatId,
	nowTick: number
): {
	readonly queue: readonly QueuedArrival[];
	readonly startTick: number;
	readonly delayMs: number;
} {
	const existing = queue.find((a) => a.id === seat);
	if (existing) {
		return {
			queue,
			startTick: existing.startTick,
			delayMs: Math.max(0, (existing.startTick - nowTick) * TICK_MS)
		};
	}
	const last = queue[queue.length - 1];
	const startTick =
		last && last.startTick + GAP_TICKS > nowTick ? last.startTick + GAP_TICKS : nowTick;
	const delayMs = Math.max(0, (startTick - nowTick) * TICK_MS);
	return {
		queue: [...queue, { id: seat, startTick, alarmed: false }],
		startTick,
		delayMs
	};
}

/** Remove a departed or dropped seat from the arrival queue. */
export function dropArrival(
	queue: readonly QueuedArrival[],
	seat: SeatId
): readonly QueuedArrival[] {
	return queue.filter((a) => a.id !== seat);
}

/**
 * Step the arrival queue and wall doors' openness on the room's 60 Hz tick.
 * - Emits one positioned alarm event per arrival when its slot begins.
 * - Keeps doors open across the entire queue so joiners 2 s apart share one opening.
 * - Shuts doors once every arriving craft has cleared `DOORS.clear`.
 */
export function stepArrivalQueue(
	queue: readonly QueuedArrival[],
	poses: ReadonlyMap<SeatId, Pose>,
	breach: CeilingBreach,
	doorsOpen: number,
	nowTick: number,
	dtMs: number
): ArrivalQueueStep {
	const alarms: ArrivalAlarm[] = [];
	const nextQueue: QueuedArrival[] = [];

	for (const entry of queue) {
		let alarmed = entry.alarmed;
		if (!alarmed && nowTick >= entry.startTick) {
			alarmed = true;
			alarms.push({ seat: entry.id, at: breach.hole });
		}
		const pose = poses.get(entry.id);
		const cleared =
			nowTick >= entry.startTick && pose !== undefined && intoWall(breach, pose) >= DOORS.clear;
		const timedOut = nowTick - entry.startTick > TIMEOUT_TICKS;
		if (!cleared && !timedOut) {
			nextQueue.push(alarmed === entry.alarmed ? entry : { ...entry, alarmed });
		}
	}

	const want = throughWall(breach) && nextQueue.length > 0;
	const nextDoorsOpen = stepDoors(doorsOpen, want, dtMs);
	return { queue: nextQueue, doorsOpen: nextDoorsOpen, alarms };
}
