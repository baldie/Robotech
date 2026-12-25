// The Cyclone into a car left in the Earth town (#3071), through `stepRun`:
// however fast, and wherever across the car it hits, it bumps and is slowed.
import { describe, expect, it } from 'vitest';
import { citySim } from '../city/simCity';
import { CYCLONE_FLAT_OUT, DRIVE, forwardSpeed, type MovedCar } from '../drive';
import { cityRulesData } from '../net';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { code, hands, use } from '../players/stepWorld.checks';
import { stepRun, type Run } from '../run';

const search = '?biome=earth&cityseed=5';
const data = cityRulesData(search, { seed: 5, lowPower: false, arrival: false });
const rules = buildCityRules(data, code, {
	sim: citySim(search, 5, { lowPower: false, graze: data.graze })
});
const bike = rules.drive!.cars.find((c) => c.cls === 'cyclone')!;
/** One dead car of the town's for each class it has. */
const left = [
	...new Map(rules.drive!.cars.filter((c) => c.seized).map((c) => [c.cls, c])).values()
];
const FLOORED = hands({ foot: () => ({ ...onFoot.STAND_STILL, forward: 1, sprint: true }) });

const mounted = ((): Run => {
	const run = startRun(rules, { from: 'deck', speed: 0, stages: [] });
	const beside = placePilot(run, rules, { x: bike.x, y: bike.y, z: bike.z - 0.9 }, 0);
	return stepRun(beside, use, rules).run;
})();

/** Out on the bare sand. */
const SAND = { x: -250, y: 0, z: 150 };

/**
 * Ridden floored along +z at `speed`, `off` m to the side of a car standing on
 * the sand turned `yaw`, from `gap` m short of it: the hardest bump, and the
 * slowest it went from there.
 */
function ram(car: (typeof left)[number], yaw: number, speed: number, off: number, gap: number) {
	const stood: MovedCar = {
		id: car.id,
		...SAND,
		heading: yaw,
		health: DRIVE.classes[car.cls].health,
		dead: false
	};
	const long = Math.abs(Math.cos(yaw)) * car.hd + Math.abs(Math.sin(yaw)) * car.hw;
	let run: Run = {
		...mounted,
		cars: [...(mounted.cars ?? []).filter((c) => c.id !== car.id), stood],
		drive: {
			...mounted.drive!,
			x: SAND.x + off,
			y: 0,
			z: SAND.z - long - bike.hd - gap,
			heading: 0,
			vx: 0,
			vz: speed
		}
	};
	let bump = 0;
	let slowest = speed;
	for (let t = 0; t < 30; t++) {
		const step = stepRun(run, FLOORED, rules);
		run = step.run;
		bump = Math.max(bump, step.drive?.step?.bump ?? 0);
		slowest = Math.min(slowest, forwardSpeed(run.drive!));
	}
	return { bump, slowest };
}

describe('the Cyclone into a parked car (#3071)', () => {
	it('has a car to ram', () => {
		expect(mounted.drive?.cls).toBe('cyclone');
		expect(left.length).toBeGreaterThan(0);
	});

	for (const speed of [20, 34, CYCLONE_FLAT_OUT])
		it(`bumps and is slowed by every hit across its width at ${speed.toFixed(0)} m/s`, () => {
			const missed: string[] = [];
			for (const car of left)
				// Its tail, its nose and its side.
				for (const yaw of [0, Math.PI, Math.PI / 2]) {
					const wide =
						Math.abs(Math.cos(yaw)) * car.hw + Math.abs(Math.sin(yaw)) * car.hd + bike.hw;
					const looks = Math.ceil((2 * wide) / 0.1);
					for (let i = 0; i <= looks; i++) {
						const off = (wide - 0.02) * ((2 * i) / looks - 1);
						// Met at every part of a step's stride.
						for (const gap of [3, 3.2, 3.4, 3.6, 3.8]) {
							const { bump, slowest } = ram(car, yaw, speed, off, gap);
							if (bump < speed / 2 || slowest > speed / 2)
								missed.push(
									`${car.cls} yaw ${yaw.toFixed(1)} off ${off.toFixed(2)} gap ${gap}: ` +
										`bump ${bump.toFixed(1)}, slowest ${slowest.toFixed(1)}`
								);
						}
					}
				}
			expect(missed).toEqual([]);
		}, 60_000);
});
