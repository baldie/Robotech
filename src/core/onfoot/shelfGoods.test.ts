import { describe, expect, it } from 'vitest';
import { cityProxies } from '../city/biome';
import { createFootWorld } from './world';
import { seeded } from '../breach/random';
import { interiorFor, type Interior } from '../city/interior';
import { itemSize } from '../city/kits';
import { macrossCity } from '../city/levels';
import { furnishOfficeFloor } from '../city/office';
import { townLayout } from '../earth/town';
import {
	knockedBy,
	liftOf,
	pickShelves,
	SHAKE,
	SHELF,
	SHELF_ITEM,
	ShelfGoods,
	shelvesOf,
	stockShelf
} from './shelfGoods';

const layout = macrossCity(1);
/** A small, seeded sample of the city's shops: the first few with a shop floor. */
const shops: Interior[] = [];
for (let id = 0; id < layout.buildings.length && shops.length < 8; id++) {
	if (layout.buildings[id]!.depot) continue;
	const inside = interiorFor(layout, id);
	if (inside.floors[0]?.plan === 'shops') shops.push(inside);
}
const shop = shops.find((s) => shelvesOf(s, 0).length >= 2)!;

/** A pilot standing in the middle of the room in front of the shop's first shelf. */
function inFront(inside: Interior, i = 0, by = 1.2) {
	const p = shelvesOf(inside, 0)[i]!;
	return {
		x: p.x + Math.sin(p.yaw) * by,
		y: inside.floors[0]!.y,
		z: p.z + Math.cos(p.yaw) * by
	};
}

function goods(id: number, seed = 7) {
	const held = new Map([[id, interiorFor(layout, id)]]);
	return new ShelfGoods(layout, (b) => held.get(b) ?? null, seed);
}

describe('shelves that shake (#1061)', () => {
	it('is on by default, `?shelves=off` the kill switch (#1305)', () => {
		expect(pickShelves('')).toBe(true);
		expect(pickShelves('?shelves=on')).toBe(true);
		expect(pickShelves('?shelves=off')).toBe(false);
		expect(pickShelves('?shelves=0')).toBe(false);
	});

	it('stands shelves in most shops, against a unit wall, clear of the furniture and the doors', () => {
		expect(shops.length).toBeGreaterThan(3);
		const stocked = shops.filter((s) => shelvesOf(s, 0).length > 0);
		expect(stocked.length).toBeGreaterThanOrEqual(shops.length / 2);
		const [w, , d] = itemSize(SHELF_ITEM);
		for (const inside of stocked) {
			const floor = inside.floors[0]!;
			const shelves = shelvesOf(inside, 0);
			expect(shelves.length).toBeLessThanOrEqual(SHELF.most);
			for (const p of shelves) {
				expect(p.y).toBe(floor.y);
				// Its back against a unit wall.
				const back = {
					x: p.x - Math.sin(p.yaw) * (d / 2 + 0.1),
					z: p.z - Math.cos(p.yaw) * (d / 2 + 0.1)
				};
				const near = floor.walls
					.filter((wall) => wall.kind === 'unit')
					.some((wall) => {
						const ax = wall.b[0] - wall.a[0],
							az = wall.b[1] - wall.a[1];
						const l2 = ax * ax + az * az;
						const t = Math.max(
							0,
							Math.min(1, ((back.x - wall.a[0]) * ax + (back.z - wall.a[1]) * az) / l2)
						);
						return Math.hypot(back.x - wall.a[0] - ax * t, back.z - wall.a[1] - az * t) < 0.2;
					});
				expect(near).toBe(true);
				// No piece of the floor's own furniture stands where it does.
				for (const f of furnishOfficeFloor(inside, 0)) {
					const qx = f.x - p.x,
						qz = f.z - p.z;
					const along = Math.abs(qx * Math.cos(p.yaw) - qz * Math.sin(p.yaw));
					const out = Math.abs(qx * Math.sin(p.yaw) + qz * Math.cos(p.yaw));
					expect(along < w / 2 && out < d / 2, `${f.item} in a shelf`).toBe(false);
				}
			}
			// The same every time: no randomness.
			expect(shelvesOf(interiorFor(layout, inside.id), 0)).toEqual(shelves);
		}
	});

	it('stands none on any floor but a shop floor', () => {
		for (const inside of shops)
			inside.floors.forEach((f, k) => {
				if (f.plan !== 'shops') expect(shelvesOf(inside, k)).toEqual([]);
			});
	});

	it("stocks a shelf's front rows on its boards, seeded", () => {
		const shelf = shelvesOf(shop, 0)[0]!;
		const a = stockShelf(shelf, seeded(3));
		expect(a.length).toBeGreaterThan(10);
		expect(stockShelf(shelf, seeded(3)).map((g) => g.rest)).toEqual(a.map((g) => g.rest));
		const tops = new Set(SHELF.boards.map((b) => +(shelf.y + b).toFixed(4)));
		for (const g of a) {
			expect(tops.has(+g.y.toFixed(4))).toBe(true);
			expect(g.phase).toBe('shelf');
			const qx = g.x - shelf.x,
				qz = g.z - shelf.z;
			const along = qx * Math.cos(shelf.yaw) - qz * Math.sin(shelf.yaw);
			const out = qx * Math.sin(shelf.yaw) + qz * Math.cos(shelf.yaw);
			expect(Math.abs(along)).toBeLessThanOrEqual(SHELF.half + 1e-9);
			expect(out).toBeCloseTo(SHELF.front, 6);
		}
		// Lighter on phones.
		expect(stockShelf(shelf, seeded(3), true).length).toBeLessThan(a.length);
	});

	it('knocks more by a harder shake: none for a quiet one', () => {
		expect(knockedBy(0)).toBe(0);
		expect(knockedBy(SHAKE.least * 0.9)).toBe(0);
		expect(knockedBy(SHAKE.least)).toBe(SHAKE.fewest);
		expect(knockedBy(SHAKE.full)).toBe(SHAKE.most);
		expect(knockedBy(100)).toBe(SHAKE.most);
		expect(knockedBy(SHAKE.full / 2)).toBeGreaterThanOrEqual(SHAKE.fewest);
	});

	it('keeps a good on the floor whichever way it lies', () => {
		const [, h, d] = itemSize('shopgoods/cereal');
		expect(liftOf('shopgoods/cereal', 0)).toBeCloseTo(0, 9);
		expect(liftOf('shopgoods/cereal', Math.PI / 2)).toBeCloseTo(d / 2, 9);
		expect(liftOf('shopgoods/cereal', Math.PI)).toBeCloseTo(h, 9);
	});

	it('stocks a shop as the pilot comes to it, and a shake knocks a few goods off within reach', () => {
		const g = goods(shop.id);
		const feet = inFront(shop);
		expect([...g.all()]).toEqual([]);
		g.visit(feet);
		const stock = [...g.all()];
		expect(stock.length).toBe(1);
		expect(stock[0]!.shelves).toEqual(shelvesOf(shop, 0));
		// A quiet building: nothing moves.
		expect(g.shake(feet, SHAKE.least * 0.5)).toBe(0);
		expect(g.falling().size).toBe(0);
		const n = g.shake(feet, SHAKE.full);
		expect(n).toBe(SHAKE.most);
		for (const good of g.falling()) {
			expect(Math.hypot(good.x - feet.x, good.y - feet.y, good.z - feet.z)).toBeLessThanOrEqual(
				SHAKE.reach
			);
			expect(good.phase).toBe('judder');
		}
	});

	it('judders each, then falls, bounces and lies still on the floor, heard once a good', () => {
		const g = goods(shop.id);
		const feet = inFront(shop);
		g.shake(feet, SHAKE.full);
		const knocked = [...g.falling()];
		const floorY = shop.floors[0]!.y;
		const heard: number[] = [];
		let judders = 0;
		for (let t = 0; t < 4; t += 1 / 60) {
			g.step(1 / 60);
			heard.push(g.takeFalls().length);
			judders += knocked.filter((k) => k.phase === 'judder' && k.tip !== 0).length;
		}
		expect(judders).toBeGreaterThan(0);
		expect(g.falling().size).toBe(0);
		for (const k of knocked) {
			expect(k.phase).toBe('down');
			expect(k.y).toBeCloseTo(floorY + liftOf(k.item, k.tip), 6);
			// Off the shelf and out into the room, not through the wall behind it.
			const out = (k.x - k.rest.x) * k.out[0] + (k.z - k.rest.z) * k.out[1];
			expect(out).toBeGreaterThan(0.1);
			// Lying on a face.
			expect(Math.abs(k.tip / (Math.PI / 2) - Math.round(k.tip / (Math.PI / 2)))).toBeLessThan(
				1e-9
			);
		}
		expect(heard.reduce((a, b) => a + b, 0)).toBe(knocked.length);
	});

	it('drops a few more each shake, the same for the same seed, and stocks again on a new run', () => {
		const run = (seed: number) => {
			const g = goods(shop.id, seed);
			const feet = inFront(shop);
			const downs: number[] = [];
			for (let k = 0; k < 4; k++) {
				g.shake(feet, SHAKE.full);
				for (let t = 0; t < 3; t += 1 / 60) g.step(1 / 60);
				downs.push([...g.all()].flatMap((s) => s.goods).filter((x) => x.phase === 'down').length);
			}
			return {
				g,
				downs,
				poses: [...g.all()].flatMap((s) => s.goods.map((x) => [x.x, x.y, x.z, x.tip]))
			};
		};
		const a = run(5);
		for (let k = 1; k < a.downs.length; k++) expect(a.downs[k]!).toBeGreaterThan(a.downs[k - 1]!);
		expect(run(5).poses).toEqual(a.poses);
		a.g.reset();
		expect([...a.g.all()]).toEqual([]);
		a.g.visit(inFront(shop));
		expect([...a.g.all()][0]!.goods.every((x) => x.phase === 'shelf')).toBe(true);
	});

	it("stands the shelves in the pilot's way when on, and nowhere when off", () => {
		const proxies = cityProxies(layout);
		const on = createFootWorld(layout, proxies, { shelves: shelvesOf });
		const off = createFootWorld(layout, proxies);
		const p = shelvesOf(on.interior(shop.id), 0)[0]!;
		const y = shop.floors[0]!.y;
		const hit = (w: typeof on) =>
			w
				.near(p.x, p.z, 0.5, y + 0.2, y + 1.6)
				.some(
					(b) =>
						Math.abs(b.center.x - p.x) < 1e-6 && Math.abs(b.center.z - p.z) < 1e-6 && b.half.x > 1
				);
		expect(hit(on)).toBe(true);
		expect(hit(off)).toBe(false);
	});
});

describe("the Earth town's shops (#2892, #3456)", () => {
	it('have bare shelves, so no goods ever fall there and nothing sounds', () => {
		// Seed 3's town has a shop floor: most have none.
		const town = townLayout(3);
		const insides = town.buildings.flatMap((b, id) => (b.depot ? [] : [interiorFor(town, id)]));
		const sold = insides.flatMap((inside) =>
			inside.floors.flatMap((f, k) => (f.plan === 'shops' ? [{ inside, f, k }] : []))
		);
		expect(sold.length).toBeGreaterThan(0);
		const held = new Map(insides.map((i) => [i.id, i]));
		const g = new ShelfGoods(town, (id) => held.get(id) ?? null, 3);
		for (const { inside, f, k } of sold) {
			expect(shelvesOf(inside, k)).toEqual([]);
			const { lot } = town.buildings[inside.id]!;
			const feet = { x: (lot.x0 + lot.x1) / 2, y: f.y, z: (lot.z0 + lot.z1) / 2 };
			expect(g.shake(feet, SHAKE.full)).toBe(0);
		}
		// The shop was visited, and holds nothing.
		expect(g.stocked).toBeGreaterThan(0);
		for (let t = 0; t < 180; t++) g.step(1 / 60);
		expect(g.takeFalls()).toEqual([]);
	});
});
