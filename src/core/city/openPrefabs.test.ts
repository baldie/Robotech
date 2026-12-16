import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createInteriors, interiorFor } from './interior';
import { ITEM_SIZES, OPEN_PREFAB_IDS } from './kits';
import { MAX_TOP } from './layout';
import { checkOpenPrefabs, newOpenTally } from './openPrefabs.checks';
import { OPEN_PREFABS, PREFABS, pickPrefabDoors, prefabItem, prefabOf } from './prefabs';
import { cityLayout } from './simCity';

// The pre-built buildings you can walk into (#1381): a seeded sample here, every
// seed in openPrefabs.sweep.test.ts (#472).
const SEEDS = [5, 2];
const open = (seed: number) => cityLayout('', seed);

const within = (a: { x0: number; x1: number; z0: number; z1: number }, b: typeof a) =>
	a.x0 >= b.x0 - 1e-6 && a.x1 <= b.x1 + 1e-6 && a.z0 >= b.z0 - 1e-6 && a.z1 <= b.z1 + 1e-6;

describe('pre-built buildings you can walk into (#1381)', () => {
	it('are enterable by default, `?prefabdoors=sealed` the old shut buildings on the same lots', () => {
		expect(pickPrefabDoors('')).toBe('open');
		expect(pickPrefabDoors('?prefabdoors=open')).toBe('open');
		expect(pickPrefabDoors('?prefabdoors=sealed')).toBe('sealed');
		const sealed = cityLayout('?prefabdoors=sealed', 5);
		expect(sealed.buildings.some((b) => b.prefab?.open)).toBe(false);
		const opened = open(5);
		expect(opened.buildings.some((b) => b.prefab?.open)).toBe(true);
		// The same lots hold the same kinds: only the walk-in ones changed.
		opened.buildings.forEach((b, id) => {
			const was = sealed.buildings[id]!;
			expect(b.prefab?.id).toBe(was.prefab?.id);
			if (!b.prefab?.open) expect(b).toEqual(was);
			else expect(b.lot).toEqual(was.lot);
		});
	});

	it('each walk-in prefab matches its baked model, its body last, its stand-in thin', () => {
		const kits = JSON.parse(
			readFileSync(join(__dirname, '../../../public/assets/kits/kits.json'), 'utf8')
		) as { id: string; items: { id: string; size: number[] }[] }[];
		const kit = kits.find((k) => k.id === 'openprefabs')!;
		for (const id of OPEN_PREFAB_IDS) {
			const p = OPEN_PREFABS[id];
			const s = p.enter!.scale;
			for (const item of [id, `${id}.far`]) {
				const size = kit.items.find((i) => i.id === item)!.size;
				expect(ITEM_SIZES[`openprefabs/${item}`]).toEqual(size);
			}
			const size = kit.items.find((i) => i.id === id)!.size;
			// Its foot is the model's at its scale; the sealed one's own model at 1.
			expect(p.foot.x1 - p.foot.x0).toBeCloseTo(size[0]! * s, 1);
			expect(p.foot.z1 - p.foot.z0).toBeCloseTo(size[2]! * s, 1);
			expect(p.foot.x1 - p.foot.x0).toBeCloseTo((PREFABS[id].foot.x1 - PREFABS[id].foot.x0) * s, 1);
			for (const q of p.parts) expect(within(q, p.foot), id).toBe(true);
			expect(p.parts[0]!.y0).toBe(0);
			const body = p.parts.at(-1)!;
			expect(body.solidOnly).toBeUndefined();
			expect(body.y0).toBe(0);
			// Nothing solid in its body but its body: every other part is open (a portico)
			// or stands on its roof (a stair's headhouse), so no box fills a room.
			for (const q of p.parts.slice(0, -1)) expect(!!q.solidOnly || q.y0 >= body.y1, id).toBe(true);
			expect(size[1]! * s).toBeLessThan(MAX_TOP);
			// Every door on its body's front, our door's width inside it.
			for (const u of p.enter!.doors) {
				expect(u - 1.2).toBeGreaterThan(body.x0);
				expect(u + 1.2).toBeLessThan(body.x1);
			}
			// No box of its stand-in fills a storey, so none shows through its glass.
			expect(p.standIn?.length).toBeGreaterThan(0);
			for (const q of p.standIn!) {
				expect(Math.min(q.x1 - q.x0, q.y1 - q.y0, q.z1 - q.z0)).toBeLessThan(0.6);
				expect(within(q, p.foot)).toBe(true);
				expect(q.y1).toBeLessThanOrEqual(body.y1);
			}
		}
	});

	it('is solid out to its front wall’s drawn face beside its doors, so nothing sinks into the wall', () => {
		// The front wall's outer face on the ground storey, in its frame at its scale
		// (measured off the baked model: two 15 cm skins, the body 5 cm inside the inner).
		const FACE: Partial<Record<(typeof OPEN_PREFAB_IDS)[number], number>> = {
			shops_row: 6.15,
			city_hall: 6.15,
			apartments: 7.16 * 1.152
		};
		for (const [id, face] of Object.entries(FACE) as [keyof typeof FACE, number][]) {
			const p = OPEN_PREFABS[id];
			const body = p.parts.at(-1)!;
			const doors = p.enter!.doors;
			for (let x = body.x0 + 0.1; x < body.x1; x += 0.25) {
				if (doors.some((u) => Math.abs(x - u) < 1.35)) continue;
				const solid = p.parts.some(
					(q) =>
						q.x0 <= x &&
						q.x1 >= x &&
						q.y0 <= 1 &&
						q.y1 >= 1 &&
						q.z0 <= body.z1 + 1e-6 &&
						q.z1 >= face - 0.01
				);
				expect(solid, `${id} at x ${x.toFixed(2)}`).toBe(true);
			}
		}
	});

	for (const seed of SEEDS)
		it(`seed ${seed}: a floor for every storey, doors on the model's doorways, every door reaching the stair`, () => {
			const city = open(seed);
			const interiors = createInteriors(city, 16);
			const bad: string[] = [];
			const tally = newOpenTally();
			checkOpenPrefabs(city, (id) => interiors.interiorFor(id), bad, tally, ['desks', 'lobby']);
			expect(bad).toEqual([]);
			expect(tally.buildings).toBeGreaterThan(0);
			expect(tally.floors).toBeGreaterThanOrEqual(tally.buildings);
			expect(tally.doors).toBeGreaterThan(0);
		});

	it('draws its model from the walk-in kit at its scale, a sealed one from its own', () => {
		const city = open(5);
		for (const b of city.buildings) {
			if (!b.prefab) continue;
			if (b.prefab.open) {
				expect(prefabItem(b.prefab)).toBe(`openprefabs/${b.prefab.id}`);
				expect(b.prefab.open.scale).toBe(prefabOf(b.prefab).enter!.scale);
			} else expect(prefabItem(b.prefab).startsWith('openprefabs/')).toBe(false);
		}
	});

	it('a sealed one still has no inside (#1380)', () => {
		const city = open(5);
		const id = city.buildings.findIndex((b) => b.prefab && !b.prefab.open);
		expect(id).toBeGreaterThanOrEqual(0);
		expect(interiorFor(city, id).floors).toEqual([]);
	});
});
