// Nothing that stands on a roof reaches down through it (#628). Every building
// can be walked into, so whatever hangs below a roof hangs in its top floor's
// office: the dome's ball once dropped 10 m through the ceiling.
import { describe, expect, it } from 'vitest';
import { macrossCity } from '../../core/city/levels';
import { interiorFor } from '../../core/city/interior';
import type { CityLayout } from '../../core/city/layout';
import { boardGeometry, propGeometry } from './build';
import type { Geo } from './geometry';

const lowest = (g: Geo) => {
	let y = Infinity;
	for (let i = 1; i < g.positions.length; i += 3) y = Math.min(y, g.positions[i]!);
	return y;
};

/** Every prop and sign standing on a roof, with the roof's height and the lowest point it draws. */
function onRoofs(layout: CityLayout, lowPower: boolean) {
	const out: { what: string; roof: number; low: number }[] = [];
	for (const b of layout.buildings) {
		const top = b.parts.at(-1)!;
		const over = (x: number, z: number) => x >= top.x0 && x <= top.x1 && z >= top.z0 && z <= top.z1;
		for (const p of layout.props)
			if (Math.abs(p.y - top.y1) < 1e-6 && over(p.x, p.z))
				out.push({ what: p.kind, roof: top.y1, low: lowest(propGeometry(p, lowPower)) });
		for (const s of layout.signs)
			if (s.roof && over(s.x, s.z))
				out.push({ what: 'roof sign', roof: top.y1, low: lowest(boardGeometry(s)) });
	}
	return out;
}

const SEEDS = [0, 5, 29];
const layouts = SEEDS.map((seed) => macrossCity(seed));

describe('roof dressing (#628)', () => {
	for (const lowPower of [false, true])
		it(`never dips below the roof it stands on${lowPower ? ', low power' : ''}`, () => {
			const kinds = new Set<string>();
			for (const [i, layout] of layouts.entries()) {
				const seed = SEEDS[i];
				for (const r of onRoofs(layout, lowPower)) {
					kinds.add(r.what);
					expect(r.low, `${r.what} on a roof at ${r.roof} m, seed ${seed}`).toBeGreaterThanOrEqual(
						r.roof - 1e-3
					);
				}
			}
			// The sweep saw the kinds that matter, the dome among them.
			for (const k of ['dome', 'skylight', 'headhouse', 'ac', 'tank', 'stilt', 'dish'])
				expect(kinds).toContain(k);
		});

	it('keeps the top floor of a domed building under its roof, where the dome stands', () => {
		const layout = layouts[0]!;
		let domed = 0;
		layout.buildings.forEach((b, id) => {
			const top = b.parts.at(-1)!;
			const dome = layout.props.some(
				(p) =>
					p.kind === 'dome' &&
					Math.abs(p.y - top.y1) < 1e-6 &&
					p.x >= top.x0 &&
					p.x <= top.x1 &&
					p.z >= top.z0 &&
					p.z <= top.z1
			);
			if (!dome) return;
			domed++;
			expect(interiorFor(layout, id).floors.at(-1)!.ceiling).toBeLessThanOrEqual(top.y1);
		});
		expect(domed).toBeGreaterThan(0);
	});
});
