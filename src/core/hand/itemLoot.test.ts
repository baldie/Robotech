import { describe, expect, it } from 'vitest';
import type { Beacon } from '../beacon/beacon';
import { createBeacon } from '../beacon/beacon';
import type { Repair } from '../depot/repair';
import { ALWAYS_SHOWN } from '../onfoot/loot';
import { createHand, drop, heldOf, pickUp, type Hand, type Item } from './hand';
import { ITEM_LOOT, itemLoot } from './itemLoot';

const racks = [
	{ building: 4, at: { x: 10, y: 0, z: 20 } },
	{ building: 9, at: { x: -50, y: 3.2, z: 80 } }
];
const beaconShelf = { x: 200, y: 6.4, z: -30 };
const homes = { racks, beaconShelf };
const repair = (over: Partial<Repair> = {}): Repair => ({
	toolkit: false,
	heldMs: 0,
	gone: [],
	...over
});
const beacon = (phase: Beacon['phase']): Beacon => ({ ...createBeacon(), phase });
const ids = (run: Parameters<typeof itemLoot>[0]) => itemLoot(run, homes).map((p) => p.id);
const lying = { x: 33, y: 0, z: -7 };

describe('held items on the radar (#1247)', () => {
	it('marks every item kind the radar marked before it was picked up', () => {
		// The kit's rack is a toolkit, the tape's shelf a cassette, the beacon's shelf a beacon.
		expect(ITEM_LOOT).toEqual({ kit: 'toolkit', tape: 'cassette', beacon: 'beacon' });
	});

	it('the kit: its rack, then nowhere while held, then where it was dropped', () => {
		const shelf = { repair: repair(), hand: createHand() };
		expect(ids(shelf)).toEqual(['rack.4', 'rack.9']);
		// Taken from rack 4: in the hand, so no rack and no kit is marked.
		const held = { repair: repair({ toolkit: true, rack: 4 }), hand: createHand() };
		expect(heldOf(held.repair, null)?.kind).toBe('kit');
		expect(ids(held)).toEqual([]);
		// Dropped: the kit leaves the hand (toolkit false) and lies in the street.
		const item: Item = { kind: 'kit', heldMs: 400, rack: 4 };
		const down = { repair: repair(), hand: drop(createHand(), item, lying, 0) };
		const points = itemLoot(down, homes);
		// Its own rack stays empty (#925); the other rack offers again; the kit lies where it fell.
		expect(points.map((p) => p.id)).toEqual(['rack.9', 'dropped.0']);
		expect(points[1]).toEqual({ id: 'dropped.0', kind: 'toolkit', ...lying });
		// Picked up again: held, nowhere.
		const again = {
			repair: repair({ toolkit: true, rack: 4 }),
			hand: pickUp(down.hand, 0)
		};
		expect(ids(again)).toEqual([]);
	});

	it('the tape: none while held, where it lies once dropped (its shelf is the cassette’s own)', () => {
		expect(ids({ hand: createHand() })).toEqual([]);
		const hand = drop(createHand(), { kind: 'tape' }, lying, 0);
		const [p] = itemLoot({ hand }, homes);
		expect(p).toEqual({ id: 'dropped.0', kind: 'cassette', ...lying });
		// Always shown, as on its shelf (#690, #998): held on the radar's edge at any distance.
		expect(ALWAYS_SHOWN[p!.kind]).toBe(true);
		expect(ids({ hand: pickUp(hand, 0) })).toEqual([]);
	});

	it('the beacon: its shelf, nowhere while held, where it lies, planted where it stands', () => {
		expect(itemLoot({ beacon: beacon('shelf') }, homes)).toEqual([
			{ id: 'beacon', kind: 'beacon', ...beaconShelf }
		]);
		expect(ids({ beacon: beacon('carried'), hand: createHand() })).toEqual([]);
		const hand = drop(createHand(), { kind: 'beacon' }, lying, 0);
		expect(itemLoot({ beacon: beacon('dropped'), hand }, homes)).toEqual([
			{ id: 'dropped.0', kind: 'beacon', ...lying }
		]);
		const planted: Beacon = {
			...beacon('planted'),
			planted: { at: { x: 1, y: 40, z: 2 }, building: 7, clock: 0 }
		};
		expect(itemLoot({ beacon: planted, hand: pickUp(hand, 0) }, homes)).toEqual([
			{ id: 'beacon', kind: 'beacon', x: 1, y: 40, z: 2, inPlace: true }
		]);
		expect(ids({ beacon: beacon('spent') })).toEqual([]);
	});

	it('an item put down somewhere else is a new point where it lies now', () => {
		let hand: Hand = drop(createHand(), { kind: 'beacon' }, lying, 0);
		hand = pickUp(hand, 0);
		const there = { x: -90, y: 12.8, z: 4 };
		hand = drop(hand, { kind: 'beacon' }, there, 0);
		expect(itemLoot({ beacon: beacon('dropped'), hand }, homes)).toEqual([
			{ id: 'dropped.1', kind: 'beacon', ...there }
		]);
	});

	it('no rack whose depot fell; none at all without a repair', () => {
		expect(ids({ repair: repair({ gone: [9] }) })).toEqual(['rack.4']);
		expect(ids({ hand: drop(createHand(), { kind: 'kit', heldMs: 0 }, lying, 0) })).toEqual([
			'dropped.0'
		]);
	});
});
