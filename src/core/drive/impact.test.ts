import { describe, expect, it } from 'vitest';
import { box, type Box } from '../collision/proxy';
import type { Placement } from '../city/dressing';
import { Breakables, ramBreaks, reachOf as breakReach } from '../city/breakables';
import { Glass, reachOf as glassReach } from '../city/glass';
import type { Building, CityLayout, Part } from '../city/layout';
import type { ItemRef } from '../city/kits';
import { STEP_MS } from '../loop';
import type { FootSurroundings } from '../onfoot/exit';
import {
	boardCar,
	carsWorld,
	DRIVE,
	drivableCars,
	STILL,
	stepDrive,
	withMoved,
	type Drive,
	type MovedCar
} from './drive';
import { driveProps, nearCars, shoveCars, slideCars } from './impact';

const at = (item: ItemRef, x: number, z: number, yaw = 0): Placement => ({
	item,
	x,
	y: 0,
	z,
	yaw,
	scale: 1,
	prop: 0
});
const street: Box = box({ x: 0, y: -1, z: 0 }, { x: 500, y: 1, z: 500 });
const whole = () => 'whole' as const;

/** A box a prop stands as on the street, 0.4 m across. */
const post = (x: number, z: number, h = 1): Box =>
	box({ x, y: h / 2, z }, { x: 0.2, y: h / 2, z: 0.2 });

/** A car rolling up +z at `speed` m/s from z, at x. */
function rolling(id: number, x: number, z: number, speed: number, cars = parked): Drive {
	const d = boardCar({ car: cars[id]!, runs: true }, []);
	return { ...d, x, z, heading: 0, vz: speed };
}

const parked = drivableCars([
	at('rivercars/hatch', 0, 0),
	at('rivercars/van', 30, 0),
	at('rivercars/hatch', 0, 12),
	at('rivercars/hatch', 30, 12)
]);

describe('a driven car runs into the street (#1343)', () => {
	const bin = at('street/bin', 0, 10);
	const tree = at('trees/pine', 4, 10);
	const lamp = at('street/lamp', 8, 10);
	const binBox = post(0, 10),
		treeBox = post(4, 10, 3),
		lampBox = post(8, 10, 4);
	const props = driveProps([
		[binBox, bin],
		[treeBox, tree],
		[lampBox, lamp]
	]);
	const world: FootSurroundings = { near: () => [street, binBox, treeBox, lampBox] };
	const toward = (x: number, speed: number, before: readonly number[] = []) => {
		let d = rolling(0, x, 7, speed);
		const events = [];
		// The run keeps what the car broke (`run.smashed`): out of its way from then on.
		const smashed = new Set(before);
		for (let i = 0; i < 40; i++) {
			const s = stepDrive(d, parked[0]!, STILL, world, STEP_MS, DRIVE, null, { props, smashed });
			d = s.drive;
			events.push(s.event);
			for (const b of s.event.smashed ?? []) smashed.add(b.id);
		}
		return { d, events };
	};

	it('holds to what a car breaks: a bin, not a tree, a lamp post or a car', () => {
		expect([...props.values()].map((p) => p.item)).toEqual(['street/bin']);
		expect(ramBreaks('breakprops/crate')).toBe(true);
		expect(ramBreaks('street/cone')).toBe(true);
		expect(ramBreaks('rivercars/hatch')).toBe(false);
		expect(ramBreaks('street/lamp')).toBe(false);
	});

	it('breaks a bin above the threshold and drives on through it, a little slower', () => {
		const { d, events } = toward(0, 12);
		const smashed = events.flatMap((e) => e.smashed ?? []);
		expect(smashed).toHaveLength(1);
		expect(smashed[0]).toMatchObject({ id: 0 });
		// Struck from behind, along the car's way: it falls ahead of the car.
		expect(smashed[0]!.at.x).toBeCloseTo(0, 5);
		expect(smashed[0]!.at.z).toBeCloseTo(9.5, 5);
		expect(d.z).toBeGreaterThan(11);
		expect(events.some((e) => e.bump)).toBe(false);
		// And the street's breakables take it at the ram's reach: the bin goes, nothing else.
		const b = new Breakables([bin, tree, lamp, at('rivercars/hatch', 1.5, 10)], {
			lowPower: false
		});
		expect(b.hit('ram', smashed[0]!.at, 0, smashed[0]!.strength)).toBe(1);
		expect(b.isBroken(bin)).toBe(true);
	});

	it('only bumps a bin at a slow roll, and breaks nothing', () => {
		const { d, events } = toward(0, 3);
		expect(events.flatMap((e) => e.smashed ?? [])).toEqual([]);
		expect(events.some((e) => e.bump)).toBe(true);
		expect(d.z).toBeLessThan(10);
	});

	it('never fells a tree or a lamp post: they stop it, whatever its speed', () => {
		for (const x of [4, 8]) {
			const { d, events } = toward(x, 20);
			expect(events.flatMap((e) => e.smashed ?? [])).toEqual([]);
			expect(events.some((e) => (e.bump ?? 0) > 10)).toBe(true);
			expect(d.z).toBeLessThan(10);
		}
		const b = new Breakables([tree, lamp], { lowPower: false });
		expect(b.hit('ram', { x: 4, y: 0, z: 10 }, 0, 1)).toBe(0);
		expect(b.hit('ram', { x: 8, y: 0, z: 10 }, 0, 1)).toBe(0);
		expect(b.isBroken(tree)).toBe(false);
	});

	it('drives through a bin it broke before, as it lies', () => {
		const { events } = toward(0, 3, [0]);
		expect(events.some((e) => e.bump)).toBe(false);
	});

	it('hits far softer than a Veritech: every reach well under its slam', () => {
		expect(glassReach('ram', 1)).toBeLessThan(glassReach('slam', 0) / 2);
		for (const kind of ['pole', 'heap'] as const)
			expect(breakReach(kind, 'ram', 1)).toBeLessThan(breakReach(kind, 'slam', 0) / 2);
		for (const kind of ['tree', 'car'] as const) expect(breakReach(kind, 'ram', 1)).toBe(0);
	});
});

describe('a driven car into a shop window (#1343)', () => {
	const part = (over: Partial<Part>): Part => ({
		x0: 0,
		x1: 60,
		z0: 0,
		z1: 30,
		y0: 0,
		y1: 4.4,
		shape: 'box',
		facade: 'plain',
		color: 0,
		shops: false,
		...over
	});
	const shops: Building = {
		lot: { x0: 0, x1: 60, z0: 0, z1: 30 },
		archetype: 'podium',
		roof: 'bare',
		parapet: false,
		parts: [part({ shops: true })]
	};
	const layout = { buildings: [shops], streets: [] } as unknown as CityLayout;
	const wall = box({ x: 30, y: 2.2, z: 15 }, { x: 30, y: 2.2, z: 15 });
	const world: FootSurroundings = { near: () => [street, wall] };
	const into = (speed: number) => {
		let d = rolling(0, 33, -4, speed);
		const rams = [];
		for (let i = 0; i < 30; i++) {
			const s = stepDrive(d, parked[0]!, STILL, world, STEP_MS);
			d = s.drive;
			if (s.event.ram) rams.push(s.event.ram);
		}
		return rams;
	};

	it('breaks the glass it hits above the threshold, and not below', () => {
		const hard = into(14);
		expect(hard).toHaveLength(1);
		expect(hard[0]!.at.z).toBeCloseTo(0, 0);
		const glass = new Glass(layout, { lowPower: false });
		const n = glass.hit('ram', hard[0]!.at, 0, hard[0]!.strength);
		expect(n).toBeGreaterThan(0);
		// A pane or a few, never a storefront's worth.
		expect(n).toBeLessThan(8);
		expect(into(6)).toEqual([]);
	});
});

describe('a driven car into a parked car (#1343)', () => {
	/** Drive car `id` up +z at `speed` into whatever is parked ahead, as the run steps it, for `steps`. */
	function crash(id: number, speed: number, x = parked[id]!.x, steps = 90) {
		let d = rolling(id, x, parked[id]!.z, speed);
		let moved: readonly MovedCar[] | undefined = [];
		const shoved = [];
		const base: FootSurroundings = { near: () => [street] };
		for (let i = 0; i < steps; i++) {
			const others = nearCars(parked, moved, whole, d, 12);
			const open = carsWorld(base, parked, moved, [d.id, ...others.map((o) => o.car.id)]);
			const s = stepDrive(d, parked[id]!, STILL, open, STEP_MS);
			const hit = shoveCars(s.drive, parked[id]!, others);
			d = hit.drive;
			for (const m of hit.struck) moved = withMoved(moved, m);
			shoved.push(...hit.shoved);
			moved = slideCars(moved, parked, base, d.id, STEP_MS);
		}
		return { d, moved: moved ?? [], shoved };
	}

	it('shoves the struck car and turns it a little, and slows itself', () => {
		// Off its middle, so the hit turns it.
		const { d, moved, shoved } = crash(0, 12, 0.6, 400);
		const struck = moved.find((m) => m.id === 2)!;
		expect(struck).toBeDefined();
		expect(struck.z - parked[2]!.z).toBeGreaterThan(1);
		expect(Math.abs(struck.heading)).toBeGreaterThan(0.02);
		expect(Math.abs(struck.heading)).toBeLessThan(0.8);
		// Skidded to a stop by now.
		expect(struck, JSON.stringify(struck)).not.toHaveProperty('vx');
		expect(shoved[0]).toMatchObject({ id: 2 });
		// Never through it.
		expect(d.z).toBeLessThan(struck.z);
	});

	it('gives way by mass: a van moves a small car further than a small car moves a van', () => {
		const vanIntoHatch = drivableCars([at('rivercars/van', 0, 0), at('rivercars/hatch', 0, 12)]);
		const hatchIntoVan = drivableCars([at('rivercars/hatch', 0, 0), at('rivercars/van', 0, 12)]);
		const pushed = (cars: typeof parked) => {
			let d = rolling(0, 0, 0, 12, cars);
			let moved: readonly MovedCar[] | undefined = [];
			const base: FootSurroundings = { near: () => [street] };
			for (let i = 0; i < 90; i++) {
				const others = nearCars(cars, moved, whole, d, 12);
				const open = carsWorld(base, cars, moved, [d.id, ...others.map((o) => o.car.id)]);
				const hit = shoveCars(stepDrive(d, cars[0]!, STILL, open, STEP_MS).drive, cars[0]!, others);
				d = hit.drive;
				for (const m of hit.struck) moved = withMoved(moved, m);
				moved = slideCars(moved, cars, base, d.id, STEP_MS);
			}
			return moved!.find((m) => m.id === 1)!.z - 12;
		};
		expect(pushed(vanIntoHatch)).toBeGreaterThan(pushed(hatchIntoVan) * 1.5);
	});

	it('moves nothing on a slow bump: the parked car stays put', () => {
		const { d, moved } = crash(0, 0.4);
		expect(moved.find((m) => m.id === 2)).toBeUndefined();
		expect(d.z).toBeLessThan(parked[2]!.z);
	});

	it('dents both on a hard hit, the lighter more', () => {
		const { d, moved } = crash(1, 18);
		const hatch = moved.find((m) => m.id === 3)!;
		expect(d.health).toBeLessThan(DRIVE.classes.van.health);
		expect(DRIVE.classes.van.health - d.health).toBeLessThan(
			DRIVE.classes.car.health - hatch.health + 1e-9
		);
	});

	it('leaves a struck car its door as it was (#1333)', () => {
		const cars = drivableCars([at('rivercars/hatch', 0, 0), at('rivercars/hatch.open', 0, 12)]);
		let d = rolling(0, 0, 0, 12, cars);
		let moved: readonly MovedCar[] | undefined = [];
		for (let i = 0; i < 90; i++) {
			const others = nearCars(cars, moved, whole, d, 12);
			const ran = stepDrive(d, cars[0]!, STILL, { near: () => [street] }, STEP_MS).drive;
			const hit = shoveCars(ran, cars[0]!, others);
			d = hit.drive;
			for (const m of hit.struck) moved = withMoved(moved, m);
		}
		expect(moved!.find((m) => m.id === 1)).toMatchObject({ doorOpen: true });
	});

	it('gives the same result from the same start, step for step', () => {
		expect(crash(0, 12, 0.6)).toEqual(crash(0, 12, 0.6));
	});
});

describe('a car already in another when the step begins (#3582)', () => {
	it.each([
		['the Cyclone', 'cyclone'],
		['a car', 'car']
	] as const)('puts %s out of it a little at a time, and all the way', (_, cls) => {
		const others = nearCars(parked, [], whole, { id: 0, x: 0.6, y: 0, z: 12 }, 8);
		let d: Drive = { ...rolling(0, 0.6, 12, 0), cls };
		for (let i = 0; i < 120; i++) {
			const next = shoveCars(d, parked[0]!, others, DRIVE, d).drive;
			expect(Math.hypot(next.x - d.x, next.z - d.z)).toBeLessThan(0.05 + 1e-9);
			d = next;
		}
		expect(Math.abs(d.x)).toBeGreaterThan(parked[0]!.hw * 2 - 0.06);
	});
});
