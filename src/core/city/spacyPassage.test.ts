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
});
