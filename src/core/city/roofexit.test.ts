// Open-well stairs and the way up onto the roof (#409). David: "buildings can
// also have open well stairs going from 1 floor to the next. I also want to
// have rooftop exits for the enclosed stairwells." These hold the layout to
// that: the headhouse the city draws on a roof is the stair core's own, the
// stair climbs into it, its door opens onto clear roof inside a parapet or a
// rail; and every open well stands clear of the walls on both its floors.
import { describe, expect, it } from 'vitest';
import { cityProxies } from './biome';
import { interiorFor, LIFT, SLAB, type Interior, type Rect } from './interior';
import { cityLayout } from './layout';
import { macrossCity } from './levels';
import { edgeRails, ROOF_DIMS } from './roofs';
import { HEADHOUSE, ROOF_ACCESS_FROM, roofAccess } from './stairFrame';
import { createFootWorld } from '../onfoot/world';
import { createPilot, PILOT } from '../onfoot/pilot';
import { upFlight, walkTo, type Waypoint } from '../onfoot/walk';

const city = cityLayout(1);
const all: Interior[] = city.buildings.map((_, i) => interiorFor(city, i));

const overlap = (p: Rect, q: Rect, pad = 0) =>
	p.x0 < q.x1 + pad && q.x0 < p.x1 + pad && p.z0 < q.z1 + pad && q.z0 < p.z1 + pad;

describe('the roof the stair comes out on (#409)', () => {
	it('gives a good share of the tall, open roofs a way up, and none of the rest', () => {
		const exits = all.filter((i) => i.roof);
		expect(exits.length).toBeGreaterThan(city.buildings.length * 0.2);
		for (const inside of exits) {
			const b = city.buildings[inside.id]!;
			const top = b.parts.at(-1)!;
			// Glass roofs and round towers' flat tops too (#1259); never a dome, a pad or a slope.
			expect(['plant', 'bare', 'garden', 'glass']).toContain(b.roof);
			expect(['box', 'chamfer', 'cylinder']).toContain(top.shape);
			expect(top.y1 - b.parts[0]!.y0).toBeGreaterThanOrEqual(ROOF_ACCESS_FROM);
		}
	});

	it('stands the city’s headhouse exactly on the stair core, one per way up', () => {
		const houses = city.props.filter((p) => p.kind === 'headhouse');
		expect(houses).toHaveLength(all.filter((i) => i.roof).length);
		for (const inside of all) {
			if (!inside.roof) continue;
			const c = inside.stair.core;
			expect(inside.roof.house).toEqual(c);
			const p = houses.find(
				(h) => Math.abs(h.x - (c.x0 + c.x1) / 2) < 1e-9 && Math.abs(h.z - (c.z0 + c.z1) / 2) < 1e-9
			);
			expect(p, `building ${inside.id}`).toBeDefined();
			expect(p!.y).toBe(city.buildings[inside.id]!.parts.at(-1)!.y1);
			expect(p!.height).toBe(HEADHOUSE);
			// Its door faces the way the interior's does.
			expect(Math.sin(p!.yaw)).toBeCloseTo(inside.roof.door.out[0], 9);
			expect(Math.cos(p!.yaw)).toBeCloseTo(inside.roof.door.out[1], 9);
		}
	});

	it('keeps the roof’s machinery off the headhouse and the roof before its door', () => {
		for (const [id, b] of city.buildings.entries()) {
			const access = roofAccess(city.seed, id, b);
			if (!access) continue;
			const top = b.parts.at(-1)!;
			for (const p of city.props) {
				if (p.y !== top.y1 || p.x < top.x0 || p.x > top.x1 || p.z < top.z0 || p.z > top.z1)
					continue;
				const dims = (ROOF_DIMS as Record<string, { hx: number; hz: number }>)[p.kind];
				if (!dims) continue;
				const turned = Math.abs(Math.sin(p.yaw)) > 0.5;
				const hx = (turned ? dims.hz : dims.hx) * p.size,
					hz = (turned ? dims.hx : dims.hz) * p.size;
				const r = { x0: p.x - hx, x1: p.x + hx, z0: p.z - hz, z1: p.z + hz };
				expect(overlap(r, access.house), `building ${id}: a ${p.kind}`).toBe(false);
				expect(overlap(r, access.apron), `building ${id}: a ${p.kind}`).toBe(false);
			}
			// And no random stair housing beside the real one.
			expect(
				city.props.some(
					(p) =>
						p.kind === 'housing' &&
						p.y === top.y1 &&
						p.x > top.x0 &&
						p.x < top.x1 &&
						p.z > top.z0 &&
						p.z < top.z1
				)
			).toBe(false);
		}
	});

	it('stands a glass roof’s skylight beside the headhouse, clear of it and its apron (#1259)', () => {
		const glass = all.filter((i) => i.roof && city.buildings[i.id]!.roof === 'glass');
		expect(glass.length).toBeGreaterThan(0);
		for (const inside of glass) {
			const b = city.buildings[inside.id]!;
			const top = b.parts.at(-1)!;
			const access = roofAccess(city.seed, inside.id, b)!;
			const skies = city.props.filter(
				(p) =>
					p.kind === 'skylight' &&
					p.y === top.y1 &&
					p.x > top.x0 &&
					p.x < top.x1 &&
					p.z > top.z0 &&
					p.z < top.z1
			);
			expect(skies, `building ${inside.id}`).toHaveLength(1);
			const p = skies[0]!;
			expect(p.size).toBeGreaterThanOrEqual(3 - 1e-9);
			// Its frame, the glass and a walk round it, off the headhouse and the roof before its door.
			const r = p.size * 0.75;
			const box = { x0: p.x - r, x1: p.x + r, z0: p.z - r, z1: p.z + r };
			expect(overlap(box, access.house, 0.7), `building ${inside.id}`).toBe(false);
			expect(overlap(box, access.apron, 0.7), `building ${inside.id}`).toBe(false);
			// And a pilot up there runs into it, not through it.
			const solid = inside.roof!.boxes.some(
				(q) =>
					Math.abs(q.center.x - p.x) < 1e-9 &&
					Math.abs(q.center.z - p.z) < 1e-9 &&
					Math.abs(q.half.x - p.size / 2) < 1e-9
			);
			expect(solid, `building ${inside.id}`).toBe(true);
		}
	});

	it('climbs one more storey, through the top floor’s ceiling, to land at the roof', () => {
		for (const inside of all) {
			const roof = inside.roof;
			const top = inside.floors.at(-1)!;
			if (!roof) {
				expect(top.ceilingHole).toBeNull();
				continue;
			}
			const b = city.buildings[inside.id]!;
			expect(roof.y).toBeCloseTo(b.parts.at(-1)!.y1 + LIFT, 9);
			expect(roof.y).toBeCloseTo(top.ceiling + SLAB, 9);
			expect(inside.stair.levels.at(-1)).toBe(roof.y);
			// Its hole is over the last flight, which comes up through it (#533).
			const h = top.ceilingHole!;
			const last = inside.stair.flights.at(-1)!;
			for (const p of [last.from, last.to])
				expect(
					p[0] >= h.x0 - 1e-6 && p[0] <= h.x1 + 1e-6 && p[1] >= h.z0 - 1e-6 && p[1] <= h.z1 + 1e-6
				).toBe(true);
			// The headhouse's walls stand on the roof and run to its ceiling, under the city's top.
			for (const w of roof.walls) {
				expect(w.y0).toBe(roof.y);
				expect(w.y1).toBe(roof.ceiling);
			}
			expect(roof.ceiling).toBeLessThan(b.parts.at(-1)!.y1 + HEADHOUSE);
			expect(roof.ceiling - roof.y).toBeGreaterThan(2.6);
			// Its door is in the headhouse's face, at the roof.
			expect(roof.door.y0).toBe(roof.y);
			expect(roof.door.street).toBe(false);
		}
	});

	it('rings the roof: a parapet, or a rail that closes on itself', () => {
		for (const inside of all) {
			if (!inside.roof) continue;
			const b = city.buildings[inside.id]!;
			expect(inside.roof.edge).toBe(b.parapet ? 'parapet' : 'rail');
			if (b.parapet) continue;
			const top = b.parts.at(-1)!;
			const rails = city.props.filter(
				(p) =>
					p.kind === 'rail' &&
					p.y === top.y1 &&
					p.x > top.x0 &&
					p.x < top.x1 &&
					p.z > top.z0 &&
					p.z < top.z1
			);
			// One a side of the roof's outline: 4, 8 cut corners, or a round top's facets (#1259).
			expect(rails.length).toBe(edgeRails(top).length);
			// End to end, the rails come back to where they started.
			const ends = rails.flatMap((r) => {
				const dx = (Math.cos(r.yaw) * r.size) / 2,
					dz = (-Math.sin(r.yaw) * r.size) / 2;
				return [
					[r.x - dx, r.z - dz],
					[r.x + dx, r.z + dz]
				];
			});
			for (const [x, z] of ends)
				expect(
					ends.filter(([u, w]) => Math.hypot(u! - x!, w! - z!) < 1e-6).length,
					`building ${inside.id}`
				).toBe(2);
		}
	});
});

describe('open-well stairs (#409)', () => {
	const wells = all.flatMap((inside) => inside.wells.map((w) => ({ inside, w })));

	it('puts one in about half the buildings, now and then two', () => {
		const withWell = all.filter((i) => i.wells.length).length;
		expect(withWell).toBeGreaterThan(all.length * 0.3);
		expect(withWell).toBeLessThan(all.length * 0.65);
		expect(all.some((i) => i.wells.length === 2)).toBe(true);
	});

	it('joins two floors one storey apart, with a riser a person climbs', () => {
		for (const { inside, w } of wells) {
			const lower = inside.floors[w.lower]!,
				upper = inside.floors[w.upper]!;
			expect(w.upper).toBe(w.lower + 1);
			expect(upper.level).toBe(lower.level + 1);
			expect(upper.part).toBe(lower.part);
			expect(w.flights[0]!.y0).toBe(lower.y);
			expect(w.flights[1]!.y1).toBe(upper.y);
			for (const f of w.flights) {
				const rise = (f.y1 - f.y0) / f.steps;
				expect(rise).toBeGreaterThan(0.15);
				expect(rise).toBeLessThan(0.21);
				expect(f.open).toBe(true);
			}
		}
	});

	it('stands clear of every wall and column on both floors, of the core, and of the spine', () => {
		for (const { inside, w } of wells)
			for (const k of [w.lower, w.upper]) {
				const f = inside.floors[k]!;
				for (const p of f.walls) {
					const t = p.thickness / 2;
					const r = {
						x0: Math.min(p.a[0], p.b[0]) - t,
						x1: Math.max(p.a[0], p.b[0]) + t,
						z0: Math.min(p.a[1], p.b[1]) - t,
						z1: Math.max(p.a[1], p.b[1]) + t
					};
					expect(overlap(r, w.footprint), `building ${inside.id} floor ${k}`).toBe(false);
				}
				for (const [x, z] of f.columns)
					expect(overlap({ x0: x - 0.3, x1: x + 0.3, z0: z - 0.3, z1: z + 0.3 }, w.footprint)).toBe(
						false
					);
				expect(overlap(inside.stair.core, w.footprint, 0.5)).toBe(false);
			}
	});

	it('cuts its hole out of the upper floor and the lower one’s ceiling, and lights none of it', () => {
		for (const { inside, w } of wells) {
			const lower = inside.floors[w.lower]!,
				upper = inside.floors[w.upper]!;
			const mid = { x: (w.hole.x0 + w.hole.x1) / 2, z: (w.hole.z0 + w.hole.z1) / 2 };
			const slab = (f: typeof upper, y: number) =>
				f.boxes.some(
					(b) =>
						Math.abs(b.center.y - y) < b.half.y &&
						Math.abs(b.center.x - mid.x) < b.half.x &&
						Math.abs(b.center.z - mid.z) < b.half.z
				);
			expect(slab(upper, upper.y - 0.1)).toBe(false);
			expect(slab(lower, lower.y - 0.1)).toBe(true);
			expect(lower.lights.some((l) => overlap(l, w.hole))).toBe(false);
		}
	});

	it('rails both sides of each flight, round the landing, and round the hole', () => {
		for (const { w } of wells) {
			expect(w.rails.filter((r) => r.y0 === r.y1 && r.y0 === w.landing.y)).toHaveLength(3);
			expect(w.rails.filter((r) => r.y0 !== r.y1)).toHaveLength(4);
			expect(w.rails.filter((r) => r.y0 === r.y1 && r.y0 === w.flights[1]!.y1)).toHaveLength(4);
		}
	});
});

describe('on foot, up the stairs and out onto the roof (#409)', () => {
	const layout = macrossCity(1);
	const world = createFootWorld(layout, cityProxies(layout));
	// The first building that fits, built on demand: building every interior costs seconds.
	const pick = (want: (i: Interior) => boolean): Interior => {
		for (let i = 0; i < layout.buildings.length; i++) {
			const inside = world.interior(i);
			if (want(inside)) return inside;
		}
		throw new Error('no building fits');
	};

	it('climbs from the top floor into the headhouse, out of its door, and is held by the edge', () => {
		const inside = pick((i) => i.roof !== null && i.roof.edge === 'rail' && i.floors.length >= 6);
		const roof = inside.roof!;
		const st = inside.stair;
		const topY = st.levels.at(-2)!;
		const door = {
			x: (roof.door.a[0] + roof.door.b[0]) / 2,
			z: (roof.door.a[1] + roof.door.b[1]) / 2
		};
		const out = { x: door.x + roof.door.out[0] * 2, z: door.z + roof.door.out[1] * 2 };
		// The last flight comes up straight at the headhouse's door (#533).
		const path: Waypoint[] = [
			...upFlight(st.door, st.flights.at(-1)!).slice(1),
			{ x: door.x - roof.door.out[0] * 0.8, z: door.z - roof.door.out[1] * 0.8 },
			out
		];
		const start = createPilot({ x: st.door[0], y: topY, z: st.door[1] }, 0);
		const up = walkTo(start, path, world, PILOT);
		expect(up.reached).toBe(path.length);
		expect(up.pilot.position.y).toBeCloseTo(roof.y, 3);
		expect(up.lowest).toBeGreaterThanOrEqual(topY - 1e-6);
		// Run at the edge every way but back in at the door: the rail holds.
		for (const [dx, dz] of [
			[1, 0],
			[-1, 0],
			[0, 1],
			[0, -1]
		] as const) {
			if (dx * roof.door.out[0] + dz * roof.door.out[1] < -0.5) continue;
			const run = walkTo(up.pilot, [{ x: out.x + dx * 300, z: out.z + dz * 300 }], world, PILOT, {
				seconds: 20
			});
			expect(run.pilot.position.y).toBeCloseTo(roof.y, 3);
			expect(run.lowest).toBeGreaterThanOrEqual(roof.y - 1e-6);
		}
		// And back in, down to the top floor.
		const down = [...path].reverse().slice(1);
		const back = walkTo(up.pilot, down, world, PILOT);
		expect(back.reached).toBe(down.length);
		expect(back.pilot.position.y).toBeCloseTo(topY, 3);
	});

	it('walks up an open well from one floor to the next', () => {
		const inside = pick((i) => i.wells.some((w) => w.lower > 0));
		const w = inside.wells.find((w) => w.lower > 0)!;
		const [f0, f1] = w.flights as [(typeof w.flights)[0], (typeof w.flights)[0]];
		const lower = inside.floors[w.lower]!;
		// Start on the lower floor a little before the first flight's foot.
		const d = [f0.to[0] - f0.from[0], f0.to[1] - f0.from[1]];
		const l = Math.hypot(d[0]!, d[1]!);
		const before = { x: f0.from[0] - (d[0]! / l) * 1, z: f0.from[1] - (d[1]! / l) * 1 };
		const off = { x: f1.to[0] - (d[0]! / l) * 1, z: f1.to[1] - (d[1]! / l) * 1 };
		const path: Waypoint[] = [
			{ x: f0.from[0], z: f0.from[1] },
			{ x: f0.to[0], z: f0.to[1] },
			{ x: f1.from[0], z: f1.from[1] },
			{ x: f1.to[0], z: f1.to[1] },
			off
		];
		const start = createPilot({ ...before, y: lower.y }, 0);
		const up = walkTo(start, path, world, PILOT);
		expect(up.reached).toBe(path.length);
		expect(up.pilot.position.y).toBeCloseTo(inside.floors[w.upper]!.y, 3);
		expect(up.lowest).toBeGreaterThanOrEqual(lower.y - 1e-6);
	});
});
