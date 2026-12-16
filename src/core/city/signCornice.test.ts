import { describe, expect, it } from 'vitest';
import { capped, CORNICE } from './cornice';
import type { CityLayout, Part, Sign } from './layout';
import { cityLayout } from './simCity';

/**
 * #1733: the roof cornice (core/city/cornice, drawn by render/city/build) cut
 * across the top of some shop signs, burying a third of the board and its
 * lettering ("TV" on seed 1, building 664). No shopfront board reaches up into
 * the cornice of a capped part whose wall it hangs on.
 */

/** How far a board, `w` wide, runs along a box part's side in its plane, and whether it is in that plane. */
function alongSide(p: Part, s: Sign): number {
	const n = [Math.sin(s.yaw), Math.cos(s.yaw)] as const;
	const e = 0.05;
	const half = s.width / 2;
	const overlap = (c: number, a: number, b: number) =>
		Math.min(b, c + half) - Math.max(a, c - half);
	if (n[1] < -0.999 && Math.abs(s.z - p.z0) < e) return overlap(s.x, p.x0, p.x1);
	if (n[1] > 0.999 && Math.abs(s.z - p.z1) < e) return overlap(s.x, p.x0, p.x1);
	if (n[0] < -0.999 && Math.abs(s.x - p.x0) < e) return overlap(s.z, p.z0, p.z1);
	if (n[0] > 0.999 && Math.abs(s.x - p.x1) < e) return overlap(s.z, p.z0, p.z1);
	return 0;
}

function signsInCornices(layout: CityLayout, seed: number): string[] {
	const bad: string[] = [];
	for (const s of layout.signs) {
		if (s.roof || s.building === undefined || s.building < 0) continue;
		const b = layout.buildings[s.building]!;
		for (const p of b.parts) {
			if (!capped(p) || alongSide(p, s) <= 0.02) continue;
			const under = p.y1 - CORNICE.depth;
			const top = s.y + s.height;
			// The board's height meets the cornice's band.
			if (top > under + 1e-6 && s.y < p.y1 - 1e-6)
				bad.push(
					`seed ${seed} building ${s.building} "${s.label}": board ${s.y.toFixed(2)}–${top.toFixed(2)}, cornice from ${under.toFixed(2)}`
				);
		}
	}
	return bad;
}

describe('shop signs under the cornice (#1733)', () => {
	it('keeps every shopfront board under its wall’s cornice, seeds 1 to 3', () => {
		const bad: string[] = [];
		for (let seed = 1; seed <= 3; seed++) bad.push(...signsInCornices(cityLayout('', seed), seed));
		expect(bad).toEqual([]);
	}, 120_000);
});
