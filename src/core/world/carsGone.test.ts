/**
 * A parked car off the street leaves nothing solid (#3126): cleared, blown up
 * or driven away through the street's own props, as a run does it, its box is
 * gone from the pilot's world and from every ray. `gone.test` takes the world's
 * own cars out; this one holds the street's cars and the world's to be the same.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { breakKindOf } from '../city/breakables';
import type { Placement } from '../city/dressing';
import { itemSize } from '../city/kits';
import { citySim } from '../city/simCity';
import type { StreetSim } from '../city/street';
import { CAR_FUSE } from '../drive/fuse';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import { STEP_MS } from '../loop';
import { buildCityRules } from '../net/cityRules';
import { cityRulesData } from '../net/rules';
import * as onFoot from '../onfoot';
import type { Run, RunRules, RunStep } from '../run';
import { LAYER } from './layers';
import { boxesNear, MASKS, occluders, ray, stops, USES } from './occlusion';
import type { WorldBox } from './world';

const code = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };

/** The city of `search`, its street, and every car standing on it. */
function cityOf(search: string, seed: number) {
	const data = cityRulesData(search, { seed, lowPower: false, arrival: false });
	const sim = citySim(search, seed, { lowPower: false, graze: data.graze });
	const rules: RunRules = buildCityRules(data, code, { sim });
	const street = rules.street as StreetSim;
	const cars = street.placements.filter((p) => breakKindOf(p.item) === 'car');
	return { sim, rules, street, cars };
}
type City = ReturnType<typeof cityOf>;

/** What of `cars` the world still holds where they were parked: on foot, near, or on a ray across. */
function leftOf({ sim, rules, cars: all }: City, cars: readonly Placement[] = all): string[] {
	const o = occluders(sim.world);
	const out: string[] = [];
	for (const p of cars) {
		const [w, h] = itemSize(p.item);
		const mid = p.y + h / 2;
		const own = ({ center: c }: WorldBox['box']) =>
			Math.hypot(c.x - p.x, c.z - p.z) < 0.05 && Math.abs(c.y - mid) < 0.05;
		const name = `${p.item} ${p.x},${p.z}`;
		if (rules.foot!.world.near(p.x, p.z, 1, p.y, p.y + h).some(own)) out.push(`foot: ${name}`);
		if (boxesNear(o, p.x, p.z, 1, LAYER.CAR).some((e) => own(e.box))) out.push(`near: ${name}`);
		// Across it at mid height, only its own box able to stop the ray.
		const [dx, dz] = [Math.cos(p.yaw) * (w / 2 + 1), -Math.sin(p.yaw) * (w / 2 + 1)];
		const from = { x: p.x - dx, y: mid, z: p.z - dz };
		const to = { x: p.x + dx, y: mid, z: p.z + dz };
		for (const use of USES)
			if (ray(o, from, to, use, { skip: (e) => !(e.layers & LAYER.CAR && own(e.box)) }))
				out.push(`${use}: ${name}`);
	}
	return out;
}
/** How many finds a standing car makes: on foot, near, and each use's ray a car stops. */
const FINDS = 2 + USES.filter((use) => stops(MASKS[use], LAYER.CAR)).length;

const run = {
	clock: 1000,
	craft: { position: { x: 0, y: 150, z: 0 }, speed: 0 },
	foot: { position: { x: 0, y: 150, z: 0 } }
} as unknown as Run;
/** One step of the street with `said` on it, the clock on. */
const step = ({ street, rules }: City, was: Run, said: Partial<RunStep> = {}, now: Run = was) =>
	street.step(
		was,
		{ contact: null, hit: null, ...said, run: { ...now, clock: was.clock + STEP_MS } },
		rules
	).run;
/** Why each of the street's props that left it did. */
const goneBy = ({ street }: City, p: Placement) => street.breaks.goneBy(p);

describe.each([
	['Macross City', cityOf('?cityseed=13', 13)],
	['the Earth town', cityOf('?biome=earth&cityseed=13', 13)]
])('a parked car off the street leaves no box (#3126): %s', (_name, city) => {
	const { street, cars } = city;
	// A sample of the hold's many hundred; every one of the town's few.
	const sample = cars.filter((_, i) => cars.length < 30 || i % 29 === 0);
	afterEach(() => street.stand(undefined, 0));

	it('standing, every car is met on foot and by the rays', () => {
		street.stand(undefined, 0);
		expect(cars.length).toBeGreaterThan(0);
		expect(leftOf(city)).toHaveLength(cars.length * FINDS);
	});

	it('the garage’s roof car is among them, where there is a garage', () => {
		const garage = city.sim.layout.buildings.some((b) => b.prefab?.id === 'parking_garage');
		expect(cars.some((c) => c.topScale !== undefined)).toBe(garage);
	});

	it('cleared', () => {
		street.stand(undefined, 0);
		expect(street.clear(cars)).toBe(cars.length);
		street.stand(street.state, 0);
		expect(leftOf(city)).toEqual([]);
	});

	it('blown up', () => {
		const bursts = sample.map((p) => ({ at: { x: p.x, y: p.y + 0.7, z: p.z }, dumb: true }));
		let now = step(
			city,
			{ ...run, foot: null } as unknown as Run,
			{
				missiles: { bursts }
			} as never
		);
		for (let t = 0; t < CAR_FUSE.ms + 500; t += STEP_MS) now = step(city, now);
		expect(sample.filter((p) => goneBy(city, p) !== 'blown')).toEqual([]);
		expect(leftOf(city, sample)).toEqual([]);
	});

	it('driven away, or shoved off its spot', () => {
		const kit = city.rules.drive!;
		const taken = sample.flatMap((p) =>
			kit.cars.filter((c) => c.x === p.x && c.z === p.z && c.y === p.y)
		);
		const was = sample.filter((p) => taken.some((c) => c.x === p.x && c.z === p.z && c.y === p.y));
		expect(was.length).toBeGreaterThan(0);
		// Left a long way off.
		const moved = taken.map((c) => ({ ...c, x: c.x + 5000, health: 1, dead: false }));
		step(city, run, {}, { ...run, cars: moved } as unknown as Run);
		expect(was.filter((p) => goneBy(city, p) !== 'cleared')).toEqual([]);
		expect(leftOf(city, was)).toEqual([]);
	});
});
