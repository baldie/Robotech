/**
 * The depot bunker's dressing (#1214), checked for every depot of a city:
 * shared by the sample (bunkerDress.test) and the sweep over every seed
 * (bunkerDress.sweep.test, #472).
 *
 * Every room is dressed, within the slice's budget, with pieces the kit has,
 * all inside the room past the blockhouse (never over the stair, which fills
 * the blockhouse's width), on its walls or ceiling; what stands on the floor
 * stands against a side wall, clear of the walk down the room's middle and of
 * the rack's reach, and is solid. The walk itself, door to rack and back, is
 * core/depot/bunker.checks', which runs on the dressed rooms.
 */
import { expect } from 'vitest';
import { BUNKER, type Bunker } from './bunker';
import { bunkerDress, bunkerDressSeed, BUNKER_DRESS } from './bunkerDress';
import { interiorFor } from './interior';
import { itemSize, itemTriangles, ITEM_TRIANGLES } from './kits';
import { withPlainBunkers, type CityLayout } from './layout';
import { CONSOLE_ITEM } from './storeConsole';
import { SKIN } from './stairFrame';
import type { Placement } from './dressing';
import type { Box } from '../collision/proxy';

const EPS = 1e-6;

/** A point in the room's frame: across from the middle, in from the door, as bunkerDress lays them. */
function roomFrame(b: Bunker) {
	const o = [(b.door.a[0] + b.door.b[0]) / 2, (b.door.a[1] + b.door.b[1]) / 2] as const;
	const into = [-b.out[0], -b.out[1]] as const;
	const s = [b.out[1], -b.out[0]] as const;
	const uv = (x: number, z: number) => ({
		u: (x - o[0]) * s[0] + (z - o[1]) * s[1],
		v: (x - o[0]) * into[0] + (z - o[1]) * into[1]
	});
	const rack = uv(b.rack.x, b.rack.z);
	return {
		uv,
		half: BUNKER.houseWidth / 2 - SKIN,
		v0: BUNKER.houseDepth,
		v1: rack.v + BUNKER.rackOff,
		rack
	};
}

/** A box's corners on plan, in the room's frame. */
function boxUV(f: ReturnType<typeof roomFrame>, b: Box) {
	const pts = [-1, 1].flatMap((i) =>
		[-1, 1].map((k) => f.uv(b.center.x + i * b.half.x, b.center.z + k * b.half.z))
	);
	return {
		u0: Math.min(...pts.map((p) => p.u)),
		u1: Math.max(...pts.map((p) => p.u)),
		v0: Math.min(...pts.map((p) => p.v)),
		v1: Math.max(...pts.map((p) => p.v))
	};
}

/** The pieces that lie flat on the floor: marks, nothing to walk into. */
const FLAT = new Set(['bunkerdress/oil-stain', 'bunkerdress/crack']);

/** Every check of #1214 over the city's depots' rooms. */
export function checkBunkerDress(layout: CityLayout): void {
	const t = BUNKER_DRESS;
	const rooms = layout.buildings.flatMap((b, id) => (b.bunker ? [{ id, b: b.bunker }] : []));
	expect(rooms.length, `seed ${layout.seed}: bunkers`).toBeGreaterThanOrEqual(2);
	for (const { id, b } of rooms) {
		const at = `seed ${layout.seed} bunker ${id}`;
		const inside = interiorFor(layout, id);
		const room = inside.floors.find((f) => f.y === b.deep)!;
		const dress = room.dress ?? [];
		// Dressed, the same as bunkerDress gives it, its solids the room floor's boxes.
		const want = bunkerDress(b, bunkerDressSeed(layout.seed, id));
		expect(dress, at).toEqual(want.placements);
		expect(room.boxes, at).toEqual(want.solids);
		expect(
			inside.floors.filter((f) => f !== room).every((f) => !f.dress),
			at
		).toBe(true);
		// Within the slice's budget, every piece one the kit has (itemTriangles throws otherwise).
		// The store's console (#2176) is over and above it: it costs a room none of its dressing.
		const dressing = dress.filter((p) => p.item !== CONSOLE_ITEM);
		expect(dress.length - dressing.length, `${at}: one console`).toBe(1);
		const triangles = dressing.reduce((n, p) => n + itemTriangles(p.item), 0);
		const beacons = dressing.filter((p) => p.item === 'bunkerdress/beacon').length;
		if (beacons < 2)
			expect(
				triangles + itemTriangles('bunkerdress/beacon'),
				`${at}: its second beacon left out only for the budget`
			).toBeGreaterThan(t.budget);
		expect(triangles, `${at}: triangles`).toBeLessThanOrEqual(t.budget);
		expect(triangles, `${at}: dressed`).toBeGreaterThan(t.budget * 0.6);
		for (const p of dress) expect(ITEM_TRIANGLES[p.item], `${at}: ${p.item}`).toBeDefined();
		// The kinds every room has: the main pipe, the loop's valve, the tray, the rack, the hatch.
		const items = new Set(dress.map((p) => p.item));
		for (const must of ['pipe-l-elbow', 'valve-m-gate', 'tray', 'pallet-rack', 'panel-hatch'])
			expect(items.has(`bunkerdress/${must}`), `${at}: ${must}`).toBe(true);
		const f = roomFrame(b);
		for (const p of dress) checkPiece(f, b, p, `${at} ${p.item}`);
		// The main pipe's straights fill the run to the far wall, drawn 0.8 to 1.25 of their length.
		const mains = dress.filter((p) => p.item === 'bunkerdress/pipe-l-200');
		expect(mains.length).toBeGreaterThanOrEqual(2);
		for (const p of mains) {
			expect(p.stretch!).toBeGreaterThanOrEqual(t.stretch[0] - EPS);
			expect(p.stretch!).toBeLessThanOrEqual(t.stretch[1] + EPS);
		}
		const ends = mains.map((p) => f.uv(p.x, p.z).v + 2 * p.stretch!);
		expect(Math.max(...ends), `${at}: main to the far wall`).toBeCloseTo(f.v1, 6);
		// What is solid stands against a side wall, clear of the walk and the rack's reach, in the room's air.
		expect(room.boxes.length, `${at}: solids`).toBeGreaterThanOrEqual(2);
		for (const box of room.boxes) {
			const r = boxUV(f, box);
			expect(r.u0 >= -f.half - EPS && r.u1 <= f.half + EPS, `${at}: solid within the walls`).toBe(
				true
			);
			expect(r.v0 >= f.v0 - EPS && r.v1 <= f.v1 + EPS, `${at}: solid past the stair`).toBe(true);
			expect(Math.min(Math.abs(r.u0), Math.abs(r.u1)), `${at}: solid off the walk`).toBeGreaterThan(
				t.walk
			);
			expect(
				Math.min(Math.abs(r.u0), Math.abs(r.u1)),
				`${at}: solid out of the rack's reach`
			).toBeGreaterThan(t.rackReach);
			expect(box.center.y - box.half.y).toBeGreaterThanOrEqual(b.deep - EPS);
			expect(box.center.y + box.half.y).toBeLessThanOrEqual(b.ground + EPS);
		}
	}
	// Bare (`withPlainBunkers`): no pieces, no boxes in any room.
	const plain = withPlainBunkers(layout);
	for (const { id, b } of rooms) {
		const room = interiorFor(plain, id).floors.find((f) => f.y === b.deep)!;
		expect(room.dress).toBeUndefined();
		expect(room.boxes).toEqual([]);
	}
}

/** One piece: in the room past the blockhouse, on a wall, the ceiling or flat on the floor; never in the walk. */
function checkPiece(f: ReturnType<typeof roomFrame>, b: Bunker, p: Placement, at: string): void {
	const { u, v } = f.uv(p.x, p.z);
	// Its origin in the room's air past the stair's well, between its floor and its ceiling.
	expect(Math.abs(u), `${at}: within the side walls`).toBeLessThanOrEqual(f.half + EPS);
	expect(v, `${at}: short of the far wall`).toBeLessThanOrEqual(f.v1 + EPS);
	expect(v, `${at}: not over the stair`).toBeGreaterThanOrEqual(f.v0 + 0.1);
	expect(p.y, `${at}: over the floor`).toBeGreaterThanOrEqual(b.deep);
	expect(p.y, `${at}: under the ceiling`).toBeLessThan(b.ground);
	// A mark lies flat on the floor, turned any way.
	if (FLAT.has(p.item)) {
		expect(p.y - b.deep).toBeLessThan(0.01);
		return;
	}
	// Anything else turned a quarter at a time: square to the room's walls.
	const q = (((p.yaw / (Math.PI / 2)) % 1) + 1) % 1;
	expect(Math.min(q, 1 - q), `${at}: square`).toBeLessThan(1e-6);
	// Low on the room's floor (under 2 m), it is against a wall: a side wall, or the far one.
	const low = p.y < b.deep + 2;
	if (!low) return;
	// A Kitbash part stood up on a wall (tipped) stands out by its own height.
	const [w, h, d0] = itemSize(p.item);
	const d = p.tip ? h : d0;
	const onSide = Math.abs(u) >= f.half - Math.max(w, d) - 0.05;
	const onFar = v >= f.v1 - EPS;
	expect(onSide || onFar, `${at}: against a wall (u ${u.toFixed(2)}, v ${v.toFixed(2)})`).toBe(
		true
	);
	// And what stands out from the far wall more than a plate does is off the walk.
	if (onFar && !onSide) expect(d, `${at}: flat on the far wall`).toBeLessThan(0.2);
}
