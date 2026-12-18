/**
 * Every volume of the passage's air drawn (#1773, the review of f2eb1b8): the
 * floor and the ceiling cover each volume's middle. Before, the exit's clip at
 * the hall's wall (`outOfHall`) took any volume over the hall on plan, at any
 * height, so on some depots (seed 9 depot 203, seed 6 depot 341, seed 2 depots
 * 280 and 438) the street-level corridor lost its floor, ceiling and walls.
 */
import { describe, expect, it } from 'vitest';
import { defaultGrazeTuning } from '../../core/collision/graze';
import { citySim } from '../../core/city/simCity';
import type { SpacyPassage } from '../../core/city/spacyPassage';
import { passageModel } from './passageView';

const SEEDS = [2, 6, 9] as const;

/** How many level triangles at height `y` cover (x, z) on plan. */
function covering(pos: readonly number[], idx: readonly number[], x: number, y: number, z: number) {
	let n = 0;
	for (let t = 0; t < idx.length; t += 3) {
		const a = idx[t]! * 3,
			b = idx[t + 1]! * 3,
			c = idx[t + 2]! * 3;
		if ([a, b, c].some((i) => Math.abs(pos[i + 1]! - y) > 1e-4)) continue;
		const [ax, az, bx, bz, cx, cz] = [
			pos[a]!,
			pos[a + 2]!,
			pos[b]!,
			pos[b + 2]!,
			pos[c]!,
			pos[c + 2]!
		];
		const d1 = (x - bx) * (az - bz) - (ax - bx) * (z - bz);
		const d2 = (x - cx) * (bz - cz) - (bx - cx) * (z - cz);
		const d3 = (x - ax) * (cz - az) - (cx - ax) * (z - az);
		const neg = d1 < -1e-9 || d2 < -1e-9 || d3 < -1e-9;
		const pos_ = d1 > 1e-9 || d2 > 1e-9 || d3 > 1e-9;
		if (!(neg && pos_)) n++;
	}
	return n;
}

describe('the passage drawn, every volume of its air (#1773)', () => {
	it(
		'covers the middle of every air volume with floor and ceiling, on seeds 2, 6 and 9',
		{ timeout: 120_000 },
		() => {
			const bad: string[] = [];
			let checked = 0;
			for (const seed of SEEDS) {
				const { layout } = citySim(`?cityseed=${seed}`, seed, {
					lowPower: false,
					graze: defaultGrazeTuning
				});
				for (const h of layout.spacyHangars ?? []) {
					const p = (h as { passage?: SpacyPassage | null }).passage ?? null;
					if (!p) continue;
					const g = passageModel(layout, h, p);
					const idx = Array.from({ length: g.positions.length / 3 }, (_, i) => i);
					p.air.forEach((v, i) => {
						checked++;
						const x = (v.x0 + v.x1) / 2,
							z = (v.z0 + v.z1) / 2;
						const floor = covering(g.positions, idx, x, v.y0, z);
						const ceiling = covering(g.positions, idx, x, v.y1, z);
						if (floor === 0 || ceiling === 0)
							bad.push(
								`seed ${seed} depot ${h.building} vol ${i}: floor ${floor}, ceiling ${ceiling}`
							);
					});
				}
			}
			expect(checked).toBeGreaterThan(5);
			expect(bad).toEqual([]);
		}
	);
});
