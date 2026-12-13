// Crates, cartons, pallets and the concrete barrier that break into a drawn
// heap (#1210, the city upgrade's slice N1). One seeded city here;
// breakProps.sweep.test runs the same checks on more.
import { describe, expect, it } from 'vitest';
import { EXPERIMENTS } from '../experiments';
import { breakPropChecks } from './breakProps.checks';
import { Breakables, breakKindOf, brokenHeaps, UNBREAKABLE, writeBroken } from './breakables';
import { massOf } from './breakThrough';
import type { Placement } from './dressing';
import {
	BREAK_PROPS,
	brokenOf,
	heapBudgetOf,
	ITEM_SIZES,
	ITEM_TRIANGLES,
	KIT_IDS,
	SEALED_KITS,
	type ItemRef
} from './kits';
import { macrossCity } from './levels';
import { pickBreakProps } from './pick';
import { kitSolidity } from './solids';
import { cityWorld, heapsOf } from '../world/city';
import { boxesNear, occluders } from '../world/occlusion';

const at = (item: ItemRef, x: number, z: number, over: Partial<Placement> = {}): Placement => ({
	item,
	x,
	y: 0,
	z,
	yaw: 0.3,
	scale: 1,
	prop: -1,
	...over
});

const WHOLE = BREAK_PROPS.map((id) => `breakprops/${id}` as ItemRef);

describe('the breaking props (#1210)', () => {
	it('each breaks into its heap, which stands whatever hits it, and both are baked', () => {
		expect(KIT_IDS).toContain('breakprops');
		expect(SEALED_KITS).toContain('breakprops');
		for (const item of WHOLE) {
			expect(breakKindOf(item), item).toBe('heap');
			const heap = brokenOf(item)!;
			expect(heap, item).toBe(`${item}.broken`);
			expect(breakKindOf(heap), heap).toBeNull();
			expect(UNBREAKABLE[heap], heap).toBeDefined();
			expect(ITEM_SIZES[item], item).toBeDefined();
			expect(ITEM_SIZES[heap], heap).toBeDefined();
			// A heap lies low: never as tall as the prop stood (the pallet is flat either way).
			expect(ITEM_SIZES[heap]![1], heap).toBeLessThanOrEqual(ITEM_SIZES[item]![1] + 0.01);
			// Street furniture to the pilot until it breaks; it has a mass to slow a mover by.
			expect(kitSolidity(item), item).toBe('dressing');
			expect(massOf(item), item).toBeGreaterThan(0);
		}
		expect(brokenOf('boxes/crate')).toBeNull();
		expect(brokenOf('rivercars/hatch')).toBeNull();
	});

	it('keeps each heap within its budget: 2.5 times its prop whole (the barrier: the jersey it stands for)', () => {
		for (const item of WHOLE) {
			const heap = brokenOf(item)!;
			expect(ITEM_TRIANGLES[heap]!, heap).toBeLessThanOrEqual(heapBudgetOf(heap));
		}
		expect(heapBudgetOf('breakprops/crate.broken')).toBe(480);
		expect(heapBudgetOf('breakprops/barrier.broken')).toBe(500);
	});
});

describe('a heap breaking (#1210)', () => {
	it('goes, box and all, once its turn in the ripple comes, and comes back on a new run', () => {
		const crate = at('breakprops/crate', 0, 0);
		const gone = new Set<Placement>();
		const b = new Breakables([crate, at('lights/signal', 30, 0)], {
			lowPower: false,
			heapsGone: gone
		});
		expect(b.hit('stomp', { x: 3, y: 0, z: 0 }, 1000)).toBe(1);
		expect(b.stateOf(crate)?.kind).toBe('heap');
		// Not before it starts.
		expect(b.stepHeaps(999)).toEqual([]);
		expect(gone.size).toBe(0);
		const start = b.stateOf(crate)!.at;
		expect(b.stepHeaps(start)).toEqual([crate]);
		expect(gone.has(crate)).toBe(true);
		// Once each.
		expect(b.stepHeaps(start + 1000)).toEqual([]);
		// Never posed: it is gone, its heap drawn in its place.
		expect(writeBroken(new Float32Array(16), 0, crate, b.stateOf(crate)!, start + 500)).toBe(false);
		b.reset();
		expect(b.isBroken(crate)).toBe(false);
		expect(b.stepHeaps(start + 2000)).toEqual([]);
	});

	it('brings a stack down together, whichever of it is hit', () => {
		const base = at('breakprops/crate-large', 5, 5);
		const top = at('breakprops/carton', 5, 5, { y: 1.012, yaw: 0.6 });
		const beside = at('breakprops/carton', 9, 5);
		const gone = new Set<Placement>();
		const b = new Breakables([base, top, beside], { lowPower: false, heapsGone: gone });
		// Run into the top carton alone: the crate under it goes too.
		expect(b.knock(top, { x: 3, y: 1.2, z: 5 }, 0)).toBe(true);
		expect(b.isBroken(base) && b.isBroken(top)).toBe(true);
		expect(b.isBroken(beside)).toBe(false);
		b.stepHeaps(10_000);
		expect([...gone]).toEqual(expect.arrayContaining([base, top]));
	});

	it('lays each heap on the ground of its stack, where its prop stood', () => {
		const base = at('breakprops/pallet', 5, 5, { y: 0.2, prop: 12 });
		const top = at('breakprops/crate', 5, 5, { y: 0.345 });
		const heaps = brokenHeaps([base, top, at('street/bin', 0, 0)]);
		expect(heaps.size).toBe(2);
		for (const [heap, prop] of heaps) {
			expect(heap.item).toBe(brokenOf(prop.item));
			expect([heap.x, heap.z]).toEqual([prop.x, prop.z]);
			expect(heap.y).toBe(0.2);
			expect(heap.prop).toBe(-1);
		}
		// The upper one turned, so the two make one pile, not one heap twice.
		const yaws = [...heaps.keys()].map((h) => h.yaw);
		expect(yaws[0]).not.toBe(yaws[1]);
	});

	it('takes its box out of the pilot’s way once it is gone', () => {
		const city = macrossCity(7);
		const crate = at('breakprops/crate-large', 0, 0);
		const world = cityWorld(city, { placements: [crate] });
		const mine = world.boxes.filter((e) => e.placement === crate);
		expect(mine.length).toBe(1);
		// Mapped for the foot world to drop (render/city/biome standingPosts), as a car's is.
		expect([...heapsOf(world)]).toEqual([[mine[0]!.box, crate]]);
		const o = occluders(world);
		expect(boxesNear(o, 0, 0, 1, 0xffffff)).toContain(mine[0]);
		world.gone!.add(crate);
		expect(boxesNear(o, 0, 0, 1, 0xffffff)).not.toContain(mine[0]);
	});
});

describe('the switch (#1210)', () => {
	it('is standard, ?breakprops=old the old boxes, with an Experimental entry', () => {
		expect(pickBreakProps('')).toBe('pieces');
		expect(pickBreakProps('?breakprops=old')).toBe('old');
		const entry = EXPERIMENTS.find((e) => e.param === 'breakprops');
		expect(entry?.issue).toBe(1210);
		expect(entry?.options.map((o) => o.label)).toEqual(['Pieces', 'Old']);
	});
});

describe('the street’s heaps, one city (#1210)', () => {
	breakPropChecks([macrossCity(7)], 3);
});
