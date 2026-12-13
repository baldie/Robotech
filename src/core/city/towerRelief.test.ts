import { describe, expect, it } from 'vitest';
import { pickTowers } from './pick';
import { expectBoxes, expectFacing } from './relief.checks';
import {
	expectTowers,
	expectTowersSteady,
	expectTowerVariety,
	towerCity,
	towerCoverage,
	towerFrame
} from './towerRelief.checks';

// Relief on the towers and downtown (#1052): one seeded city, its street doors
// on a sample of its towers (towerRelief.sweep.test.ts runs every seed of the
// sweep and every building's doors).
describe('the towers’ relief (#1052)', () => {
	const seed = 5;
	const city = towerCity(seed);
	it('stands every piece between the panes, never over one, clear of every story place', () => {
		expect(city.pieces.length).toBeGreaterThan(2000);
		const byKind = (k: string) => [
			...new Set(city.pieces.filter((p) => p.kind === k).map((p) => p.building))
		];
		expectTowers(city, [...byKind('canopy').slice(0, 4), ...byKind('fin').slice(0, 4)]);
	}, 120_000);
	it('dresses neighbours apart', () => {
		expectTowerVariety(city);
	});
	it('wears every kind of piece and every dress', () => {
		const seen = { walls: new Set<string>(), kinds: new Set<string>(), dresses: new Set<string>() };
		towerCoverage(city, seen);
		expect([...seen.kinds].sort()).toEqual(['band', 'canopy', 'crown', 'fin']);
		expect([...seen.dresses].sort()).toEqual(['bands', 'fins', 'grid']);
	});
	it('is the same for the same city, and none with the switch off', () => {
		expectTowersSteady(seed, city.pieces);
		expect(pickTowers('')).toBe('kit');
		expect(pickTowers('?towers=old')).toBe('old');
		expect(pickTowers('?towers=OLD')).toBe('old');
	}, 60_000);
	it('builds its fin, band, canopy and crown as the kits table says', () => {
		expectBoxes();
	});
	it('uploads a wall’s pieces only while the eye stands in front of it, a crown from every side', () => {
		const walls = city.pieces.filter((p) => p.kind !== 'crown');
		expectFacing(walls);
		const crown = city.pieces.find((p) => p.kind === 'crown')!;
		const behind: [number, number, number] = [
			crown.wall[0] - crown.out[0] * 40,
			crown.placement.y,
			crown.wall[1] - crown.out[1] * 40
		];
		expect(towerFrame([crown], behind, false).triangles).toBe(12);
	});
});
