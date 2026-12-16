import { describe, expect, it } from 'vitest';
import { box } from '../collision/proxy';
import {
	createHand,
	drop,
	droppedKitRacks,
	dropSpot,
	forget,
	HAND,
	handEnabled,
	heldOf,
	itemsHome,
	shownAt,
	nearestDropped,
	pickUp,
	settled
} from './hand';

// The street's top at y 0, and a kerb-high step and a wall to drop beside.
const street = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });
const world = (...more: ReturnType<typeof box>[]) => ({ near: () => [street, ...more] });
const pilot = (x: number, y: number, z: number, facing = 0, grounded = true) => ({
	position: { x, y, z },
	facing,
	grounded
});

describe("the pilot's hand (#918)", () => {
	it('holds one item at most: the kit first, read off the run’s own records', () => {
		expect(heldOf(null, null)).toBeNull();
		expect(heldOf({ toolkit: false, heldMs: 0 }, { phase: 'shelf' })).toBeNull();
		expect(heldOf({ toolkit: true, heldMs: 1200 }, null)).toEqual({
			kind: 'kit',
			heldMs: 1200,
			rack: null
		});
		expect(heldOf(null, { phase: 'carried' })).toEqual({ kind: 'tape' });
		expect(heldOf({ toolkit: false, heldMs: 0 }, { phase: 'dropped' })).toBeNull();
	});

	it('ships standard; `?hand=off` is its kill switch', () => {
		expect(handEnabled('')).toBe(true);
		expect(handEnabled('?hand=on')).toBe(true);
		for (const off of ['?hand=off', '?hand=0', '?hand=false', '?hand=OFF'])
			expect(handEnabled(off)).toBe(false);
	});

	it('drops at the pilot’s feet, a little ahead, settled on the street: never floating or sunk', () => {
		const at = dropSpot(pilot(10, 0, 5), world());
		expect(at.y).toBe(0);
		expect(at.x).toBeCloseTo(10, 6);
		expect(at.z).toBeCloseTo(5 + HAND.ahead, 6);
		// Facing +x, ahead is +x.
		const east = dropSpot(pilot(10, 0, 5, Math.PI / 2), world());
		expect(east.x).toBeCloseTo(10 + HAND.ahead, 6);
		expect(east.y).toBe(0);
	});

	it('settles on a kerb ahead, and on the floor the pilot stands on indoors', () => {
		const kerb = box({ x: 10, y: 0.075, z: 6 }, { x: 2, y: 0.075, z: 0.6 });
		expect(dropSpot(pilot(10, 0, 5), world(kerb)).y).toBeCloseTo(0.15, 6);
		// A floor 12 m up, the pilot on it.
		const floor = box({ x: 0, y: 11.9, z: 0 }, { x: 20, y: 0.1, z: 20 });
		expect(dropSpot(pilot(0, 12, 0), world(floor)).y).toBeCloseTo(12, 6);
	});

	it('facing a wall, drops at the pilot’s own feet rather than up it', () => {
		const wall = box({ x: 10, y: 5, z: 5.6 }, { x: 4, y: 5, z: 0.3 });
		const at = dropSpot(pilot(10, 0, 5), world(wall));
		expect(at).toEqual({ x: 10, y: 0, z: 5 });
	});

	it('at a roof’s edge, never over the drop: at the pilot’s feet on the roof', () => {
		// The pilot at the edge of a roof 9 m up, facing out over the street.
		const roof = box({ x: 0, y: 8.9, z: 0 }, { x: 5, y: 0.1, z: 5.2 });
		const at = dropSpot(pilot(0, 9, 5), world(roof));
		expect(at.y).toBeCloseTo(9, 6);
		expect(at.z).toBeCloseTo(5, 6);
	});

	it('in the air, falls to what is under the pilot', () => {
		const at = dropSpot(pilot(10, 3.2, 5, 0, false), world());
		expect(at.y).toBe(0);
	});

	it('keeps each dropped item’s own state, and picks up the nearest within reach on the same floor', () => {
		let hand = drop(createHand(), { kind: 'kit', heldMs: 2500 }, { x: 0, y: 0, z: 0 }, 0);
		hand = drop(hand, { kind: 'tape' }, { x: 1, y: 0, z: 0 }, 0);
		expect(hand.dropped.map((d) => d.id)).toEqual([0, 1]);
		expect(nearestDropped(hand, { x: 0.2, y: 0, z: 0 })!.item).toEqual({
			kind: 'kit',
			heldMs: 2500
		});
		expect(nearestDropped(hand, { x: 1.1, y: 0, z: 0 })!.item.kind).toBe('tape');
		expect(nearestDropped(hand, { x: 10, y: 0, z: 0 })).toBeNull();
		// Not from the floor above.
		expect(nearestDropped(hand, { x: 0, y: 4, z: 0 })).toBeNull();
		hand = pickUp(hand, 0);
		expect(hand.dropped.map((d) => d.id)).toEqual([1]);
		expect(forget(hand, 'tape').dropped).toEqual([]);
		expect(forget(hand, 'kit')).toBe(hand);
	});
});

describe('a dropped kit and its rack (#925)', () => {
	const at = { x: 0, y: 0, z: 0 };
	it('remembers its rack, and the kit in hand carries it', () => {
		expect(heldOf({ toolkit: true, heldMs: 0, rack: 7 }, null)).toEqual({
			kind: 'kit',
			heldMs: 0,
			rack: 7
		});
		let h = drop(createHand(), { kind: 'kit', heldMs: 0, rack: 7 }, at, 0, 1000);
		h = drop(h, { kind: 'tape' }, at, 0, 1000);
		expect(droppedKitRacks(h)).toEqual([7]);
		expect(h.dropped[0]!.downAt).toBe(1000);
	});
	it('goes home homeMs after it was put down, each while its home stands (#924)', () => {
		let h = drop(createHand(), { kind: 'kit', heldMs: 0, rack: 7 }, at, 0, 1000);
		h = drop(h, { kind: 'tape' }, at, 0, 1000);
		const all = () => true;
		expect(itemsHome(h, 1000 + HAND.homeMs - 1, all)).toEqual({ hand: h, home: [] });
		const home = itemsHome(h, 1000 + HAND.homeMs, all);
		expect(home.home).toEqual(['kit', 'tape']);
		expect(home.hand.dropped).toEqual([]);
		expect(droppedKitRacks(home.hand)).toEqual([]);
		// The tape's home down: it stays, however long.
		const kitOnly = itemsHome(h, 1000 + HAND.homeMs * 5, (item) => item.kind === 'kit');
		expect(kitOnly.home).toEqual(['kit']);
		expect(kitOnly.hand.dropped.map((d) => d.item.kind)).toEqual(['tape']);
	});
	it('blinks only in its last 10 s, slowly at first and faster at the end (#924)', () => {
		const d = drop(createHand(), { kind: 'tape' }, at, 0, 0).dropped[0]!;
		const start = HAND.homeMs - HAND.blinkMs;
		for (let t = 0; t < start; t += 250) expect(shownAt(d, t, true)).toBe(true);
		// Flips in a second at the start, and in the last second about five times as often.
		const flips = (from: number, to: number) => {
			let n = 0;
			let was = shownAt(d, from, true);
			for (let t = from + 5; t < to; t += 5) {
				const now = shownAt(d, t, true);
				if (now !== was) n++;
				was = now;
			}
			return n;
		};
		const first = flips(start, start + 1000);
		const last = flips(HAND.homeMs - 1000, HAND.homeMs);
		expect(first).toBeGreaterThanOrEqual(1);
		expect(first).toBeLessThanOrEqual(3);
		expect(last).toBeGreaterThanOrEqual(8);
		expect(last).toBeLessThanOrEqual(11);
		// Never going home (its home down): never blinks.
		for (let t = start; t < HAND.homeMs * 2; t += 50) expect(shownAt(d, t, false)).toBe(true);
	});
});

describe('an item a solid comes to stand round (#1700)', () => {
	const at = { x: 0, y: 0, z: 0 };

	it('is pushed out past the nearest side of one too tall to lift it onto, onto the street', () => {
		// A leg 7.6 m tall, its +x side 0.4 m from the item, its -x side 2.1 m.
		const leg = box({ x: -0.85, y: 3.8, z: 0 }, { x: 1.25, y: 3.8, z: 1.4 });
		const out = settled(at, world(leg));
		expect(out.x).toBeGreaterThan(0.4);
		expect(out.x).toBeLessThan(0.7);
		expect(out.z).toBeCloseTo(0, 9);
		expect(out.y).toBeCloseTo(0, 9);
	});

	it('is pushed on past a second solid that stands against the first', () => {
		const leg = box({ x: -0.85, y: 3.8, z: 0 }, { x: 1.25, y: 3.8, z: 1.4 });
		const next = box({ x: 1.0, y: 3.8, z: 0 }, { x: 0.6, y: 3.8, z: 3 });
		const out = settled(at, world(leg, next));
		for (const b of [leg, next])
			expect(
				Math.abs(out.x - b.center.x) < b.half.x && Math.abs(out.z - b.center.z) < b.half.z
			).toBe(false);
		expect(out.y).toBeCloseTo(0, 9);
	});

	it('is pushed past a side with a face under it, never off over a drop', () => {
		// The leg's nearest side (+x) stands over a hole: no street there.
		const leg = box({ x: -0.85, y: 3.8, z: 0 }, { x: 1.25, y: 3.8, z: 1.4 });
		const ground = box({ x: -50, y: -30, z: 0 }, { x: 50, y: 30, z: 50 });
		const out = settled(at, { near: () => [ground, leg] });
		expect(out.x).toBeLessThanOrEqual(0);
		expect(Math.abs(out.x - leg.center.x) < leg.half.x && Math.abs(out.z) < leg.half.z).toBe(false);
		expect(out.y).toBeCloseTo(0, 9);
	});

	it('is left be under one standing clear over it, and lifted onto a car-high one as before', () => {
		const table = box({ x: 0, y: 6, z: 0 }, { x: 2, y: 0.8, z: 2 });
		expect(settled(at, world(table))).toBe(at);
		const car = box({ x: 0, y: 0.7, z: 0 }, { x: 1, y: 0.7, z: 2.2 });
		expect(settled(at, world(car)).y).toBeCloseTo(1.4, 9);
	});
});

describe('fallen homes outlive every change to the hand (#1691)', () => {
	it('drop, pick up, forget and going home each keep homesDown', () => {
		const down = { ...createHand(), homesDown: [7] };
		const one = drop(down, { kind: 'tape' }, { x: 0, y: 0, z: 0 }, 0, 0);
		expect(one.homesDown).toEqual([7]);
		const two = drop(one, { kind: 'beacon' }, { x: 1, y: 0, z: 0 }, 0, 0);
		expect(two.homesDown).toEqual([7]);
		expect(pickUp(two, 0).homesDown).toEqual([7]);
		expect(forget(two, 'tape').homesDown).toEqual([7]);
		expect(itemsHome(two, HAND.homeMs, () => true).hand.homesDown).toEqual([7]);
	});
});
