// The per-building checks on city interiors, shared by two test files (#472):
//
//   interior.test.ts         a sample (every eighth building of city 1), in
//                            `npm run ci:fast`, so the edit loop stays fast;
//   interior.sweep.test.ts   every building of city 1, the exhaustive sweep,
//                            in `npm test`, `npm run ci` and CI's `ci` job.
//
// Not a test file itself: it only registers tests when one of those calls it.
import { expect, it } from 'vitest';
import { facadeGlass } from './facade';
import { GROUND, interiorFor, STOREY, type Interior } from './interior';
import type { CityLayout } from './layout';
import { hasTallLobby } from './tallLobby';

/** Every `every`th building: a deterministic spread over every shape and height. */
export function sampleIds(layout: CityLayout, every = 8): number[] {
	return layout.buildings.map((_, id) => id).filter((id) => id % every === 0);
}

export interface InteriorChecks {
	/** The city the interiors are of. */
	city: CityLayout;
	/** The buildings to check. */
	ids: readonly number[];
	/** A second city, to tell the interiors differ from city to city. */
	other: CityLayout;
	/** Of `ids`, the square buildings whose floors are swept for holes too (round and cut-corner ones always are). */
	squareFloors: (id: number) => boolean;
	/** The fewest floor points the floor sweep must have probed. */
	minProbes: number;
}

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

/** Registers the per-building interior tests over `ids`. */
export function interiorChecks({ city, ids, other, squareFloors, minProbes }: InteriorChecks) {
	const all = ids.map((id) => interiorFor(city, id));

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
		const shared = ids.filter((id) => id < other.buildings.length);
		const sig = (list: Interior[]) => list.map((i) => i.floors.map((f) => f.plan).join()).join('|');
		const mine = all.filter((i) => i.id < other.buildings.length);
		expect(sig(shared.map((id) => interiorFor(other, id)))).not.toEqual(sig(mine));
	});

	it('stacks a floor per storey inside the building, from the street up', () => {
		for (const inside of all) {
			const b = city.buildings[inside.id]!;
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

	it('runs a stair from the ground floor to the top one, one straight flight a storey (#533)', () => {
		for (const inside of all) {
			const { stair, floors } = inside;
			expect(stair.levels[0]).toBe(GROUND);
			// On up to the roof where it comes out there (#409).
			expect(stair.levels.at(-1)).toBeCloseTo(inside.roof?.y ?? floors.at(-1)!.y, 6);
			expect(stair.flights).toHaveLength(stair.levels.length - 1);
			for (const f of stair.flights) {
				const rise = (f.y1 - f.y0) / f.steps;
				expect(rise).toBeGreaterThan(0.15);
				expect(rise).toBeLessThan(0.21);
				// Wider than the old core's 1.4 m, and open: its sides drawn, rails along them.
				expect(f.width).toBeGreaterThanOrEqual(1.6);
				expect(f.open).toBe(true);
			}
			// Each flight goes on from where the last came up, the other way: no flight
			// turns back on itself part way up a storey.
			stair.flights.forEach((f, k) => {
				const next = stair.flights[k + 1];
				if (!next) return;
				expect(next.y0).toBeCloseTo(f.y1, 9);
				const d0 = [f.to[0] - f.from[0], f.to[1] - f.from[1]];
				const d1 = [next.to[0] - next.from[0], next.to[1] - next.from[1]];
				expect(d0[0]! * d1[0]! + d0[1]! * d1[1]!).toBeLessThan(0);
			});
			// The core stands inside every floor it serves.
			for (const f of floors) {
				const sides = halfPlanes(f.outline);
				for (const [x, z] of [
					[stair.core.x0, stair.core.z0],
					[stair.core.x1, stair.core.z1]
				] as const)
					if (!within(sides, x, z))
						expect.fail(`building ${inside.id}: core outside floor ${f.level}`);
			}
		}
	});

	it('opens a hole over the stair in every floor it climbs to, and walls no core round it (#533)', () => {
		for (const inside of all) {
			const { stair } = inside;
			const c = stair.core;
			const shaft = stair.shaft;
			const onStair = (x: number, z: number) =>
				x > c.x0 + 1e-6 && x < c.x1 - 1e-6 && z > c.z0 + 1e-6 && z < c.z1 - 1e-6;
			const inShaft = (x: number, z: number) =>
				!!shaft &&
				x >= shaft.x0 - 1e-6 &&
				x <= shaft.x1 + 1e-6 &&
				z >= shaft.z0 - 1e-6 &&
				z <= shaft.z1 + 1e-6;
			inside.floors.forEach((f, k) => {
				if (k > 0) expect(f.floorHole).not.toBeNull();
				if (k < inside.floors.length - 1) expect(f.ceilingHole).not.toBeNull();
				// No wall on the stair's footprint but the lift's shaft: the flights are open.
				for (const w of f.walls) {
					for (const t of [0.1, 0.5, 0.9]) {
						const x = w.a[0] + (w.b[0] - w.a[0]) * t,
							z = w.a[1] + (w.b[1] - w.a[1]) * t;
						if (onStair(x, z))
							expect(
								w.kind === 'lift' && inShaft(x, z),
								`building ${inside.id} floor ${f.level}: a ${w.kind} wall on the stair`
							).toBe(true);
					}
				}
				// The open side faces the spine: the stair's front, where its door is, is clear.
				expect(onStair(stair.door[0], stair.door[1])).toBe(false);
			});
			// Railed: beside every flight, and round the hole on every floor above the street.
			expect(stair.rails.length).toBeGreaterThanOrEqual(stair.flights.length * 3);
		}
	});

	it('cuts windows exactly where the facade is glass', () => {
		for (const inside of all.slice(0, 60)) {
			const b = city.buildings[inside.id]!;
			for (const f of inside.floors) {
				const part = b.parts[f.part]!;
				for (const w of f.perimeter) {
					// A double-height lobby's ground part (#633) is its tall panes.
					const lobby = f.part === 0 && hasTallLobby(b);
					for (const g of w.glass) {
						// A door through its tall glass has its own transom, over the mullions it spans.
						const transom =
							lobby &&
							w.doors.some((d) => near(g.y0, d.y1) && near(g.u0, d.u0) && near(g.u1, d.u1));
						if (transom) continue;
						const u = w.u0 + ((g.u0 + g.u1) / 2) * w.uScale;
						const y = (g.y0 + g.y1) / 2;
						expect(facadeGlass(part.facade, part.shops, u, y, w.faceTop, lobby)).toBe(true);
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
			// Its doors onto the street: not those up a storey onto a footbridge (#996).
			for (const d of inside.doors.filter((d) => !d.onto)) {
				// Or a doorway through a party wall into the neighbour (#1065).
				expect(d.street || d.party !== undefined).toBe(true);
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
		expect(shops.length).toBeGreaterThan(Math.min(10, all.length / 20));
		for (const inside of shops) {
			const units = inside.floors[0]!.walls.filter((w) => w.kind === 'unit');
			expect(units.length).toBeGreaterThan(0);
			expect(inside.doors.filter((d) => d.shop).length).toBeGreaterThan(0);
		}
	});

	it('keeps every partition inside its floor', () => {
		// Plain checks, one expect at the end: a million `expect`s are most of this test's time.
		const out: string[] = [];
		for (const inside of all)
			for (const f of inside.floors) {
				const sides = halfPlanes(f.outline);
				for (const w of f.walls) {
					if (!within(sides, w.a[0], w.a[1], -0.01) || !within(sides, w.b[0], w.b[1], -0.01))
						out.push(`building ${inside.id} floor ${f.level}: ${w.kind} wall outside`);
					const length = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
					for (const g of w.gaps)
						if (g.from < 0 || g.to > length + 1e-6)
							out.push(`building ${inside.id} floor ${f.level}: gap off its ${w.kind} wall`);
				}
			}
		expect(out).toEqual([]);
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
			// Every flight's middle has a box under it.
			for (const fl of stair.flights) {
				// Off the middle: there two of the ramp's slices (#533) meet, edge to edge.
				const mid = 0.47;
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

	it('holds up every floor right to the walls, round and cut-corner ones too', () => {
		let checked = 0;
		// Every round and cut-corner building (their floors are strips), and some square ones.
		const swept = all.filter(
			(inside) =>
				city.buildings[inside.id]!.parts.some(
					(p) => p.shape === 'chamfer' || p.shape === 'cylinder'
				) || squareFloors(inside.id)
		);
		for (const inside of swept) {
			const id = inside.id;
			// The ground floor and one floor of each part: floors of one part share their outline.
			const sample = inside.floors.filter(
				(f, k) => k <= 1 || f.part !== inside.floors[k - 1]!.part
			);
			for (const f of sample) {
				// Only the boxes at floor height: the slab's (all upright, unturned).
				const y = f.y - 0.02;
				const under = f.boxes.filter((b) => Math.abs(b.center.y - y) <= b.half.y);
				expect(under.every((b) => b.orientation.y === 0)).toBe(true);
				// 0.4 m clear of the wall's inside face (SKIN in from the facade).
				const sides = halfPlanes(f.outline);
				const clear = (x: number, z: number) =>
					sides.every(([nx, nz, c]) => nx * x + nz * z - c >= 0.75);
				const xs = f.outline.map((p) => p[0]),
					zs = f.outline.map((p) => p[1]);
				// Bucketed by the metre, or the round towers' hundreds of strips take minutes.
				const cell = (x: number, z: number) => Math.floor(x) * 100003 + Math.floor(z);
				const grid = new Map<number, typeof under>();
				for (const b of under)
					for (
						let gx = Math.floor(b.center.x - b.half.x);
						gx <= Math.floor(b.center.x + b.half.x);
						gx++
					)
						for (
							let gz = Math.floor(b.center.z - b.half.z);
							gz <= Math.floor(b.center.z + b.half.z);
							gz++
						) {
							const k = gx * 100003 + gz;
							const list = grid.get(k);
							if (list) list.push(b);
							else grid.set(k, [b]);
						}
				// The stair hole, and an open well's (#409).
				const k = inside.floors.indexOf(f);
				const holes = [
					f.floorHole,
					...inside.wells.filter((w) => w.upper === k).map((w) => w.hole)
				];
				for (let x = Math.min(...xs); x <= Math.max(...xs); x += 0.3)
					for (let z = Math.min(...zs); z <= Math.max(...zs); z += 0.3) {
						if (!clear(x, z)) continue;
						if (
							holes.some(
								(h) => h && x > h.x0 - 0.05 && x < h.x1 + 0.05 && z > h.z0 - 0.05 && z < h.z1 + 0.05
							)
						)
							continue;
						checked++;
						const held = (grid.get(cell(x, z)) ?? []).some(
							(b) => Math.abs(x - b.center.x) <= b.half.x && Math.abs(z - b.center.z) <= b.half.z
						);
						if (!held)
							throw new Error(
								`building ${id} floor ${f.level}: no floor under (${x.toFixed(2)}, ${z.toFixed(2)})`
							);
					}
			}
		}
		expect(checked).toBeGreaterThan(minProbes);
	});

	it('storeys are the facade rhythm', () => {
		for (const inside of all)
			for (const f of inside.floors.slice(1)) {
				const k = (f.y - 0.05) / STOREY;
				expect(near(k, Math.round(k), 1e-6)).toBe(true);
			}
	});
}

/** Is (x, z) inside the outline whose `halfPlanes` these are, `margin` in from every side? */
function within(sides: readonly [number, number, number][], x: number, z: number, margin = 0) {
	return sides.every(([nx, nz, c]) => nx * x + nz * z - c >= margin - 1e-6);
}

/** Inward half-planes of a convex outline: n . p - c >= 0 inside. */
function halfPlanes(poly: readonly (readonly [number, number])[]): [number, number, number][] {
	const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length;
	const cz = poly.reduce((s, p) => s + p[1], 0) / poly.length;
	return poly.map((a, i) => {
		const b = poly[(i + 1) % poly.length]!;
		let nx = -(b[1] - a[1]),
			nz = b[0] - a[0];
		const l = Math.hypot(nx, nz);
		nx /= l;
		nz /= l;
		if (nx * (cx - a[0]) + nz * (cz - a[1]) < 0) {
			nx = -nx;
			nz = -nz;
		}
		return [nx, nz, nx * a[0] + nz * a[1]];
	});
}
