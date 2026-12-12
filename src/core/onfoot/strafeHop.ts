/**
 * A pilot strafe-jumping as a Quake player does (#1008), for the tests: the
 * stick held forward and to one side, jump pressed every step, the look
 * turned each step so the wished direction sits at the angle that gains the
 * most speed through Quake's air acceleration. The side swaps every
 * `swapSeconds`, so the path zigzags rather than circles. Nothing in play
 * uses it; it is what a skilled hand on a mouse can reach.
 */
import type { Box } from '../collision/proxy';
import { STEP_MS } from '../loop';
import { clamp } from '../math';
import { createPilot, stepPilot, turnBetween, type Pilot, type PilotTuning } from './pilot';

export interface Hopped {
	readonly pilot: Pilot;
	/** The fastest it went on plan, m/s. */
	readonly top: number;
	/** Its plan speed at the end of each second. */
	readonly perSecond: readonly number[];
	readonly hops: number;
}

export function strafeHop(
	tuning: PilotTuning,
	boxes: readonly Box[],
	seconds: number,
	{ swapSeconds = 0.5, dtMs = STEP_MS }: { swapSeconds?: number; dtMs?: number } = {}
): Hopped {
	let pilot = createPilot({ x: 0, y: 0, z: 0 }, 0);
	// A run-up at a sprint.
	for (let t = 0; t < 500; t += dtMs)
		pilot = stepPilot(
			pilot,
			{ forward: 1, right: 0, turn: 0, tilt: 0, sprint: true },
			dtMs,
			tuning,
			boxes
		).pilot;
	const dt = dtMs / 1000;
	const steps = Math.round((seconds * 1000) / dtMs);
	const perStep = Math.round((swapSeconds * 1000) / dtMs);
	let top = 0;
	let hops = 0;
	const perSecond: number[] = [];
	for (let i = 0; i < steps; i++) {
		const side = Math.floor(i / perStep) % 2 === 0 ? 1 : -1;
		const v = Math.hypot(pilot.vx, pilot.vz);
		const heading = Math.atan2(pilot.vx, pilot.vz);
		// The best angle off the velocity: where the push just fills the cap.
		const wish = tuning.sprint;
		const push = tuning.airAccelerate * dt * wish;
		const off = v > 1e-6 ? Math.acos(clamp((wish - push) / v, -1, 1)) : 0;
		// Forward and to the side, the stick's diagonal is 45 degrees off the look.
		const yaw = heading + side * off - side * (Math.PI / 4);
		const s = stepPilot(
			pilot,
			{
				forward: 1,
				right: side,
				turn: turnBetween(pilot.yaw, yaw),
				tilt: 0,
				sprint: true,
				jump: true
			},
			dtMs,
			tuning,
			boxes
		);
		pilot = s.pilot;
		if (s.jumped) hops++;
		top = Math.max(top, Math.hypot(pilot.vx, pilot.vz));
		if ((i + 1) % Math.round(1000 / dtMs) === 0) perSecond.push(Math.hypot(pilot.vx, pilot.vz));
	}
	return { pilot, top, perSecond, hops };
}
