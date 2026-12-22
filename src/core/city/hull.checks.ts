/**
 * The hull at the city's edges (#672), as checks shared by `hull.test.ts` (a few seeds) and
 * `hull.sweep.test.ts` (many). Each returns what is wrong with one seed's city, empty when nothing is.
 */
import {
	HULL_EDGE,
	HULL_WALLS,
	clearDepth,
	hullDepth,
	hullOverlaps,
	inHull,
	wallDepth,
	type Hull
} from './hull';
import { CITY, cityLayout, type CityLayout, type Rect } from './layout';
import { closedAt, pointAt, wayLength } from './ways';

const most = (a: number, b: number, f: (x: number) => number) => {
	let m = Math.max(f(a), f(b));
	for (let x = Math.ceil(a); x < b; x++) m = Math.max(m, f(x));
	return m;
};

/** Does a lot stand within `r` of the hull: on its bent road (r its width) or its sidewalk? */
const inClear = (h: Hull, l: Rect, r: number) =>
	HULL_WALLS.some((wall) => {
		const near = wall === 'south' ? l.z0 - CITY.z0 : CITY.z1 - l.z1;
		return most(l.x0, l.x1, (x) => clearDepth(h, wall, x, r)) > near + 0.01;
	});

/** Everything a seed's city gets wrong about its hull, its bent street and what stands by them. */
export function hullFaults(seed: number, layout: CityLayout = cityLayout(seed)): string[] {
	const out: string[] = [];
	const bad = (what: string) => out.push(`seed ${seed}: ${what}`);
	const h = layout.hull;
	if (!h) return [`seed ${seed}: no hull`];
	const E = HULL_EDGE;

	// Rounded corners, one to two hundred metres; one or more bulges a wall, three at most, apart.
	for (const wall of [...HULL_WALLS, 'window'] as const) {
		const R = h.corners[wall];
		if (R < E.minCorner - 1e-6 || R > E.corner + 1e-6) bad(`the ${wall} corner's radius is ${R}`);
	}
	for (const wall of HULL_WALLS) {
		const bs = h.bulges.filter((b) => b.wall === wall).sort((p, q) => p.x - q.x);
		if (bs.length < 1 || bs.length > E.bulges[1]) bad(`${bs.length} bulges on the ${wall} wall`);
		for (const b of bs) {
			if (b.depth < E.depth[0] - 1e-6 || b.depth > E.depth[1] + 1e-6)
				bad(`a ${wall} bulge is ${b.depth.toFixed(0)} m deep`);
			if (b.x - b.top - b.ramp < CITY.x0 + E.fromEnd - 1e-6)
				bad(`a ${wall} bulge crowds the end wall`);
		}
		for (let i = 1; i < bs.length; i++) {
			const a = bs[i - 1]!,
				b = bs[i]!;
			if (b.x - b.top - b.ramp < a.x + a.top + a.ramp + E.gap - 1e-6)
				bad(`two ${wall} bulges run into each other`);
		}
	}

	// A bent street round every corner at the -x end and every bulge, its road off the hull.
	const ways = (layout.ways ?? []).filter((w) => w.kind === 'hull');
	const wantWays = HULL_WALLS.filter((w) => h.corners[w] > 0).length + h.bulges.length;
	if (ways.length !== wantWays) bad(`${ways.length} hull ways for ${wantWays} corners and bulges`);
	for (const [i, w] of ways.entries()) {
		if (w.width < E.road - 1e-6) bad(`hull way ${i} is ${w.width} m wide`);
		if (w.city !== 1 && w.city !== -1) bad(`hull way ${i} has no city side`);
		const total = wayLength(w);
		for (let t = 0; t <= total; t += 2) {
			// Its near edge may stand a little into the curve where the road is drawn straight.
			const near = pointAt(w, t, -(w.city ?? 1) * (w.width / 2 - 1));
			if (inHull(h, near.x, near.z)) {
				bad(`hull way ${i}'s road runs into the hull ${t.toFixed(0)} m along`);
				break;
			}
		}
	}

	// Lots: never in the hull, nor on its bent road or the sidewalk beside it.
	for (const [i, b] of layout.buildings.entries()) {
		if (hullOverlaps(h, b.lot)) bad(`building ${i} stands in the hull`);
		else if (inClear(h, b.lot, E.road + E.sidewalk)) bad(`building ${i} stands on the bent street`);
	}
	for (const o of layout.open) if (hullOverlaps(h, o)) bad(`a ${o.kind} reaches into the hull`);

	// Nothing on the ground stands in the hull.
	for (const p of layout.props)
		if (p.y === 0 && inHull(h, p.x, p.z, 0.5))
			bad(`a ${p.kind} stands in the hull at ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`);

	// Behind the face is the ship: closed to whatever walks the streets.
	for (const wall of HULL_WALLS)
		for (let x = CITY.x0 + 5; x < CITY.x1 - CITY.esplanade; x += 10) {
			const d = hullDepth(h, wall, x);
			if (d < 4) continue;
			const z = wall === 'south' ? CITY.z0 + d / 2 : CITY.z1 - d / 2;
			if (wallDepth(wall, z) > d || !closedAt(layout, x, z))
				bad(`the hull is open at ${x.toFixed(0)}, ${z.toFixed(0)}`);
		}
	return out;
}

/**
 * With `hulledge` off, the same seed's straight-walled city: no hull, no bent
 * street, the same streets; and the hull moves no lot it does not cut. The
 * hull city the same every time.
 */
export function straightFaults(seed: number, on: CityLayout = cityLayout(seed)): string[] {
	const off = cityLayout(seed, { hull: false });
	const out: string[] = [];
	const bad = (what: string) => out.push(`seed ${seed}: ${what}`);
	if (off.hull) bad('the straight city has a hull');
	if ((off.ways ?? []).some((w) => w.kind === 'hull')) bad('the straight city has a hull way');
	if (JSON.stringify(off.streets) !== JSON.stringify(on.streets))
		bad("the hull moved the grid's streets");
	if (JSON.stringify(cityLayout(seed)) !== JSON.stringify(on))
		bad('the hull city is not the same twice');
	// In the grid city, a lot well clear of every corner, bulge and their roads is the lot it was.
	// (With the avenue, the superblocks it picks keep off the hull, so they and their lots may move.)
	const grid = cityLayout(seed, { avenue: false }),
		gridOff = cityLayout(seed, { avenue: false, hull: false });
	const h = grid.hull;
	if (!h) return out;
	const key = (l: Rect) => [l.x0, l.x1, l.z0, l.z1].map((v) => v.toFixed(3)).join();
	const was = new Set(gridOff.buildings.map((b) => key(b.lot)));
	const reach = 60;
	for (const [i, b] of grid.buildings.entries()) {
		const l = b.lot;
		const far = HULL_WALLS.every((wall) => {
			const near = wall === 'south' ? l.z0 - CITY.z0 : CITY.z1 - l.z1;
			return (
				most(l.x0 - reach, l.x1 + reach, (x) => clearDepth(h, wall, x, HULL_EDGE.road)) + reach <
				near
			);
		});
		if (far && !was.has(key(l)))
			bad(`grid building ${i}, far from the hull, is not the lot it was`);
	}
	return out;
}
