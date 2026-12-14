import { beforeAll, describe, expect, it } from 'vitest';
import { macrossCity } from './levels';
import { withDepots } from '../depot/depots';
import type { Placement } from './dressing';
import { holdDress } from './holdDress';
import { holdJoin } from './holdJoin';
import { ITEM_TRIANGLES, packPose, type ItemRef } from './kits';
import {
	allBakedItems,
	blank,
	drawnCorners,
	expectPlacersDraw,
	placerItems,
	type BakedItem
} from './kitMeshes.checks';
import { pickHullEdge } from './pick';
import { bunkerDress, bunkerDressSeed } from './bunkerDress';

// Every kit item drawn has a mesh (#1332). The roofs' duct straights looked
// invisible: they had their triangles, but were drawn off their runs, the
// pack's frame mistaken for the drawn one. So this holds both halves: every
// item any placer emits resolves to a mesh with triangles in its committed
// baked kit (or is built in code), and the pieces the pack lays along their own
// +x from x = 0 are drawn where their placer means them, in Babylon's frame.

let baked: Map<ItemRef, BakedItem>;
beforeAll(async () => {
	baked = await allBakedItems();
});

describe('every kit item drawn has a mesh (#1332)', () => {
	it('every item the kits table names is a node with triangles in its baked kit', () => {
		const bad: string[] = [];
		for (const item of Object.keys(ITEM_TRIANGLES) as ItemRef[]) {
			const why = blank(baked, item);
			if (why) bad.push(`${item}: ${why}`);
			// The table's count is the baked kit's (the frame budget reads it).
			else if (baked.get(item)!.triangles !== ITEM_TRIANGLES[item])
				bad.push(
					`${item}: ${baked.get(item)!.triangles} baked, ${ITEM_TRIANGLES[item]} in the table`
				);
		}
		expect(bad).toEqual([]);
	});

	it("every item a city's placers emit resolves to a mesh with triangles (a sample: the sweep has every placer)", () => {
		expectPlacersDraw(baked, placerItems(5, { every: 120, whole: false }));
	});

	it('turns a piece about so it draws where it was meant (packPose)', () => {
		// A 2 m straight meant along +x from the origin, as drawn: x from 0 to 2.
		const meant: Placement = {
			item: 'roofplant/duct-2',
			x: 0,
			y: 0,
			z: 0,
			yaw: 0,
			scale: 1,
			prop: -1
		};
		const item = baked.get('roofplant/duct-2')!;
		const xsOf = (p: Placement) => drawnCorners(p, item).map(([x]) => x);
		// Placed by its pack frame it runs back from the origin: the bug.
		expect(Math.min(...xsOf(meant))).toBeCloseTo(-2, 3);
		const pose = packPose(0, 0, 'z');
		const fixed = { ...meant, ...pose };
		expect(Math.min(...xsOf(fixed))).toBeCloseTo(0, 3);
		expect(Math.max(...xsOf(fixed))).toBeCloseTo(2, 3);
	});

	it("draws the bunker's pipes and tray and the hold join's pipe on from their anchors", () => {
		const layout = withDepots(macrossCity(5, { hull: pickHullEdge('') }));
		let runs = 0;
		layout.buildings.forEach((b, id) => {
			if (!b.bunker) return;
			const pieces = bunkerDress(b.bunker, bunkerDressSeed(layout.seed, id)).placements;
			// The main pipe's straights and the tray's lengths: each run end to end, no gap, and
			// none reaching back past the run's first anchor into the wall behind it.
			for (const name of ['pipe-l-200', 'tray']) {
				const list = pieces.filter((p) => p.item === `bunkerdress/${name}`);
				if (!list.length) continue;
				runs++;
				const item = baked.get(`bunkerdress/${name}`)!;
				// Along the run: both run into the room, away from its blast door (core/city/bunkerDress).
				const a = list[0]!;
				const d = [-b.bunker.out[0], -b.bunker.out[1]] as const;
				const along = (x: number, zz: number) => (x - a.x) * d[0] + (zz - a.z) * d[1];
				const first = Math.min(...list.map((p) => along(p.x, p.z)));
				const spans = list
					.map((p) => {
						const us = drawnCorners(p, item).map(([x, , zz]) => along(x, zz) - first);
						return [Math.min(...us), Math.max(...us)] as const;
					})
					.sort((p, q) => p[0] - q[0]);
				const at = `bunker ${id} ${name}`;
				expect(spans[0]![0], `${at} reaches back past its anchor`).toBeGreaterThan(-0.05);
				let reach = spans[0]![1];
				for (const [u0, u1] of spans.slice(1)) {
					expect(u0, `${at} gap at ${reach.toFixed(2)}`).toBeLessThanOrEqual(reach + 0.01);
					reach = Math.max(reach, u1);
				}
			}
		});
		expect(runs).toBeGreaterThan(0);
		// The hold join's pipes and pistons: each drawn over the stretch of wall it claimed.
		const dress = holdDress(layout);
		const pieces = holdJoin(layout, dress, { lowPower: false });
		let held = 0;
		for (const piece of pieces) {
			const p = piece.placement;
			if (p.item !== 'holdjoin/pipe' && p.item !== 'holdjoin/piston') continue;
			held++;
			const w = dress.walls[piece.wall]!;
			const along = drawnCorners(p, baked.get(p.item)!).map(
				([x, , z]) => (x - w.a.x) * w.along.x + (z - w.a.z) * w.along.z
			);
			const at = `${p.item} on the ${w.name} wall at ${piece.s0.toFixed(1)}`;
			expect(Math.min(...along), at).toBeGreaterThan(piece.s0 - 0.05);
			expect(Math.max(...along), at).toBeLessThan(piece.s1 + 0.05);
		}
		expect(held).toBeGreaterThan(0);
	});
});
