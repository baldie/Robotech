/**
 * Multiplayer city arrival queue, shared wall doors, and alarm events (#2215,
 * spec sections 3.5, 7.2 and 10 "Phase 2").
 *
 * Pure functions called by the room on its 60 Hz tick:
 * - Queues arriving seats 2 s apart on the same wall-door rails.
 * - Emits a positioned alarm event once per arrival so every player in the city hears it.
 * - Steps the wall doors' openness (0..1) on the tick over all arriving/queued craft.
 */
import type { CeilingBreach } from '../../arrival/arrival';
import type { Vec3 } from '../../math';
import type { Pose, SeatId } from './messages';

/** Minimum spacing between queued arrivals on the same rails (ms). */
export const ARRIVAL_GAP_MS = 2000;

/** Lead time before a queued craft enters the doors so they open first (ms). */
export const ARRIVAL_PREOPEN_MS = 1000;

export interface QueuedArrival {
	readonly id: SeatId;
	readonly startTick: number;
	readonly alarmed: boolean;
}

export interface ArrivalAlarm {
	readonly seat: SeatId;
	readonly at: Vec3;
}

export interface ArrivalQueueStep {
	readonly queue: readonly QueuedArrival[];
	readonly doorsOpen: number;
	readonly alarms: readonly ArrivalAlarm[];
}

export function enqueueArrival(
	_queue: readonly QueuedArrival[],
	_seat: SeatId,
	_nowTick: number
): { readonly queue: readonly QueuedArrival[]; readonly startTick: number; readonly delayMs: number } {
	return { queue: [], startTick: 0, delayMs: 0 };
}

export function dropArrival(
	_queue: readonly QueuedArrival[],
	_seat: SeatId
): readonly QueuedArrival[] {
	return [];
}

export function stepArrivalQueue(
	_queue: readonly QueuedArrival[],
	_poses: ReadonlyMap<SeatId, Pose>,
	_breach: CeilingBreach,
	_doorsOpen: number,
	_nowTick: number,
	_dtMs: number
): ArrivalQueueStep {
	return { queue: [], doorsOpen: 0, alarms: [] };
}
