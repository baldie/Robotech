import { describe, expect, it } from 'vitest';
import { cityLayout } from '../../core/city/simCity';
import { ceilingAt, interiorFor, type Interior } from '../../core/city/interior';
import { inset, SKIN, type XZ } from '../../core/city/stairFrame';
import { capped, CORNICE, sharedCornices } from './build';

/**
 * #1707: a shorter neighbour's cornice, carried out 0.55 m over the party
 * wall, stood 0.20 m through a taller building's top-floor room wall (its
 * room wall only `SKIN` in from the facade), under the ceiling, walkable into.
 * Every cornice side left carried out must stay clear of every other
 * building's rooms, on the default game layout a player walks.
 */

type Rect = { x0: number; x1: number; z0: number; z1: number };

/** The area of a polygon clipped to a rectangle (Sutherland–Hodgman). */
function clippedArea(poly: readonly XZ[], r: Rect): number {
	let pts: XZ[] = [...poly];
	const edges: [(p: XZ) => number][] = [
		[(p) => p[0] - r.x0],
		[(p) => r.x1 - p[0]],
		[(p) => p[1] - r.z0],
		[(p) => r.z1 - p[1]]
	];
	for (const [d] of edges) {
		const out: XZ[] = [];
		for (let i = 0; i < pts.length; i++) {
			const a = pts[i]!,
				b = pts[(i + 1) % pts.length]!;
			const da = d(a),
				db = d(b);
			if (da >= 0) out.push(a);
			if (da >= 0 !== db >= 0) {
				const t = da / (da - db);
				out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
			}
		}
		pts = out;
		if (pts.length < 3) return 0;
	}
	let s = 0;
	for (let i = 0; i < pts.length; i++) {
		const a = pts[i]!,
			b = pts[(i + 1) % pts.length]!;
		s += a[0] * b[1] - b[0] * a[1];
	}
	return Math.abs(s) / 2;
}

function offenders(seed: number): string[] {
	const layout = cityLayout('', seed);
	const shared = sharedCornices(layout.buildings);
	const insides = new Map<number, Interior | null>();
	const inside = (j: number) => {
		if (!insides.has(j)) {
			try {
				insides.set(j, interiorFor(layout, j));
			} catch {
				insides.set(j, null);
			}
		}
		return insides.get(j)!;
	};
	const e = CORNICE.out;
	const out: string[] = [];
	layout.buildings.forEach((b, i) => {
		for (const p of b.parts) {
			if (!capped(p)) continue;
			const flush = shared.get(p);
			const y0 = p.y1 - CORNICE.depth,
				y1 = p.y1;
			for (const side of ['x0', 'x1', 'z0', 'z1'] as const) {
				if (flush?.[side]) continue;
				const strip: Rect = {
					x0: side === 'x0' ? p.x0 - e : side === 'x1' ? p.x1 : p.x0 - e,
					x1: side === 'x1' ? p.x1 + e : side === 'x0' ? p.x0 : p.x1 + e,
					z0: side === 'z0' ? p.z0 - e : side === 'z1' ? p.z1 : p.z0 - e,
					z1: side === 'z1' ? p.z1 + e : side === 'z0' ? p.z0 : p.z1 + e
				};
				layout.buildings.forEach((c, j) => {
					if (j === i) return;
					const near = c.parts.some(
						(q) =>
							q.x0 < strip.x1 &&
							q.x1 > strip.x0 &&
							q.z0 < strip.z1 &&
							q.z1 > strip.z0 &&
							q.y0 < y1 &&
							q.y1 > y0
					);
					if (!near) return;
					const room = inside(j);
					if (!room) return;
					for (const f of room.floors) {
						if (f.y >= y1) continue;
						const ring = inset(f.outline, SKIN);
						const cx = ring.reduce((s, q) => s + q[0], 0) / ring.length;
						const cz = ring.reduce((s, q) => s + q[1], 0) / ring.length;
						const top = Math.max(f.ceiling, ceilingAt(f, cx, cz));
						const tall = Math.min(y1, top) - Math.max(y0, f.y);
						if (tall <= 0.1) continue;
						const area = clippedArea(ring, strip);
						if (area > 0.05)
							out.push(
								`seed ${seed}: building ${i} ${side} cornice in building ${j} floor ${f.level}: ${area.toFixed(2)} m² × ${tall.toFixed(2)} m`
							);
					}
				});
			}
		}
	});
	return out;
}

describe('cornices clear of the neighbours’ rooms (#1707)', () => {
	it('seed 1: building 2’s cornice never stands inside building 3’s top room', () => {
		const hits = offenders(1);
		expect(hits.filter((h) => h.includes('building 2 x1'))).toEqual([]);
		expect(hits).toEqual([]);
	}, 120_000);

	it('seed 2: no cornice side carried out into another building’s room', () => {
		expect(offenders(2)).toEqual([]);
	}, 120_000);
});
