import { describe, expect, it } from 'vitest';
import { streetDoorsOf } from '../city/interior';
import { streetCharacter as roadCharacter } from '../city/roadMarks';
import { cityLayout, citySim } from '../city/simCity';
import { structureBoxes } from '../city/solids';
import { streetProps } from '../city/street';
import { streetCharacter } from '../city/streets';
import { cityRulesData } from '../net';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { headingOf } from '../onfoot/shape';
import { code, hands, use } from '../players/hands.checks';
import {
	bodiesOf,
	driveOffer,
	engineLit,
	quarryOf,
	stepRun,
	useOffer,
	type Run,
	type RunInput,
	type RunStep
} from '../run';
import { LAYER } from '../world/layers';
import { localeOf } from '../world/locale';
import { view } from '../world/world';
import { checkTown } from './town.checks';
import { garageBoxes, garagePlan, within } from './garage';
import { isHomeId } from './homePrefabs';
import { isRuinId } from './ruinPlans';
import { officeStairBoxes } from './officeStair';
import { EARTH_TOWN, TOWN, townLayout, townSpawn } from './town';
import { truckBoxes } from './trucks';
import { mesaBoxes } from './mesaWorld';

const SEARCH = '?biome=earth&cityseed=5';
const data = cityRulesData(SEARCH, { seed: 5, lowPower: false, arrival: false });
const sim = citySim(SEARCH, 5, { lowPower: false, graze: data.graze });
const rules = buildCityRules(data, code, { sim });
const begin = (r = rules): Run => startRun(r, { from: 'deck', speed: 0, stages: [] });
const SPRINT = hands({
	foot: () => ({ ...onFoot.STAND_STILL, forward: 1, sprint: true, gas: true })
});

function play(run: Run, ticks: number, input: RunInput, r = rules): RunStep[] {
	const steps: RunStep[] = [];
	for (let t = 0; t < ticks; t++) {
		const step = stepRun(run, input, r);
		steps.push(step);
		run = step.run;
	}
	return steps;
}
const after = (run: Run, ticks: number, input: RunInput, r = rules) =>
	play(run, ticks, input, r).at(-1)!.run;

describe('the Earth town (#2889)', () => {
	it.each([1, 5, 42])('is small, low, spread out, and every house opens (seed %i)', checkTown);

	it('is the same town for a seed, and another for the next', () => {
		expect(townLayout(5)).toEqual(townLayout(5));
		expect(townLayout(6).buildings).not.toEqual(townLayout(5).buildings);
		// The page's has its gas stations whole (#4345).
		const whole = townLayout(5, false, true, true, true);
		expect(cityLayout(SEARCH, 5).buildings).toEqual(whole.buildings);
		expect(cityLayout(`${SEARCH}&gaspumps=off`, 5).buildings).toEqual(townLayout(5).buildings);
	});

	it('has plain streets only: no downtown at its middle, no shopping street', () => {
		const { layout } = sim;
		expect(layout.streets.map((s) => streetCharacter(layout, s))).toEqual(
			layout.streets.map(() => 'plain')
		);
		expect(layout.streets.map((s) => roadCharacter(layout, s))).toEqual(
			layout.streets.map(() => 'plain')
		);
	});

	it("has nothing of the ship's in it", () => {
		const { layout, world } = sim;
		expect(localeOf(layout).shell).toBe(false);
		expect(localeOf(layout)).toBe(EARTH_TOWN);
		// No tram, terrace, tunnel, hull, hangar, slanted avenue or superblock.
		for (const k of ['levels', 'tunnel', 'hull', 'spacyHangars', 'ways', 'superblocks'] as const)
			expect(layout[k], k).toBeUndefined();
		expect(layout.highway).toBeNull();
		expect([layout.gantries, layout.bridges, layout.signs]).toEqual([[], [], []]);
		for (const b of layout.buildings)
			expect(b.depot ?? b.whiteDragon, 'depot or landmark').toBeUndefined();
		// Nothing pre-built but the middle's homes (#2912) and standing ruins further out (#3405).
		for (const b of layout.buildings)
			if (b.prefab) expect(isHomeId(b.prefab.id) || isRuinId(b.prefab.id), b.prefab.id).toBe(true);
		// No wall, ceiling or dressing of a hold: one floor, and what rises from it (land.test.ts).
		expect(world.biome).toBe('earth');
		expect(view(world, LAYER.HOLD_DRESS | LAYER.DECK)).toEqual([]);
		// Nor anything built but its garages (#2902): four walls, a roof and a door each, on their own
		// plans; its trucks (#2903); the mesa on the way in, and the rocks that shut it (#2905);
		// and large cover rocks across the ruins and desert (#3407).
		const mesa = mesaBoxes(false).map((e) => e.box);
		const rocks = structureBoxes(streetProps(sim));
		const built = view(world, LAYER.STRUCTURE);
		const beforeRocks = rocks.length ? built.slice(0, -rocks.length) : built;
		expect(built.slice(beforeRocks.length)).toEqual(rocks);
		expect(beforeRocks.slice(-mesa.length)).toEqual(mesa);
		// ...and between them its trucks, their poles (#2903), and the corporate office's exterior stair (#3444).
		const trucks = (layout.trucks ?? []).flatMap((t) => [
			...truckBoxes(t).body,
			truckBoxes(t).pole
		]);
		const stair = layout.officeStair
			? (() => {
					const s = officeStairBoxes(layout.officeStair);
					return [...s.walk, ...s.rails, ...s.posts];
				})()
			: [];
		const perGarage = layout.garages!.reduce((n, g) => n + garageBoxes(g).shell.length + 1, 0);
		const garages = beforeRocks.slice(0, perGarage);
		expect(beforeRocks.slice(garages.length, -mesa.length)).toEqual([...trucks, ...stair]);
		for (const { center: c } of garages)
			expect(layout.garages!.some((g) => within(garagePlan(g), c.x, c.z, 0))).toBe(true);
		expect(view(world, LAYER.HOLD).filter((b) => !b.cuts)).toHaveLength(1);
		// Nobody fled it, guards it or breaks into it.
		expect(sim.evacuation).toEqual({ smokes: [], cars: [], things: [], debris: [] });
		expect([sim.checkpoints, sim.stores]).toEqual([[], []]);
		expect([sim.breach, sim.route, sim.hall]).toEqual([null, null, null]);
	});

	it('plays with no foes, waves, dolls, shops or depots', () => {
		const on = (
			[
				'arrival',
				'lead',
				'roam',
				'raid',
				'waves',
				'economy',
				'consoles',
				'dolls',
				'pickups',
				'reach',
				'cassette',
				'beacon',
				'spacy',
				'supplies',
				'spare'
			] as const
		).filter((k) => rules[k]);
		expect(on).toEqual([]);
	});

	it('has capture poses at its edge and out on the open ground, clear of every house', () => {
		const { buildings } = townLayout(5);
		const start = townSpawn('').position;
		const edge = townSpawn('?at=edge');
		const outside = townSpawn('?at=outside');
		// The edge (Mach's): past the last house, looking on out over the longest open ground.
		expect(edge.position.x).toBeGreaterThan(Math.max(...buildings.map((b) => b.lot.x1)));
		expect(headingOf({ ...edge, speed: 0 })).toBeCloseTo(Math.PI / 2);
		// Outside: past the first house, and the town ahead.
		expect(outside.position.x).toBeLessThan(Math.min(...buildings.map((b) => b.lot.x0)) - 100);
		const toTown = Math.atan2(-outside.position.x, -outside.position.z);
		expect(Math.abs(headingOf({ ...outside, speed: 0 }) - toTown)).toBeLessThan(0.3);
		for (const p of [start, edge.position, outside.position])
			for (const { lot } of buildings)
				expect(p.x > lot.x0 && p.x < lot.x1 && p.z > lot.z0 && p.z < lot.z1).toBe(false);
	});
});

describe('a run with no Veritech (#2889)', () => {
	it('starts on foot at the end of the main street, looking down it', () => {
		const run = begin();
		expect(run.noMachine).toBe(true);
		expect(run.foot?.position).toEqual({ x: -TOWN.mainReach + 4, y: 0, z: 0 });
		const walked = after(run, 60, SPRINT).foot!.position;
		expect(walked.x).toBeGreaterThan(-TOWN.mainReach + 9);
		expect(Math.abs(walked.z)).toBeLessThan(0.5);
	});

	it('has none to find, hear, hit or climb into where its place is held', () => {
		const run = begin();
		// The pilot stands on that very spot: the press gets into nothing.
		expect(bodiesOf(run, run, rules).refs).toEqual([{ who: 'pilot' }]);
		expect(quarryOf(run).parked).toBeUndefined();
		expect(engineLit(run, null)).toBe(false);
		expect(useOffer(run, rules)).toBeNull();
		for (const step of play(run, 30, use)) {
			expect(step.run.foot).not.toBeNull();
			expect(step.foot?.boarded ?? false).toBe(false);
		}
		expect([run.hangar, run.missiles, run.meters, run.gear]).toEqual([null, null, null, null]);
	});

	it('stays without one when the pilot is placed somewhere else', () => {
		const run = begin();
		const placed = placePilot(run, rules, { x: 40, y: 0, z: 1 }, 0);
		expect(placed.foot?.position).toEqual({ x: 40, y: 0, z: 1 });
		expect(placed.noMachine).toBe(true);
		expect(bodiesOf(placed, placed, rules).refs).toEqual([{ who: 'pilot' }]);
	});

	it('walks in at the street door of a house of each height', () => {
		const houses = sim.layout.buildings.filter((b) => !b.prefab || !isRuinId(b.prefab.id));
		expect(houses).toHaveLength(TOWN.houses);
		for (const top of [4, 8, 12]) {
			const id = sim.layout.buildings.findIndex((b) => !b.prefab && b.parts[0]!.y1 === top);
			expect(id, `a ${top} m house`).toBeGreaterThanOrEqual(0);
			const { a, b, out, y0 } = streetDoorsOf(sim.layout, id).find((d) => !d.back)!;
			const step = {
				x: (a[0] + b[0]) / 2 + out[0] * 3,
				y: y0,
				z: (a[1] + b[1]) / 2 + out[1] * 3
			};
			const outside = placePilot(begin(), rules, step, Math.atan2(-out[0], -out[1]));
			const { x, z } = after(outside, 50, SPRINT).foot!.position;
			const { lot } = sim.layout.buildings[id]!;
			expect(x > lot.x0 && x < lot.x1 && z > lot.z0 && z < lot.z1, `in the ${top} m house`).toBe(
				true
			);
		}
	});

	// None of the town's own starts (#2893, leftStreets.test): this one is made to, for the glass.
	it('breaks a shopfront with a car that is moving', () => {
		const start = begin();
		expect(start.noMachine).toBe(true);
		const { cars, code: drive, tuning } = rules.drive!;
		const car = cars[0]!;
		const beside = placePilot(
			start,
			rules,
			{ x: car.x + Math.cos(car.heading) * 1.8, y: 0, z: car.z - Math.sin(car.heading) * 1.8 },
			car.heading - Math.PI / 2
		);
		expect(driveOffer(beside, rules)).toBe('dead');
		// A run-up at a shop's front, a little off its door.
		const shop = sim.layout.buildings.findIndex((b) => b.parts[0]!.shops);
		const { a, b, out } = streetDoorsOf(sim.layout, shop).find((d) => !d.back)!;
		const [ox, oz] = out;
		const seated: Run = {
			...beside,
			drive: {
				...drive.boardCar({ car, runs: true }, undefined, tuning),
				x: (a[0] + b[0]) / 2 + ox * 14 + oz * 3,
				z: (a[1] + b[1]) / 2 + oz * 14 - ox * 3,
				heading: Math.atan2(-ox, -oz)
			}
		};
		const steps = play(seated, 240, SPRINT);
		expect(steps.some((s) => s.drive?.step?.ram)).toBe(true);
		expect(steps.at(-1)!.run.broken?.length ?? 0).toBeGreaterThan(0);
	});

	it('drives a car straight over the spot where its place is held, meeting nothing', () => {
		const run = begin();
		const { cars, code: drive, tuning } = rules.drive!;
		const seat = drive.boardCar({ car: cars[0]!, runs: true }, undefined, tuning);
		// Down the main street from the east, back over the start.
		const west = { ...seat, x: -TOWN.mainReach + 34, y: 0, z: 0, heading: -Math.PI / 2 };
		const steps = play({ ...run, drive: west }, 240, SPRINT);
		expect(steps.flatMap((s) => s.drive?.step?.struck ?? [])).toEqual([]);
		expect(steps.at(-1)!.run.drive!.x).toBeLessThan(-TOWN.mainReach - 10);
	});

	it('never leaves the ground at its edge, on foot or driving (its real edge is #2899)', () => {
		// The fence behind the storm (#2899, storm.test.ts): met only with no storm.
		const calm = buildCityRules(
			cityRulesData(`${SEARCH}&sandstorm=off`, { seed: 5, lowPower: false, arrival: false }),
			code,
			{ sim }
		);
		const { x1 } = EARTH_TOWN.ground;
		const near = placePilot(begin(calm), calm, { x: x1 - 6, y: 0, z: 40 }, Math.PI / 2);
		const walked = after(near, 300, SPRINT, calm).foot!.position;
		expect(walked.x).toBeGreaterThan(x1 - 2);
		expect(walked.x).toBeLessThanOrEqual(x1 + 1);
		expect(walked.y).toBeCloseTo(0);
		const { cars, code: drive, tuning } = calm.drive!;
		const seat = drive.boardCar({ car: cars[0]!, runs: true }, undefined, tuning);
		const driven = { ...seat, x: x1 - 60, y: 0, z: 40, heading: Math.PI / 2 };
		const end = after({ ...near, drive: driven }, 600, SPRINT, calm).drive!;
		expect(end.x).toBeGreaterThan(x1 - 20);
		expect(end.x).toBeLessThanOrEqual(x1);
		expect(end.y).toBeCloseTo(0, 1);
	});
});
