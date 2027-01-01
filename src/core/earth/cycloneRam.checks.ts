// What cycloneRam.test.ts (a sample of the hits) and cycloneRam.sweep.test.ts
// (every one) share: the Cyclone ridden into a car left in the Earth town (#3071).
import { citySim } from '../city/simCity';
import { CYCLONE_FLAT_OUT, DRIVE, forwardSpeed, type MovedCar } from '../drive';
import { cityRulesData } from '../net';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { code, hands, use } from '../players/hands.checks';
import { stepRun, type Run } from '../run';

/** Nobody is thrown off it (#4093): what is asked is what the bike does. */
const search = '?biome=earth&cityseed=5&thrown=off';
const data = cityRulesData(search, { seed: 5, lowPower: false, arrival: false });
const rules = buildCityRules(data, code, {
	sim: citySim(search, 5, { lowPower: false, graze: data.graze })
});
const bike = rules.drive!.cars.find((c) => c.cls === 'cyclone')!;
/** One dead car of the town's for each class it has. */
export const left = [
	...new Map(rules.drive!.cars.filter((c) => c.seized).map((c) => [c.cls, c])).values()
];
const FLOORED = hands({ foot: () => ({ ...onFoot.STAND_STILL, gas: true }) });

export const mounted = ((): Run => {
	const run = startRun(rules, { from: 'deck', speed: 0, stages: [] });
	const beside = placePilot(run, rules, { x: bike.x, y: bike.y, z: bike.z - 0.9 }, 0);
	return stepRun(beside, use, rules).run;
})();

/** Out on the bare sand, nothing within 40 m of it (moved out with the sand as the town grew, #3815). */
const SAND = { x: -360, y: 0, z: 260 };

interface Rammed {
	readonly bump: number;
	readonly slowest: number;
}
/** It bumped, and lost half its speed: once true, nothing after can undo it. */
const hit = ({ bump, slowest }: Rammed, speed: number) => bump >= speed / 2 && slowest <= speed / 2;

/**
 * Ridden floored along +z at `speed`, `off` m to the side of a car standing on
 * the sand turned `yaw`, from `gap` m short of it: the hardest bump, and the
 * slowest it went from there. It is stepped only until it `hit`, or half a second.
 */
function ram(
	car: (typeof left)[number],
	yaw: number,
	speed: number,
	off: number,
	gap: number
): Rammed {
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
	for (let t = 0; t < 30 && !hit({ bump, slowest }, speed); t++) {
		const step = stepRun(run, FLOORED, rules);
		run = step.run;
		bump = Math.max(bump, step.drive?.step?.bump ?? 0);
		slowest = Math.min(slowest, forwardSpeed(run.drive!));
	}
	return { bump, slowest };
}

export const SPEEDS = [20, 34, CYCLONE_FLAT_OUT];

/** The hits at `speed` that did not bump and slow it: into every car, across its tail, nose and side: every `nth` of them, and all at its two edges. `cars`: which of those `left`. */
export function missedAt(speed: number, nth: number, cars = left): string[] {
	const missed: string[] = [];
	let count = 0;
	for (const car of cars)
		// Its tail, its nose and its side.
		for (const yaw of [0, Math.PI, Math.PI / 2]) {
			const wide = Math.abs(Math.cos(yaw)) * car.hw + Math.abs(Math.sin(yaw)) * car.hd + bike.hw;
			const looks = Math.ceil((2 * wide) / 0.1);
			for (let i = 0; i <= looks; i++) {
				const off = (wide - 0.02) * ((2 * i) / looks - 1);
				// Met at every part of a step's stride.
				for (const gap of [3, 3.2, 3.4, 3.6, 3.8]) {
					if (count++ % nth && i && i !== looks) continue;
					const rammed = ram(car, yaw, speed, off, gap);
					if (!hit(rammed, speed))
						missed.push(
							`${car.cls} yaw ${yaw.toFixed(1)} off ${off.toFixed(2)} gap ${gap}: ` +
								`bump ${rammed.bump.toFixed(1)}, slowest ${rammed.slowest.toFixed(1)}`
						);
				}
			}
		}
	return missed;
}
