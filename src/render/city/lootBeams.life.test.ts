// A beam lives only while its pickup does, where it lies (#1400). David flew
// over a crate and found its beam on the kerb with nothing under it. The list
// the beams draw is read off the records that hold each pickup every frame
// (core/onfoot/lootNow) and taken whenever anything about a pickup changed, so
// each way a pickup ends, or moves, clears or moves its beam on that frame.
import { describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import type { Vec3 } from '../../core/math';
import type { Supply } from '../../core/meters/supplies';
import type { Beacon } from '../../core/beacon/beacon';
import type { Hand } from '../../core/hand/hand';
import type { Repair } from '../../core/depot/repair';
import { LOOT_KINDS, type LootKind, type LootPoint } from '../../core/onfoot/loot';
import {
	freshLoot,
	lootNow,
	sameLoot,
	type LootCity,
	type LootRun
} from '../../core/onfoot/lootNow';
import { CITY_LOOK } from './looks';
import { createLootBeams } from './lootBeams';

const eye = { x: 0, y: 2, z: 0 };
const crate = (id: number, x: number, kind: Supply['kind'] = 'missiles'): Supply => ({
	id,
	kind,
	x,
	y: 0,
	z: 5,
	yaw: 0
});

/** A city's protoculture as lootNow reads it: placed, thrown on the rubble, collected. */
function protoculture() {
	const placed = new Map<number, { id: string; x: number; y: number; z: number }[]>();
	const thrown: { id: string; x: number; y: number; z: number }[] = [];
	const collected = new Set<string>();
	return {
		placed,
		thrown,
		collected,
		known: (b: number) => placed.get(b) ?? null,
		loose: () => thrown.filter((p) => !collected.has(p.id))
	};
}

/** The page's lootFrame (main.ts), as one function: gather, keep or take, draw. */
function page(
	homes = {
		racks: [{ building: 3, at: { x: 30, y: 0, z: 0 } }],
		beaconShelf: { x: 40, y: 0, z: 0 }
	}
) {
	const beams = createLootBeams(new Scene(new NullEngine()), CITY_LOOK, false);
	let shown: readonly LootPoint[] = [];
	return {
		frame(run: LootRun, city: LootCity) {
			shown = freshLoot(shown, lootNow(run, homes, city));
			beams.frame(shown, eye);
			return beams.drawn().map((p) => `${p.id}@${p.x},${p.z}`);
		}
	};
}

const noCity = (over: Partial<LootCity> = {}): LootCity => ({
	protoculture: null,
	buildings: 8,
	fallen: () => false,
	every: true,
	cassette: [],
	...over
});

const repair = (over: Partial<Repair> = {}): Repair => ({
	toolkit: false,
	heldMs: 0,
	gone: [],
	...over
});
const beacon = (phase: Beacon['phase'], planted: Vec3 | null = null): Beacon => ({
	phase,
	planted: planted ? { at: planted, building: 1, clock: 0 } : null,
	strike: null,
	marked: []
});
const dropped = (id: number, item: Hand['dropped'][number]['item'], at: Vec3): Hand => ({
	dropped: [{ id, item, at, yaw: 0 }],
	next: id + 1
});

describe('a loot beam lives only while its pickup does (#1400)', () => {
	it('stands on every kind of pickup while it lies there', () => {
		const proto = protoculture();
		proto.placed.set(0, [{ id: 'p.0', x: 10, y: 0, z: 0 }]);
		const run: LootRun = {
			supplies: [crate(0, 5), crate(1, 6, 'dumbfire')],
			repair: repair(),
			beacon: beacon('shelf'),
			hand: dropped(0, { kind: 'tape' }, { x: 20, y: 0, z: 0 })
		};
		const p = page();
		const drawn = p.frame(run, noCity({ protoculture: proto }));
		const kinds = new Set(
			lootNow(
				run,
				{ racks: [{ building: 3, at: { x: 30, y: 0, z: 0 } }], beaconShelf: eye },
				noCity({ protoculture: proto })
			).map((q) => q.kind)
		);
		expect([...kinds].sort()).toEqual([...LOOT_KINDS].sort() as LootKind[]);
		expect(drawn).toHaveLength(6);
	});

	it('goes the frame a supply is taken', () => {
		const p = page();
		expect(p.frame({ supplies: [crate(0, 5), crate(1, 9)] }, noCity())).toHaveLength(2);
		expect(p.frame({ supplies: [crate(1, 9)] }, noCity())).toEqual(['supply.1@9,5']);
	});

	it('moves to the new crates when a new run lays them, the same ids at new kerbs (David’s beam)', () => {
		const p = page();
		expect(p.frame({ supplies: [crate(0, 5), crate(1, 9)] }, noCity())).toEqual([
			'supply.0@5,5',
			'supply.1@9,5'
		]);
		// A new run: supply.0 and supply.1 again, elsewhere. No beam stays on the old kerb.
		expect(p.frame({ supplies: [crate(0, 50), crate(1, 70)] }, noCity())).toEqual([
			'supply.0@50,5',
			'supply.1@70,5'
		]);
	});

	it('goes with a crate or a dropped item a tram car carries (#1016)', () => {
		const p = page();
		const tape = { kind: 'tape' } as const;
		p.frame({ supplies: [crate(0, 5)], hand: dropped(0, tape, { x: 6, y: 0, z: 0 }) }, noCity());
		expect(
			p.frame({ supplies: [crate(0, 25)], hand: dropped(0, tape, { x: 26, y: 0, z: 0 }) }, noCity())
		).toEqual(['supply.0@25,5', 'dropped.0@26,0']);
	});

	it('goes the frame its protoculture is collected, and moves onto the rubble when its building falls', () => {
		const proto = protoculture();
		proto.placed.set(2, [
			{ id: 'p.2.0', x: 10, y: 0, z: 0 },
			{ id: 'p.2.1', x: 12, y: 0, z: 0 }
		]);
		const p = page();
		let down = false;
		const city = () => noCity({ protoculture: proto, fallen: (b) => down && b === 2 });
		expect(p.frame({}, city())).toHaveLength(2);
		proto.collected.add('p.2.0');
		expect(p.frame({}, city())).toEqual(['p.2.1@12,0']);
		// It falls: none over its floors; its crystal thrown on the rubble under the same id.
		down = true;
		proto.thrown.push({ id: 'p.2.1', x: 18, y: 0, z: 3 });
		expect(p.frame({}, city())).toEqual(['p.2.1@18,3']);
		proto.collected.add('p.2.1');
		expect(p.frame({}, city())).toEqual([]);
	});

	it('goes when the kit is taken off its rack, stands where it is dropped, and goes when it is picked up', () => {
		const p = page();
		expect(p.frame({ repair: repair() }, noCity())).toEqual(['rack.3@30,0']);
		const held = { repair: repair({ toolkit: true, rack: 3 }), hand: { dropped: [], next: 0 } };
		expect(p.frame(held, noCity())).toEqual([]);
		const kit = { kind: 'kit', heldMs: 0, rack: 3 } as const;
		const lying = { repair: repair(), hand: dropped(0, kit, { x: 8, y: 0, z: 0 }) };
		expect(p.frame(lying, noCity())).toEqual(['dropped.0@8,0']);
		expect(p.frame(held, noCity())).toEqual([]);
	});

	it('goes when its depot is crushed', () => {
		const p = page();
		expect(p.frame({ repair: repair() }, noCity())).toHaveLength(1);
		expect(p.frame({ repair: repair({ gone: [3] }) }, noCity())).toEqual([]);
	});

	it('goes when the beacon is taken, and none stands on it planted (used in place)', () => {
		const p = page();
		expect(p.frame({ beacon: beacon('shelf') }, noCity())).toEqual(['beacon@40,0']);
		expect(p.frame({ beacon: beacon('carried') }, noCity())).toEqual([]);
		expect(p.frame({ beacon: beacon('planted', { x: 60, y: 30, z: 0 }) }, noCity())).toEqual([]);
		expect(p.frame({ beacon: beacon('spent') }, noCity())).toEqual([]);
	});

	it('goes when Minmei’s tape is taken off its shelf, and never stands on the stereo', () => {
		const p = page();
		const shelf = { id: 'cassette.tape', x: 15, y: 0, z: 0 };
		const stereo = { id: 'cassette.stereo', x: 80, y: 0, z: 0 };
		expect(p.frame({}, noCity({ cassette: [shelf] }))).toEqual(['cassette.tape@15,0']);
		expect(p.frame({}, noCity({ cassette: [stereo] }))).toEqual([]);
	});
});

describe('the list the beams and the radar read (#1400)', () => {
	const a: LootPoint = { id: 'supply.0', kind: 'ordnance', x: 1, y: 0, z: 2 };

	it('is the same only when every pickup is the same, where it was', () => {
		expect(sameLoot([a], [{ ...a }])).toBe(true);
		expect(sameLoot([a], [{ ...a, x: 9 }])).toBe(false);
		expect(sameLoot([a], [{ ...a, kind: 'toolkit' }])).toBe(false);
		expect(sameLoot([a], [{ ...a, inPlace: true }])).toBe(false);
		expect(sameLoot([a], [])).toBe(false);
	});

	it('keeps the list shown while nothing changed, so nothing redraws', () => {
		const shown = [a];
		expect(freshLoot(shown, [{ ...a }])).toBe(shown);
		const moved = [{ ...a, z: 7 }];
		expect(freshLoot(shown, moved)).toBe(moved);
	});
});
