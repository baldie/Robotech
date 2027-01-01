// The Cyclone's armour folded on a car's roof (#3564), as the game plays it: the bike stays
// up there on its wheels, never thrown off sideways, and rides down off it.
import { describe, expect, it } from 'vitest';
import { carNow, carsWorld, type Drive } from '../drive';
import { inArmour } from '../drive/armour';
import { overlap, rectOf } from '../drive/impact';
import { pushClear } from '../onfoot/pilot';
import { stepRun, type Run, type RunStep } from '../run';
import { STAND_STILL } from '../onfoot';
import { hands } from '../players/hands.checks';
import { armoured, CHANGE, go, play, rulesOf, STILL } from './armourJump.checks';
import { staysOn } from './thrown.checks';

const rules = staysOn(rulesOf(5));
const { cars, tuning } = rules.drive!;
/** One parked car of each kind the town has, but the Cyclones. */
const kinds = [...new Map(cars.map((c) => [c.cls, c])).values()].filter(
	(c) => !tuning.classes[c.cls].bike
);
type Car = (typeof cars)[number];

/** The Accelerate button held, the stick ahead. */
const RIDE = hands({ foot: () => ({ ...STAND_STILL, forward: 1, gas: true }) });

/** The furthest it is put in one step (m) beyond what its own speed takes it. */
function leap(from: Drive, steps: readonly RunStep[]): number {
	let was = from;
	let most = 0;
	for (const { run } of steps) {
		const d = run.drive!;
		const own = Math.max(Math.hypot(d.vx, d.vz), Math.hypot(was.vx, was.vz)) / 60;
		most = Math.max(most, Math.hypot(d.x - was.x, d.z - was.z) - own);
		was = d;
	}
	return most;
}

const fold = (run: Run) => {
	const first = stepRun(run, CHANGE, rules);
	return [first, ...play(rules, first.run, 120, STILL)];
};

/** Folded on the roof of `car`, it is there on its wheels; then ridden ahead, it comes down to the road. */
function checkFold(car: Car, up: Run, it: string): void {
	const top = car.y + car.h;
	expect(up.drive!.y, `${it}: up on it`).toBeCloseTo(top, 2);
	const folds = fold(up);
	expect(leap(up.drive!, folds), `${it}: not thrown`).toBeLessThan(0.05);
	const end = folds.at(-1)!.run;
	expect(inArmour(end.drive), it).toBe(false);
	expect(end.drive!.y, `${it}: still up on it`).toBeCloseTo(top, 2);
	const rides = play(rules, end, 120, RIDE);
	expect(leap(end.drive!, rides), `${it}: not thrown as it rides off`).toBeLessThan(0.05);
	const { run } = rides.at(-1)!;
	expect(run.death.mia, it).toBeNull();
	expect(run.drive!.y, `${it}: down off it`).toBeLessThan(top - 1);
}

describe("the Cyclone's armour folded on a car's roof (#3564)", () => {
	it('has a roof lower than two metres to try, and a higher one', () => {
		expect(kinds.some((c) => c.h < 2)).toBe(true);
		expect(kinds.some((c) => c.h > 2)).toBe(true);
	});

	it.each(kinds.map((c) => [c.cls, c] as const))('stays up on a parked %s', (cls, car) => {
		for (const turn of [0, Math.PI / 4, Math.PI / 2]) {
			const on = armoured(rules, car.x, car.z, car.heading + turn, car.y + car.h);
			const up = play(rules, on, 10, STILL).at(-1)!.run;
			checkFold(car, up, `${cls} ${car.id}, turned ${turn.toFixed(2)}`);
		}
	});

	it('rolls slowly off a sedan, let go after ten ticks, and is not put aside as it lands (#3582)', () => {
		const car = cars.find((c) => c.cls === 'sedan')!;
		expect(car).toBeDefined();
		expect(car.cls).toBe('sedan');
		const on = armoured(rules, car.x, car.z, car.heading + 1.2, car.y + car.h);
		const up = fold(play(rules, on, 10, STILL).at(-1)!.run).at(-1)!.run;
		const rides = play(rules, up, 10, RIDE);
		rides.push(...play(rules, rides.at(-1)!.run, 240, STILL));
		expect(rides.at(-1)!.run.drive!.y).toBeLessThan(car.y + 0.1);
		expect(leap(up.drive!, rides)).toBeLessThan(0.05);
	});

	// Let go after so many ticks of the throttle (#3582): off the edge at a walk, it lands half in the car.
	it.each(kinds.map((c) => [c.cls, c] as const))(
		'rolls off a %s at any throttle, never put aside in one step',
		(cls, car) => {
			let down = 0;
			for (const turn of [0, 0.6, 1.2, 1.8, 2.4, 3]) {
				const on = armoured(rules, car.x, car.z, car.heading + turn, car.y + car.h);
				const up = fold(play(rules, on, 10, STILL).at(-1)!.run).at(-1)!.run;
				for (const held of [5, 10, 15, 20, 30, 60]) {
					const it = `${cls} ${car.id}, turned ${turn.toFixed(2)}, ${held} ticks of throttle`;
					const rides = play(rules, up, held, RIDE);
					rides.push(...play(rules, rides.at(-1)!.run, 240, STILL));
					expect(leap(up.drive!, rides), it).toBeLessThan(0.05);
					const end = rides.at(-1)!.run.drive!;
					if (end.y > car.y + car.h - 1) continue;
					down++;
					// And it does not stay in the car.
					const { hw, hd } = cars[end.id]!;
					const bike = rectOf(end.x, end.z, end.heading, hw, hd);
					const now = carNow(car, rides.at(-1)!.run.cars);
					const into = overlap(bike, rectOf(now.x, now.z, now.heading, car.hw, car.hd));
					expect(into?.depth ?? 0, `${it}: clear of it`).toBeLessThan(0.05);
				}
			}
			expect(down).toBeGreaterThan(5);
		}
	);

	it('stays up on one that was moved', () => {
		for (const car of kinds) {
			// Out on the open ground past the town.
			const at = { ...car, x: 380, y: 0, z: 0, heading: 0.5 };
			const moved = { id: car.id, x: 380, y: 0, z: 0, heading: 0.5, health: 3, dead: false };
			const on = armoured(rules, at.x, at.z, 0.5 + Math.PI / 2, at.h);
			const up = play(rules, { ...on, cars: [...on.cars!, moved] }, 10, STILL).at(-1)!.run;
			checkFold(at, up, `a moved ${car.cls}`);
		}
	});

	it('stays up where it jumped there from the road', () => {
		const jumps = kinds.flatMap((car) =>
			[1, -1].flatMap((side) => {
				const off = car.hw + 1.2;
				const [x, z] = [
					car.x + Math.cos(car.heading) * off * side,
					car.z - Math.sin(car.heading) * off * side
				];
				const spot = { x, z };
				const world = carsWorld(rules.foot!.world, cars, []);
				pushClear(world.near(x, z, 3, car.y, car.y + 3), spot, car.y + 0.45, car.y + 2, 0.6);
				if (spot.x !== x || spot.z !== z) return [];
				const from = armoured(rules, x, z, car.heading - (Math.PI / 2) * side, car.y);
				// Ahead only till it is over the middle of the roof, then pulled up.
				const steps = [stepRun(from, go({ forward: 1, jump: true, up: true }), rules)];
				for (let t = 0; t < 240 && !steps.at(-1)!.run.foot!.grounded; t++) {
					const last = steps.at(-1)!.run;
					const d = last.drive!;
					const [ax, az] = [Math.sin(from.drive!.heading), Math.cos(from.drive!.heading)];
					const gone = (d.x - x) * ax + (d.z - z) * az;
					const speed = d.vx * ax + d.vz * az;
					const forward = gone < off * 0.6 ? 1 : speed > 0.3 ? -1 : 0;
					steps.push(stepRun(last, go({ forward, up: t < 35 }), rules));
				}
				const up = play(rules, steps.at(-1)!.run, 60, STILL).at(-1)!.run;
				return Math.abs(up.drive!.y - (car.y + car.h)) < 0.01 ? [{ car, up }] : [];
			})
		);
		expect(jumps.some(({ car }) => car.h < 2)).toBe(true);
		for (const { car, up } of jumps) checkFold(car, up, `jumped onto a ${car.cls}`);
	});
});
