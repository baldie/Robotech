import { describe, expect, it } from 'vitest';
import { facadeGlass } from './facade';
import {
	createInteriors,
	GROUND,
	interiorFor,
	pickInteriorView,
	STOREY,
	type Interior
} from './interior';
import { cityLayout, type CityLayout } from './layout';

const city = cityLayout(1);
const every = (layout: CityLayout) => layout.buildings.map((_, i) => interiorFor(layout, i));
const all = every(city);

const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) < eps;

/** Is the point inside the box (by its own axes)? Boxes here are upright, turned about y only. */
function inBox(
	b: Interior['floors'][number]['boxes'][number],
	p: { x: number; y: number; z: number }
) {
	const q = b.orientation;
	// Undo a turn about +y: angle from the quaternion.
	const yaw = 2 * Math.atan2(q.y, q.w);
	const dx = p.x - b.center.x,
		dz = p.z - b.center.z;
	const c = Math.cos(-yaw),
		s = Math.sin(-yaw);
	const lx = c * dx + s * dz,
		lz = -s * dx + c * dz;
	return (
		Math.abs(lx) <= b.half.x && Math.abs(p.y - b.center.y) <= b.half.y && Math.abs(lz) <= b.half.z
	);
}

describe('interiorFor', () => {
	it('is the same interior for the same city and building, and leaves the city alone', () => {
		expect(interiorFor(cityLayout(1), 5)).toEqual(all[5]);
		// Interiors draw from their own stream: the exteriors do not move.
		expect(cityLayout(1)).toEqual(city);
	});

	it('mixes floor plans: within a tall building, and across the city', () => {
		const plans = new Set(all.flatMap((i) => i.floors.map((f) => f.plan)));
		for (const p of ['lobby', 'shops', 'open', 'corridor', 'offices', 'hall'] as const)
			expect(plans, p).toContain(p);
		const tall = all.filter((i) => i.floors.length >= 8);
		expect(tall.length).toBeGreaterThan(5);
		const mixed = tall.filter((i) => new Set(i.floors.slice(1).map((f) => f.plan)).size > 1);
		expect(mixed.length / tall.length).toBeGreaterThan(0.5);
	});

	it('differs inside from one city to the next', () => {
		const other = every(cityLayout(2));
		const sig = (list: Interior[]) => list.map((i) => i.floors.map((f) => f.plan).join()).join('|');
		expect(sig(other)).not.toEqual(sig(all));
	});

	it('stacks a floor per storey inside the building, from the street up', () => {
		for (const [id, inside] of all.entries()) {
			const b = city.buildings[id]!;
			expect(inside.floors[0]!.y).toBe(GROUND);
			const top = Math.max(...b.parts.map((p) => p.y1));
			for (const f of inside.floors) {
				expect(f.ceiling).toBeGreaterThan(f.y + 2.5);
				expect(f.ceiling).toBeLessThanOrEqual(top);
				const part = b.parts[f.part]!;
				expect(f.y).toBeGreaterThanOrEqual(part.y0);
				expect(f.ceiling).toBeLessThanOrEqual(part.y1);
			}
			// Each floor above the last, never overlapping.
			for (let k = 1; k < inside.floors.length; k++)
				expect(inside.floors[k]!.y).toBeGreaterThan(inside.floors[k - 1]!.ceiling);
		}
	});

	it('has tall and short buildings alike', () => {
		const counts = all.map((i) => i.floors.length);
		expect(Math.min(...counts)).toBeLessThanOrEqual(4);
		expect(Math.max(...counts)).toBeGreaterThanOrEqual(15);
	});

	it('runs a stair from the ground floor to the top one, a flight pair per storey', () => {
		for (const inside of all) {
			const { stair, floors } = inside;
			expect(stair.levels[0]).toBe(GROUND);
			expect(stair.levels.at(-1)).toBeCloseTo(floors.at(-1)!.y, 6);
			expect(stair.flights).toHaveLength((stair.levels.length - 1) * 2);
			for (const f of stair.flights) {
				const rise = (f.y1 - f.y0) / f.steps;
				expect(rise).toBeGreaterThan(0.15);
				expect(rise).toBeLessThan(0.21);
			}
			// The core stands inside every floor it serves.
			for (const f of floors) {
				for (const [x, z] of [
					[stair.core.x0, stair.core.z0],
					[stair.core.x1, stair.core.z1]
				] as const)
					expect(insidePoly(f.outline, x, z), `building ${inside.id}`).toBe(true);
			}
		}
	});

	it('opens a hole over the stair in every floor it climbs to, and a door into the core on each', () => {
		for (const inside of all) {
			inside.floors.forEach((f, k) => {
				if (k > 0) expect(f.floorHole).not.toBeNull();
				if (k < inside.floors.length - 1) expect(f.ceilingHole).not.toBeNull();
				const core = f.walls.filter((w) => w.kind === 'core');
				expect(core).toHaveLength(5);
				expect(core.flatMap((w) => w.gaps)).toHaveLength(1);
			});
		}
	});

	it('cuts windows exactly where the facade is glass', () => {
		for (const inside of all.slice(0, 60)) {
			const b = city.buildings[inside.id]!;
			for (const f of inside.floors) {
				const part = b.parts[f.part]!;
				for (const w of f.perimeter) {
					for (const g of w.glass) {
						const u = w.u0 + ((g.u0 + g.u1) / 2) * w.uScale;
						const y = (g.y0 + g.y1) / 2;
						expect(facadeGlass(part.facade, part.shops, u, y, w.faceTop)).toBe(true);
					}
				}
			}
		}
	});

	it('puts windows at different heights: not every building glazes every storey alike', () => {
		const sills = new Set<number>();
		for (const inside of all)
			for (const f of inside.floors.slice(1))
				for (const w of f.perimeter)
					for (const g of w.glass) sills.add(Math.round((g.y0 - f.y) * 10) / 10);
		expect(sills.size).toBeGreaterThanOrEqual(4);
	});

	it('gives every building a door onto a street', () => {
		for (const inside of all) {
			expect(inside.doors.length, `building ${inside.id}`).toBeGreaterThan(0);
			for (const d of inside.doors) {
				expect(d.street).toBe(true);
				expect(d.y0).toBe(GROUND);
				expect(d.y1 - d.y0).toBeGreaterThanOrEqual(2.2);
				// It sits on the ground floor's perimeter, as a hole in a wall facing out.
				const ground = inside.floors[0]!;
				expect(ground.perimeter.some((w) => w.doors.length > 0)).toBe(true);
			}
		}
	});

	it('lines shop units up with the shopfront bays, each with its own street door', () => {
		const shops = all.filter((i) => i.floors[0]!.plan === 'shops');
		expect(shops.length).toBeGreaterThan(10);
		for (const inside of shops) {
			const units = inside.floors[0]!.walls.filter((w) => w.kind === 'unit');
			expect(units.length).toBeGreaterThan(0);
			expect(inside.doors.filter((d) => d.shop).length).toBeGreaterThan(0);
		}
	});

	it('keeps every partition inside its floor', () => {
		for (const inside of all)
			for (const f of inside.floors)
				for (const w of f.walls) {
					expect(insidePoly(f.outline, w.a[0], w.a[1], -0.01)).toBe(true);
					expect(insidePoly(f.outline, w.b[0], w.b[1], -0.01)).toBe(true);
					for (const g of w.gaps) {
						expect(g.from).toBeGreaterThanOrEqual(0);
						expect(g.to).toBeLessThanOrEqual(Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) + 1e-6);
					}
				}
	});

	it('gives the on-foot mover boxes: you can stand on every floor and on the stairs, and walk out the door', () => {
		for (const inside of all.slice(0, 40)) {
			const { stair } = inside;
			// Standing on each floor, away from walls: the slab is under you.
			for (const f of inside.floors) {
				const c = f.outline.reduce((s, p) => [s[0] + p[0], s[1] + p[1]], [0, 0]);
				const cx = c[0] / f.outline.length,
					cz = c[1] / f.outline.length;
				// Somewhere on the floor (the outline's centroid may be in the stair hole: try the core's door side).
				const probe = { x: stair.door[0], y: f.y - 0.05, z: stair.door[1] };
				const under = f.boxes.some((b) => inBox(b, probe));
				expect(under || f.boxes.some((b) => inBox(b, { x: cx, y: f.y - 0.05, z: cz }))).toBe(true);
			}
			// Every flight's middle step has a box under its tread.
			for (const fl of stair.flights) {
				const mid = 0.5;
				const p = {
					x: fl.from[0] + (fl.to[0] - fl.from[0]) * mid,
					y: fl.y0 + (fl.y1 - fl.y0) * mid - 0.05,
					z: fl.from[1] + (fl.to[1] - fl.from[1]) * mid
				};
				expect(stair.boxes.some((b) => inBox(b, p))).toBe(true);
			}
			// The door's middle at knee height is clear of every ground-floor box.
			for (const d of inside.doors) {
				const p = { x: (d.a[0] + d.b[0]) / 2, y: d.y0 + 1, z: (d.a[1] + d.b[1]) / 2 };
				const inward = { x: p.x - d.out[0] * 0.2, y: p.y, z: p.z - d.out[1] * 0.2 };
				expect(inside.floors[0]!.boxes.some((b) => inBox(b, inward))).toBe(false);
			}
		}
	});

	it('costs nothing until asked: the cache builds a building once, on demand', () => {
		const cache = createInteriors(city);
		expect(cache.built).toBe(0);
		const a = cache.interiorFor(3);
		expect(cache.interiorFor(3)).toBe(a);
		expect(cache.built).toBe(1);
		expect(() => cache.interiorFor(-1)).toThrow();
	});

	it('storeys are the facade rhythm', () => {
		for (const inside of all)
			for (const f of inside.floors.slice(1)) {
				const k = (f.y - 0.05) / STOREY;
				expect(near(k, Math.round(k), 1e-6)).toBe(true);
			}
	});
});

describe('pickInteriorView', () => {
	it('reads ?interior=<id> and ?floor=, and ?at=inside picks a shop building near the boulevard', () => {
		expect(pickInteriorView('', city)).toBeNull();
		expect(pickInteriorView('?interior=7', city)).toEqual({ building: 7, floor: 0, aim: 'door' });
		expect(pickInteriorView('?interior=7&floor=3', city)).toEqual({
			building: 7,
			floor: 3,
			aim: 'core'
		});
		expect(pickInteriorView('?interior=7&floor=3&aim=stair', city)!.aim).toBe('stair');
		expect(pickInteriorView('?interior=99999', city)).toBeNull();
		const auto = pickInteriorView('?at=inside', city);
		expect(auto).not.toBeNull();
		const inside = interiorFor(city, auto!.building);
		expect(inside.floors.length).toBeGreaterThanOrEqual(6);
	});
});

function insidePoly(
	poly: readonly (readonly [number, number])[],
	x: number,
	z: number,
	margin = 0
) {
	const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length;
	const cz = poly.reduce((s, p) => s + p[1], 0) / poly.length;
	for (let i = 0; i < poly.length; i++) {
		const [ax, az] = poly[i]!;
		const [bx, bz] = poly[(i + 1) % poly.length]!;
		let nx = -(bz - az),
			nz = bx - ax;
		const l = Math.hypot(nx, nz);
		nx /= l;
		nz /= l;
		if (nx * (cx - ax) + nz * (cz - az) < 0) {
			nx = -nx;
			nz = -nz;
		}
		if (nx * (x - ax) + nz * (z - az) < margin - 1e-6) return false;
	}
	return true;
}
