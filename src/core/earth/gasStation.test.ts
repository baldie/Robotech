// The Earth town's gas stations with their pumps live (#4019): whole until they blow, on the wrecks' own ground.
import { describe, expect, it } from 'vitest';
import { dressCity } from '../city/dressing';
import type { Building } from '../city/layout';
import { prefabPlacements } from '../city/prefabs';
import { INDOORS } from './indoors';
import { openGround } from './openGround';
import { ruinPoint } from './ruins.checks';
import { ruinPrefab } from './ruinPlans';
import { apart, townOf } from './scout.checks';
import { skyOf } from './scoutFly';
import { townLayout } from './town';

const ON = '&gaspumps=on';
const SEEDS = [1, 5, 9, 42] as const;
const isGas = (b: Building) => b.prefab?.id === 'ruin-gas';
const wholeTown = (seed: number) => townLayout(seed, false, true, true, true);

describe('a gas station that has not blown (#4019)', () => {
	it.each(SEEDS)(
		'stands whole, a level roof on four pillars, and nothing else has moved (seed %i)',
		(seed) => {
			const [today, on] = [townLayout(seed), wholeTown(seed)];
			const stations = on.buildings.filter(isGas);
			expect(stations.map((b) => b.prefab!.whole)).toEqual([true, true]);
			for (const b of stations) {
				// Neither sagging nor lying about in heaps.
				expect(b.parts.filter((p) => p.slope ?? p.outlying)).toEqual([]);
				const pillars = b.parts.filter(
					(p) => p.y0 < 0.2 && p.y1 > 4 && p.y1 < 5 && p.x1 - p.x0 < 1
				);
				expect(pillars).toHaveLength(4);
				const over = ruinPoint(b, 0, 0, 0);
				const roof = b.parts.filter(
					(p) => p.y0 > 3 && over.x > p.x0 && over.x < p.x1 && over.z > p.z0 && over.z < p.z1
				);
				expect(roof).toHaveLength(1);
			}
			// Today's wreck, by its own model, is what stands with the switch off.
			expect(today.buildings.filter(isGas).map((b) => b.prefab!.whole)).toEqual([
				undefined,
				undefined
			]);
			expect(
				prefabPlacements(today).filter((p) => p.placement.item === 'ruins/ruin-gas')
			).toHaveLength(2);
			expect(prefabPlacements(on).filter((p) => p.placement.item === 'ruins/ruin-gas')).toEqual([]);
			// The same lots, the same places, and every other building and prop as it was.
			const place = ({ lot, prefab }: Building) => ({ lot, ...prefab, whole: undefined });
			expect(on.buildings.map(place)).toEqual(today.buildings.map(place));
			expect(on.buildings.filter((b) => !isGas(b))).toEqual(
				today.buildings.filter((b) => !isGas(b))
			);
			expect({ ...on, buildings: [] }).toEqual({ ...today, buildings: [] });
		}
	);

	it('has both pumps under its roof, nothing growing on it, and all else in town where it was', () => {
		const [today, on] = [townLayout(5), wholeTown(5)].map((l) => dressCity(l, { lowPower: false }));
		const layout = wholeTown(5);
		const ids = layout.buildings.flatMap((b, id) => (isGas(b) ? [id] : []));
		expect(layout.buildings[ids[0]!]!.prefab!.whole).toBe(true);
		const vines = (list: typeof on) =>
			list!.filter((p) => p.item === 'nature/vine' && ids.includes(p.hungOn!));
		expect(vines(today).length).toBeGreaterThan(0);
		expect(vines(on)).toEqual([]);
		for (const id of ids) {
			const roof = layout.buildings[id]!.parts.find((p) => p.y0 > 4 && p.x1 - p.x0 > 5)!;
			const pumps = on!.filter(
				(p) =>
					p.item.startsWith('salvage/fuel-pump') &&
					p.x > roof.x0 &&
					p.x < roof.x1 &&
					p.z > roof.z0 &&
					p.z < roof.z1
			);
			expect(pumps.map((p) => p.item).sort()).toEqual([
				'salvage/fuel-pump',
				'salvage/fuel-pump-open'
			]);
		}
		// Off a station's ground, nothing has moved. (Each vine has the numbers it had.)
		const away = (list: typeof on) =>
			list!.filter(
				(p) =>
					!ids.some((id) => {
						const { lot: r } = layout.buildings[id]!;
						return p.x > r.x0 - 2 && p.x < r.x1 + 2 && p.z > r.z0 - 2 && p.z < r.z1 + 2;
					})
			);
		expect(away(on)).toEqual(away(today));
	});

	it.each(SEEDS)(
		'can be walked in under, by the Invid and a taller one, and into its shop (seed %i)',
		(seed) => {
			const { sim } = townOf(seed, ON);
			const { layout, world } = sim;
			for (const b of layout.buildings.filter(isGas)) {
				expect(b.prefab!.whole).toBe(true);
				const low = openGround(layout, world.boxes);
				for (const z of [-3, 0, 3]) {
					const spot = ruinPoint(b, 0, 0, z);
					expect(apart(low.free(spot), spot), `${z}`).toBeLessThan(0.3);
				}
				const tall = openGround(layout, world.boxes, [], INDOORS.outside);
				const mid = ruinPoint(b, 0, 0, -3);
				expect(apart(tall.free(mid), mid)).toBeLessThan(0.3);
				// Through the open front door and out by the side one, on foot.
				const way = [
					[-2.3, -4],
					[-2.3, -9.2],
					[5, -9.2]
				] as const;
				for (let k = 0; k + 1 < way.length; k++)
					for (let t = 0; t <= 1; t += 0.05) {
						const [[ax, az], [bx, bz]] = [way[k]!, way[k + 1]!];
						const at = ruinPoint(b, ax + (bx - ax) * t, 0, az + (bz - az) * t);
						const hit = b.parts.filter(
							(p) =>
								p.y0 < 1.8 &&
								p.y1 > 0.45 &&
								at.x > p.x0 - 0.3 &&
								at.x < p.x1 + 0.3 &&
								at.z > p.z0 - 0.3 &&
								at.z < p.z1 + 0.3
						);
						expect(hit, `${k}, ${t}`).toEqual([]);
					}
			}
		}
	);

	it('has its canopy for an Invid to come down on, after somebody up there (#4345)', () => {
		for (const seed of SEEDS) {
			const { sim } = townOf(seed);
			const sky = skyOf(sim.layout, sim.world);
			for (const [id, b] of sim.layout.buildings.entries()) {
				if (!isGas(b)) continue;
				const roof = sky.roof(id);
				expect(roof, `seed ${seed}, house ${id}`).not.toBeNull();
				const over = ruinPoint(b, 0, 0, 0);
				expect(apart(roof!.free(over), over)).toBeLessThan(0.5);
				expect(roof!.surface(over.x, over.z)).toBeCloseTo(5.3);
			}
		}
	});

	it('keeps to the wreck’s own ground, so its lot still holds it', () => {
		const { foot, parts } = ruinPrefab('ruin-gas', true);
		expect(parts).not.toEqual(ruinPrefab('ruin-gas').parts);
		for (const p of parts) {
			expect(p.x0).toBeGreaterThanOrEqual(foot.x0);
			expect(p.x1).toBeLessThanOrEqual(foot.x1);
			expect(p.z0).toBeGreaterThanOrEqual(foot.z0);
			expect(p.z1).toBeLessThanOrEqual(foot.z1);
		}
	});
});
