/**
 * Where a city's grass is (#1038), as checks shared by `grass.test.ts` (a few
 * seeds) and `grass.sweep.test.ts` (many). Each returns what is wrong with one
 * seed's city, empty when nothing is.
 */
import { MEDIAN_TOP } from './ground';
import { grassAreas, overGrass, type GrassArea } from './grass';
import { cityLayout, type CityLayout } from './layout';
import { groundSurface } from './surface';

/** How far (m) apart the points along a median line are. */
const STEP = 1.5;

/** Points well inside an area: its middle and its corners pulled in. */
function inside(a: GrassArea): { x: number; z: number }[] {
	const pts = a.poly
		? a.poly.map(([x, z]) => ({ x, z }))
		: [
				{ x: a.x0, z: a.z0 },
				{ x: a.x1, z: a.z0 },
				{ x: a.x1, z: a.z1 },
				{ x: a.x0, z: a.z1 }
			];
	const mx = pts.reduce((s, p) => s + p.x, 0) / pts.length,
		mz = pts.reduce((s, p) => s + p.z, 0) / pts.length;
	return [
		{ x: mx, z: mz },
		...pts.map((p) => ({ x: mx + (p.x - mx) * 0.9, z: mz + (p.z - mz) * 0.9 }))
	];
}

/**
 * Everything a seed's city gets wrong about its grass: a drawn patch that
 * sounds like concrete, or a point on a street's median line (the old strip,
 * 6 m in from either end, #416) that sounds like grass with no grass drawn
 * under it, or concrete with grass drawn there.
 */
export function grassFaults(seed: number, layout: CityLayout = cityLayout(seed)): string[] {
	const out: string[] = [];
	const areas = grassAreas(layout);
	for (const a of areas)
		for (const p of inside(a)) {
			const s = groundSurface(layout, { x: p.x, y: a.y, z: p.z });
			if (s !== 'grass')
				out.push(
					`seed ${seed}: ${a.kind} at (${p.x.toFixed(1)}, ${p.z.toFixed(1)}) sounds like ${s}`
				);
		}
	for (const s of layout.streets) {
		if (s.median <= 0) continue;
		for (const off of [-s.median / 2 + 0.2, 0, s.median / 2 - 0.2])
			for (let t = s.from + 6; t <= s.to - 6; t += STEP) {
				const x = s.axis === 'x' ? t : s.at + off,
					z = s.axis === 'x' ? s.at + off : t;
				// A park or a garden roof the line runs under is not the median's to judge.
				const drawn = areas.some((a) => a.kind === 'median' && overGrass(a, x, z));
				const other = areas.some((a) => a.kind !== 'median' && overGrass(a, x, z));
				if (other) continue;
				const heard = groundSurface(layout, { x, y: MEDIAN_TOP, z });
				if (heard !== (drawn ? 'grass' : 'concrete'))
					out.push(
						`seed ${seed}: the median line at (${x.toFixed(1)}, ${z.toFixed(1)}) sounds like ${heard}, ${drawn ? 'on grass' : 'on concrete'}`
					);
			}
	}
	return out;
}
