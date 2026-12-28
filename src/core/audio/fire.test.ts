import { describe, expect, it } from 'vitest';
import type { MovedCar } from '../drive';
import { CAR_FUSE } from '../drive/fuse';
import { rubbleShape, RUIN, RUIN_STAGES, Ruins } from '../city/ruin';
import { dataOf, townOf } from '../earth/scout.checks';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { code, hands } from '../players/stepWorld.checks';
import { stepRun, type Run, type RunStep } from '../run';
import { CAR_FIRE } from '../smoke/carFire';
import {
	FIRE,
	fireFalloff,
	firesBurning,
	firesHeard,
	pickFireSound,
	wrecksAfter,
	type BurningWreck,
	type Fire,
	type FireCity
} from './fire';

const { sim } = townOf(5);
const rules = buildCityRules(dataOf(5, '&scout=off'), code, { sim });
const begin = (): Run => startRun(rules, { from: 'deck', speed: 0, stages: [] });
const town: FireCity = {
	layout: sim.layout,
	placements: [],
	ruins: null
};
const O = { x: 0, y: 0, z: 0 };
const STILL = hands();

/** Steps `run` for `s` seconds, as the page does: the last step, and what burns on after each. */
function play(run: Run, s: number, wrecks: readonly BurningWreck[] = []) {
	let step: RunStep = { run } as RunStep;
	for (let t = 0; t < Math.round(s * 60); t++) {
		step = stepRun(step.run, STILL, rules);
		wrecks = wrecksAfter(wrecks, step);
	}
	return { run: step.run, wrecks };
}
const keys = ({ run, wrecks }: { run: Run; wrecks: readonly BurningWreck[] }) =>
	firesBurning(run, run.cars ?? [], wrecks, town, O).map((f) => f.key);

describe('what burns on Earth (#3452)', () => {
	it('is quiet as a run begins: nothing there is alight', () => {
		expect(keys(play(begin(), 0.5))).toEqual([]);
	});

	it('is the Cyclone, from the hit that empties it, through its blast, until its flames are out', () => {
		const run = begin();
		const bike = run.cars!.find((c) => rules.drive!.cars.some((k) => k.id === c.id))!;
		const hit: Run = {
			...run,
			cars: run.cars!.map((c): MovedCar => (c.id === bike.id ? { ...c, health: 0, dead: true } : c))
		};
		const key = `car:${bike.id}`;
		let now = play(hit, 0.1);
		expect(keys(now)).toEqual([key]);
		now = play(now.run, CAR_FUSE.ms / 1000 - 0.5);
		expect(keys(now)).toEqual([key]);
		// Blown: the same fire, never two.
		now = play(now.run, 1, now.wrecks);
		expect(now.run.cars!.find((c) => c.id === bike.id)!.blown).toBe(true);
		expect(keys(now)).toEqual([key]);
		now = play(now.run, CAR_FIRE.burnS, now.wrecks);
		expect(keys(now)).toEqual([]);
	});

	it('is a car the pilot drives, where it is, once', () => {
		const run = begin();
		const car = { ...run.cars![0]!, x: 7, burning: { until: 1e9 } };
		const fires = firesBurning(
			{ ...run, drive: car as unknown as NonNullable<Run['drive']> },
			[car],
			[],
			town,
			O
		);
		expect(fires.map((f) => [f.key, f.at.x])).toEqual([[`car:${car.id}`, 7]]);
	});

	it('is a car left in the street, where it stands, then its wreck', () => {
		const run = begin();
		const street = run.street!;
		const lit: Run = {
			...run,
			street: { ...street, damage: { ...street.damage, fuses: [{ key: 1, fuse: { until: 1e9 } }] } }
		};
		const placements = [O, { x: 3, y: 0, z: 4 }];
		const at = firesBurning(lit, [], [], { ...town, placements }, O);
		expect(at).toEqual([{ key: 'street:1', at: placements[1] }]);
		const blew = { run, street: { blasts: [{ id: 1, at: placements[1]! }] } };
		expect(wrecksAfter([], blew).map((w) => w.key)).toEqual(['street:1']);
	});

	it('is a fallen house, once it is down, for as long as its rubble burns, from its nearest flames', () => {
		const ruins = new Ruins(sim.layout);
		const id = ruins.max.findIndex((hp) => hp > 0);
		const run = begin();
		ruins.state = { ...ruins.state, hurt: { [id]: { fallAt: 0 } } } as unknown as Ruins['state'];
		const piles = (s: number, eye = O) =>
			firesBurning({ ...run, clock: s * 1000 }, [], [], { ...town, ruins }, eye);
		expect(piles(RUIN.sinkS / 2)).toEqual([]);
		ruins.state = {
			...ruins.state,
			hurt: { [id]: { fallAt: 0, settled: true } }
		} as unknown as Ruins['state'];
		for (const flame of rubbleShape(sim.layout, id).fires)
			expect(piles(RUIN.sinkS + 1, flame)).toEqual([{ key: `rubble:${id}`, at: flame }]);
		expect(piles(RUIN_STAGES.burnS + 1)).toEqual([]);
	});

	it("leaves none of the last run's wrecks burning in a new one, and is the same list while nothing changes", () => {
		const was = [{ key: 'car:1', at: O, since: 5000 }];
		const at = (clock: number) => wrecksAfter(was, { run: { ...begin(), clock } });
		expect(at(6000)).toBe(was);
		expect(at(16)).toEqual([]);
	});
});

describe('how fire is heard (#3452)', () => {
	const ear = { eye: O, target: { x: 0, y: 0, z: 1 }, up: { x: 0, y: 1, z: 0 } };
	const fire = (x: number, z = 0): Fire => ({ key: `${x},${z}`, at: { x, y: 0, z } });

	it('is full beside one, falls all the way as you walk off, and is gone up the street', () => {
		expect(fireFalloff(0)).toBe(1);
		expect(fireFalloff(FIRE.near)).toBe(1);
		for (let d = FIRE.near; d < FIRE.far; d++)
			expect(fireFalloff(d + 1)).toBeLessThan(fireFalloff(d));
		expect(fireFalloff(FIRE.far)).toBe(0);
		expect(fireFalloff(NaN)).toBe(0);
	});

	it('is only the nearest few', () => {
		const heard = firesHeard([fire(30), fire(5), fire(400), fire(10), fire(20)], ear, 3);
		expect(heard.map((h) => h.key)).toEqual(['5,0', '10,0', '20,0']);
		expect(firesHeard([fire(5)], null, 3)).toEqual([]);
	});

	it('comes from its side, and from all round within its heat', () => {
		const pan = (x: number, z = 0) => firesHeard([fire(x, z)], ear, 1)[0]!.pan;
		expect(pan(10)).toBeGreaterThan(0.3);
		expect(pan(-10)).toBeCloseTo(-pan(10));
		expect(pan(0, 10)).toBeCloseTo(0);
		expect(Math.abs(pan(0.1))).toBeLessThan(0.05);
	});

	it('is on, with a kill switch', () => {
		expect(pickFireSound('')).toBe(true);
		expect(pickFireSound('?firesound=off')).toBe(false);
	});
});
