// A building's middle copy (#4504), on pieces built here: the packs are on David's PC alone.
import { describe, expect, it } from 'vitest';
import type { Tri, V3 } from './finerTrees';
import { middling } from './middling';

function box(at: V3, [w, h, d]: V3, mat = 'Trim'): Tri[] {
	const v = (k: number): V3 => [
		at[0] + (k & 1 ? w : 0),
		at[1] + (k & 2 ? h : 0),
		at[2] + (k & 4 ? d : 0)
	];
	return [
		[0, 2, 3, 1],
		[4, 5, 7, 6],
		[0, 1, 5, 4],
		[2, 6, 7, 3],
		[0, 4, 6, 2],
		[1, 3, 7, 5]
	].flatMap(([a, b, c, e]): Tri[] => [
		{ p: [v(a!), v(b!), v(c!)], mat, c: '#ffffff' },
		{ p: [v(a!), v(c!), v(e!)], mat, c: '#ffffff' }
	]);
}
const RULE = { thick: 0.1, least: 0.03 };

describe('middling (#4504)', () => {
	it('drops a sash bar whole, and no wall', () => {
		const wall = box([0, 0, 0], [4, 3, 0.2], 'Wall');
		const bar = box([1, 1, 0.3], [0.06, 1.3, 0.05]);
		expect(middling([...wall, ...bar], RULE)).toEqual(wall);
	});

	it("keeps a shutter's faces and leaves out its edges", () => {
		const kept = middling(box([0, 0, 0], [0.4, 1.3, 0.03]), RULE);
		expect(kept).toHaveLength(4);
		for (const t of kept) expect(new Set(t.p.map((p) => p[2])).size).toBe(1);
	});

	it('judges a piece by itself, though another of its paint touches nothing of it', () => {
		const rail = box([0, 0, 1], [0.05, 0.05, 3]);
		const post = box([1, 0, 1], [0.2, 2.5, 0.2]);
		expect(middling([...rail, ...post], RULE).every((t) => t.p.every((p) => p[0] >= 1))).toBe(true);
	});
});
