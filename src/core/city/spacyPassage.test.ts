/**
 * The passage from every depot's room down to its hangar's hall (#1773).
 * David, 2026-12-16: "include a connecting hall from the depot to the bunker.
 * This hallway is also instanced because it is attached to the bunker."
 *
 * Its shape on the five shot seeds: a person's door in the room's side wall,
 * a drop from the room's floor to the hall's short enough to run in under
 * 25 s, clear of the shaft, the tunnel and the hold's walls; the place lookup
 * calls all of it the depot's hangar from the door's threshold on; the world
 * has it dug out of the slab, the bounds and the floor knowing its air.
 */
import { describe, expect, it } from 'vitest';
import { defaultGrazeTuning } from '../collision/graze';
import type { Box } from '../collision/proxy';
import { placeAt, placeWorld } from '../place/place';
import { PILOT } from '../onfoot/pilot';
import { cityWorld } from '../world/city';
import { LAYER } from '../world/layers';
import { citySim } from './simCity';
import { inPassage, PASSAGE, type SpacyPassage } from './spacyPassage';
import type { Flight } from '../world/flight';
import { SPACY, type SpacyHangar } from './spacyHangar';
import type { CityLayout } from './layout';
import { tunnelPlan } from './tunnel';
import { CITY } from './layout';
import { BUNKER } from './bunker';

const SEEDS = [1, 5, 6, 9, 10] as const;

/** Whether an upright box holds a point. */
const pointInBox = (p: { x: number; y: number; z: number }, b: Box) =>
	Math.abs(p.x - b.center.x) < b.half.x &&
	Math.abs(p.y - b.center.y) < b.half.y &&
	Math.abs(p.z - b.center.z) < b.half.z;

const layouts = new Map<number, CityLayout>();
function layoutOf(seed: number): CityLayout {
	let l = layouts.get(seed);
	if (!l) {
		l = citySim(`?cityseed=${seed}`, seed, { lowPower: false, graze: defaultGrazeTuning }).layout;
		layouts.set(seed, l);
	}
	return l;
}

/** Every hangar of the five seeds with its passage (null where it has none). */
function everyHangar(): {
	seed: number;
	layout: CityLayout;
	h: SpacyHangar;
	p: SpacyPassage | null;
}[] {
	return SEEDS.flatMap((seed) => {
		const layout = layoutOf(seed);
		return (layout.spacyHangars ?? []).map((h) => ({
			seed,
			layout,
			h,
			p: (h as { passage?: SpacyPassage | null }).passage ?? null
		}));
	});
}

const lengthOf = (route: readonly { x: number; y: number; z: number }[]) =>
	route.reduce(
		(n, p, i) => (i ? n + Math.hypot(p.x - route[i - 1]!.x, p.z - route[i - 1]!.z) : 0),
		0
	);

const midOf = (v: { x0: number; x1: number; z0: number; z1: number; y0: number }) => ({
	x: (v.x0 + v.x1) / 2,
	y: v.y0 + 0.05,
	z: (v.z0 + v.z1) / 2
});

describe('the passage from each depot down to its hangar (#1773)', () => {
	it('every hangar in the five shot seeds has one', { timeout: 120_000 }, () => {
		const all = everyHangar();
		expect(all.length).toBeGreaterThanOrEqual(15);
		const missing = all.filter((e) => !e.p).map((e) => `seed ${e.seed}: depot ${e.h.building}`);
		expect(missing).toEqual([]);
	});

	it(
		"its door is a person's door in its own room's side wall, at the room's floor",
		{ timeout: 120_000 },
		() => {
			for (const { seed, layout, h, p } of everyHangar()) {
				expect(p, `seed ${seed} depot ${h.building}`).toBeTruthy();
				if (!p) continue;
				const b = layout.buildings[h.building]!.bunker!;
				expect(p.building).toBe(h.building);
				const d = p.door;
				expect(Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1])).toBeCloseTo(BUNKER.door.width, 6);
				expect(d.y1 - d.y0).toBeCloseTo(BUNKER.door.height, 6);
				expect(d.y0).toBe(b.deep);
				// On the room's outline, across the front (a side wall), its out along the front.
				const r = b.room;
				const onSide = (x: number, z: number) =>
					b.out[0] === 0
						? Math.min(Math.abs(x - r.x0), Math.abs(x - r.x1))
						: Math.min(Math.abs(z - r.z0), Math.abs(z - r.z1));
				expect(onSide(d.a[0], d.a[1])).toBeLessThan(1e-6);
				expect(onSide(d.b[0], d.b[1])).toBeLessThan(1e-6);
				expect(Math.abs(d.out[0] * b.out[0] + d.out[1] * b.out[1])).toBeLessThan(1e-9);
			}
		}
	);

	it(
		"drops from the room's floor to the hall's, a walk under 25 s at a run",
		{ timeout: 120_000 },
		() => {
			for (const { seed, layout, h, p } of everyHangar()) {
				expect(p, `seed ${seed} depot ${h.building}`).toBeTruthy();
				if (!p) continue;
				const b = layout.buildings[h.building]!.bunker!;
				expect(p.top).toBe(b.deep);
				expect(p.bottom).toBe(h.floor);
				expect(p.flights.length).toBe(PASSAGE.flights);
				const seconds = lengthOf(p.route) / PILOT.jog;
				expect(seconds, `seed ${seed} depot ${h.building}`).toBeLessThan(25);
				const end = p.route.at(-1)!;
				expect(end.y).toBe(h.floor);
				expect(
					end.x > h.hall.x0 && end.x < h.hall.x1 && end.z > h.hall.z0 && end.z < h.hall.z1
				).toBe(true);
			}
		}
	);

	it(
		'keeps clear of the shaft, the tunnel and the hold walls, and meets the hall only at its exit',
		{ timeout: 120_000 },
		() => {
			const meet = (a: { x0: number; x1: number; z0: number; z1: number }, b: typeof a, pad = 0) =>
				a.x0 - pad < b.x1 && b.x0 - pad < a.x1 && a.z0 - pad < b.z1 && b.z0 - pad < a.z1;
			for (const { seed, layout, h, p } of everyHangar()) {
				expect(p, `seed ${seed} depot ${h.building}`).toBeTruthy();
				if (!p) continue;
				const tunnel = layout.tunnel ? tunnelPlan(layout.tunnel) : null;
				for (const v of p.air) {
					expect(meet(v, h.pad, 1.5), `seed ${seed}: the shaft`).toBe(false);
					if (tunnel) expect(meet(v, tunnel, SPACY.clear), `seed ${seed}: the tunnel`).toBe(false);
					expect(v.x0 >= CITY.x0 + SPACY.clear && v.x1 <= CITY.x1 - SPACY.clear).toBe(true);
					expect(v.z0 >= CITY.z0 + SPACY.clear && v.z1 <= CITY.z1 - SPACY.clear).toBe(true);
					// In the hall's air (its plan, floor to ceiling): only the exit.
					const inHallAir = meet(v, h.hall) && v.y0 < h.ceiling && v.y1 > h.floor;
					expect(inHallAir, `seed ${seed}: a volume in the hall`).toBe(v === p.exit);
				}
			}
		}
	);

	it(
		"the place lookup calls it the depot's hangar from the door's threshold on; the room stays the room",
		{ timeout: 120_000 },
		() => {
			for (const { seed, layout, h, p } of everyHangar()) {
				expect(p, `seed ${seed} depot ${h.building}`).toBeTruthy();
				if (!p) continue;
				const world = placeWorld(layout);
				const [room, ...rest] = p.route;
				expect(placeAt(world, room!).kind, `seed ${seed}: the room`).toBe('bunker');
				expect(inPassage(p, room!)).toBe(false);
				for (const at of rest) {
					const place = placeAt(world, at);
					expect(
						place.kind,
						`seed ${seed} at ${at.x.toFixed(1)},${at.y.toFixed(1)},${at.z.toFixed(1)}`
					).toBe('hangar');
					expect(place.building).toBe(h.building);
				}
				for (const v of p.air) expect(inPassage(p, midOf(v))).toBe(true);
			}
		}
	);

	it(
		'the world has it dug out of the slab, its landings solid, the bounds and the floor knowing it',
		{ timeout: 120_000 },
		() => {
			const layout = layoutOf(5);
			const world = cityWorld(layout);
			const hold = world.boxes.filter((e) => e.layers & LAYER.HOLD).map((e) => e.box);
			for (const h of layout.spacyHangars ?? []) {
				const p = (h as { passage?: SpacyPassage | null }).passage ?? null;
				expect(p, `depot ${h.building}`).toBeTruthy();
				if (!p) continue;
				for (const v of [p.slot, ...p.air]) {
					const c = { x: (v.x0 + v.x1) / 2, y: (v.y0 + v.y1) / 2, z: (v.z0 + v.z1) / 2 };
					// The spine stands in the well's middle: look a lane over.
					const q = v === p.well ? { ...c, y: p.top + 1 } : c;
					expect(
						hold.some((b) => pointInBox(q, b)),
						`depot ${h.building}: slab left in the air`
					).toBe(false);
					expect(world.bounds.inside(q, 0.1), `depot ${h.building}: bounds`).toBe(true);
				}
				const corridor = p.air[0]!;
				expect(
					world.bounds.floorAt(
						(corridor.x0 + corridor.x1) / 2,
						(corridor.z0 + corridor.z1) / 2,
						p.top + 1
					)
				).toBe(p.top);
				const exit = p.exit;
				expect(
					world.bounds.floorAt((exit.x0 + exit.x1) / 2, (exit.z0 + exit.z1) / 2, p.bottom + 1)
				).toBe(p.bottom);
				// Each landing but the bottom's is a solid slab in the world.
				const solids = world.boxes.map((e) => e.box);
				for (const l of p.landings) {
					const top = { x: (l.x0 + l.x1) / 2, y: l.y1 - 0.05, z: (l.z0 + l.z1) / 2 };
					expect(
						solids.some((b) => pointInBox(top, b)),
						`depot ${h.building}: a landing`
					).toBe(true);
				}
			}
		}
	);

	it(
		"its guard (#2421) stands across the second flight's lane at the top landing's edge, solid, clear of both flights and the route",
		{ timeout: 120_000 },
		() => {
			const layout = layoutOf(5);
			const world = cityWorld(layout);
			const solids = world.boxes.map((e) => e.box);
			for (const { seed, h, p } of everyHangar()) {
				if (!p) continue;
				const g = p.guard;
				const where = `seed ${seed} depot ${h.building}`;
				// Floor to ceiling: the top landing's slab to the well's head.
				expect(g.y0, where).toBeCloseTo(p.top - PASSAGE.slab, 6);
				expect(g.y1, where).toBeCloseTo(p.well.y1, 6);
				// Over the second flight's foot (its lane, by the top landing), never over the first's.
				const [first, second] = p.flights as [Flight, Flight];
				const overFoot = (f: Flight, end: 'from' | 'to') => {
					const q = f[end];
					const dx = f.to[0] - f.from[0],
						dz = f.to[1] - f.from[1];
					const run = Math.hypot(dx, dz);
					// Just past the end, on the lane's middle.
					const k = end === 'from' ? 0.1 : -0.1;
					return { x: q[0] + (dx / run) * k, z: q[1] + (dz / run) * k };
				};
				const inPlan = (q: { x: number; z: number }) =>
					q.x > g.x0 && q.x < g.x1 && q.z > g.z0 && q.z < g.z1;
				expect(inPlan(overFoot(second, 'from')), `${where}: over the second flight's foot`).toBe(
					true
				);
				expect(inPlan(overFoot(first, 'to')), `${where}: over the first flight's head`).toBe(false);
				// Never in the walk: no route point within the pilot's radius of it on plan at its height.
				for (const r of p.route)
					if (r.y + PILOT.height > g.y0 && r.y < g.y1) {
						const dx = Math.max(g.x0 - r.x, 0, r.x - g.x1),
							dz = Math.max(g.z0 - r.z, 0, r.z - g.z1);
						expect(Math.hypot(dx, dz), `${where}: the route`).toBeGreaterThan(PILOT.radius);
					}
				// Solid in seed 5's world.
				if (seed === 5) {
					const c = { x: (g.x0 + g.x1) / 2, y: p.top + 1, z: (g.z0 + g.z1) / 2 };
					expect(
						solids.some((b) => pointInBox(c, b)),
						`${where}: solid`
					).toBe(true);
				}
			}
		}
	);

	it(
		'its cable runs (#2421) pass over the head of a pilot on every flight and landing, or stand in a corner',
		{ timeout: 120_000 },
		() => {
			for (const { seed, h, p } of everyHangar()) {
				if (!p) continue;
				const where = `seed ${seed} depot ${h.building}`;
				expect(p.cables.length, where).toBeGreaterThan(0);
				const w = p.well;
				// What a pilot can stand on under (x, z), at or below y.
				const under = (x: number, y: number, z: number) => {
					let top = p.bottom;
					for (const l of p.landings)
						if (x > l.x0 && x < l.x1 && z > l.z0 && z < l.z1 && l.y1 <= y)
							top = Math.max(top, l.y1);
					for (const f of p.flights) {
						const dx = f.to[0] - f.from[0],
							dz = f.to[1] - f.from[1];
						const run = Math.hypot(dx, dz);
						const m = ((x - f.from[0]) * dx + (z - f.from[1]) * dz) / run;
						const across = Math.abs((x - f.from[0]) * dz - (z - f.from[1]) * dx) / run;
						if (m < 0 || m > run || across > f.width / 2) continue;
						const s = f.y0 + ((f.y1 - f.y0) * m) / run + (f.y1 - f.y0) / f.steps;
						if (s <= y) top = Math.max(top, s);
					}
					return top;
				};
				const corner = (x: number, z: number) =>
					Math.min(x - w.x0, w.x1 - x) < 0.3 && Math.min(z - w.z0, w.z1 - z) < 0.3;
				for (const run of p.cables)
					for (let i = 0; i + 1 < run.length; i++) {
						const a = run[i]!,
							b = run[i + 1]!;
						const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / 0.1);
						for (let k = 0; k <= n; k++) {
							const q = {
								x: a.x + ((b.x - a.x) * k) / n,
								y: a.y + ((b.y - a.y) * k) / n,
								z: a.z + ((b.z - a.z) * k) / n
							};
							// In the well, against its walls (never in a lane's middle).
							expect(q.x >= w.x0 && q.x <= w.x1 && q.z >= w.z0 && q.z <= w.z1, where).toBe(true);
							if (corner(q.x, q.z)) continue;
							const head = q.y - 0.1 - under(q.x, q.y, q.z);
							expect(
								head,
								`${where}: a cable at ${q.x.toFixed(1)},${q.y.toFixed(1)},${q.z.toFixed(1)}`
							).toBeGreaterThan(PILOT.height + 0.3);
						}
					}
			}
		}
	);
});
