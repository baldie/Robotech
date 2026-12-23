// The slower cases of onCars.test.ts, moved out of the edit loop (#2713).
import { describe, expect, it } from 'vitest';
import * as onFoot from '../onfoot';
import { driveOffer, type Run } from '../run';
import { carBox, carNow, parkCar } from '../drive/drive';
import { rules, drive, step, driveOff, walkAt, floorTop, parkedAway } from './onCars.checks';

describe('an item dropped by a car the player moved (#1681)', () => {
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
		const kit = (r: Run) => r.hand!.dropped.find((d) => d.item.kind === 'kit')!.at;
		// Seated, the car not yet rolling: the roof still holds it up.
		run = step(run).run;
		expect(run.drive?.id).toBe(id);
		expect(kit(run).y).toBeCloseTo(on.y, 3);
		// Rolling away, the pilot still in it: the kit falls the tick the roof leaves (the review's case).
		const d = run.drive!;
		run = { ...run, drive: { ...d, vx: Math.sin(d.heading) * 9, vz: Math.cos(d.heading) * 9 } };
		let fell = -1;
		for (let i = 0; i < 120; i++) {
			run = step(run).run;
			const dr = run.drive!;
			expect(dr.id).toBe(id);
			const body = carBox(car, parkCar(dr));
			const under = Math.abs(floorTop(body, on) - on.y) < 0.05;
			if (!under && fell < 0) {
				fell = i;
				expect(kit(run).y).toBeLessThan(0.5);
			}
			if (under) expect(kit(run).y).toBeCloseTo(on.y, 3);
		}
		expect(fell).toBeGreaterThanOrEqual(0);
		expect(Math.hypot(run.drive!.x - now.x, run.drive!.z - now.z)).toBeGreaterThan(5);
		expect(kit(run).y).toBeLessThan(0.5);
		run = driveOff(run, 0);
		// The kit lies on whatever is under where it lay, never in the air.
		const lying = kit(run);
		expect(Math.hypot(lying.x - on.x, lying.z - on.z)).toBeLessThan(0.01);
		expect(lying.y).toBeLessThan(0.5);
	});

	it('never lifts an item onto the car the pilot is driving over it', () => {
		const { run: out, id } = parkedAway();
		const car = drive.cars[id]!;
		const now = carNow(car, out.cars);
		// The kit put down on the street a few metres past the car's nose.
		const ahead = car.hd + 4;
		const spot = {
			x: now.x + Math.sin(now.heading) * ahead,
			y: now.y,
			z: now.z + Math.cos(now.heading) * ahead
		};
		let run: Run = { ...out, foot: onFoot.createPilot(spot, now.heading) };
		run = step(run).run;
		run = step(run, { drop: true }).run;
		const on = run.hand!.dropped[0]!.at;
		expect(on.y).toBeLessThan(0.5);
		// Back to the door, in, and over it at 9 m/s.
		run = { ...run, foot: onFoot.createPilot(out.foot!.position, now.heading) };
		run = step(run).run;
		expect(driveOffer(run, rules)).toBe('in');
		run = step(run, { use: true }).run;
		expect(run.drive?.id).toBe(id);
		const d = run.drive!;
		run = { ...run, drive: { ...d, vx: Math.sin(d.heading) * 9, vz: Math.cos(d.heading) * 9 } };
		let over = false;
		for (let i = 0; i < 150; i++) {
			run = step(run).run;
			const body = carBox(car, parkCar(run.drive!));
			if (floorTop(body, on) > -Infinity) over = true;
			// Never up on the roof sliding under it: it stays on the street.
			expect(run.hand!.dropped[0]!.at.y).toBeLessThan(0.5);
		}
		expect(over).toBe(true);
	});
});
