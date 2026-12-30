import { describe, expect, it } from 'vitest';
import { breakKindOf, crumple, writeBroken, type BrokenState } from '../city/breakables';
import { dressCity, parkedCars, type Placement } from '../city/dressing';
import { isCar, itemSize } from '../city/kits';
import { drawnGroundSlabs, roadSurfaceOf } from '../city/ground';
import { cityLayout, citySim } from '../city/simCity';
import { isLampItem } from '../city/streetProps';
import { seeded } from '../breach/random';
import { cityRulesData } from '../net';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { code, hands, use } from '../players/hands.checks';
import { driveOffer, stepRun, type Run, type RunInput } from '../run';
import { postsByBox } from '../world/city';
import { placementMatrix } from '../../render/city/kitFrame';
import { lampFates, LEFT } from './leftStreets';

const SEEDS = [1, 5, 42, 77];
const town = (seed: number) => cityLayout('?biome=earth', seed);
const dressed = (seed: number, lowPower = false) => dressCity(town(seed), { lowPower });
const lying = (p: Placement) => !!p.tip || !!p.still;

describe('streets left for years (#2893)', () => {
	it('leaves one street light in four upright', () => {
		const fates = lampFates(5, 40);
		for (const f of ['upright', 'leaning', 'down', 'gone'])
			expect(fates.filter((g) => g === f)).toHaveLength(10);
		expect(lampFates(5, 40)).toEqual(fates);
	});

	it.each(SEEDS)('has about a car to a street, each dead on flat tyres (seed %i)', (seed) => {
		const cars = parkedCars(town(seed));
		expect(cars.length).toBeGreaterThan(0);
		expect(cars.length).toBeLessThanOrEqual(town(seed).streets.length - 1 + LEFT.mainCars);
		for (const c of cars) {
			expect(c.left).toBe(true);
			expect(c.rise).toBeLessThan(0);
		}
		// The world's cars and the drawn ones are the same cars.
		expect(dressed(seed).filter((p) => isCar(p.item))).toEqual(cars);
	});

	it.each(SEEDS)(
		'has nothing of a lived-in street, and nothing lying in another (seed %i)',
		(seed) => {
			const all = dressed(seed);
			for (const p of all) {
				// The crates (#2896) stand where they were left: ./crates.test.
				const known =
					isCar(p.item) || isLampItem(p.item) || ['tree', 'heap'].includes(breakKindOf(p.item)!);
				// Whatever else is there has gone over, for good.
				// (The homes' yards, #2912, are the families' own: ./homes.test. The town's plants and rocks, #3407, stand as laid.)
				// (What was left for its scrap, #3438, stands solid: ./scrap.checks.)
				if (!known && !p.solid && !p.item.startsWith('yards/') && !p.item.startsWith('nature/'))
					expect(p.tip, p.item).toBeCloseTo(Math.PI / 2);
			}
			for (const p of all.filter((q) => q.still && !q.item.startsWith('yards/'))) {
				const m = new Float32Array(16);
				placementMatrix(m, 0, p);
				const h = itemSize(p.item)[1];
				for (const o of all) {
					if (o === p) continue;
					// Down the post from its foot to its head: never through another thing's middle.
					for (let t = 0; t <= 1; t += 0.05)
						expect(
							Math.hypot(p.x + m[4]! * h * t - o.x, p.z + m[6]! * h * t - o.z),
							`${p.item} through ${o.item}`
						).toBeGreaterThan(0.5);
				}
			}
		}
	);

	it('leaves the same lights on a device that draws every other one', () => {
		const full = dressed(5).filter((p) => isLampItem(p.item));
		for (const p of dressed(5, true).filter((q) => isLampItem(q.item))) {
			const same = full.find((q) => q.prop === p.prop)!;
			expect([!!same.still, Math.sign(Math.abs(same.roll ?? 0))]).toEqual([
				!!p.still,
				Math.sign(Math.abs(p.roll ?? 0))
			]);
		}
	});

	it('has no post standing where a light or a bin lies, and one where a light leans', () => {
		const all = dressed(5);
		const posts = new Set(postsByBox(all).values());
		expect(all.some(lying)).toBe(true);
		for (const p of all) {
			if (lying(p)) expect(posts.has(p), p.item).toBe(false);
			else if (isLampItem(p.item)) expect(posts.has(p)).toBe(true);
		}
	});

	it('falls from its lean, not from upright', () => {
		const p = dressed(5).find((q) => q.roll && !q.still && isLampItem(q.item))!;
		const s: BrokenState = {
			kind: 'pole',
			at: 0,
			dirX: 1,
			dirZ: 0,
			angle: 0.8,
			burning: false,
			...crumple(seeded(1))
		};
		const stood = new Float32Array(16),
			struck = new Float32Array(16);
		placementMatrix(stood, 0, p);
		expect(writeBroken(struck, 0, p, s, 0)).toBe(true);
		for (let i = 0; i < 12; i++) expect(struck[i]).toBeCloseTo(stood[i]!, 5);
	});

	it('has no crossing, stop line or lid painted on it, and the city keeps its own', () => {
		expect(roadSurfaceOf(town(5)).marks).toEqual([]);
		expect(drawnGroundSlabs(town(5))).toEqual([]);
		const city = cityLayout('?biome=city', 5);
		expect(roadSurfaceOf(city).marks.length).toBeGreaterThan(0);
		expect(dressCity(city, { lowPower: false }).some((p) => p.left)).toBe(false);
	});
});

describe('a car left for years (#2893)', () => {
	const SEARCH = '?biome=earth&cityseed=5';
	const data = cityRulesData(SEARCH, { seed: 5, lowPower: false, arrival: false });
	const sim = citySim(SEARCH, 5, { lowPower: false, graze: data.graze });
	const rules = buildCityRules(data, code, { sim });
	const { cars, code: drive, tuning } = rules.drive!;
	const GAS = hands({ foot: () => ({ ...onFoot.STAND_STILL, gas: true }) });
	const IDLE = hands({ foot: () => onFoot.STAND_STILL });
	const play = (run: Run, ticks: number, input: RunInput) => {
		for (let t = 0; t < ticks; t++) run = stepRun(run, input, rules).run;
		return run;
	};
	const beside = (id: number) => {
		const car = cars[id]!;
		const off = car.hw + 0.7;
		return placePilot(
			startRun(rules, { from: 'deck', speed: 0, stages: [] }),
			rules,
			{ x: car.x - Math.cos(car.heading) * off, y: 0, z: car.z + Math.sin(car.heading) * off },
			car.heading
		);
	};

	// The Cyclone (#2894) is the one thing in town that starts.
	it.each(cars.filter((c) => c.cls !== 'cyclone').map((c) => c.id))(
		'takes the pilot in and never starts, car %i',
		(id) => {
			const start = play(beside(id), 1, IDLE);
			expect(driveOffer(start, rules)).toBe('dead');
			const boarded = stepRun(start, use, rules);
			const seat = boarded.run.drive!;
			expect(seat.id).toBe(id);
			expect(seat.seat).toBe('driver');
			expect(drive.engineOn(seat)).toBe(false);
			const after = play(boarded.run, 120, GAS).drive!;
			expect(Math.hypot(after.x - seat.x, after.z - seat.z)).toBeLessThan(0.05);
			// No wreck: whole, and it still breaks as any car.
			expect(after.dead).toBe(false);
			expect(drive.hitCar(after, 100).died).toBe(true);
		}
	);

	it('will not start the second time either', () => {
		const inside = stepRun(play(beside(0), 1, IDLE), use, rules).run;
		const out = play(stepRun(play(inside, 30, IDLE), use, rules).run, 60, IDLE);
		expect(out.drive ?? null).toBeNull();
		expect(out.cars?.[0]?.dead).toBe(false);
		expect(driveOffer(out, rules)).toBe('dead');
	});

	it("leaves the city's cars starting", () => {
		const city = cityLayout('?biome=city', 5);
		expect(drive.drivableCars(parkedCars(city)).some((c) => c.seized)).toBe(false);
		// Earth adds the four standard Cyclone moves (#3731), keeping DRIVE's car rules intact.
		expect(tuning).toMatchObject(drive.DRIVE);
	});
});
