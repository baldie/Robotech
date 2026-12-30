import { describe, expect, it } from 'vitest';
import { box } from '../collision/proxy';
import { SUPPLIES, SUPPLY_KINDS, type Supply, type SupplyKind } from '../meters/supplies';
import { cityLayout } from './layout';
import { macrossCity } from './levels';
import { citySpawn } from './biome';
import {
	clearOf,
	lineUp,
	pickSupplyDraw,
	placeSupplies,
	supplySeeds,
	supplySeedStart,
	wantsLineUp
} from './supplies';
import { onAnyWay } from './ways';

const city = cityLayout(1234);
const open = () => false;

const byKind = (list: readonly Supply[], kind: SupplyKind) => list.filter((s) => s.kind === kind);

describe('supplies around Macross City (#443)', () => {
	it('lays out the tuned count of each kind', () => {
		const list = placeSupplies(city, open, 7);
		for (const kind of SUPPLY_KINDS) expect(byKind(list, kind)).toHaveLength(SUPPLIES.count[kind]);
	});

	it('lays out no fuel (#1135): every pickup is a missile crate, or a dumbfire', () => {
		expect(SUPPLY_KINDS as readonly string[]).not.toContain('fuel');
		for (const seed of [1, 2, 3]) {
			const kinds = new Set<string>(placeSupplies(city, open, seed).map((s) => s.kind));
			expect(kinds.has('fuel')).toBe(false);
			expect([...kinds].sort()).toEqual(['dumbfire', 'missiles']);
		}
		const spawn = citySpawn(city, '?at=street');
		expect(lineUp(city, spawn).map((s) => s.kind as string)).not.toContain('fuel');
	});

	it('moves every run: another seed, other spots, the same city', () => {
		const a = placeSupplies(city, open, 1).map((s) => `${s.x},${s.z}`);
		const b = placeSupplies(city, open, 2).map((s) => `${s.x},${s.z}`);
		expect(a).not.toEqual(b);
		expect(placeSupplies(city, open, 1)).toEqual(placeSupplies(city, open, 1));
	});

	it('spreads them out: none closer than the spacing to another', () => {
		for (const seed of [1, 2, 3, 4, 5]) {
			const list = placeSupplies(city, open, seed);
			for (let i = 0; i < list.length; i++)
				for (let j = i + 1; j < list.length; j++) {
					const d = Math.hypot(list[i]!.x - list[j]!.x, list[i]!.z - list[j]!.z);
					expect(d).toBeGreaterThanOrEqual(SUPPLIES.spacing - 1e-6);
				}
		}
	});

	it('spreads each kind across the city, not into one corner', () => {
		const list = placeSupplies(city, open, 11);
		for (const kind of ['missiles', 'dumbfire'] as const) {
			const xs = byKind(list, kind).map((s) => s.x);
			expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(800);
		}
	});

	it('sits at the roadside, never inside a building lot', () => {
		const list = placeSupplies(city, open, 3);
		for (const s of list) {
			const inLot = city.buildings.some(
				(b) => s.x > b.lot.x0 && s.x < b.lot.x1 && s.z > b.lot.z0 && s.z < b.lot.z1
			);
			expect(inLot).toBe(false);
			const onStreet = city.streets.some((st) => {
				const across = st.axis === 'x' ? s.z : s.x;
				const along = st.axis === 'x' ? s.x : s.z;
				return Math.abs(across - st.at) <= st.width / 2 && along >= st.from && along <= st.to;
			});
			// Or on a street off the grid: the avenue (#664), the hull's bent road (#672).
			expect(onStreet || onAnyWay(city, s.x, s.z)).toBe(true);
		}
	});

	it('keeps clear of what is in the way', () => {
		const first = placeSupplies(city, open, 5);
		const cars = first.map((s) => box({ x: s.x, y: 0.8, z: s.z }, { x: 1, y: 0.8, z: 2.2 }));
		const moved = placeSupplies(city, clearOf(cars), 5);
		for (const s of moved)
			for (const c of cars)
				expect(Math.hypot(s.x - c.center.x, s.z - c.center.z)).toBeGreaterThan(2);
	});

	it('stands on the ground, the terraces too', () => {
		const levelled = macrossCity(1234);
		for (const s of placeSupplies(levelled, open, 9)) expect(s.y).toBeGreaterThanOrEqual(0);
	});
});

describe('the capture line-up (?supplies=lineup)', () => {
	it('puts one of each on the street ahead of the spawn', () => {
		const spawn = citySpawn(city, '?at=street');
		const list = lineUp(city, spawn);
		expect(list.map((s) => s.kind)).toEqual(['missiles', 'dumbfire']);
		for (const s of list) {
			expect(s.x - spawn.position.x).toBeGreaterThan(30);
			expect(Math.abs(s.z - spawn.position.z)).toBeLessThan(10);
		}
		expect(wantsLineUp('?supplies=lineup')).toBe(true);
		expect(wantsLineUp('')).toBe(false);
	});

	it('draws each run a new seed, the same sequence every visit when the city seed is pinned (#619)', () => {
		const a = supplySeeds('?cityseed=5');
		const b = supplySeeds('?biome=city&cityseed=5');
		const first = [a(), a(), a()];
		expect([b(), b(), b()]).toEqual(first);
		expect(new Set(first).size).toBe(3);
		for (const seed of first) expect(Number.isInteger(seed) && seed >= 0).toBe(true);
		const c = supplySeeds('?cityseed=6');
		expect(c()).not.toBe(first[0]);
		// Unpinned: whatever the fresh source gives, every run.
		let i = 0;
		const fresh = supplySeeds('', () => [0.25, 0.5][i++]!);
		expect([fresh(), fresh()]).toEqual([2 ** 29, 2 ** 30]);
	});

	it('starts from the supply seed in the link, over the city seed, and as far in as it says (#3864)', () => {
		expect(supplySeedStart('?cityseed=5&supplyseed=4294967295')).toBe(4294967295);
		expect(supplySeedStart('?supplyseed=0')).toBe(0);
		expect(supplySeeds('?supplyseed=9')()).toBe(supplySeeds('?cityseed=5&supplyseed=9')());
		for (const bad of ['', 'x', '-1', '1.5', '4294967296']) {
			expect(supplySeedStart(`?cityseed=5&supplyseed=${bad}`), bad).toBe(
				supplySeedStart('?cityseed=5')
			);
			expect(pickSupplyDraw(`?supplydraw=${bad}`), bad).toBe(0);
		}
		expect(pickSupplyDraw('?supplydraw=4')).toBe(4);
		expect(pickSupplyDraw('')).toBe(0);
	});
});

describe('Heavy Rocket crates and no shield pack (#1517)', () => {
	it('the city has 6 dumbfire crates (3x), across seeds', () => {
		expect(SUPPLIES.count.dumbfire).toBe(6);
		for (const seed of [1, 2, 3, 4, 5])
			expect(byKind(placeSupplies(city, open, seed), 'dumbfire')).toHaveLength(6);
	});

	it("no supply kind is 'shield', and none is ever placed", () => {
		expect(SUPPLY_KINDS as readonly string[]).not.toContain('shield');
		for (const seed of [1, 2, 3, 4, 5])
			expect(placeSupplies(city, open, seed).map((s) => s.kind as string)).not.toContain('shield');
	});
});
