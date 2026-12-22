import { describe, expect, it } from 'vitest';
import { interiorBuild, interiorFor, streetDoorsOf } from './interior';
import { macrossCity } from './levels';
import {
	ALL_INTERIORS,
	allInteriors,
	createInteriorStream,
	drawnAround,
	INTERIOR_STREAM,
	NO_STREAM
} from './stream';

// The grid city (#664's avenue off): the buildings and spots below were picked in it.
const city = macrossCity(5, { avenue: false, hull: false });
// A building near the middle of the city, and where to stand: its first street door.
const home = city.buildings.findIndex((b) => Math.abs(b.lot.x0) < 200 && Math.abs(b.lot.z0) < 200);
const door = interiorFor(city, home).doors.find((d) => d.street)!;
const at = {
	x: (door.a[0] + door.b[0]) / 2 + door.out[0] * 2,
	z: (door.a[1] + door.b[1]) / 2 + door.out[1] * 2
};

/** The buildings whose lot is within r of (x, z). */
function within(r: number, x: number, z: number): number[] {
	const s = createInteriorStream(city);
	return city.buildings.map((_, id) => id).filter((id) => s.lotDistance(id, x, z) <= r);
}

describe('interiorBuild (#410)', () => {
	it('builds the same inside a slice at a time as all at once, terraces too', () => {
		const raised = city.buildings.findIndex((b) => b.parts[0]!.y0 > 0);
		expect(raised).toBeGreaterThanOrEqual(0);
		for (const id of [home, raised, 0]) {
			const steps = interiorBuild(city, id);
			let r = steps.next();
			let slices = 1;
			while (!r.done) {
				r = steps.next();
				slices++;
			}
			expect(r.value).toEqual(interiorFor(city, id));
			expect(slices).toBeGreaterThan(1);
		}
	});

	it('gives a building’s street doors from its ground floor alone, the doors the whole build has', () => {
		const raised = city.buildings.findIndex((b) => b.parts[0]!.y0 > 0);
		for (const id of [home, raised, 1, 2, 3])
			expect(streetDoorsOf(city, id)).toEqual(interiorFor(city, id).doors);
	});
});

describe('createInteriorStream (#410)', () => {
	it('builds nothing until it has a focus, then every lot in reach, nearest first', () => {
		const s = createInteriorStream(city);
		expect(s.size).toBe(0);
		s.focus(at.x, at.z);
		const want = within(INTERIOR_STREAM.load, at.x, at.z);
		expect(want.length).toBeGreaterThanOrEqual(2);
		expect(s.pending).toBe(want.length);
		// One slice: the nearest building's first, the one whose door it is.
		s.step(0);
		while (!s.has(home)) s.step(0);
		expect(s.held()).toEqual([home]);
		while (s.pending) s.step(1000);
		expect(s.held().sort((a, b) => a - b)).toEqual(want);
	});

	it('spends no more than its budget a frame, and always makes progress', () => {
		const s = createInteriorStream(city);
		s.focus(at.x, at.z);
		let t = 0;
		// A clock that moves a millisecond every time it is read.
		const now = () => t++;
		const slices = s.step(4, now);
		expect(slices).toBeGreaterThan(0);
		expect(slices).toBeLessThanOrEqual(3);
		expect(s.step(0, now)).toBe(1);
	});

	it('holds what it built until the lot is past the drop line: no rebuild walking to and fro', () => {
		const s = createInteriorStream(city);
		s.focus(at.x, at.z);
		while (s.pending) s.step(1000);
		const built = s.built;
		const held = s.held();
		// Walk away down the street until home is between load and drop, and back.
		const away = (d: number) => {
			const dir = {
				x: at.x - (city.buildings[home]!.lot.x0 + city.buildings[home]!.lot.x1) / 2,
				z: 0
			};
			const sign = Math.sign(dir.x) || 1;
			for (let x = at.x; ; x += sign) if (s.lotDistance(home, x, at.z) >= d) return { x, z: at.z };
		};
		const mid = away((INTERIOR_STREAM.load + INTERIOR_STREAM.drop) / 2);
		s.focus(mid.x, mid.z);
		expect(s.has(home)).toBe(true);
		s.focus(at.x, at.z);
		while (s.pending) s.step(1000);
		expect(s.built).toBe(built);
		expect(s.held().sort()).toEqual(held.sort());
		// Past the drop line it is let go.
		const far = away(INTERIOR_STREAM.drop + 1);
		s.focus(far.x, far.z);
		expect(s.has(home)).toBe(false);
	});

	it('builds a building the same when it comes back: for the session, and on a reload of the city', () => {
		const s = createInteriorStream(city);
		s.focus(at.x, at.z);
		while (s.pending) s.step(1000);
		const first = s.peek(home)!;
		s.focus(at.x + 5000, at.z);
		expect(s.has(home)).toBe(false);
		s.focus(at.x, at.z);
		while (s.pending) s.step(1000);
		const again = s.peek(home)!;
		expect(again).not.toBe(first);
		expect(again).toEqual(first);
		expect(interiorFor(macrossCity(5, { avenue: false, hull: false }), home)).toEqual(first);
	});

	it('builds on demand what it does not hold, and keeps a few of those', () => {
		const s = createInteriorStream(city);
		const far = city.buildings.map((_, id) => id).slice(0, 10);
		for (const id of far) expect(s.interiorFor(id)).toEqual(interiorFor(city, id));
		expect(s.size).toBe(INTERIOR_STREAM.keep);
		// A queued building asked for is finished there and then.
		s.focus(at.x, at.z);
		expect(s.interiorFor(home)).toEqual(interiorFor(city, home));
		expect(s.pending).toBe(within(INTERIOR_STREAM.load, at.x, at.z).length - 1);
	});

	it('with ?interiors=off streams nothing: built when asked, the last six kept', () => {
		const s = createInteriorStream(city, NO_STREAM);
		s.focus(at.x, at.z);
		expect(s.pending).toBe(0);
		expect(s.step(4)).toBe(0);
		for (let id = 0; id < 9; id++) s.interiorFor(id);
		expect(s.size).toBe(6);
		expect(s.built).toBe(9);
	});

	it('lists the held buildings’ street doors near a point, nearest first (#420)', () => {
		const s = createInteriorStream(city);
		s.focus(at.x, at.z);
		while (s.pending) s.step(1000);
		const near = s.doorsNear(at.x, at.z, 40);
		expect(near[0]!.id).toBe(home);
		expect(near[0]!.door).toEqual(door);
		expect(near[0]!.d).toBeCloseTo(2, 5);
		for (let i = 1; i < near.length; i++) expect(near[i]!.d).toBeGreaterThanOrEqual(near[i - 1]!.d);
		for (const n of near) expect(n.door.street).toBe(true);
		expect(new Set(near.map((n) => n.id)).size).toBeGreaterThan(1);
	});
});

describe('every building inside (#629)', () => {
	it('reaches well past the pilot, and less far on low power', () => {
		expect(allInteriors(false)).toBe(ALL_INTERIORS.desktop);
		expect(allInteriors(true)).toBe(ALL_INTERIORS.lowPower);
		for (const t of [ALL_INTERIORS.desktop, ALL_INTERIORS.lowPower]) {
			expect(t.load).toBeGreaterThan(INTERIOR_STREAM.load);
			expect(t.drop).toBeGreaterThan(t.load);
		}
		expect(ALL_INTERIORS.lowPower.load).toBeLessThan(ALL_INTERIORS.desktop.load);
	});

	it('draws every held building in reach, nearest first, but the depots and the fallen', () => {
		const s = createInteriorStream(city, ALL_INTERIORS.desktop);
		s.focus(at.x, at.z);
		while (s.pending) s.step(1000);
		const reach = ALL_INTERIORS.desktop.load;
		const all = drawnAround(s, city, at.x, at.z, reach);
		expect(all.length).toBeGreaterThan(5);
		expect(new Set(all)).toEqual(new Set(within(reach, at.x, at.z)));
		const d = all.map((id) => s.lotDistance(id, at.x, at.z));
		expect(d).toEqual([...d].sort((p, q) => p - q));
		// A fallen building (#454) has no inside to draw.
		s.close(all[1]!);
		expect(drawnAround(s, city, at.x, at.z, reach)).not.toContain(all[1]);
		// A depot (#446) keeps its own prefab.
		const depot = {
			...city,
			buildings: city.buildings.map((b, id) => (id === all[0] ? { ...b, depot: true as const } : b))
		};
		expect(drawnAround(s, depot, at.x, at.z, reach)).not.toContain(all[0]);
	});
});
