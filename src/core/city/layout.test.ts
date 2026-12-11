import { describe, expect, it } from 'vitest';
import {
	AIRSPACE,
	CITY,
	cityLayout,
	BATTLOID_HEIGHT,
	GUARDIAN_HEIGHT,
	ROOF_LABELS,
	SIDEWALK,
	avenueClear,
	AVENUE_WAY,
	type CityLayout,
	type Rect
} from './layout';
import { hitsWay, locate, onAnyWay, segments, wayLength } from './ways';
import { avenueFaults, gridFaults } from './ways.checks';

const city = cityLayout(1);
const other = cityLayout(2);

const overlaps = (a: Rect, b: Rect, slack = 0) =>
	a.x0 < b.x1 - slack && b.x0 < a.x1 - slack && a.z0 < b.z1 - slack && b.z0 < a.z1 - slack;

/** The grid's roads, less the pieces a superblock closed (#664). */
function roadRects(layout: CityLayout): Rect[] {
	const out: Rect[] = [];
	for (const s of layout.streets) {
		const closed = (layout.superblocks ?? [])
			.flatMap((m) => m.closed)
			.filter((c) => (s.axis === 'z' ? s.at > c.x0 && s.at < c.x1 : s.at > c.z0 && s.at < c.z1))
			.map((c): [number, number] => (s.axis === 'z' ? [c.z0, c.z1] : [c.x0, c.x1]))
			.sort((a, b) => a[0] - b[0]);
		let from = s.from;
		for (const [a, b] of [...closed, [s.to, s.to] as [number, number]]) {
			if (a > from)
				out.push(
					s.axis === 'x'
						? { x0: from, x1: a, z0: s.at - s.width / 2, z1: s.at + s.width / 2 }
						: { x0: s.at - s.width / 2, x1: s.at + s.width / 2, z0: from, z1: a }
				);
			from = Math.max(from, b);
		}
	}
	return out;
}

function topOf(layout: CityLayout): number {
	let top = 0;
	for (const b of layout.buildings) for (const p of b.parts) top = Math.max(top, p.y1);
	for (const p of layout.props) top = Math.max(top, p.y + p.height);
	return top;
}

describe('cityLayout', () => {
	it('is the same city for the same seed, and a different one for another', () => {
		expect(cityLayout(1)).toEqual(city);
		expect(other.buildings.length).toBeGreaterThan(0);
		expect(other.buildings.map((b) => b.parts[0]!.y1)).not.toEqual(
			city.buildings.map((b) => b.parts[0]!.y1)
		);
	});

	it('lays a street grid both ways, with one boulevard down the middle', () => {
		const along = city.streets.filter((s) => s.axis === 'x');
		const across = city.streets.filter((s) => s.axis === 'z');
		expect(along.length).toBeGreaterThanOrEqual(6);
		expect(across.length).toBeGreaterThanOrEqual(10);
		const boulevards = city.streets.filter((s) => s.median > 0);
		expect(boulevards).toHaveLength(1);
		expect(boulevards[0]!.axis).toBe('x');
		expect(Math.abs(boulevards[0]!.at)).toBeLessThan(120);
	});

	it('makes every street wide enough for two Guardians to pass', () => {
		for (const s of city.streets)
			expect(s.width - s.median).toBeGreaterThanOrEqual(2 * GUARDIAN_HEIGHT);
	});

	it('keeps every building off the roads and inside the hold', () => {
		const roads = roadRects(city);
		for (const b of city.buildings) {
			for (const p of b.parts) {
				expect(roads.some((r) => overlaps(p, r, 0.01))).toBe(false);
				// Nor on the avenue's road or its sidewalks (#664).
				for (const w of city.ways ?? []) expect(hitsWay(w, p, avenueClear(w) - 0.01)).toBe(false);
				expect(p.x0).toBeGreaterThanOrEqual(CITY.x0);
				expect(p.x1).toBeLessThanOrEqual(CITY.x1 - CITY.esplanade);
				expect(p.z0).toBeGreaterThanOrEqual(CITY.z0);
				expect(p.z1).toBeLessThanOrEqual(CITY.z1);
				expect(p.y1).toBeGreaterThan(p.y0);
			}
		}
	});

	it('does not stand two buildings inside each other', () => {
		const foot = city.buildings.map((b) => b.lot);
		const clashes: string[] = [];
		for (let i = 0; i < foot.length; i++)
			for (let j = i + 1; j < foot.length; j++)
				if (overlaps(foot[i]!, foot[j]!, 0.01)) clashes.push(`${i}/${j}`);
		expect(clashes).toEqual([]);
	});

	it('stacks each building upward from the street, every part on the one below', () => {
		for (const b of city.buildings) {
			expect(b.parts[0]!.y0).toBe(0);
			for (let i = 1; i < b.parts.length; i++) {
				const below = b.parts[i - 1]!;
				const p = b.parts[i]!;
				expect(p.y0).toBeCloseTo(below.y1, 6);
				expect(p.x0).toBeGreaterThanOrEqual(below.x0 - 1e-6);
				expect(p.x1).toBeLessThanOrEqual(below.x1 + 1e-6);
				expect(p.z0).toBeGreaterThanOrEqual(below.z0 - 1e-6);
				expect(p.z1).toBeLessThanOrEqual(below.z1 + 1e-6);
			}
		}
	});

	it('builds a city, not a repeated block: several archetypes, heights and colours', () => {
		const kinds = new Set(city.buildings.map((b) => b.archetype));
		expect(kinds.size).toBeGreaterThanOrEqual(4);
		const heights = city.buildings.map((b) => b.parts.at(-1)!.y1);
		expect(Math.min(...heights)).toBeLessThan(25);
		expect(Math.max(...heights)).toBeGreaterThan(90);
		expect(new Set(city.buildings.map((b) => b.parts[0]!.color)).size).toBeGreaterThanOrEqual(6);
		expect(new Set(city.buildings.map((b) => b.roof)).size).toBeGreaterThanOrEqual(3);
		expect(city.buildings.length).toBeGreaterThan(250);
	});

	it('keeps ample airspace between the highest roof and the ceiling girders', () => {
		expect(CITY.ceiling - CITY.girderDepth - topOf(city)).toBeGreaterThanOrEqual(AIRSPACE);
		expect(CITY.ceiling - CITY.girderDepth - topOf(other)).toBeGreaterThanOrEqual(AIRSPACE);
		expect(AIRSPACE).toBeGreaterThanOrEqual(200);
	});

	it('dresses the streets and the roofs with props', () => {
		const count = (kind: string) => city.props.filter((p) => p.kind === kind).length;
		for (const kind of ['lamp', 'hydrant', 'crate', 'canister', 'tree', 'car', 'ac', 'tank'])
			expect(count(kind), kind).toBeGreaterThan(10);
		expect(count('skylight')).toBeGreaterThan(0);
		// Lamps stand on the sidewalk, never in a lane.
		const roads = roadRects(city);
		for (const p of city.props.filter((q) => q.kind === 'lamp' || q.kind === 'hydrant')) {
			const spot = { x0: p.x - 0.1, x1: p.x + 0.1, z0: p.z - 0.1, z1: p.z + 0.1 };
			expect(roads.some((r) => overlaps(spot, r))).toBe(false);
			expect(onAnyWay(city, p.x, p.z)).toBe(false);
		}
	});

	it('stands roof props on a roof', () => {
		for (const p of city.props.filter((q) => q.kind === 'ac' || q.kind === 'tank')) {
			const under = city.buildings.find((b) => {
				const top = b.parts.at(-1)!;
				return p.x >= top.x0 && p.x <= top.x1 && p.z >= top.z0 && p.z <= top.z1;
			});
			expect(under).toBeDefined();
			expect(p.y).toBeCloseTo(under!.parts.at(-1)!.y1, 6);
		}
	});

	it('spans some streets with raised walkways, high enough for a Guardian beneath', () => {
		expect(city.bridges.length).toBeGreaterThanOrEqual(4);
		for (const b of city.bridges) expect(b.y).toBeGreaterThan(GUARDIAN_HEIGHT + BATTLOID_HEIGHT);
	});

	it('hangs shop signs, one of them the White Dragon', () => {
		expect(city.signs.length).toBeGreaterThan(40);
		expect(city.signs.filter((s) => s.label === 'WHITE DRAGON')).toHaveLength(1);
	});

	it('puts the window wall on the far end, beyond an open esplanade', () => {
		expect(city.windowWall.x).toBe(CITY.x1);
		expect(city.windowWall.columns.length).toBeGreaterThan(5);
		expect(city.windowWall.sill).toBeLessThan(40);
		for (const b of city.buildings)
			for (const p of b.parts) expect(p.x1).toBeLessThan(CITY.x1 - 60);
	});
});

// ------------------------------------------------------------ round two (#243)

/** A deck span's footprint as four corners, seen from above. */
function spanCorners(s: { x: number; z: number; yaw: number; length: number }, width: number) {
	const ax = Math.sin(s.yaw),
		az = Math.cos(s.yaw);
	const bx = az,
		bz = -ax;
	const l = s.length / 2,
		w = width / 2;
	return [
		[s.x + ax * l + bx * w, s.z + az * l + bz * w],
		[s.x + ax * l - bx * w, s.z + az * l - bz * w],
		[s.x - ax * l - bx * w, s.z - az * l - bz * w],
		[s.x - ax * l + bx * w, s.z - az * l + bz * w]
	] as const;
}

/** Separating axes: does an upright rectangle overlap a turned one? */
function hitsRect(corners: readonly (readonly [number, number])[], r: Rect, slack = 0): boolean {
	const xs = corners.map((c) => c[0]),
		zs = corners.map((c) => c[1]);
	if (Math.max(...xs) <= r.x0 + slack || Math.min(...xs) >= r.x1 - slack) return false;
	if (Math.max(...zs) <= r.z0 + slack || Math.min(...zs) >= r.z1 - slack) return false;
	const rc = [
		[r.x0 + slack, r.z0 + slack],
		[r.x1 - slack, r.z0 + slack],
		[r.x1 - slack, r.z1 - slack],
		[r.x0 + slack, r.z1 - slack]
	];
	for (let i = 0; i < 2; i++) {
		const [ax, az] = corners[i]!,
			[bx, bz] = corners[i + 1]!;
		const nx = bz - az,
			nz = ax - bx;
		const p = corners.map(([x, z]) => x * nx + z * nz);
		const q = rc.map(([x, z]) => x! * nx + z! * nz);
		if (Math.max(...p) <= Math.min(...q) || Math.max(...q) <= Math.min(...p)) return false;
	}
	return true;
}

describe('the elevated highway (#243)', () => {
	for (const layout of [city, other, cityLayout(5)]) {
		const hw = layout.highway!;
		it(`seed ${layout.seed}: runs on pylons over the streets, high enough to fly and walk under`, () => {
			expect(hw).not.toBeNull();
			expect(hw.spans.length).toBeGreaterThan(10);
			// A fighter at 16 m (the street pose) with its 7 m graze sphere, and a Guardian, pass beneath.
			expect(hw.y - hw.depth).toBeGreaterThanOrEqual(24);
			expect(hw.y + 2).toBeLessThan(CITY.ceiling - CITY.girderDepth - AIRSPACE);
			expect(hw.pylons.length).toBeGreaterThan(10);
			for (const p of hw.pylons) {
				const foot = { x0: p.x - 1.5, x1: p.x + 1.5, z0: p.z - 1.5, z1: p.z + 1.5 };
				for (const b of layout.buildings)
					for (const part of b.parts) expect(overlaps(foot, part)).toBe(false);
				// Under the deck it holds up.
				expect(hw.spans.some((s) => hitsRect(spanCorners(s, hw.width), foot))).toBe(true);
			}
		});

		it(`seed ${layout.seed}: curves, and no building or walkway stands in its way`, () => {
			const yaws = new Set(hw.spans.map((s) => Math.round((s.yaw * 180) / Math.PI)));
			expect(yaws.size).toBeGreaterThan(4);
			for (const s of hw.spans) {
				const c = spanCorners(s, hw.width);
				for (const b of layout.buildings) expect(hitsRect(c, b.lot, 0.01)).toBe(false);
				for (const b of layout.bridges) expect(hitsRect(c, b, 0.01)).toBe(false);
				for (const g of layout.gantries) expect(hitsRect(c, g, 0.01)).toBe(false);
			}
		});

		it(`seed ${layout.seed}: clears its pylons of street clutter`, () => {
			// Plain loop, one expect per offender: an expect() per prop-pylon pair
			// (millions of them) is what made this take 28 s (#347).
			const tooClose: string[] = [];
			for (const p of layout.props)
				if (p.y === 0)
					for (const y of hw.pylons)
						if (Math.hypot(p.x - y.x, p.z - y.z) <= 3) tooClose.push(p.kind);
			expect(tooClose).toEqual([]);
		});
	}
});

describe('signal gantries and traffic lights (#243)', () => {
	const boulevard = city.streets.find((s) => s.median > 0)!;
	it('spans the boulevard at its crossings, beam above a Guardian and a low fighter', () => {
		expect(city.gantries.length).toBeGreaterThanOrEqual(8);
		for (const g of city.gantries) {
			expect(g.y0).toBeGreaterThanOrEqual(24);
			expect(g.z0).toBeLessThan(boulevard.at - boulevard.width / 2);
			expect(g.z1).toBeGreaterThan(boulevard.at + boulevard.width / 2);
			// Posts stand on the sidewalks and the median, never in a lane.
			for (const z of g.posts) {
				const off = Math.abs(z - boulevard.at);
				const inLane = off > boulevard.median / 2 && off < boulevard.width / 2;
				expect(inLane).toBe(false);
			}
		}
	});

	it('stands traffic lights at street corners, off the road', () => {
		const lights = city.props.filter((p) => p.kind === 'signal');
		expect(lights.length).toBeGreaterThan(40);
		const roads = roadRects(city);
		for (const p of lights) {
			const spot = { x0: p.x - 0.1, x1: p.x + 0.1, z0: p.z - 0.1, z1: p.z + 0.1 };
			expect(roads.some((r) => overlaps(spot, r))).toBe(false);
		}
	});
});

describe('awnings, lobbies, roofs and cars (#243)', () => {
	it('hangs striped awnings over some shopfronts, under their signs', () => {
		expect(city.awnings.length).toBeGreaterThan(20);
		for (const a of city.awnings) {
			expect(a.y).toBeLessThan(4.6);
			expect(a.y - a.drop).toBeGreaterThan(2.8);
			expect(a.depth).toBeLessThan(SIDEWALK);
		}
	});

	it('puts round glass lobbies on some street corners, a block standing over the glass', () => {
		const lobbies = [city, other, cityLayout(5)].flatMap((l) =>
			l.buildings.filter((b) => b.archetype === 'lobby')
		);
		expect(lobbies.length).toBeGreaterThan(3);
		for (const b of lobbies) {
			expect(b.parts[0]!.shape).toBe('cylinder');
			expect(b.parts[0]!.facade).toBe('curtain');
			expect(b.parts.length).toBeGreaterThan(1);
		}
	});

	it('crowns some roofs with domes, marks helipads, and stands signs on roofs', () => {
		expect(city.props.filter((p) => p.kind === 'dome').length).toBeGreaterThan(3);
		expect(city.buildings.filter((b) => b.roof === 'pad').length).toBeGreaterThan(3);
		const roof = city.signs.filter((s) => s.roof);
		expect(roof.length).toBeGreaterThan(3);
		for (const s of roof) {
			expect(ROOF_LABELS as readonly string[]).toContain(s.label);
			expect(s.y + s.height).toBeLessThan(CITY.ceiling - CITY.girderDepth - AIRSPACE);
		}
	});

	it('leaves more than one shape of car in the streets', () => {
		for (const kind of ['car', 'sedan', 'van'])
			expect(city.props.filter((p) => p.kind === kind).length, kind).toBeGreaterThan(10);
	});
});

describe('the diagonal avenue and the superblocks (#664)', () => {
	const seeds = [1, 2, 7, 42, 1234];
	const cities = seeds.map((seed) => ({
		seed,
		// The straight walls (#672 has its own): the avenue's own shapes, alone.
		on: cityLayout(seed, { hull: false }),
		off: cityLayout(seed, { avenue: false, hull: false })
	}));

	it('cuts one wide avenue across the grid at about 30 degrees, a new line each seed', () => {
		const headings = new Set<number>();
		for (const { on } of cities) {
			expect(on.ways).toHaveLength(1);
			const w = on.ways![0]!;
			const boulevard = on.streets.find((s) => s.median > 0)!;
			// The widest street, four lanes each way and a planted median.
			for (const s of on.streets) expect(w.width).toBeGreaterThanOrEqual(s.width);
			expect(w.width).toBeGreaterThanOrEqual(boulevard.width);
			expect(w.lanes).toBe(4);
			expect(w.median).toBeGreaterThan(0);
			const [seg] = segments(w);
			const angle = (Math.atan2(Math.abs(seg!.uz), Math.abs(seg!.ux)) * 180) / Math.PI;
			expect(angle).toBeGreaterThanOrEqual(AVENUE_WAY.angle[0] - 1e-6);
			expect(angle).toBeLessThanOrEqual(AVENUE_WAY.angle[1] + 1e-6);
			headings.add(Math.round(seg!.ax) * 1000 + Math.round(seg!.az));
			// It runs most of the hold's length, and ends on the esplanade by the window wall.
			expect(wayLength(w)).toBeGreaterThan(1500);
			expect(w.path.at(-1)!.x).toBeGreaterThan(CITY.x1 - CITY.esplanade - 40);
		}
		expect(headings.size).toBe(seeds.length);
	});

	it('crosses the boulevard once, in the middle third, at an open square', () => {
		for (const { on } of cities) {
			const w = on.ways![0]!;
			const boulevard = on.streets.find((s) => s.median > 0)!;
			const sq = on.square!;
			expect(Math.abs(sq.z - boulevard.at)).toBeLessThan(1e-6);
			expect(Math.abs(locate(w, sq.x, sq.z)!.across)).toBeLessThan(1e-6);
			expect(Math.abs(sq.x)).toBeLessThanOrEqual(400);
			// Nothing builds in the square.
			for (const b of on.buildings) {
				const l = b.lot;
				const dx = Math.max(l.x0 - sq.x, 0, sq.x - l.x1),
					dz = Math.max(l.z0 - sq.z, 0, sq.z - l.z1);
				expect(Math.hypot(dx, dz)).toBeGreaterThanOrEqual(sq.radius);
			}
			// The median opens across every crossing.
			for (const [a, b] of w.medianRuns)
				for (const [c0, c1] of w.crossings) expect(b <= c0 || a >= c1).toBe(true);
		}
	});

	it('merges two or three superblocks, off the boulevard, the avenue and the perimeter', () => {
		for (const { on } of cities) {
			const supers = on.superblocks!;
			expect(supers.length).toBeGreaterThanOrEqual(AVENUE_WAY.superblocks[0]);
			expect(supers.length).toBeLessThanOrEqual(AVENUE_WAY.superblocks[1]);
			const boulevard = on.streets.find((s) => s.median > 0)!;
			for (const m of supers) {
				expect(m.closed.length).toBeGreaterThanOrEqual(1);
				expect(
					m.z1 < boulevard.at - boulevard.width / 2 || m.z0 > boulevard.at + boulevard.width / 2
				).toBe(true);
				expect(hitsWay(on.ways![0]!, m, avenueClear(on.ways![0]!))).toBe(false);
				// Every closed piece is a cross street's, between the superblock's own kerbs.
				for (const c of m.closed) {
					expect(
						on.streets.some((s) => s.axis === 'z' && Math.abs(s.at - (c.x0 + c.x1) / 2) < 1e-6)
					).toBe(true);
					expect(c.z0).toBeCloseTo(m.z0, 6);
					expect(c.z1).toBeCloseTo(m.z1, 6);
				}
				// Nothing of the grid's street is left in a closed piece: no car, no lamp.
				const street = new Set(['car', 'sedan', 'van', 'lamp', 'hydrant', 'signal']);
				for (const p of on.props)
					if (p.y === 0 && street.has(p.kind))
						expect(
							m.closed.some(
								(c) => p.x > c.x0 + 2 && p.x < c.x1 - 2 && p.z > c.z0 + 2 && p.z < c.z1 - 2
							)
						).toBe(false);
			}
		}
	});

	it('is the same city with the avenue off, and the plain grid of before', () => {
		for (const { on, off } of cities) {
			expect(off.ways).toEqual([]);
			expect(off.superblocks).toEqual([]);
			expect(off.square).toBeNull();
			expect(off.streets).toEqual(on.streets);
			// Every building the avenue and the superblocks leave alone stands as it was.
			const key = (b: (typeof on.buildings)[number]) => JSON.stringify(b.parts);
			const kept = new Set(on.buildings.map(key));
			const w = on.ways![0]!;
			const away = off.buildings.filter(
				(b) =>
					!hitsWay(w, b.lot, avenueClear(w) + 1) &&
					!on.superblocks!.some((m) => overlaps(m, b.lot)) &&
					Math.hypot(
						(b.lot.x0 + b.lot.x1) / 2 - on.square!.x,
						(b.lot.z0 + b.lot.z1) / 2 - on.square!.z
					) >
						on.square!.radius + 80
			);
			expect(away.length).toBeGreaterThan(off.buildings.length * 0.6);
			for (const b of away) expect(kept.has(key(b))).toBe(true);
		}
	});

	it('passes the street-shape checks the sweep runs on every seed', () => {
		for (const { seed, on } of cities) {
			expect(avenueFaults(seed, on)).toEqual([]);
			expect(gridFaults(seed, on)).toEqual([]);
		}
	});

	it('cuts the lots along it back to front a street, a roof leaning toward it now and then', () => {
		for (const { on } of cities) {
			const w = on.ways![0]!;
			const near = on.buildings.filter((b) => hitsWay(w, b.lot, avenueClear(w) + 20));
			expect(near.length).toBeGreaterThan(10);
			expect(near.some((b) => b.archetype === 'wedge')).toBe(true);
		}
	});
});
