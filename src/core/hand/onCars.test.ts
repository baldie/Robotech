// An item put down by a car the player moved (#1681), on a real city's run
// stepped by `stepRun`: the drop is checked against the cars where they stand
// now, and an item lying on a car's roof never hangs in the air once the car
// drives off.
import { describe, expect, it } from 'vitest';
import type { Box } from '../collision/proxy';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import * as onFoot from '../onfoot';
import { driveOffer, stepRun, type Run, type RunInput } from '../run';
import { buildCityRules } from '../net/cityRules';
import { cityRulesData, type GuardianCode } from '../net';
import { startRun } from '../net/start';
import { carBox, carNow, slowEnoughToLeave } from '../drive/drive';
import type { FootIntent } from '../onfoot/pilot';
import type { Vec3 } from '../math';
import { machineSolids } from '../onfoot/shape';

const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
const rules = buildCityRules(
	cityRulesData('?cityseed=5&death=off', { seed: 5, lowPower: false, arrival: true }),
	code
);
const drive = rules.drive!;

/** One step: the Use if `use`, the drop if `drop`, the on-foot stick as given. */
function step(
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
function driveOff(run: Run, speed: number): Run {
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
function walkAt(run: Run, to: Vec3, steps: number, extra: Partial<FootIntent> = {}): Run {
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
function inside(b: Box, p: Vec3, skin = 0.02): boolean {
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

/** The kit in hand (#918), as from a depot's rack. */
const holding = (run: Run): Run => ({
	...run,
	repair: { ...run.repair!, toolkit: true, heldMs: 0 }
});

/** Seated in the start's car, driven a good way off its spot and parked, the pilot out beside it holding the kit. */
function parkedAway(): { run: Run; id: number } {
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

describe('an item dropped by a car the player moved (#1681)', () => {
	it('never lands inside the car when the pilot faces it and drops', () => {
		const { run: out, id } = parkedAway();
		const car = drive.cars[id]!;
		const body = carBox(car, carNow(car, out.cars) as never);
		// Walked into its side, pressed up against it.
		const run = walkAt(out, body.center, 60);
		const s = step(run, { drop: true });
		expect(s.hand).toEqual({ dropped: 'kit' });
		const lying = s.run.hand!.dropped[0]!;
		expect(inside(body, lying.at)).toBe(false);
	});

	it('never leaves an item hanging in the air once the car it lay on drives off', () => {
		const { run: out, id } = parkedAway();
		const car = drive.cars[id]!;
		const now = carNow(car, out.cars);
		// Stood on its roof (as a jump onto a hatch or a sedan lands, #1681): the kit put down there.
		let run: Run = {
			...out,
			foot: onFoot.createPilot({ x: now.x, y: now.y + car.h, z: now.z }, now.heading)
		};
		run = step(run).run;
		expect(run.foot!.grounded).toBe(true);
		expect(run.foot!.position.y).toBeCloseTo(now.y + car.h, 1);
		run = step(run, { drop: true }).run;
		const on = run.hand!.dropped[0]!.at;
		// Off the roof, round to the door, in, and away.
		const door = out.foot!.position;
		run = walkAt(run, door, 30, { jump: true });
		run = walkAt(run, door, 60);
		expect(driveOffer(run, rules)).toBe('in');
		run = step(run, { use: true }).run;
		expect(run.drive?.id).toBe(id);
		// Seated, the car not yet moving: the kit stays on its roof, not sunk into it.
		run = step(run).run;
		expect(run.hand!.dropped[0]!.at.y).toBeCloseTo(on.y, 3);
		// Still at the wheel, rolling away: the kit is down on the street already, not over it.
		const d = run.drive!;
		run = { ...run, drive: { ...d, vx: Math.sin(d.heading) * 9, vz: Math.cos(d.heading) * 9 } };
		for (let i = 0; i < 90; i++) run = step(run).run;
		expect(run.drive?.id).toBe(id);
		expect(Math.hypot(run.drive!.x - now.x, run.drive!.z - now.z)).toBeGreaterThan(5);
		expect(run.hand!.dropped[0]!.at.y).toBeLessThan(0.5);
		run = driveOff(run, 0);
		const gone = carNow(car, run.cars);
		expect(Math.hypot(gone.x - now.x, gone.z - now.z)).toBeGreaterThan(5);
		// The kit lies on whatever is under where it lay, never in the air.
		const lying = run.hand!.dropped.find((d) => d.item.kind === 'kit')!;
		expect(Math.hypot(lying.at.x - on.x, lying.at.z - on.z)).toBeLessThan(0.01);
		expect(lying.at.y).toBeLessThan(0.5);
	});

	it('never lands inside the parked Veritech when the pilot faces its leg and drops', () => {
		const { run: out } = parkedAway();
		const solids = machineSolids(out.craft, out.mode!, rules.guardian!.tuning);
		const sole = Math.min(...solids.map((b) => b.center.y - b.half.y));
		const { x: cx, z: cz } = out.craft.position;
		// The leg standing furthest out from the machine's middle, met from outside it.
		const legs = solids.filter((b) => b.center.y - b.half.y < sole + 0.05);
		const leg = legs.reduce((a, b) =>
			Math.hypot(b.center.x - cx, b.center.z - cz) > Math.hypot(a.center.x - cx, a.center.z - cz)
				? b
				: a
		);
		const ox = leg.center.x - cx,
			oz = leg.center.z - cz;
		const n = Math.hypot(ox, oz) || 1;
		const from = { x: leg.center.x + (ox / n) * 3, y: sole, z: leg.center.z + (oz / n) * 3 };
		let run: Run = { ...out, foot: onFoot.createPilot(from, 0) };
		run = step(run).run;
		run = walkAt(run, leg.center, 90);
		const s = step(run, { drop: true });
		expect(s.hand).toEqual({ dropped: 'kit' });
		const lying = s.run.hand!.dropped[0]!;
		for (const b of solids) expect(inside(b, lying.at)).toBe(false);
	});
});
