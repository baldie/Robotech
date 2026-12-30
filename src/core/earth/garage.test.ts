// Losing the Cyclone in the Earth town (#2902), played as the game plays it:
// the pilot's hands through `stepRun`.
import { describe, expect, it } from 'vitest';
import type { MovedCar } from '../drive';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { calm, code, hands, use } from '../players/stepWorld.checks';
import { applyHit, stepRun, type Run, type RunInput, type RunStep } from '../run';
import { GARAGE, garageFront } from './garage';
import { checkGarages } from './garage.checks';
import { cycloneLost, earthBikeOnRadar, parkedCyclone, waitingGarage } from './garageStep';
import { CYCLONE_LOOK } from '../onfoot/loot';
import type { Spot } from './openGround';
import { apart, dataOf, townOf } from './scout.checks';

const { sim, ground } = townOf(5);
const rulesFor = (more = '') => buildCityRules(dataOf(5, `&scout=off${more}`), code, { sim });
const rules = rulesFor();
const garages = sim.layout.garages ?? [];
const begin = (r = rules): Run => startRun(r, { from: 'deck', speed: 0, stages: [] });
const STILL = hands();
const RIDE = hands({ foot: () => ({ ...onFoot.STAND_STILL, forward: 1, gas: true }) });

const bikes = rules.drive!.cars.filter((c) => c.cls === 'cyclone');
const [first, spare] = bikes;
const recordOf = (run: Run, id = first!.id) => run.cars?.find((c) => c.id === id);

function play(run: Run, ticks: number, input: RunInput = STILL, r = rules): RunStep[] {
	const steps: RunStep[] = [];
	for (let t = 0; t < ticks; t++) steps.push(stepRun(steps.at(-1)?.run ?? run, input, r));
	return steps;
}
const last = (steps: readonly RunStep[]) => steps.at(-1)!.run;
const seconds = (s: number) => Math.round(s * 60);

/** `run` with Cyclone `id` left as `over` has it, where it is not said otherwise. */
const left = (run: Run, over: Partial<MovedCar>, id = first!.id): Run => ({
	...run,
	cars: run.cars!.map((c) => (c.id === id ? { ...c, ...over } : c))
});
/** ...on its last legs: it blows on the next step. */
const doomed = (run: Run, id = first!.id) =>
	left(run, { health: 0, dead: true, burning: { until: 0 } }, id);
const events = (steps: readonly RunStep[], id = first!.id) =>
	steps.filter((s) => s.carBlasts?.some((b) => b.id === id)).length;
/** Beside Cyclone `id`, on the side away from any wall of its garage. */
function mounted(run: Run, id = first!.id): RunStep {
	const { x, y, z, heading } = recordOf(run, id)!;
	const at = { x: x + Math.cos(heading) * 0.9, y, z: z - Math.sin(heading) * 0.9 };
	return play(placePilot(run, rules, at, heading - Math.PI / 2), 1, use)[0]!;
}

/** Walked to within `near` of (x, z) as a player would, round whatever stands in the way; null if never there. */
function walked(run: Run, to: Spot, near: number, r = rules, straight = false): Run | null {
	let way: Spot[] = [];
	// Round what is low, which the way goes over: a player held up steps aside.
	let was: Spot = { x: Infinity, z: 0 };
	let right = 0;
	for (let t = 0; t < 120 * 60; t++) {
		const p = run.foot!.position;
		if (apart(p, to) < near) return run;
		if (t % 30 === 0) {
			right = apart(p, was) < 1 ? 1 : 0;
			was = p;
		}
		if (t % 30 === 0) way = straight ? [to] : [...ground.way(p, to), to];
		while (way.length > 1 && apart(way[0]!, p) < 0.7) way.shift();
		const off = Math.atan2(way[0]!.x - p.x, way[0]!.z - p.z) - run.foot!.yaw;
		const turn = Math.atan2(Math.sin(off), Math.cos(off));
		const foot = () => ({
			...onFoot.STAND_STILL,
			forward: 1,
			right,
			sprint: true,
			turn,
			jump: right > 0
		});
		run = last(play(run, 1, hands({ foot }), r));
	}
	return null;
}

describe('the garages (#2902)', () => {
	it('stand clear of every house, across town from any wreck, in reach whatever has come down', () => {
		for (const seed of [1, 5, 42]) checkGarages(seed);
	});

	it('are shut on a pilot until one opens, and shut again on a retry', () => {
		expect(garages.length).toBeGreaterThan(0);
		const run = begin();
		const k = 0;
		const front = garageFront(garages[k]!, 2);
		const inwards = garages[k]!.yaw + Math.PI;
		const walkIn = (at: Run) =>
			last(play(placePilot(at, rules, { ...front, y: 0 }, inwards), 120, RIDE)).foot!.position;
		expect(apart(walkIn(run), garages[k]!)).toBeGreaterThan(GARAGE.deep / 2);
		const open = { ...run, garages: { spares: 0, open: [{ garage: k, atMs: -GARAGE.doorMs }] } };
		expect(apart(walkIn(open), garages[k]!)).toBeLessThan(GARAGE.deep / 2);
		expect(apart(walkIn(begin()), garages[k]!)).toBeGreaterThan(GARAGE.deep / 2);
	});
});

describe('losing the Cyclone while off it (#2902)', () => {
	it('a house brought down beside it takes it, and the pilot walks to the spare and rides off', () => {
		const falls = rulesFor('&shotruin=0:falling');
		const { lot } = sim.layout.buildings[0]!;
		const z = (lot.z0 + lot.z1) / 2;
		const beside = left(begin(falls), { x: lot.x0 - 1, z });
		const away = placePilot(beside, falls, { x: lot.x0 - 30, y: 0, z }, 0);
		const steps = play(away, seconds(12), STILL, falls);
		const fell = steps.findIndex((s) => s.ruins?.events?.some((e) => e.kind === 'fall'));
		const blew = steps.findIndex((s) => s.carBlasts?.some((b) => b.id === first!.id));
		expect(fell, 'the house came down').toBeGreaterThan(0);
		expect(blew, 'it blew, once the walls were on it').toBeGreaterThan(fell);
		expect(events(steps)).toBe(1);
		let run = last(steps);
		expect(run.death.mia).toBeNull();
		expect(run.garages).toMatchObject({ spares: 0 });
		const g = garages[run.garages!.open[0]!.garage]!;
		for (const o of garages)
			expect(apart(g, beside.cars![0]!)).toBeGreaterThanOrEqual(apart(o, beside.cars![0]!));
		// On foot the whole way, in past the open door.
		const there = walked(run, garageFront(g), 0.6, falls);
		expect(there, 'walked to the door').not.toBeNull();
		const across = { x: g.x + Math.cos(g.yaw) * 0.9, z: g.z - Math.sin(g.yaw) * 0.9 };
		const inside = walked(there!, across, 0.5, falls, true);
		expect(inside, 'walked in').not.toBeNull();
		run = last(play(inside!, 1, use, falls));
		expect(run.drive).toMatchObject({ id: spare!.id, cls: 'cyclone', dead: false });
		const rode = last(play(run, seconds(3), RIDE, falls));
		expect(apart(rode.drive!, g), 'ridden out').toBeGreaterThan(15);
		expect(rode.death.mia).toBeNull();
	}, 30_000);

	it('leaves one well away from the falling house alone', () => {
		const falls = rulesFor('&shotruin=0:falling');
		const { lot } = sim.layout.buildings[0]!;
		const run = left(begin(falls), { x: lot.x0 - GARAGE.crush - 1, z: lot.z0 });
		expect(run.garages, 'a spare to lose it for').toBeDefined();
		const steps = play(run, seconds(12), STILL, falls);
		expect(events(steps)).toBe(0);
		expect(recordOf(last(steps))).toMatchObject({ dead: false });
	});

	it('three stray shots empty it, no fewer, and it burns before it blows', () => {
		// From across the road, aimed down at it.
		const at = { x: first!.x, y: 0, z: first!.z + 5 };
		let run = placePilot(begin(), rules, at, Math.PI);
		const aim = (tilt: number) =>
			hands({ foot: () => ({ ...onFoot.STAND_STILL, tilt }), shoot: () => false });
		run = last(play(run, 30, aim(-0.004)));
		const health = rules.drive!.tuning.classes.cyclone.health;
		expect(health).toBe(3);
		let shots = 0;
		const hurt: number[] = [];
		for (let t = 0; t < seconds(8) && !recordOf(run)!.burning; t++) {
			const [step] = play(run, 1, hands({ shoot: () => t % 30 === 0 }));
			run = step!.run;
			if (step!.blaster?.shot) shots++;
			hurt.push(recordOf(run)!.health);
		}
		expect(shots).toBe(3);
		expect([...new Set(hurt)]).toEqual([3, 2, 1, 0]);
		expect(recordOf(run)).toMatchObject({ dead: true });
		expect(recordOf(run)!.blown).toBeUndefined();
		const steps = play(run, seconds(13));
		expect(events(steps)).toBe(1);
		expect(last(steps).garages!.open).toHaveLength(1);
	});

	it('counts any blast as one hit of its three', () => {
		const { aimAtCars } = rules.drive!.code;
		const { cars } = begin();
		const burst = { at: { x: first!.x + 2, y: 0.5, z: first!.z }, reach: 4, damage: 40 };
		const [strike] = aimAtCars(rules.drive!.cars, cars, null, [], [burst], 0);
		expect(strike).toMatchObject({ id: first!.id, damage: 1 });
	});

	it('three mines take it, two do not (#2901)', () => {
		const far = placePilot(begin(), rules, { x: -420, y: 0, z: -300 }, 0);
		const mined = (n: number): Run => ({
			...far,
			mines: {
				held: false,
				next: n,
				set: Array.from({ length: n }, (_, id) => ({
					id,
					at: { x: first!.x + id - 1, y: 0, z: first!.z + 2 },
					yaw: 0,
					setAt: 0,
					goesAt: 0
				}))
			}
		});
		const two = play(mined(2), seconds(13));
		expect(recordOf(last(two))).toMatchObject({ health: 1, dead: false });
		expect(events(two)).toBe(0);
		const three = play(mined(3), seconds(13));
		expect(events(three)).toBe(1);
		expect(last(three).death.mia).toBeNull();
		expect(last(three).garages!.open).toHaveLength(1);
	});

	it('opens on a spare all but dry, emitting one doorway event on the sim clock and marked until ridden', () => {
		const run = placePilot(begin(), rules, { x: 0, y: 0, z: 0 }, 0);
		expect(waitingGarage(run, rules)).toBeNull();
		const blast = play(doomed(run), 1);
		const lost = last(blast);
		expect(lost.tank).toEqual({ level: GARAGE.tank, max: run.tank!.max });
		// The bang first, then the door: no event yet during waitMs, and the hidden spare is not leaked on radar.
		expect(blast.flatMap((s) => s.garageDoors ?? [])).toEqual([]);
		expect(waitingGarage(lost, rules)).toBeNull();
		expect(parkedCyclone(lost, rules)).toBeNull();
		expect(earthBikeOnRadar(lost, rules)).toBeNull();
		const opened = play(lost, seconds(GARAGE.waitMs / 1000) + 30);
		const opening = last(opened);
		expect(waitingGarage(opening, rules)).not.toBeNull();
		expect(earthBikeOnRadar(opening, rules)).toMatchObject({ shape: 'garage' });
		const cues = opened.flatMap((s) => s.garageDoors ?? []);
		expect(cues).toHaveLength(1);
		const openedGarage = lost.garages!.open[0]!.garage;
		const doorway = garageFront(garages[openedGarage]!, 0);
		expect(cues[0]).toEqual({
			garage: openedGarage,
			at: { x: doorway.x, y: 2, z: doorway.z }
		});
		// Never fires again while the door finishes rolling up or stays open.
		const finish = play(opening, seconds(GARAGE.doorMs / 1000));
		expect(finish.flatMap((s) => s.garageDoors ?? [])).toEqual([]);
		const open = last(finish);
		const on = mounted(open, spare!.id).run;
		expect(on.drive?.id).toBe(spare!.id);
		expect(waitingGarage(on, rules)).toBeNull();
		expect(earthBikeOnRadar(on, rules)).toBeNull();
		// Once ridden out of the garage and dismounted, the spare becomes the parked Cyclone marker (#3730).
		const rode = last(play(on, seconds(2), RIDE));
		const stopped = { ...rode, drive: { ...rode.drive!, vx: 0, vz: 0 } };
		const parked = last(play(stopped, 1, use));
		expect(parked.drive ?? null).toBeNull();
		expect(waitingGarage(parked, rules)).toBeNull();
		expect(earthBikeOnRadar(parked, rules)).toMatchObject({
			x: stopped.drive!.x,
			z: stopped.drive!.z,
			shape: 'cyclone',
			colour: CYCLONE_LOOK.colour
		});
	});

	it('drops the parked Cyclone marker once the bike is burning or blown (#3730)', () => {
		const run = placePilot(begin(), rules, { x: 0, y: 0, z: 0 }, 0);
		expect(earthBikeOnRadar(run, rules)).toMatchObject({ shape: 'cyclone' });
		const burning = left(run, { health: 0, dead: true, burning: { until: run.clock + 5000 } });
		expect(earthBikeOnRadar(burning, rules)).toBeNull();
		const blown = left(run, { health: 0, dead: true, blown: true });
		expect(earthBikeOnRadar(blown, rules)).toBeNull();
	});

	it('is plain data, and nobody finds the spare before its door opens', () => {
		const run = begin();
		expect(run.garages).toEqual({ spares: 1, open: [] });
		expect(recordOf(run, spare!.id)).toBeUndefined();
		expect(rules.drive!.condition(spare!.id)).toBe('gone');
		const lost = last(play(doomed(run), 1));
		expect(JSON.parse(JSON.stringify(lost.garages))).toEqual(lost.garages);
	});
});

describe('the capture of it (#2902)', () => {
	it('starts with the Cyclone gone on its first step, and a garage opening', () => {
		const run = startRun(rules, { from: 'deck', speed: 0, stages: [{ kind: 'garage' }] });
		const [step] = play(run, 1);
		expect(events([step!])).toBe(1);
		expect(step!.run.garages!.open).toHaveLength(1);
	});
});

describe('the end of the run (#2902)', () => {
	it('comes with the Cyclone for a rider who stays on it as it burns', () => {
		const on = mounted(begin()).run;
		expect(on.drive?.id).toBe(first!.id);
		const burning = { ...on.drive!, health: 0, dead: true, burning: { until: 0 } };
		const steps = play({ ...on, drive: burning }, 60);
		expect(steps.filter((s) => s.death?.mia)).toHaveLength(1);
		expect(events(steps)).toBe(1);
		expect(last(steps).garages).toEqual({ spares: 1, open: [] });
	});

	it('takes the Cyclone with a rider killed on it, once', () => {
		const run = mounted(begin()).run;
		const hit = { victim: { kind: 'pilot' }, damage: 1 } as const;
		const dead = applyHit(run, hit, rules).run;
		const step = cycloneLost(run, { run: dead, contact: null, hit: null }, rules);
		expect(step.run.drive).toMatchObject({ blown: true, dead: true });
		expect(step.carBlasts).toHaveLength(1);
		expect(step.run.garages!.open).toEqual([]);
		const steps = play(step.run, 120);
		expect(events(steps)).toBe(0);
		expect(steps.some((s) => s.death?.mia)).toBe(false);
	});

	it('comes when the spare is lost as well, on foot or not, with one screen', () => {
		expect(spare, 'a spare').toBeDefined();
		const run = last(play(doomed(begin()), seconds(7)));
		expect(run.death.mia).toBeNull();
		const steps = play(doomed(run, spare!.id), 60);
		expect(steps.filter((s) => s.death?.mia)).toHaveLength(1);
		expect(last(steps).death.mia).not.toBeNull();
		expect(last(steps).garages!.open).toHaveLength(1);
		// A retry has its spare back.
		expect(begin().garages).toEqual({ spares: 1, open: [] });
	});

	it('is Earth’s only: Macross City has no garage, on a run or in its streets', () => {
		expect(begin().garages).toBeDefined();
		expect(calm.garages ?? null).toBeNull();
		expect('garages' in startRun(calm, { from: 'deck', speed: 0, stages: [] })).toBe(false);
	});
});
