// An item put down by a car the player moved (#1681), on a real city's run
// stepped by `stepRun`: the drop is checked against the cars where they stand
// now, and an item lying on a car's roof never hangs in the air once the car
// drives off.
import { describe, expect, it } from 'vitest';
import * as onFoot from '../onfoot';
import { type Run } from '../run';
import { carBox, carNow } from '../drive/drive';
import { machineSolids } from '../onfoot/shape';
import { rules, drive, step, walkAt, inside, parkedAway } from './onCars.checks';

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

	it('lifts an item onto a car shoved or parked over where it lay, never leaving it in the body', () => {
		const { run: out, id } = parkedAway();
		const car = drive.cars[id]!;
		// The kit put down on the street, then the car slid over it (as a shove or a parking leaves it).
		let run = step(out, { drop: true }).run;
		const at = run.hand!.dropped[0]!.at;
		expect(at.y).toBeLessThan(0.5);
		const left = out.cars!.find((c) => c.id === id)!;
		const over = { ...left, x: at.x, z: at.z };
		run = { ...run, cars: [...(run.cars ?? []).filter((c) => c.id !== id), over] };
		run = step(run).run;
		const body = carBox(car, over);
		const lying = run.hand!.dropped[0]!.at;
		expect(inside(body, lying)).toBe(false);
		expect(lying.y).toBeCloseTo(body.center.y + body.half.y, 1);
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
