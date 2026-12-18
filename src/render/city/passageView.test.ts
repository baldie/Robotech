/**
 * The passage drawn without z-fighting (#1773, #2025's review): no two faces
 * of the passage, or of it and the hall's floor, lie in one plane over the
 * same ground. Before, the top step of every flight lay half over its landing
 * with the same top, step 0's bottom met the lower landing's, and a 5 cm strip
 * of the exit's floor lay on the hall's.
 */
import { describe, expect, it } from 'vitest';
import { defaultGrazeTuning } from '../../core/collision/graze';
import { citySim } from '../../core/city/simCity';
import type { SpacyPassage } from '../../core/city/spacyPassage';
import { FIGHT_GAP } from '../coplanar';
import { coplanarOverlaps } from './coplanar';
import { passageModel, stepBlocks } from './passageView';
import { floorModel } from './spacyHangarView';
import type { Geometry } from './supplyView';

const SEEDS = [1, 5] as const;

function hangars() {
	return SEEDS.flatMap((seed) => {
		const { layout } = citySim(`?cityseed=${seed}`, seed, {
			lowPower: false,
			graze: defaultGrazeTuning
		});
		return (layout.spacyHangars ?? []).flatMap((h) => {
			const p = (h as { passage?: SpacyPassage | null }).passage ?? null;
			return p ? [{ seed, layout, h, p }] : [];
		});
	});
}

const all = hangars();

function soup(gs: Geometry[]) {
	const positions: number[] = [];
	for (const g of gs) positions.push(...g.positions);
	const indices = Array.from({ length: positions.length / 3 }, (_, i) => i);
	return { positions, indices };
}

describe('the passage drawn, no face fighting another (#1773)', () => {
	it('has hangars with passages to check', () => {
		expect(all.length).toBeGreaterThan(1);
	});

	it('no step top lies on a landing top within its footprint', () => {
		const bad: string[] = [];
		for (const { seed, h, p } of all)
			for (const f of p.flights)
				for (const b of stepBlocks(f)) {
					const top = b.c[1] + b.h[1];
					for (const l of p.landings) {
						const over =
							Math.min(b.c[0] + b.h[0], l.x1) - Math.max(b.c[0] - b.h[0], l.x0) > 1e-4 &&
							Math.min(b.c[2] + b.h[2], l.z1) - Math.max(b.c[2] - b.h[2], l.z0) > 1e-4;
						if (over && Math.abs(top - l.y1) < FIGHT_GAP)
							bad.push(`seed ${seed} depot ${h.building}: step top ${top.toFixed(2)}`);
					}
				}
		expect(bad).toEqual([]);
	});

	it(
		'finds no coplanar overlap in the passage and the hall floor, every hangar on cities 1 and 5',
		{ timeout: 120_000 },
		() => {
			const bad: string[] = [];
			for (const { seed, layout, h, p } of all) {
				const { positions, indices } = soup([passageModel(layout, h, p), floorModel(h, [1, 1, 1])]);
				for (const o of coplanarOverlaps(positions, indices))
					bad.push(
						`seed ${seed} depot ${h.building}: ${o.area.toFixed(2)} m² at ${o.at.map((x) => x.toFixed(2)).join(',')}`
					);
			}
			expect(bad).toEqual([]);
		}
	);
});
