import { describe, expect, it } from 'vitest';
import { streetDoorsOf } from '../city/interior';
import { cityLayout, citySim } from '../city/simCity';
import { cityRulesData } from '../net';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { placePilot } from '../onfoot/placePilot';
import { hands, code, use } from '../players/stepWorld.checks';
import * as onFoot from '../onfoot';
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
import { EARTH_TOWN, townLayout } from './town';

const SEARCH = '?biome=earth&cityseed=5';
const data = cityRulesData(SEARCH, { seed: 5, lowPower: false, arrival: false });
const sim = citySim(SEARCH, 5, { lowPower: false, graze: data.graze });
const rules = buildCityRules(data, code, { sim });
const begin = (): Run => startRun(rules, { from: 'deck', speed: 0, stages: [] });
const SPRINT = hands({ foot: () => ({ ...onFoot.STAND_STILL, forward: 1, sprint: true }) });

function on(run: Run, n: number, input: RunInput): RunStep[] {
	const out: RunStep[] = [];
	for (let t = 0; t < n; t++) {
		out.push(stepRun(run, input, rules));
		run = out.at(-1)!.run;
	}
	return out;
}

describe('the Earth town (#2889)', () => {
	it.each([1, 5, 42])('is small, low, spread out, and every house opens (seed %i)', checkTown);

	it('is the same town for a seed, and another for the next', () => {
		expect(townLayout(5)).toEqual(townLayout(5));
		expect(townLayout(6).buildings).not.toEqual(townLayout(5).buildings);
		expect(cityLayout(SEARCH, 5).buildings).toEqual(townLayout(5).buildings);
	});

	it("has nothing of the ship's in it", () => {
		const { layout, world } = sim;
		expect(localeOf(layout)).toBe(EARTH_TOWN);
		// No tram, terrace, tunnel, highway, hull, hangar, depot, bunker, pre-built or White Dragon.
		for (const k of ['levels', 'tunnel', 'hull', 'spacyHangars', 'ways', 'superblocks'] as const)
			expect(layout[k], k).toBeUndefined();
		expect([layout.highway, layout.gantries, layout.bridges, layout.signs]).toEqual([
			null,
			[],
			[],
			[]
		]);
		for (const b of layout.buildings) {
			expect(b.depot ?? b.prefab ?? b.whiteDragon).toBeUndefined();
		}
		// No wall, ceiling, pilaster or dressing: its houses, and one floor under them.
		expect(world.biome).toBe('earth');
		expect(view(world, LAYER.STRUCTURE | LAYER.HOLD_DRESS | LAYER.DECK)).toEqual([]);
		expect(view(world, LAYER.HOLD)).toHaveLength(1);
		// No evacuation, checkpoint, store, breach or raid.
		expect(sim.evacuation).toEqual({ smokes: [], cars: [], things: [], debris: [] });
		expect([sim.checkpoints, sim.stores]).toEqual([[], []]);
		expect([sim.breach, sim.route, sim.hall]).toEqual([null, null, null]);
	});

	it('plays with no foes, waves, dolls, shops or depots', () => {
		for (const k of [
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
			'repair',
			'beacon',
			'spacy',
			'supplies',
			'spare'
		] as const)
			expect(rules[k] ?? null, k).toBeNull();
	});
});

describe('a run with no Veritech (#2889)', () => {
	it('starts on foot at the end of the main street, looking down it', () => {
		const run = begin();
		expect(run.noMachine).toBe(true);
		expect(run.foot?.position).toEqual({ x: -186, y: 0, z: 0 });
		const after = on(run, 60, SPRINT).at(-1)!.run;
		expect(after.foot!.position.x).toBeGreaterThan(-181);
		expect(Math.abs(after.foot!.position.z)).toBeLessThan(0.5);
	});

	it('has none to find, hear, hit or climb into where its place is held', () => {
		const run = begin();
		// The pilot stands on that very spot, facing on: the press gets into nothing.
		expect(useOffer(run, rules)).toBeNull();
		for (const step of on(run, 30, use)) {
			expect(step.run.foot).not.toBeNull();
			expect(step.foot?.boarded ?? false).toBe(false);
		}
		expect(bodiesOf(run, run, rules).refs).toEqual([{ who: 'pilot' }]);
		expect(quarryOf(run).parked).toBeUndefined();
		expect(engineLit(run, null)).toBe(false);
		expect([run.hangar, run.missiles, run.meters, run.gear]).toEqual([null, null, null, null]);
	});

	it('walks in at the street door of a house of each height', () => {
		for (const top of [4, 8, 12]) {
			const id = sim.layout.buildings.findIndex((b) => b.parts[0]!.y1 === top);
			const { a, b, out, y0 } = streetDoorsOf(sim.layout, id).find((d) => !d.back)!;
			const at = {
				x: (a[0] + b[0]) / 2 + out[0] * 3,
				y: y0,
				z: (a[1] + b[1]) / 2 + out[1] * 3
			};
			const outside = placePilot(begin(), rules, at, Math.atan2(-out[0], -out[1]));
			const { x, z } = on(outside, 50, SPRINT).at(-1)!.run.foot!.position;
			const { lot } = sim.layout.buildings[id]!;
			expect(x > lot.x0 && x < lot.x1 && z > lot.z0 && z < lot.z1, `${top} m house`).toBe(true);
		}
	});

	it('gets into a car left in the street, and breaks a shopfront with it', () => {
		const { cars, code: drive, tuning } = rules.drive!;
		const car = cars[0]!;
		const beside = placePilot(
			begin(),
			rules,
			{
				x: car.x + Math.cos(car.heading) * 1.8,
				y: 0,
				z: car.z - Math.sin(car.heading) * 1.8
			},
			car.heading - Math.PI / 2
		);
		expect(driveOffer(beside, rules)).toBe('in');
		// A run-up at a shop's front, square on.
		const shop = sim.layout.buildings.findIndex((b) => b.parts[0]!.shops);
		const door = streetDoorsOf(sim.layout, shop).find((d) => !d.back)!;
		const [ox, oz] = door.out;
		const seat = drive.boardCar({ car, runs: true }, undefined, tuning);
		const run: Run = {
			...beside,
			drive: {
				...seat,
				x: (door.a[0] + door.b[0]) / 2 + ox * 14 + oz * 3,
				z: (door.a[1] + door.b[1]) / 2 + oz * 14 - ox * 3,
				heading: Math.atan2(-ox, -oz)
			}
		};
		const steps = on(run, 240, SPRINT);
		expect(steps.some((s) => s.drive?.step?.ram)).toBe(true);
		expect(steps.at(-1)!.run.broken?.length ?? 0).toBeGreaterThan(0);
	});

	it('never leaves the ground at its edge, on foot or driving (its real edge is #2899)', () => {
		const { x1 } = EARTH_TOWN.ground;
		const near = placePilot(begin(), rules, { x: x1 - 6, y: 0, z: 40 }, Math.PI / 2);
		const walked = on(near, 300, SPRINT).at(-1)!.run.foot!.position;
		expect(walked.x).toBeGreaterThan(x1 - 2);
		expect(walked.x).toBeLessThanOrEqual(x1 + 1);
		expect(walked.y).toBeCloseTo(0);
		const { cars, code: drive, tuning } = rules.drive!;
		const seat = drive.boardCar({ car: cars[0]!, runs: true }, undefined, tuning);
		const driven = { ...seat, x: x1 - 60, y: 0, z: 40, heading: Math.PI / 2 };
		const end = on({ ...near, drive: driven }, 600, SPRINT).at(-1)!.run;
		expect(end.drive!.x).toBeLessThanOrEqual(x1);
		expect(end.drive!.y).toBeCloseTo(0, 1);
	});
});
