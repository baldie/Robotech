// An item lying where the Veritech comes to stand (#1700), on a real city's
// run stepped by `stepRun`: the pilot drops the kit beside the parked
// Guardian's shin, climbs in and stands it up into Battloid on the spot. The
// Battloid's leg stands wider than the Guardian's shin, over where the kit
// lay; the kit must not be left inside it.
import { describe, expect, it } from 'vitest';
import type { Box } from '../collision/proxy';
import { heightAbove } from '../gear/gear';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import type { Vec3 } from '../math';
import * as onFoot from '../onfoot';
import type { FootIntent } from '../onfoot/pilot';
import { placePilot } from '../onfoot/placePilot';
import { machineSolids } from '../onfoot/shape';
import { cityRulesData, type GuardianCode } from '../net';
import { buildCityRules } from '../net/cityRules';
import { createRun, stepRun, type Run, type RunInput } from '../run';

const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
const rules = buildCityRules(
	cityRulesData('?cityseed=5&death=off', { seed: 5, lowPower: false, arrival: true }),
	code
);

/** One step: the Use, the drop, the Battloid button and the on-foot stick as given. */
function step(
	run: Run,
	{ use = false, drop = false, battloid = false, foot = onFoot.STAND_STILL as FootIntent } = {}
) {
	const input: RunInput = {
		launch: () => false,
		intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false }),
		exit: () => use,
		drop: () => drop,
		battloid: () => battloid,
		foot: () => foot
	};
	return stepRun(run, input, rules);
}

/** The pilot turned to face `to` and walking at it for `steps` steps, standing once there. */
function walkAt(run: Run, to: { x: number; z: number }, steps: number): Run {
	for (let i = 0; i < steps; i++) {
		const p = run.foot!;
		if (Math.hypot(to.x - p.position.x, to.z - p.position.z) < 0.3) {
			run = step(run).run;
			continue;
		}
		const want = Math.atan2(to.x - p.position.x, to.z - p.position.z);
		let turn = want - p.yaw;
		turn = Math.atan2(Math.sin(turn), Math.cos(turn));
		run = step(run, { foot: { ...onFoot.STAND_STILL, forward: 1, turn } }).run;
	}
	return run;
}

/** `p` inside box `b` (its yaw only): `skin` in from its sides, its sole counting as in. */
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
		p.y > b.center.y - b.half.y - skin &&
		p.y < b.center.y + b.half.y - skin
	);
}

describe('an item lying where the Veritech comes to stand (#1700)', () => {
	it('is never left inside a Battloid leg stood up over it', () => {
		// The machine parked as Guardian on the street (heading +x), the pilot out by its right shin.
		let run = createRun(rules, 'chase', 150);
		run = placePilot(run, rules, run.craft.position, 0);
		const { x: cx, y: cy, z: cz } = run.craft.position;
		const street = cy - heightAbove(rules.guardian!.ground, run.craft.position);
		run = placePilot(run, rules, { x: cx, y: street, z: cz - 4.1 }, 0);
		run = { ...run, repair: { ...run.repair!, toolkit: true, heldMs: 0 } };
		run = step(run).run;
		// The kit put down at the pilot's feet, facing the shin: clear of the Guardian.
		const s = step(run, { drop: true });
		expect(s.hand).toEqual({ dropped: 'kit' });
		run = s.run;
		const at = run.hand!.dropped[0]!.at;
		expect(at.y).toBeCloseTo(street, 2);
		for (const b of machineSolids(run.craft, run.mode!, rules.guardian!.tuning))
			expect(inside(b, at)).toBe(false);
		// Round the shin and in under the body, out of the kit's reach, and in.
		run = walkAt(run, { x: cx + 2.5, z: cz - 4.1 }, 60);
		run = walkAt(run, { x: cx + 2.5, z: cz }, 90);
		const board = step(run, { use: true });
		expect(board.foot?.boarded).toBe(true);
		run = board.run;
		// Stood up into Battloid where it is, and out again.
		run = step(run, { battloid: true }).run;
		for (let i = 0; i < 200; i++) run = step(run).run;
		expect(run.mode).toMatchObject({ form: 'battloid', progress: 1, stand: 1 });
		for (let i = 0; i < 5 && !run.foot; i++) run = step(run, { use: true }).run;
		expect(run.foot).toBeTruthy();
		const legs = machineSolids(run.craft, run.mode!, rules.guardian!.tuning);
		// Its leg now stands where the kit lay.
		expect(legs.some((b) => inside(b, at))).toBe(true);
		// The kit was pushed out of it onto the street beside it, not left in it.
		const lying = run.hand!.dropped.find((d) => d.item.kind === 'kit')!.at;
		for (const b of legs) expect(inside(b, lying)).toBe(false);
		expect(lying.y).toBeCloseTo(street, 2);
		expect(Math.hypot(lying.x - at.x, lying.z - at.z)).toBeLessThan(3);
	});

	it("leaves an item under the Guardian's belly be as it stands up round it (#1712 review)", () => {
		let run = createRun(rules, 'chase', 150);
		run = placePilot(run, rules, run.craft.position, 0);
		const { x: cx, y: cy, z: cz } = run.craft.position;
		const street = cy - heightAbove(rules.guardian!.ground, run.craft.position);
		// Under its body between the shins (heading +x), facing its nose, the kit put down there.
		run = placePilot(run, rules, { x: cx + 0.5, y: street, z: cz }, Math.PI / 2);
		run = { ...run, repair: { ...run.repair!, toolkit: true, heldMs: 0 } };
		run = step(run).run;
		const s = step(run, { drop: true });
		expect(s.hand).toEqual({ dropped: 'kit' });
		run = s.run;
		const at = run.hand!.dropped[0]!.at;
		expect(at.y).toBeCloseTo(street, 2);
		// Back under its tail, out of the kit's reach, and in.
		run = walkAt(run, { x: cx - 3, z: cz }, 120);
		const board = step(run, { use: true });
		expect(board.foot?.boarded).toBe(true);
		run = board.run;
		// Stood up into Battloid and out again: the kit never moved, through the transform's coarse box too.
		const kit = (r: Run) => r.hand!.dropped.find((d) => d.item.kind === 'kit')!.at;
		run = step(run, { battloid: true }).run;
		for (let i = 0; i < 200; i++) {
			run = step(run).run;
			expect(kit(run)).toEqual(at);
		}
		expect(run.mode).toMatchObject({ form: 'battloid', progress: 1, stand: 1 });
		for (let i = 0; i < 5 && !run.foot; i++) run = step(run, { use: true }).run;
		expect(run.foot).toBeTruthy();
		for (let i = 0; i < 10; i++) run = step(run).run;
		expect(kit(run)).toEqual(at);
		for (const b of machineSolids(run.craft, run.mode!, rules.guardian!.tuning))
			expect(inside(b, at)).toBe(false);
	});
});
