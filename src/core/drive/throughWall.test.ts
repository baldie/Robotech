// Nobody gets into a vehicle through a wall (#3563): the offer and the press
// both see what stands between the pilot and it, whatever kind it is. An open
// doorway or a broken window between them is a way through.
import { describe, expect, it } from 'vitest';
import type { Pane } from '../city/glass';
import { createInteriors, streetDoorsOf } from '../city/interior';
import { citySim } from '../city/simCity';
import { cityRulesData } from '../net';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { pushClear } from '../onfoot/pilot';
import { placePilot } from '../onfoot/placePilot';
import { code, hands, use } from '../players/hands.checks';
import { besideBike, driveOffer, offersBike, stepRun, type Run } from '../run';
import type { CarClass, ParkedCar } from './drive';

function town(search: string) {
	const data = cityRulesData(search, { seed: 5, lowPower: false, arrival: false });
	const sim = citySim(search, 5, { lowPower: false, graze: data.graze });
	const rules = buildCityRules(data, code, { sim });
	const start = startRun(rules, { from: 'deck', speed: 0, stages: [] });
	return { sim, rules, start };
}
const earth = town('?biome=earth&cityseed=5');
const city = town('?cityseed=5&death=off');
type Town = typeof earth;

/** One vehicle of each kind the town has. */
const kinds = ({ rules }: Town): [CarClass, ParkedCar][] => [
	...new Map(rules.drive!.cars.map((c) => [c.cls, c]))
];

/** A spot on an outer wall, on the floor's level, and which way is out of doors. */
interface Spot {
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly out: readonly [number, number];
}
/** House 0's west wall, solid near its corner: no door, window or gap in reach. Its outer face. */
const WALL: Spot = {
	x: earth.sim.layout.buildings[0]!.lot.x0,
	y: 0,
	z: earth.sim.layout.buildings[0]!.lot.z0 + 0.8,
	out: [-1, 0]
};
/** An outer wall's thickness, m. */
const THICK = 0.35;

/**
 * `car` left standing along the wall at `spot`, a hand off it, and the pilot
 * across the wall from it, in reach: indoors with the car out in the street
 * (`side` 1), or the other way about (-1).
 */
function across({ rules, start }: Town, car: ParkedCar, spot: Spot, side: 1 | -1 = 1): Run {
	const [ox, oz] = spot.out;
	const at = (off: number) => ({ x: spot.x + ox * off, y: spot.y, z: spot.z + oz * off });
	const outside = side === 1;
	const parked = at(outside ? car.hw + 0.1 : -THICK - car.hw - 0.1);
	const cars = [
		...(start.cars ?? []).filter((c) => c.id !== car.id),
		{ id: car.id, ...parked, heading: Math.atan2(-oz, ox), health: 3, dead: false }
	];
	const pilot = at(outside ? -THICK - 0.4 : 0.4);
	return { ...placePilot({ ...start, cars, scouts: [] }, rules, pilot, 0), cars };
}

/** What the prompt says, and which vehicle a press of the Use puts the pilot in: the two always agree. */
function tried({ rules }: Town, placed: Run) {
	// A tick to settle: the town's rules are shared, and take up this run's cars as it steps.
	const { run } = stepRun(placed, hands(), rules);
	const offer = driveOffer(run, rules);
	const into = stepRun(run, use, rules).run.drive?.id ?? null;
	expect(into !== null, `offered ${offer}, boarded ${into}`).toBe(offer !== null);
	return into;
}

const doorOf = ({ sim }: Town, building: number): Spot => {
	const { a, b, out, y0 } = streetDoorsOf(sim.layout, building).find((d) => d.street)!;
	return { x: (a[0] + b[0]) / 2, y: y0, z: (a[1] + b[1]) / 2, out };
};
/** An outer wall of a Macross City building with nothing cut through it for 3 m either way. */
function cityWall({ sim, rules }: Town): Spot {
	const insides = createInteriors(sim.layout, sim.layout.buildings.length);
	for (let id = 0; id < sim.layout.buildings.length; id++) {
		if (sim.layout.buildings[id]!.parts.length !== 1) continue;
		const floor = insides.interiorFor(id).floors.find((f) => f.level === 0);
		for (const { a, b, out, holes } of floor?.perimeter ?? []) {
			const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
			if (long < 8 || holes.length) continue;
			const spot = { x: (a[0] + b[0]) / 2, y: floor!.y, z: (a[1] + b[1]) / 2, out };
			// Room for the pilot inside and nothing but the wall in between.
			const [x, z, y] = [spot.x - out[0], spot.z - out[1], spot.y];
			const room = rules.foot!.world.near(x, z, 0.3, y + 0.5, y + 1.5);
			const p = { x, z };
			pushClear(room, p, y + 0.5, y + 1.5, 0.3);
			if (p.x === x && p.z === z) return spot;
		}
	}
	throw new Error('no solid wall in the city');
}
const CITY_WALL = cityWall(city);
const windowOf = ({ sim, rules }: Town): Pane => {
	const { lot } = sim.layout.buildings[0]!;
	return rules
		.windows!.near((lot.x0 + lot.x1) / 2, (lot.z0 + lot.z1) / 2, 16)
		.find((p) => p.y < 2 && !p.open)!;
};

describe('getting in with a wall between (#3563)', () => {
	it('has every kind of vehicle to try', () => {
		const all = [...kinds(earth), ...kinds(city)].map(([cls]) => cls);
		expect(new Set(all)).toEqual(new Set(Object.keys(earth.rules.drive!.tuning.classes)));
	});

	describe.each(kinds(earth))('a %s', (cls, car) => {
		it('is not offered or boarded through a solid wall, from either side', () => {
			for (const side of [1, -1] as const) {
				const run = across(earth, car, WALL, side);
				expect(tried(earth, run), `side ${side}`).toBeNull();
				expect(besideBike(run, earth.rules)).toBe(false);
				expect(offersBike(run, earth.rules)).toBe(false);
			}
		});

		it('is boarded through an open doorway', () => {
			const run = across(earth, car, doorOf(earth, 0));
			expect(tried(earth, run)).toBe(car.id);
			expect(offersBike(run, earth.rules)).toBe(cls === 'cyclone');
		});

		it('is boarded through a window only once it is broken', () => {
			const pane = windowOf(earth);
			const run = across(earth, car, { ...pane, y: 0 });
			expect(tried(earth, run)).toBeNull();
			expect(tried(earth, { ...run, broken: [pane.id] })).toBe(car.id);
		});
	});

	it.each(kinds(city))('a %s of Macross City is not boarded through one either', (_, car) => {
		for (const side of [1, -1] as const)
			expect(tried(city, across(city, car, CITY_WALL, side)), `side ${side}`).toBeNull();
		// Out in the street beside it, with no wall between, it is.
		const at = { x: car.x + Math.cos(car.heading) * (car.hw + 0.6), y: car.y };
		const beside = { ...at, z: car.z - Math.sin(car.heading) * (car.hw + 0.6) };
		expect(tried(city, placePilot(city.start, city.rules, beside, 0))).toBe(car.id);
	});
});
