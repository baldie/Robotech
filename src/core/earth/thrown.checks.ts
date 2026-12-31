// What the tests of being thrown off the Cyclone (#4093) share: core/earth/thrown's and core/net/thrown's.
import type { Box } from '../collision/proxy';
import { box } from '../collision/proxy';
import { STEP_MS } from '../loop';
import * as onFoot from '../onfoot';
import { pushClear } from '../onfoot/pilot';
import { hands } from '../players/hands.checks';
import { stepRun, windowed, type Run, type RunInput, type RunRules } from '../run';
import type { RunStep } from '../run';
import { riding, rulesOf, STILL } from './armourSkid.checks';
import { SCOUT, scoutAt, type Scout } from './scout';

export const EAST = Math.PI / 2;
export const thrownRules = (more = '') => rulesOf(5, `${more}&saddlegun=off`);
/** A stretch of the main street with nothing on it for 30 m either way. */
export const OPEN = { x: -60, z: 0 } as const;
export const GAS = hands({ foot: () => ({ ...onFoot.STAND_STILL, gas: true }) });

/** `r` with nobody thrown off (`?thrown=off`): for what the bike itself does at a wall, its rider on it still. */
export function staysOn(r: RunRules): RunRules {
	const { thrown, ...tuning } = r.drive!.tuning;
	void thrown;
	return { ...r, drive: { ...r.drive!, tuning } };
}

/** `rules` with `more` standing in the street too. */
export function standing(rules: RunRules, more: readonly Box[]): RunRules {
	const { world } = rules.foot!;
	return {
		...rules,
		foot: {
			...rules.foot!,
			world: { ...world, near: (x, z, r, y0, y1) => [...world.near(x, z, r, y0, y1), ...more] }
		}
	};
}

/** A wall across the street, its near face `ahead` m on from `OPEN` along x and `high` m tall, `thick` m through, turned `yaw`. */
export const wall = (ahead: number, { high = 8, thick = 1, yaw = 0, half = 12 } = {}): Box =>
	box(
		{ x: OPEN.x + ahead + thick / 2, y: high / 2, z: OPEN.z },
		{ x: thick / 2, y: high / 2, z: half },
		{ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }
	);

/** Riding east at `speed` from `OPEN`. */
export const ridingAt = (rules: RunRules, speed: number, heading = EAST, from = OPEN): Run =>
	riding(rules, from.x, from.z, heading, speed);

/** `run` with a Scout `side` m to one side of the bike (+ its right), whose claw lands this coming step. */
export function clawing(run: Run, rules: RunRules, side = 2.4): Run {
	const { x, z, heading, vx, vz } = run.drive!;
	const at = {
		x: x + Math.cos(heading) * side + (vx * STEP_MS) / 1000,
		z: z - Math.sin(heading) * side + (vz * STEP_MS) / 1000
	};
	const facing = Math.atan2(x - at.x, z - at.z);
	const s = scoutAt(rules.scouts!.world, at, facing, 1);
	const scout: Scout = {
		...s,
		heading: facing,
		before: { position: s.position, heading: facing },
		alert: { ...s.alert, state: 'spotted', sees: true, at: { x, y: 0, z }, unseenMs: 0 },
		claw: { phase: 'swipe', ms: SCOUT.claw.swipeMs - STEP_MS }
	};
	return { ...run, scouts: [scout] };
}

/** `run` played by `input` for `ticks`, each step. */
export function play(
	run: Run,
	ticks: number,
	input: RunInput | ((t: number) => RunInput),
	rules: RunRules
) {
	const out: RunStep[] = [];
	for (let t = 0; t < ticks; t++) {
		out.push(stepRun(run, typeof input === 'function' ? input(t) : input, rules));
		run = out.at(-1)!.run;
	}
	return out;
}

/** The Cyclone `rider` had, as nobody rides it. */
export const bikeOf = (run: Run, rules: RunRules) =>
	run.cars?.find((c) => c.id === rules.drive!.standing![0]!.id);

/** How far (m) the pilot on foot is into a wall or a car, on plan; not one still skidding, which their next step is clear of. */
export function sunkIn(run: Run, rules: RunRules): number {
	const { x, y, z } = run.foot!.position;
	const { radius, stepUp } = rules.foot!.tuning;
	const skids = (run.cars ?? []).filter((c) => c.vx !== undefined).map((c) => c.id);
	const { code, cars } = rules.drive!;
	const street = code.carsWorld(rules.foot!.world, cars, run.cars, skids);
	const met = windowed(rules.ruins?.open(street, run.foot!.position) ?? street, run, rules);
	const p = { x, z };
	pushClear(met.near(x, z, 2, y - 2, y + 3), p, y + stepUp + 0.01, y + 1, radius);
	return Math.hypot(p.x - x, p.z - z);
}

/** Thrown, and how it went from there with hands off for `ticks`: null where nobody came off. */
export function thrownFrom(seen: readonly RunStep[]) {
	const at = seen.findIndex((s) => s.drive?.thrown);
	if (at < 0) return null;
	const after = seen.slice(at);
	const up = after.findIndex((s) => !s.run.foot!.tumble);
	const [a, b] = [after[0]!.run.foot!.position, after.at(-1)!.run.foot!.position];
	return {
		at,
		after,
		up,
		ms: up * STEP_MS,
		went: Math.hypot(b.x - a.x, b.z - a.z),
		dx: b.x - a.x,
		dz: b.z - a.z
	};
}

export { riding, STILL };
