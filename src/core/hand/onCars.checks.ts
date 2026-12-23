// What onCars.test.ts and onCars.sweep.test.ts share (#2713).
import { expect } from 'vitest';
import type { Box } from '../collision/proxy';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import * as onFoot from '../onfoot';
import { stepRun, type Run, type RunInput } from '../run';
import { buildCityRules } from '../net/cityRules';
import { cityRulesData, type GuardianCode } from '../net';
import { startRun } from '../net/start';
import { carNow, slowEnoughToLeave } from '../drive/drive';
import type { FootIntent } from '../onfoot/pilot';
import type { Vec3 } from '../math';

export const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
export const rules = buildCityRules(
	cityRulesData('?cityseed=5&death=off', { seed: 5, lowPower: false, arrival: true }),
	code
);
export const drive = rules.drive!;

/** One step: the Use if `use`, the drop if `drop`, the on-foot stick as given. */
export function step(
	run: Run,
	{ use = false, drop = false, foot = onFoot.STAND_STILL as FootIntent } = {}
) {
	const input: RunInput = {
		launch: () => false,
		intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false }),
		exit: () => use,
		drop: () => drop,
		foot: () => foot
	};
	return stepRun(run, input, rules);
}

/** Rolled along its nose at `speed` m/s, coasted to a stop, and out: the car left where it stopped. */
export function driveOff(run: Run, speed: number): Run {
	const d = run.drive!;
	run = {
		...run,
		drive: { ...d, vx: Math.sin(d.heading) * speed, vz: Math.cos(d.heading) * speed }
	};
	for (let i = 0; i < 900 && !slowEnoughToLeave(run.drive!); i++) run = step(run).run;
	for (let i = 0; i < 10 && run.drive; i++) run = step(run, { use: true }).run;
	expect(run.drive ?? null).toBeNull();
	return run;
}

/** The pilot turned to face `to` and walking at it for `steps` steps, standing once there. */
export function walkAt(run: Run, to: Vec3, steps: number, extra: Partial<FootIntent> = {}): Run {
	for (let i = 0; i < steps; i++) {
		const p = run.foot!;
		// There (in plan): stand and let the stride die.
		if (Math.hypot(to.x - p.position.x, to.z - p.position.z) < 0.3) {
			run = step(run).run;
			continue;
		}
		const want = Math.atan2(to.x - p.position.x, to.z - p.position.z);
		let turn = want - p.yaw;
		turn = Math.atan2(Math.sin(turn), Math.cos(turn));
		run = step(run, { foot: { ...onFoot.STAND_STILL, forward: 1, turn, ...extra } }).run;
	}
	return run;
}

/** `p` inside box `b` (its yaw only, as a car's): `skin` in from its sides and top. */
export function inside(b: Box, p: Vec3, skin = 0.02): boolean {
	const q = b.orientation;
	const yaw = 2 * Math.atan2(q.y, q.w);
	const dx = p.x - b.center.x,
		dz = p.z - b.center.z;
	const lx = Math.cos(yaw) * dx - Math.sin(yaw) * dz;
	const lz = Math.sin(yaw) * dx + Math.cos(yaw) * dz;
	return (
		Math.abs(lx) < b.half.x - skin &&
		Math.abs(lz) < b.half.z - skin &&
		// On the floor it stands on counts: lying at its sole is lying in it.
		p.y > b.center.y - b.half.y - skin &&
		p.y < b.center.y + b.half.y - skin
	);
}

/** The top of box `b` (its yaw only) over `p`'s spot on plan, or -Infinity off its footprint. */
export function floorTop(b: Box, p: Vec3): number {
	return inside(b, { ...p, y: b.center.y }, 0) ? b.center.y + b.half.y : -Infinity;
}

/** The kit in hand (#918), as from a depot's rack. */
export const holding = (run: Run): Run => ({
	...run,
	repair: { ...run.repair!, toolkit: true, heldMs: 0 }
});

/** Seated in the start's car, driven a good way off its spot and parked, the pilot out beside it holding the kit. */
export function parkedAway(): { run: Run; id: number } {
	const start = startRun(rules, {
		from: 'chase',
		speed: 150,
		stages: [{ kind: 'drive', dying: false }]
	});
	const id = start.drive!.id;
	const run = holding(driveOff(start, 9));
	const parked = drive.cars[id]!;
	const now = carNow(parked, run.cars);
	expect(Math.hypot(now.x - parked.x, now.z - parked.z)).toBeGreaterThan(5);
	return { run, id };
}
