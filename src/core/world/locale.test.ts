import { describe, expect, it } from 'vitest';
import { acUnits } from '../city/acUnits';
import { alleys } from '../city/alleys';
import { parkedCars } from '../city/dressing';
import { streetDoorsOf } from '../city/interior';
import {
	CITY,
	cityLayout,
	type Building,
	type CityLayout,
	type Prop,
	type Street,
	type Way
} from '../city/layout';
import { PREFABS, towerCandidates } from '../city/prefabs';
import { cityCollider } from '../city/biome';
import { groundSlabs, KERB } from '../city/ground';
import { cityLayout as gameCity } from '../city/simCity';
import { characterAt } from '../city/streets';
import { placeSupplies } from '../city/supplies';
import { floorIndex } from '../collision/floor';
import { defaultGrazeTuning } from '../collision/graze';
import { box, type Box } from '../collision/proxy';
import type { ChaseView } from '../camera/chase';
import { cityVolume, HOLD_CLEARANCE, hullCast, keepInHull } from '../camera/hull';
import { createHealth } from '../combat/damage';
import { ALERT, createAlert } from '../guide/alert';
import { roamRules, roamWorld, startRoam, stepRoam } from '../guide/roam';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { blocked, mindWorld } from '../mind/world';
import { cityWorld, solidBoxes } from './city';
import { LAYER } from './layers';
import { localeOf, SDF1_HOLD, type Locale } from './locale';
import { view } from './world';

// A place hands its ground to the shared city code (#2775). The SDF-1's hold is
// every city's unless it says otherwise; a town laid well outside the hold's
// footprint gets what the city's buildings and foes get.

/** The town's ground: none of it over the hold's. */
const GROUND = { x0: 3000, x1: 3400, z0: 2000, z1: 2300 };
const MAIN = 2150;
/** The town's place: open ground, no walls round it, no promenade, no ceiling. */
const PLACE: Locale = {
	ground: GROUND,
	wallBands: [],
	esplanade: 0,
	windowDepth: 0,
	sky: 300,
	castTop: 20,
	shell: false
};

/** One main street and a row of two-storey houses along each side, on nothing of the city's. */
function town(locale?: Locale): CityLayout {
	const city = cityLayout(1);
	const facade = city.buildings[0]!.parts[0]!.facade;
	const house = (x: number, z0: number): Building => {
		const lot = { x0: x, x1: x + 20, z0, z1: z0 + 16 };
		return {
			lot,
			archetype: city.buildings[0]!.archetype,
			roof: city.buildings[0]!.roof,
			parapet: false,
			parts: [{ ...lot, shape: 'box', y0: 0, y1: 8, facade, color: 0, shops: false }]
		};
	};
	const xs = [3060, 3120, 3180, 3240, 3300];
	return {
		seed: 5,
		streets: [
			{ axis: 'x', at: MAIN, width: 12, median: 0, from: GROUND.x0, to: GROUND.x1 },
			{ axis: 'z', at: 3030, width: 12, median: 0, from: GROUND.z0, to: GROUND.z1 }
		],
		buildings: xs.flatMap((x) => [house(x, MAIN + 12), house(x, MAIN - 12 - 16)]),
		open: [],
		props: [],
		bridges: [],
		signs: [],
		windowWall: { x: GROUND.x1, sill: 0, columns: [], rows: [] },
		highway: null,
		gantries: [],
		awnings: [],
		...(locale ? { locale } : {})
	};
}

describe('the place a city stands in (#2775)', () => {
	it("is the SDF-1's hold, at its own numbers, for every city the game lays", () => {
		const { x0, x1, z0, z1 } = CITY;
		expect(SDF1_HOLD.ground).toEqual({ x0, x1, z0, z1 });
		for (const city of [cityLayout(1), gameCity('', 4)]) {
			// Left out, not written in: the layout is the one it was, field for field.
			expect('locale' in city).toBe(false);
			expect(localeOf(city)).toBe(SDF1_HOLD);
		}
	});

	it("opens a back door in every house of a town outside the hold's footprint", () => {
		const t = town(PLACE);
		t.buildings.forEach((_, id) => {
			const doors = streetDoorsOf(t, id);
			expect(
				doors.some((d) => !d.back),
				`house ${id}, street door`
			).toBe(true);
			expect(
				doors.some((d) => d.back),
				`house ${id}, back door`
			).toBe(true);
		});
	});

	it('opens none onto ground the locale does not have', () => {
		const south = town().buildings.flatMap((b, id) => (b.lot.z1 < MAIN ? [id] : []));
		/** Back doors out of the south row's back walls, with the ground ending at `z0`. */
		const rear = (z0: number) => {
			const t = town({ ...PLACE, ground: { ...GROUND, z0 } });
			return south.flatMap((id) => streetDoorsOf(t, id).filter((d) => d.back && d.out[1] === -1));
		};
		expect(rear(GROUND.z0).length).toBeGreaterThan(0);
		expect(rear(MAIN - 12 - 16)).toEqual([]);
	});

	it("keeps the enemies' map to the place's ground, 10 m in from its edges", () => {
		const at = (w: ReturnType<typeof mindWorld>, x: number, z: number) =>
			blocked(w, x, z, 0, 10, 2);
		const w = mindWorld(town(PLACE), false);
		expect(at(w, 3200, MAIN), 'the middle of its main street').toBe(false);
		expect(at(w, GROUND.x0 + 9, MAIN), 'its edge').toBe(true);
		expect(at(w, 0, 0), "the hold's middle, off its ground").toBe(true);
		// The city's, as it was.
		expect(mindWorld(cityLayout(1), false).bounds).toEqual({
			x0: -1190,
			x1: 1190,
			z0: -690,
			z1: 690
		});
	});

	it('sets clutter and pipes against the backs of its houses, up to the edge of its ground (#2805)', () => {
		const t = town(PLACE);
		const laid = alleys(t, [], { lowPower: false });
		expect(laid.some((a) => a.pieces.some((p) => !p.item.includes('pipe')))).toBe(true);
		expect(laid.some((a) => a.pieces.some((p) => p.item.includes('pipe')))).toBe(true);
		// The ground ending at the south row's back walls: nothing left behind them.
		const back = MAIN - 12 - 16;
		const cut = town({ ...PLACE, ground: { ...GROUND, z0: back } });
		const behind = (c: CityLayout) =>
			alleys(c, [], { lowPower: false }).flatMap((a) => a.pieces.filter((p) => p.z < back));
		expect(behind(t).length).toBeGreaterThan(0);
		expect(behind(cut)).toEqual([]);
	});

	it("keeps parked cars out of its own walls' bands, never the hold's (#2805)", () => {
		// Just outside the hold's long wall, on the band the hold's cars keep out of.
		const ground = { x0: -200, x1: 200, z0: CITY.z1 + 1, z1: CITY.z1 + 301 };
		const car: Prop = {
			kind: 'car',
			x: 3,
			y: 0,
			z: CITY.z1 + 6,
			yaw: 0,
			size: 1,
			height: 1.5,
			color: 0
		};
		const cars = (wallBands: Locale['wallBands']) =>
			parkedCars({
				...town({ ...PLACE, ground, wallBands }),
				streets: [{ axis: 'z', at: 0, width: 12, median: 0, from: ground.z0, to: ground.z1 }],
				buildings: [],
				props: [car]
			}).filter((c) => c.prop === 0);
		expect(cars([])).toHaveLength(1);
		expect(cars([{ ...ground, z1: ground.z0 + 8 }])).toEqual([]);
	});

	it('lays supplies along a slanted road up to its own promenade (#2805)', () => {
		const way: Way = {
			kind: 'avenue',
			path: [
				{ x: GROUND.x0, z: GROUND.z0 },
				{ x: GROUND.x1, z: GROUND.z1 }
			],
			width: 32,
			median: 0,
			lanes: 2,
			crossings: [],
			medianRuns: []
		};
		const xs = (esplanade: number) =>
			placeSupplies(
				{ ...town({ ...PLACE, esplanade }), streets: [], buildings: [], ways: [way] },
				() => false,
				1
			).map((s) => s.x);
		expect(Math.max(...xs(0))).toBeGreaterThan(GROUND.x1 - 120);
		expect(xs(120).length).toBeGreaterThan(0);
		expect(Math.max(...xs(120))).toBeLessThanOrEqual(GROUND.x1 - 120);
	});

	it('has its downtown round its own middle (#2805)', () => {
		// A wide town, so a street can stand clear of its middle.
		const ground = { ...GROUND, x1: GROUND.x0 + 1600 };
		const middle: Street = {
			axis: 'z',
			at: 3800,
			width: 20,
			median: 0,
			from: GROUND.z0,
			to: GROUND.z1
		};
		const edge: Street = { ...middle, at: 3030 };
		const t: CityLayout = { ...town({ ...PLACE, ground }), streets: [middle, edge] };
		expect(characterAt(t, 3800, MAIN)).toBe('downtown');
		expect(characterAt(t, 3030, MAIN)).toBe('plain');
	});

	it('takes landmark towers near its own middle, none out at its ends (#2805)', () => {
		const hall = PREFABS.town_hall.foot;
		const w = hall.x1 - hall.x0 + 4,
			d = hall.z1 - hall.z0 + 4;
		const t = town(PLACE);
		const house = t.buildings[0]!;
		const on = (x: number): Building => {
			const lot = { x0: x - w / 2, x1: x + w / 2, z0: MAIN + 22, z1: MAIN + 22 + d };
			return { ...house, lot, parts: [{ ...house.parts[0]!, ...lot }] };
		};
		const wide: CityLayout = {
			...t,
			streets: [{ ...t.streets[0]!, width: 32 }],
			buildings: [on(3200), on(3380)]
		};
		expect([...towerCandidates(wide).keys()]).toEqual([0]);
	});

	it('hangs air conditioners however high its ground stands (#2805)', () => {
		// A town on a hill over the hold's ceiling: its roofs are looked for from its own sky.
		const hill = 500;
		const t = town({ ...PLACE, sky: hill + 300 });
		const high: CityLayout = {
			...t,
			buildings: t.buildings.map((b) => ({
				...b,
				parts: b.parts.map((p) => ({ ...p, facade: 'grid' as const, y0: hill, y1: hill + 16 }))
			}))
		};
		const floor = floorIndex([
			box({ x: 3200, y: hill - 0.5, z: MAIN }, { x: 200, y: 0.5, z: 150 }),
			...high.buildings.map(({ lot }) =>
				box(
					{ x: (lot.x0 + lot.x1) / 2, y: hill + 8, z: (lot.z0 + lot.z1) / 2 },
					{ x: (lot.x1 - lot.x0) / 2, y: 8, z: (lot.z1 - lot.z0) / 2 }
				)
			)
		]);
		expect(acUnits(high, floor, { lowPower: false }).length).toBeGreaterThan(0);
	});

	/** A craft's move from `a` to `b` in one step over `t`, nose along +x. */
	const fly = (t: CityLayout, a: Vec3, b: Vec3) => {
		const at = (position: Vec3) => ({
			position,
			orientation: { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 },
			speed: 100
		});
		return cityCollider(t, defaultGrazeTuning).graze(at(a), at(b), 16);
	};

	it("stands on a floor over its own ground, with none of the ship's walls or ceiling (#2806)", () => {
		const t = town(PLACE);
		const world = cityWorld(t);
		const tops = (b: Box) => b.center.y + b.half.y;
		const slabs = world.boxes.filter((e) => e.layers & LAYER.HOLD).map((e) => e.box);
		expect(slabs).toHaveLength(1);
		const [floor] = slabs;
		expect(tops(floor!)).toBe(0);
		expect(floor!.center.x - floor!.half.x).toBeLessThanOrEqual(GROUND.x0);
		expect(floor!.center.x + floor!.half.x).toBeGreaterThanOrEqual(GROUND.x1);
		expect(floor!.center.z - floor!.half.z).toBeLessThanOrEqual(GROUND.z0);
		expect(floor!.center.z + floor!.half.z).toBeGreaterThanOrEqual(GROUND.z1);
		// No pilaster, wall dressing or road door: nothing is built here but its houses.
		expect(view(world, LAYER.STRUCTURE | LAYER.HOLD_DRESS)).toEqual([]);
		// The city's, as they were: the six last among its solids.
		const hold = cityWorld(cityLayout(1));
		const last = solidBoxes(hold).slice(-6);
		expect(last.map(tops)).toEqual([0, 500, 440, 440, 440, 440]);
	});

	it('leaves a craft over it where it flies, however high (#2806)', () => {
		for (const y of [60, 900]) {
			const to = { x: 3203, y, z: MAIN };
			const { state, contact } = fly(town(PLACE), { x: 3200, y, z: MAIN }, to);
			expect(state.position).toEqual(to);
			expect(contact).toBeNull();
		}
	});

	it('stops a craft at its floor and its houses, and at the edge of its ground (#2806)', () => {
		const t = town(PLACE);
		const down = fly(t, { x: 3200, y: 10, z: MAIN }, { x: 3200, y: -2, z: MAIN });
		expect(down.contact).not.toBeNull();
		expect(down.state.position.y).toBeGreaterThan(0);
		// Every house, the last ones laid too: none is taken for a slab.
		for (const { lot } of t.buildings) {
			const x = (lot.x0 + lot.x1) / 2,
				z = (lot.z0 + lot.z1) / 2;
			const hit = fly(t, { x, y: 20, z }, { x, y: 6, z });
			expect(hit.contact).not.toBeNull();
			expect(hit.state.position.y).toBeGreaterThan(8);
		}
		// Off its end, it is put back at its own edge, not the hold's.
		const off = fly(t, { x: 3390, y: 60, z: MAIN }, { x: 3405, y: 60, z: MAIN });
		expect(off.state.position.x).toBeLessThan(GROUND.x1);
		expect(off.state.position.x).toBeGreaterThan(GROUND.x1 - 20);
		expect(off.state.position.z).toBe(MAIN);
	});

	it('paves a promenade only where it has one, at its own end (#2806)', () => {
		// Its one cross street is at its west end: everything it paves is a promenade.
		expect(groundSlabs(town(PLACE))).toEqual([]);
		const prom = (t: CityLayout) => {
			const slabs = groundSlabs(t);
			expect(slabs.every((g) => g.kind === 'paving' && g.y1 === KERB)).toBe(true);
			return {
				x0: Math.min(...slabs.map((g) => g.x0)),
				x1: Math.max(...slabs.map((g) => g.x1)),
				z0: Math.min(...slabs.map((g) => g.z0)),
				z1: Math.max(...slabs.map((g) => g.z1))
			};
		};
		// From the last cross street's kerb, as the city's; with no cross street, its own depth.
		const t = town({ ...PLACE, esplanade: 120 });
		expect(prom(t)).toEqual({ ...GROUND, x0: 3036 });
		expect(prom({ ...t, streets: [t.streets[0]!] })).toEqual({ ...GROUND, x0: GROUND.x1 - 120 });
		expect(groundSlabs({ ...town(PLACE), streets: [] })).toEqual([]);
	});

	it('keeps the camera behind a craft over it, however high, and off its street (#2807)', () => {
		const volume = cityVolume(town(PLACE));
		const clearance = HOLD_CLEARANCE.craft;
		const seat = (y: number, eyeY = y + 6): ChaseView => {
			const pivot = { x: 3200, y, z: MAIN };
			return {
				eye: { x: 3170, y: eyeY, z: MAIN },
				target: pivot,
				pivot,
				up: { x: 0, y: 1, z: 0 },
				boomOrientation: { x: 0, y: 0, z: 0, w: 1 }
			};
		};
		// Low over its street, over the height of the hold's ceiling, and far past it.
		for (const y of [30, CITY.ceiling, 3000]) {
			expect(keepInHull(seat(y), volume, clearance)).toEqual(seat(y));
			// Nothing to stop the boom at on its way back or straight up.
			const from = seat(y).target;
			expect(hullCast(volume, clearance)(from, { x: -1, y: 0, z: 0 }, 60)).toBeNull();
			expect(hullCast(volume, clearance)(from, { x: 0, y: 1, z: 0 }, 1000)).toBeNull();
		}
		// Its street is still a floor: an eye under it comes back up, over the town.
		const { eye } = keepInHull(seat(10, -4), volume, clearance);
		expect(eye.y).toBeGreaterThanOrEqual(clearance - 0.01);
		expect(eye.x).toBeGreaterThan(3150);
		// The city's, as it was: under the girders, short of the window's frame.
		const hold = cityVolume(cityLayout(1));
		const underside = CITY.ceiling - CITY.girderDepth;
		expect(hold.depth({ x: 0, y: underside - 3, z: 0 })).toBeCloseTo(3);
		expect(hold.depth({ x: CITY.x1 - 6 - 3, y: 200, z: 0 })).toBeCloseTo(3);
	});

	it('lets a foe walk on past its last street, up to its own edges (#2807)', () => {
		// Two streets each way at its west end: the rest of its ground is past the last street.
		const [main, cross] = town().streets as [Street, Street];
		const last = 3090;
		const t: CityLayout = {
			...town(PLACE),
			streets: [main, { ...main, at: MAIN + 90 }, cross, { ...cross, at: last }],
			buildings: []
		};
		const rules = roamRules(roamWorld(t, cityWorld(t)), undefined, 1, ALERT);
		/** Where a pod that has seen a pilot at `at` walks, from the last street. */
		const walk = (at: Vec3): Vec3[] => {
			const position = { x: last, y: 13, z: MAIN };
			const start = startRoam(
				{
					travelled: 0,
					position,
					before: position,
					orientation: { x: 0, y: 0, z: 0, w: 1 },
					moving: true,
					role: 'tactical',
					health: createHealth('grunt'),
					walker: { stand: 13, grounded: true, stride: 0, hopMs: 5000, earthbound: true }
				},
				rules
			);
			let foe = {
				...start,
				roam: {
					...start.roam!,
					alert: { ...createAlert(), state: 'spotted' as const, sees: true, at, lookMs: 500 }
				}
			};
			const path: Vec3[] = [];
			for (let k = 0; k < 1800; k++) {
				foe = stepRoam(foe, rules, { position: at, afoot: true, forward: null }, STEP_MS)
					.lead as typeof foe;
				path.push(foe.position);
			}
			return path;
		};
		const toward = walk({ x: 3300, y: 0, z: MAIN + 60 });
		expect(Math.max(...toward.map((p) => p.x)), 'on toward the pilot').toBeGreaterThan(last + 40);
		expect(Math.min(...toward.map((p) => p.z)), 'not off toward the hold').toBeGreaterThan(
			MAIN - 20
		);
		// After one off its ground, it stops inside its own edges.
		const off = walk({ x: GROUND.x1 + 150, y: 0, z: GROUND.z1 + 150 });
		expect(Math.max(...off.map((p) => p.x))).toBeGreaterThan(GROUND.x1 - 60);
		expect(Math.max(...off.map((p) => p.x))).toBeLessThan(GROUND.x1);
		expect(Math.max(...off.map((p) => p.z))).toBeLessThan(GROUND.z1);
	});
});
