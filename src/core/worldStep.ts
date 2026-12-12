// The run's part in the destructible city, on the fixed step (#813).
//
// The city's breakables, glass and buildings keep their own state and clock
// (core/city/breakables, glass, ruin), advanced once per fixed 60 Hz step,
// never on frame time. What they do back to the run lives here, in core:
// a machine slowed by the props it runs over, a pilot under a building as it
// falls. main.ts only calls these inside the step loop and reacts to what
// they return, so a second machine stepping the same run gets the same city.
import { STEP_MS } from './loop';
import {
	breakThroughAll,
	FIGHTER_BODY,
	INTRUDER_BODY,
	legsBody,
	slowLead,
	type Body
} from './city/breakThrough';
import { footprintOf } from './city/ruin';
import type { CityLayout } from './city/layout';
import { miaFxScale, msSinceMia, pilotKilled } from './death/death';
import type { Vec3 } from './math';
import { buildingFell, type Run, type RunRules } from './run';
import { TAKEOFF } from './spare/takeoff';

/**
 * Game time (ms) the destructible world moves on one fixed step: a step's,
 * or none once MIA's freeze frame holds (#460), the frame's effects frozen
 * with it. While MIA plays out slowly the steps themselves come slower.
 */
export function worldStepMs(run: Run, rules: RunRules): number {
	if (!rules.death) return STEP_MS;
	return miaFxScale(msSinceMia(run.death, run.clock)) > 0 ? STEP_MS : 0;
}

/** Knocks over every whole prop a body crosses going `from` to `to`; their masses (kg), in order. */
export type StreetThrough = (from: Vec3, to: Vec3, body: Body) => number[];

/**
 * Running over the street's breakables (#413): whatever the craft (in any
 * form) or the intruder runs into this step is knocked over, and costs it
 * speed by core/city/breakThrough. Never a stop. `lost` is the speed the
 * craft gave up (m/s), for the player's jolt.
 */
export function breakThroughStreet(
	prev: Run,
	now: Run,
	rules: RunRules,
	through: StreetThrough
): { run: Run; lost: number } {
	let next = now;
	let lost = 0;
	if (!now.foot && !now.autopilot) {
		const legs = now.mode && now.mode.progress > 0.5 && rules.guardian;
		// On its wheels (#674) the fighter reaches down to the street.
		const body = legs
			? legsBody(rules.guardian!.tuning.footHeight)
			: now.wheels
				? { ...FIGHTER_BODY, below: TAKEOFF.rideHeight }
				: FIGHTER_BODY;
		const masses = through(prev.craft.position, now.craft.position, body);
		if (masses.length) {
			const speed = now.craft.speed;
			const kept = Math.sign(speed) * breakThroughAll(masses, Math.abs(speed));
			lost = Math.abs(speed - kept);
			next = { ...next, craft: { ...now.craft, speed: kept } };
		}
	}
	// The intruder, at its one point of contact with the street: its lead-in.
	// Loose (#411) it roams 52 m up, over everything breakable, on its own route.
	if (now.lead && rules.lead && !now.lead.roam && !now.lead.drop && !now.waves?.index) {
		const masses = through(now.lead.before, now.lead.position, INTRUDER_BODY);
		if (masses.length)
			next = { ...next, lead: slowLead(now.lead, rules.lead, breakThroughAll(masses, 1)) };
	}
	return { run: next, lost };
}

/**
 * A building starts to come down (#454, #581): the pilot inside it under its
 * roof is killed, with Death on (David: the rumble was the chance to get
 * out), and what stood in it goes with it (core/run buildingFell: a depot's
 * rack, the stereo).
 */
export function buildingDown(run: Run, rules: RunRules, layout: CityLayout, building: number): Run {
	const b = layout.buildings[building];
	if (!b) return run;
	const f = footprintOf(b);
	const top = Math.max(...b.parts.map((p) => p.y1));
	const pilot = run.foot?.position;
	if (
		pilot &&
		rules.death &&
		pilot.x >= f.x0 &&
		pilot.x <= f.x1 &&
		pilot.z >= f.z0 &&
		pilot.z <= f.z1 &&
		pilot.y < top
	)
		run = { ...run, death: pilotKilled(run.death, run.clock, pilot) };
	return buildingFell(run, rules, building);
}
