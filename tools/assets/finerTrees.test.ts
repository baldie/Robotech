// The Earth town's trees made finer (#4294), on models built here as the pack
// builds its own: the pack is on David's PC alone (assets/private.md).
import { describe, expect, it } from 'vitest';
import {
	BARE,
	ball,
	BUSH_MID,
	BUSH_NEAR,
	finerTree,
	MID,
	NEAR,
	partsOf,
	ringsOf,
	type Fineness,
	type Tri,
	type V3
} from './finerTrees';

const LEAF = { mat: 'NB_Leaf', c: '#6a9942' };
const BARK = { mat: 'NB_Bark', c: '#7a5a40' };
const BIRCH = { mat: 'NB_Birch', c: '#e6dfd0' };
const MARK = { mat: 'NB_BirchMark', c: '#3b3530' };

const blob = (at: V3, r: number): Tri[] =>
	ball(1).map((f) => ({
		...LEAF,
		p: f.map((v) => v.map((x, i) => at[i]! + x * r)) as Tri['p']
	}));

/** A pack limb: `rings` hoops of `sides` corners up from (x, y), shut at both ends. */
function limb(x: number, y: number, tall: number, sides: number, rings: number, of = BARK): Tri[] {
	const at = (k: number, s: number): V3 => {
		const a = (2 * Math.PI * s) / sides;
		const r = 0.3 - (0.12 * k) / (rings - 1);
		return [x + r * Math.cos(a), y + (tall * k) / (rings - 1), r * Math.sin(a)];
	};
	const out: Tri[] = [];
	for (let k = 0; k < rings - 1; k++)
		for (let s = 0; s < sides; s++) {
			const c = k === 1 && s === 0 && of === BIRCH ? MARK : of;
			out.push({ ...c, p: [at(k, s), at(k, s + 1), at(k + 1, s + 1)] });
			out.push({ ...c, p: [at(k, s), at(k + 1, s + 1), at(k + 1, s)] });
		}
	for (const k of [0, rings - 1])
		for (let s = 1; s < sides - 1; s++) out.push({ ...of, p: [at(k, 0), at(k, s), at(k, s + 1)] });
	return out;
}

const oak = [
	...blob([-1, 4.2, 0], 1.6),
	...blob([1, 4.4, 0.4], 1.5),
	...limb(0, -0.02, 3, 7, 5),
	...limb(0.4, 2.6, 1.4, 5, 3)
];
const birch = [...blob([0, 5, 0], 1.3), ...limb(0, -0.02, 5, 6, 6, BIRCH)];
const dead = [...limb(0, -0.02, 4, 6, 5), ...limb(0.3, 3, 2, 5, 3)];

/** A bush (#4504): blobs on the ground and no wood; a desert shrub's are of the pack's dry brush. */
const bush = [...blob([0, 0.3, 0], 0.5), ...blob([0.3, 0.25, 0.3], 0.45)];
const shrub = bush.map((t) => ({ ...t, mat: 'NB_DryBush', c: '#a6965c' }));

const bounds = (tris: readonly Tri[]) =>
	[0, 1, 2].flatMap((i) => {
		const at = tris.flatMap((t) => t.p.map((p) => p[i]!));
		return [Math.min(...at), Math.max(...at)];
	});

const cases: [string, Tri[], Fineness][] = [
	['an oak, near', oak, NEAR],
	['an oak, mid', oak, MID],
	['a birch, near', birch, NEAR],
	['a birch, mid', birch, MID],
	['a dead tree', dead, BARE],
	['a bush, near', bush, BUSH_NEAR],
	['a bush, mid', bush, BUSH_MID],
	['a desert shrub, near', shrub, BUSH_NEAR]
];

describe('finer Earth trees (#4294)', () => {
	it.each(cases)('makes %s finer, exactly as big as the pack made it', (_, pack, fine) => {
		const made = finerTree(pack, fine, 3);
		expect(made.length).toBeGreaterThan(pack.length * 2);
		for (const [k, v] of bounds(made).entries()) expect(v).toBeCloseTo(bounds(pack)[k]!, 6);
		expect(made.flatMap((t) => t.p.flat()).every(Number.isFinite)).toBe(true);
	});

	it.each(cases)('gives %s no colour the pack did not, and drops none', (_, pack, fine) => {
		const colours = (tris: readonly Tri[]) => [...new Set(tris.map((t) => t.c))].sort();
		expect(colours(finerTree(pack, fine, 3))).toEqual(colours(pack));
	});

	it('is the same tree every bake', () => {
		expect(finerTree(oak, NEAR, 3)).toEqual(finerTree(oak, NEAR, 3));
	});

	it('is finer near than mid', () => {
		expect(finerTree(oak, NEAR, 3).length).toBeGreaterThan(1.5 * finerTree(oak, MID, 3).length);
	});

	it('leaves out what is buried in the crown', () => {
		const alone = finerTree([...blob([0, 4, 0], 1.5), ...limb(0, -0.02, 3, 7, 5)], NEAR, 3);
		const doubled = finerTree(
			[...blob([0, 4, 0], 1.5), ...blob([0.1, 4, 0], 0.7), ...limb(0, -0.02, 3, 7, 5)],
			NEAR,
			3
		);
		expect(doubled.length).toBe(alone.length);
	});

	it('meets corner to corner along a birch, its marks too, so no seam is inked', () => {
		const wood = finerTree(birch, NEAR, 3).filter((t) => t.mat !== LEAF.mat);
		const edges = new Map<string, number>();
		for (const t of wood)
			for (let j = 0; j < 3; j++) {
				const key = [t.p[j]!, t.p[(j + 1) % 3]!]
					.map((v) => v.map((x) => Math.round(x * 1e4)).join())
					.sort()
					.join('|');
				edges.set(key, (edges.get(key) ?? 0) + 1);
			}
		expect([...edges.values()].filter((n) => n !== 2)).toEqual([]);
	});

	it("reads the pack's parts and rings, and refuses a part it does not know", () => {
		expect(partsOf(oak)).toHaveLength(4);
		const rings = ringsOf(partsOf(limb(0, 0, 4, 7, 5))[0]!);
		expect(rings).toHaveLength(5);
		expect(rings[0]!.r).toBeCloseTo(0.3, 6);
		expect(rings.at(-1)!.at[1]).toBeCloseTo(4, 6);
		expect(() => finerTree(limb(0, 0, 4, 9, 5), NEAR, 1)).toThrow(/45 corners/);
	});
});
