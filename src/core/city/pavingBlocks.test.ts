import { expect, it } from 'vitest';
import { drawnGroundSlabs, type GroundSlab } from './ground';
import { shotengaiPaving } from './roadMarks';
import { cityLayout } from './simCity';
import type { XZ } from './ways';

const corners = (g: GroundSlab): readonly XZ[] =>
	g.poly ?? [
		[g.x0, g.z0],
		[g.x0, g.z1],
		[g.x1, g.z1],
		[g.x1, g.z0]
	];

/** Whether two convex slabs lie against each other along an edge, for more than 0.1 m of it. */
function shareEdge(a: GroundSlab, b: GroundSlab): boolean {
	const near = 0.01;
	if (a.x0 > b.x1 + near || b.x0 > a.x1 + near || a.z0 > b.z1 + near || b.z0 > a.z1 + near)
		return false;
	const p = corners(a),
		q = corners(b);
	return p.some((s, i) => {
		const e = p[(i + 1) % p.length]!;
		const len = Math.hypot(e[0] - s[0], e[1] - s[1]);
		if (len < 0.1) return false;
		const ux = (e[0] - s[0]) / len,
			uz = (e[1] - s[1]) / len;
		const along = (c: XZ) => (c[0] - s[0]) * ux + (c[1] - s[1]) * uz;
		const off = (c: XZ) => Math.abs((c[1] - s[1]) * ux - (c[0] - s[0]) * uz);
		return q.some((c, j) => {
			const d = q[(j + 1) % q.length]!;
			if (off(c) > near || off(d) > near) return false;
			const lo = Math.max(0, Math.min(along(c), along(d))),
				hi = Math.min(len, Math.max(along(c), along(d)));
			return hi - lo > 0.1;
		});
	});
}

// Seeds 1 and 3 are the ticket's: a plain block with pavers in it, and the other way round.
it.each([1, 3])("seed %i: a block's paving is one pattern, however it is cut (#3781)", (seed) => {
	const layout = cityLayout('', seed);
	// The esplanade, past the last cross street, is three slabs and not one block.
	const last = layout.streets.filter((s) => s.axis === 'z').sort((a, b) => a.at - b.at);
	const esplanade = last.at(-1)!.at + last.at(-1)!.width / 2;
	const paving = drawnGroundSlabs(layout).filter(
		(g) => g.kind === 'paving' && g.x0 < esplanade - 0.01
	);
	const split: string[] = [];
	let touching = 0;
	paving.forEach((a, i) => {
		for (const b of paving.slice(i + 1)) {
			if (!shareEdge(a, b)) continue;
			touching++;
			if (shotengaiPaving(layout, a) !== shotengaiPaving(layout, b))
				split.push(
					`${[a, b].map((g) => [g.x0, g.x1, g.z0, g.z1].map((n) => n.toFixed(1)).join(' ')).join(' | ')}`
				);
		}
	});
	expect(touching).toBeGreaterThan(3);
	// Both patterns are still laid: the answer is not one for the whole city.
	expect(new Set(paving.map((g) => shotengaiPaving(layout, g))).size).toBe(2);
	expect(split).toEqual([]);
});
