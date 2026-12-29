import { describe, expect, it } from 'vitest';
import {
	SURFACE_REACH,
	buildingParts,
	groundSurface,
	indoorsAt,
	roofOrGroundUnder,
	surfaceAt
} from './surface';
import { groundTop } from './ground';
import { wallTopAt } from './stairFrame';
import { seeded } from '../breach/random';
import { cityLayout, type CityLayout, type Part } from './layout';
import { gardenRoof, grassAreas } from './grass';
import { footSurface } from '../place/underfoot';
import { townLayout } from '../earth/town';
import { isHomeId } from '../earth/homePrefabs';
import { homeInterior } from '../earth/homeInterior';

const part = (over: Partial<Part>): Part =>
	({ x0: 0, x1: 20, z0: 0, z1: 20, y0: 0, y1: 40, ...over }) as Part;

describe('which surface a hit is on (#225)', () => {
	const tower = [part({})];

	it('is the wall at the side, whatever the height', () => {
		expect(surfaceAt(tower, { x: -0.2, y: 10, z: 10 })).toBe('wall');
		expect(surfaceAt(tower, { x: 20, y: 25, z: 5 })).toBe('wall');
		expect(surfaceAt(tower, { x: 10, y: 39, z: 20.5 })).toBe('wall');
	});

	it('is the roof over the top, near it', () => {
		expect(surfaceAt(tower, { x: 10, y: 40, z: 10 })).toBe('roof');
		expect(surfaceAt(tower, { x: 10, y: 41.5, z: 10 })).toBe('roof');
		expect(surfaceAt(tower, { x: 10, y: 39.7, z: 10 })).toBe('roof');
	});

	it('is neither in the air, or in the street', () => {
		expect(surfaceAt(tower, { x: -30, y: 10, z: 10 })).toBeNull();
		expect(surfaceAt(tower, { x: 10, y: 40 + SURFACE_REACH + 1, z: 10 })).toBeNull();
		expect(surfaceAt([], { x: 0, y: 0, z: 0 })).toBeNull();
	});

	it('takes the nearest of a stepped building’s parts', () => {
		const stepped = [part({ y1: 30 }), part({ x0: 5, x1: 15, z0: 5, z1: 15, y0: 30, y1: 60 })];
		// The lower roof, beside the upper block's foot.
		expect(surfaceAt(stepped, { x: 2, y: 30.2, z: 10 })).toBe('roof');
		// The upper block's wall, above the lower roof.
		expect(surfaceAt(stepped, { x: 5, y: 45, z: 10 })).toBe('wall');
	});

	it('lists a layout’s parts once, flat', () => {
		const layout = {
			buildings: [{ parts: [part({}), part({})] }, { parts: [part({})] }]
		} as unknown as CityLayout;
		expect(buildingParts(layout)).toHaveLength(3);
		expect(buildingParts(layout)).toBe(buildingParts(layout));
	});
});

describe('what the pilot’s foot comes down on (#416)', () => {
	const layout = cityLayout(5);
	const at = (x: number, y: number, z: number) => groundSurface(layout, { x, y, z });
	const areas = grassAreas(layout);
	const park = areas.find((a) => a.kind === 'park')!;
	const median = areas.find((a) => a.kind === 'median' && !a.poly)!;
	const garden = layout.buildings.find((b) => gardenRoof(b))!;
	const roof = gardenRoof(garden)!;
	const bare = layout.buildings.find((b) => b.roof === 'bare' && !b.depot)!.parts.at(-1)!;
	const plaza = layout.open.find((o) => o.kind === 'plaza')!;
	const mid = (r: { x0: number; x1: number; z0: number; z1: number }) => ({
		x: (r.x0 + r.x1) / 2,
		z: (r.z0 + r.z1) / 2
	});
	const boulevard = layout.streets.find((s) => s.median > 0)!;

	it('finds what it tests', () => {
		expect([park, median, roof, bare, plaza, boulevard].every(Boolean)).toBe(true);
	});

	it('is grass on a park, the median and a garden roof', () => {
		const p = mid(park);
		expect(at(p.x, park.y, p.z)).toBe('grass');
		expect(at(p.x, park.y + 6, p.z)).toBe('grass');
		const m = mid(median);
		expect(at(m.x, median.y, m.z)).toBe('grass');
		const r = mid(roof);
		expect(at(r.x, roof.y1, r.z)).toBe('grass');
	});

	it('is concrete on a plaza, the lanes, a bare roof, and up on the highway over the median', () => {
		const q = mid(plaza);
		expect(at(q.x, 0.25, q.z)).toBe('concrete');
		const m = mid(median);
		const lane = boulevard.median / 2 + 4;
		if (boulevard.axis === 'x') expect(at(m.x, 0, m.z + lane)).toBe('concrete');
		else expect(at(m.x + lane, 0, m.z)).toBe('concrete');
		const b = mid(bare);
		expect(at(b.x, bare.y1, b.z)).toBe('concrete');
		expect(at(m.x, 8, m.z)).toBe('concrete');
		// Inside the garden building, floors below the roof.
		const r = mid(roof);
		expect(at(r.x, roof.y1 - 6, r.z)).toBe('concrete');
	});
});

describe('what the pilot’s foot comes down on (#1257)', () => {
	const lot = { x0: -5, x1: 25, z0: -5, z1: 25 };
	const layout = {
		buildings: [{ lot, parts: [part({ y1: 12 })] }],
		medians: [],
		parks: []
	} as unknown as CityLayout;

	it('is indoors on any floor inside a building’s walls, under its roof', () => {
		expect(indoorsAt(layout, { x: 10, y: 0, z: 10 })).toBe(true);
		expect(indoorsAt(layout, { x: 10, y: 8, z: 10 })).toBe(true);
		// On its roof, out on the lot beside it, or in the street: outdoors.
		expect(indoorsAt(layout, { x: 10, y: 12, z: 10 })).toBe(false);
		expect(indoorsAt(layout, { x: -3, y: 0, z: 10 })).toBe(false);
		expect(indoorsAt(layout, { x: 40, y: 0, z: 10 })).toBe(false);
	});

	it('is metal in a lift or a tram car, wherever that is; else indoors; else the ground', () => {
		expect(footSurface(layout, { x: 10, y: 4, z: 10 }, true)).toBe('metal');
		expect(footSurface(layout, { x: 40, y: 0, z: 10 }, true)).toBe('metal');
		expect(footSurface(layout, { x: 10, y: 4, z: 10 })).toBe('indoor');
	});

	it('finds the indoors of a real city', () => {
		const city = cityLayout(7);
		const b = city.buildings.find((x) => !x.bunker && x.parts[0]!.y1 > 10)!;
		const p = b.parts[0]!;
		const mid = { x: (p.x0 + p.x1) / 2, y: p.y0 + 0.1, z: (p.z0 + p.z1) / 2 };
		expect(footSurface(city, mid)).toBe('indoor');
		// On its roof, the ground's own.
		const roof = { ...mid, y: p.y1 + 0.05 };
		expect(footSurface(city, roof)).toBe(groundSurface(city, roof));
	});

	it('sounds wooden inside Earth’s homes (#3456), while plain blocks, roofs and Macross City keep theirs', () => {
		const town = townLayout(7);
		const homeIndex = town.buildings.findIndex((b) => b.prefab && isHomeId(b.prefab.id));
		expect(homeIndex).toBeGreaterThanOrEqual(0);
		const home = town.buildings[homeIndex]!;
		const inside = homeInterior(home, home.prefab!.id as never, homeIndex, town.seed);
		const body = home.parts.at(-1)!;
		const floor0 = {
			x: (body.x0 + body.x1) / 2,
			y: inside.floors[0]!.y,
			z: (body.z0 + body.z1) / 2
		};
		expect(footSurface(town, floor0)).toBe('wood');
		expect(footSurface(town, floor0, true)).toBe('metal');
		// Upper storey of a two-storey home is wood too.
		const twoStorey = town.buildings.findIndex((b, idx) => {
			if (!b.prefab || !isHomeId(b.prefab.id)) return false;
			return homeInterior(b, b.prefab.id, idx, town.seed).floors.length >= 2;
		});
		expect(twoStorey).toBeGreaterThanOrEqual(0);
		const tallHome = town.buildings[twoStorey]!;
		const tallInside = homeInterior(tallHome, tallHome.prefab!.id as never, twoStorey, town.seed);
		const tallBody = tallHome.parts.at(-1)!;
		expect(
			footSurface(town, {
				x: (tallBody.x0 + tallBody.x1) / 2,
				y: tallInside.floors[1]!.y,
				z: (tallBody.z0 + tallBody.z1) / 2
			})
		).toBe('wood');
		// On its roof: outdoors, not wood.
		expect(
			footSurface(town, {
				x: (body.x0 + body.x1) / 2,
				y: body.y1 + 0.5,
				z: (body.z0 + body.z1) / 2
			})
		).not.toBe('wood');
		// A plain block house on Earth keeps indoor.
		const plain = town.buildings.find((b) => !b.prefab)!;
		const pp = plain.parts[0]!;
		expect(
			footSurface(town, {
				x: (pp.x0 + pp.x1) / 2,
				y: pp.y0 + 0.25,
				z: (pp.z0 + pp.z1) / 2
			})
		).toBe('indoor');
	});
});

describe('the floor a loose thing falls to (#2493)', () => {
	const layout = cityLayout(5);
	const parts = buildingParts(layout);
	/** The answer by reading every part in the city: what the grid must match. */
	const scan = (x: number, y: number, z: number) => {
		let floorY = groundTop(layout, x, z);
		for (const p of parts) {
			if (x < p.x0 || x > p.x1 || z < p.z0 || z > p.z1) continue;
			const top = wallTopAt(p, x, z);
			if (top <= y + 0.5 && top > floorY) floorY = top;
		}
		return floorY;
	};

	it('is what a scan of every part finds, on and off roofs and at their edges', () => {
		const random = seeded(2493);
		let roofs = 0;
		for (let i = 0; i < 3000; i++) {
			const p = parts[Math.floor(random() * parts.length)]!;
			const x = p.x0 + (random() * 1.4 - 0.2) * (p.x1 - p.x0);
			const z = p.z0 + (random() * 1.4 - 0.2) * (p.z1 - p.z0);
			const y = random() * (p.y1 + 10);
			const floor = scan(x, y, z);
			if (floor > groundTop(layout, x, z)) roofs++;
			expect(roofOrGroundUnder(layout, { x, y, z })).toBe(floor);
		}
		expect(roofs).toBeGreaterThan(100);
		for (const p of parts)
			for (const x of [p.x0, p.x1])
				for (const z of [p.z0, p.z1])
					expect(roofOrGroundUnder(layout, { x, y: p.y1, z })).toBe(scan(x, p.y1, z));
	});

	it('reads the parts near the point, not the whole city', () => {
		const own = cityLayout(5);
		roofOrGroundUnder(own, { x: 0, y: 0, z: 0 });
		let read = 0;
		for (const p of buildingParts(own)) {
			const x0 = p.x0;
			Object.defineProperty(p, 'x0', { get: () => (read++, x0) });
		}
		const b = buildingParts(own)[0]!;
		const at = { x: (b.x0 + b.x1) / 2, y: b.y1, z: (b.z0 + b.z1) / 2 };
		read = 0;
		roofOrGroundUnder(own, at);
		expect(read).toBeGreaterThan(0);
		expect(read).toBeLessThan(buildingParts(own).length / 10);
	});
});
