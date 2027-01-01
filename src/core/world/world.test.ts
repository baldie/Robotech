import { describe, expect, it } from 'vitest';
import { townLayout } from '../earth/town';
import { cityLayout, withOldProps, type CityLayout } from '../city/layout';
import { levelsOf, macrossCity, stairOf } from '../city/levels';
import { cityProxies, postBoxes, postsByBox } from '../city/biome';
import { footGround } from '../city/ground';
import { dressCity, parkedCars } from '../city/dressing';
import { evacuate } from '../city/evacuation';
import { glazingOf } from '../city/windowSight';
import { hullProxies } from '../collision/sdf1b';
import { roamWorld } from '../guide/roam';
import { mindWorld } from '../mind/world';
import { BIOMES, worldOf } from './biomes';
import { endDoors, endDoorSolids } from '../city/endDoors';
import { holdDress, holdDressSolids, holdWalls } from '../city/holdDress';
import {
	cityDecks,
	cityWorld,
	decksOfWorld,
	deckBoxes,
	footBoxes,
	groundBoxes,
	postsOf,
	solidBoxes,
	standBoxes,
	walkBoxes
} from './city';
import { floorUnder } from './contact';
import { fingerprint as f } from './fingerprint';
import { occluders, ray } from './occlusion';
import { barrierBoxes } from './barriers';
import {
	AFTER_1016,
	AFTER_1482,
	AFTER_1715,
	AFTER_2111,
	GOLDEN,
	PROPS_1045,
	PROPS_1482,
	PROPS_1715,
	PROPS_2111,
	PROPS_2274,
	AFTER_2274,
	AFTER_2545,
	AFTER_2840,
	AFTER_2878,
	PROPS_2840,
	AFTER_3549,
	PROPS_3549,
	AFTER_3778,
	PROPS_3778,
	AFTER_3965,
	PROPS_3965,
	PROPS_4222,
	AFTER_4412,
	PROPS_4412,
	RIVER_CARS_1044
} from './golden';
import { furnitureBoxes, streetPropBoxes } from '../city/solids';
import { LAYER, LAYER_NAMES, type LayerName } from './layers';
import { deckGear, deckGearBox, deckGearSolid, spaceHull } from '../deckGear';
import { spaceWorld } from './space';
import { entries, view } from './world';
import type { Biome } from '../city/pick';

/**
 * #971 S1: one box set per biome, and every old copy of "the world" a view
 * of it. Each old list is pinned by its fingerprint as the old code made it
 * (golden.ts, main ba92434), so a view that drifts by one box, one order or
 * one millimetre fails here.
 */
const old = (layout: CityLayout) => withOldProps(layout);
const LAYOUTS: Record<keyof typeof GOLDEN & `${string}(${number})`, () => CityLayout> = {
	// Straight hold walls (#672's `?hulledge=off`): the city as main ba92434 laid it.
	// The old street props (#1045, `withOldProps`): the golden was taken with them, and is
	// never retaken. The new road surfaces (#1046) add no ground (roadMarks.checks), so
	// they stay on.
	'cityLayout(7)': () => old(cityLayout(7, { hull: false })),
	// Every footbridge #866 laid (#996's `landings` off): the bridges as main ba92434 had them.
	'macrossCity(7)': () => old(macrossCity(7, { hull: false, landings: false })),
	'macrossCity(31)': () => old(macrossCity(31, { hull: false, landings: false }))
};

describe.each(Object.entries(LAYOUTS))('the city world of %s', (name, make) => {
	// River City's cars (#1044): every list with a car in it pinned again with them.
	const golden = {
		...GOLDEN[name as keyof typeof LAYOUTS],
		...AFTER_1016[name as keyof typeof LAYOUTS],
		...RIVER_CARS_1044[name as keyof typeof LAYOUTS],
		// Three of each cassette shop (#1482): more shop roofs flattened.
		...AFTER_1482[name as keyof typeof LAYOUTS],
		// No median tree off its planter (#1715): their trunks gone from the posts.
		...AFTER_1715[name as keyof typeof LAYOUTS],
		// Chamfered building parts carry their corner cut (#2111).
		...AFTER_2111[name as keyof typeof LAYOUTS],
		// Laid-out parks and plazas (#2274): their lawns, trees, planters and seats.
		...AFTER_2274[name as keyof typeof LAYOUTS],
		// The highway's jam turned to face as its side does (#2545).
		...AFTER_2545[name as keyof typeof LAYOUTS],
		// The boulevard's median level with the road (#2840).
		...AFTER_2840[name as keyof typeof LAYOUTS],
		// The planters off the road, the doors and the lamps (#3549).
		...AFTER_3549[name as keyof typeof LAYOUTS],
		// The planters off street trees and benches too (#3778).
		...AFTER_3778[name as keyof typeof LAYOUTS],
		// Tall poles by their drawn shafts (#3965).
		...AFTER_3965[name as keyof typeof LAYOUTS],
		...AFTER_4412[name as keyof typeof LAYOUTS]
	} as (typeof GOLDEN)[keyof typeof LAYOUTS];
	const layout = make();
	const placed = dressCity(layout, { lowPower: false });
	const jam = evacuate(layout, { lowPower: false }, placed).cars;
	// As render/city/biome builds it: the jams, the hold dressed, the props' posts. The
	// roads' closed doors (#863) came after the golden: off here, checked on their own below.
	// The tram's two tracks (#1016) too: off here, as the line was.
	const shut = { endDoors: false, tramStairs: false, twinTracks: false } as const;
	const world = cityWorld(layout, { extraCars: jam, placements: [...placed, ...jam], ...shut });

	it('gives the machines the same solids: proxies, with and without cars or dressing', () => {
		expect(f(cityProxies(layout, [], shut))).toBe(golden.proxies);
		expect(f(solidBoxes(cityWorld(layout, shut)))).toBe(golden.proxies);
		expect(f(solidBoxes(world))).toBe(golden.proxiesJam);
		expect(f(solidBoxes(world, { cars: false }))).toBe(golden.solid);
		expect(f(cityProxies(layout, jam, { cars: false, ...shut }))).toBe(golden.solid);
		expect(f(cityProxies(layout, jam, { holdDress: false, ...shut }))).toBe(golden.undressed);
		// The scorch, hole and crack kits' list (render/city/*Kit).
		expect(f(cityProxies(layout, [], { cars: false, ...shut }))).toBe(golden.scorch);
	});

	it('adds each tram station’s stair (#932) as solid structure: its steps, landings and posts', () => {
		const tram = levelsOf(layout).tram;
		const stairs = tram
			? tram.stations
					.map((s) => stairOf(tram, s))
					.reduce((n, st) => n + st.steps.length + st.landings.length + st.posts.length, 0)
			: 0;
		expect(view(cityWorld(layout), LAYER.STRUCTURE)).toHaveLength(
			view(cityWorld(layout, { tramStairs: false }), LAYER.STRUCTURE).length + stairs
		);
	});

	it('makes each tram stair landing (#932) stop fire and sight, and floor a walker (#971)', () => {
		const tram = levelsOf(layout).tram;
		if (!tram) return;
		const o = occluders(cityWorld(layout));
		for (const s of tram.stations)
			for (const p of stairOf(tram, s).landings) {
				const x = (p.x0 + p.x1) / 2;
				const z = (p.z0 + p.z1) / 2;
				for (const use of ['playerRound', 'enemyRound', 'enemySight', 'lock'] as const)
					expect(ray(o, { x, y: p.y + 4, z }, { x, y: p.y - 4, z }, use), use).not.toBeNull();
				expect(floorUnder(o, x, z, p.y)).toBeCloseTo(p.y, 6);
			}
	});

	it('adds the roads’ closed doors (#863) as solid structure, just before the hold’s slabs', () => {
		const walls = holdWalls();
		const doors = endDoorSolids(walls, endDoors(layout, walls));
		expect(doors.length).toBeGreaterThan(0);
		const open = cityWorld(layout, { endDoors: false });
		const sealed = cityWorld(layout);
		expect(view(sealed, LAYER.STRUCTURE)).toHaveLength(
			view(open, LAYER.STRUCTURE).length + doors.length
		);
		// The hold's dressing gives way at the street doors, and only there.
		expect(view(sealed, LAYER.HOLD_DRESS)).toHaveLength(holdDressSolids(holdDress(layout)).length);
		expect(view(sealed, LAYER.HOLD_DRESS).length).toBeLessThanOrEqual(
			view(open, LAYER.HOLD_DRESS).length
		);
	});

	it('gives fire and sight the same decks (#934)', () => {
		expect(f(view(world, LAYER.DECK))).toBe(golden.decks);
		expect(f(deckBoxes(layout, shut))).toBe(golden.decks);
		expect(f(cityDecks(layout, shut).boxes)).toBe(golden.decks);
		expect(f(decksOfWorld(world).boxes)).toBe(golden.decks);
	});

	it('gives the pilot the same ground, posts and walls', () => {
		expect(f(groundBoxes(world))).toBe(golden.ground);
		expect(groundBoxes(world)).toEqual(footGround(layout));
		expect(f(view(world, LAYER.POST))).toBe(golden.posts);
		expect(view(world, LAYER.POST)).toEqual(postBoxes([...placed, ...jam]));
		const proxies = solidBoxes(world);
		const posts = view(world, LAYER.POST);
		// render/city/biome's footProxies and standSolids, as they were composed; the
		// pilot's then gained the street dressing (#1012), after the posts, and the
		// footbridges walkable (#996): their decks and rails for the machines' block.
		const dressing = view(world, LAYER.DRESSING);
		expect(dressing.length).toBeGreaterThan(0);
		expect(dressing).toEqual([
			...streetPropBoxes(layout.props),
			...furnitureBoxes([...placed, ...jam])
		]);
		expect(footBoxes(world)).toEqual([...walkBoxes(world), ...posts, ...dressing]);
		const rails = new Set(view(world, LAYER.RAILS));
		const ways = view(world, LAYER.FOOTWAY);
		expect(walkBoxes(world)).toEqual(
			world.boxes
				.map((e) => e.box)
				.filter((b) => (proxies.includes(b) && !rails.has(b)) || ways.includes(b))
		);
		// Each footbridge's deck and two rails, and the rails the pilot walks against (#1089).
		expect(ways.length).toBe(
			layout.bridges.length * 3 + barrierBoxes(layout, { tramStairs: false }).length
		);
		expect(standBoxes(world)).toEqual([...proxies.slice(0, -6), ...posts]);
		const map = postsOf(world);
		expect([...map.keys()]).toEqual(posts);
		expect([...map.values()]).toEqual([...postsByBox([...placed, ...jam]).values()]);
	});

	it('gives the roam brain and the learned minds the same world', () => {
		const roam = roamWorld(layout, cityWorld(layout, shut));
		expect(f(roam.buildings)).toBe(golden.roamBuildings);
		expect(f(roam.lows)).toBe(golden.roamLows);
		expect(f(roam.decks?.boxes)).toBe(golden.roamDecks);
		expect(f(roam.cars)).toBe(golden.roamCars);
		const mind = mindWorld(layout);
		expect(f(mind.solids)).toBe(golden.mindSolids);
		expect(f(mind.decks?.boxes)).toBe(golden.mindDecks);
		expect(f(mind.bounds)).toBe(golden.mindBounds);
	});

	it('shares its boxes: every view holds the world’s own objects, never copies', () => {
		const own = new Set(world.boxes.map((e) => e.box));
		for (const list of [
			solidBoxes(world),
			solidBoxes(world, { cars: false }),
			footBoxes(world),
			standBoxes(world),
			groundBoxes(world),
			view(world, LAYER.DECK)
		])
			for (const b of list) expect(own.has(b)).toBe(true);
	});

	it('glazes every building part, building by building, part by part', () => {
		const glazed = entries(world, LAYER.GLASS).map((e) => [e.building, e.part]);
		expect(glazed).toEqual(glazingOf(layout).flatMap((parts, b) => parts.map((_, k) => [b, k])));
		expect(entries(world, LAYER.BUILDING)).toEqual(entries(world, LAYER.GLASS));
	});

	it('tags the layout’s cars and the jams apart', () => {
		const cars = entries(world, LAYER.CAR);
		expect(cars.filter((e) => !e.jam).map((e) => e.placement)).toEqual(parkedCars(layout));
		expect(cars.filter((e) => e.jam).map((e) => e.placement)).toEqual(jam);
	});
});

describe.each(Object.entries(LAYOUTS))(
	'the city world of %s with the EH98 street props (#1045)',
	(name, make) => {
		const pinned = {
			...PROPS_1045[name as keyof typeof LAYOUTS],
			...PROPS_1482[name as keyof typeof LAYOUTS],
			...PROPS_1715[name as keyof typeof LAYOUTS],
			...PROPS_2111[name as keyof typeof LAYOUTS],
			...PROPS_2274[name as keyof typeof LAYOUTS],
			...PROPS_2840[name as keyof typeof LAYOUTS],
			...PROPS_3549[name as keyof typeof LAYOUTS],
			...PROPS_3778[name as keyof typeof LAYOUTS],
			...PROPS_3965[name as keyof typeof LAYOUTS],
			...PROPS_4222[name as keyof typeof LAYOUTS],
			...PROPS_4412[name as keyof typeof LAYOUTS],
			// The jam's turned cars (#2545).
			proxiesJam: AFTER_2545[name as keyof typeof LAYOUTS].proxiesJam
		};
		const layout: CityLayout = { ...make() };
		delete (layout as { oldProps?: true }).oldProps;
		const placed = dressCity(layout, { lowPower: false });
		const jam = evacuate(layout, { lowPower: false }, placed).cars;
		const shut = { endDoors: false, tramStairs: false, twinTracks: false } as const;
		const world = cityWorld(layout, { extraCars: jam, placements: [...placed, ...jam], ...shut });

		it('pins the posts and the street dressing the new props make, each the boxes of what is placed', () => {
			expect(view(world, LAYER.POST)).toEqual(postBoxes([...placed, ...jam]));
			expect({
				posts: f(view(world, LAYER.POST)),
				dressing: f(view(world, LAYER.DRESSING)),
				proxiesJam: f(solidBoxes(world))
			}).toEqual(pinned);
		});
	}
);

describe('the space world', () => {
	it('is the SDF-1 hull, sealed and open, the same boxes the run grazes', () => {
		const sealed = view(spaceWorld(), LAYER.HULL);
		const open = view(spaceWorld(), LAYER.HULL_OPEN);
		// The ship first, then the hardware standing on the Prometheus's deck (#2457), the same in both.
		const hull = hullProxies();
		const ship = hull.sealed.length;
		const gear = deckGear().filter(deckGearSolid).map(deckGearBox);
		expect(sealed.slice(ship)).toEqual(gear);
		expect(open.slice(hull.open.length)).toEqual(gear);
		expect(sealed).toEqual(spaceHull().sealed);
		hull.sealed.forEach((b, i) => expect(sealed[i]).toBe(b));
		hull.open.forEach((b, i) => expect(open[i]).toBe(b));
		expect(f(sealed.slice(0, ship))).toBe(AFTER_2878.sealed);
		expect(f(open.slice(0, hull.open.length))).toBe(AFTER_2878.open);
	});
});

/**
 * The layers each biome's world must hold. A `Record` over `Biome`: a new
 * biome fails to compile until it is listed here, and then has to pass
 * every check below.
 */
const LAYERS_OF: Record<Biome, readonly LayerName[]> = {
	space: ['HULL', 'HULL_OPEN'],
	city: [
		'BUILDING',
		'GLASS',
		'DECK',
		'STRUCTURE',
		'CAR',
		'HOLD_DRESS',
		'HOLD',
		'GROUND',
		'RAILS',
		'FOOTWAY',
		// The planters (#1012): on every city's street, placements or none.
		'DRESSING'
	],
	// The town (#2889): its houses and cars, its garages (#2902) and the mesa on the way in (#2905), its
	// ground and what ends it. Nothing of the ship's.
	earth: ['BUILDING', 'GLASS', 'STRUCTURE', 'CAR', 'HOLD', 'DRESSING']
};

describe.each(BIOMES)('every biome: the %s world', (biome) => {
	const world = worldOf(biome, biome === 'earth' ? townLayout(7) : macrossCity(7));
	const known = LAYER_NAMES.reduce((m, n) => m | LAYER[n], 0);

	it('is the biome’s, with boxes, every one tagged by known layers and finite', () => {
		expect(world.biome).toBe(biome);
		expect(world.boxes.length).toBeGreaterThan(0);
		for (const e of world.boxes) {
			expect(e.layers).toBeGreaterThan(0);
			expect(e.layers & ~known).toBe(0);
			for (const v of [e.box.center, e.box.half])
				expect(Number.isFinite(v.x + v.y + v.z)).toBe(true);
		}
	});

	it('holds each layer it should, and no other', () => {
		const has = new Set(LAYER_NAMES.filter((n) => world.boxes.some((e) => e.layers & LAYER[n])));
		expect([...has].sort()).toEqual([...LAYERS_OF[biome]].sort());
	});

	it('has bounds that hold what they clamp', () => {
		const b = world.bounds;
		for (const p of [
			{ x: 0, y: 30, z: 0 },
			{ x: -1e5, y: -50, z: 1e5 },
			{ x: 1e5, y: 1e4, z: -1e5 }
		]) {
			const q = b.clamp(p, 2);
			expect(q.y).toBeGreaterThanOrEqual(b.floorAt(q.x, q.z));
			expect(q.y).toBeLessThanOrEqual(b.ceilingAt(q.x, q.z));
			expect(b.clamp(q, 2)).toBe(q);
			if (b.inside(p, 2)) expect(q).toBe(p);
		}
	});
});
