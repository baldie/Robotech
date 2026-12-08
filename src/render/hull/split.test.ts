import { describe, expect, it } from 'vitest';
import {
	MOTIFS,
	childSeed,
	MOTIF_HALF,
	ROOT_OFFSET,
	hashMix,
	leafAt,
	placeMotif,
	rand,
	rootSeed,
	type Leaf,
	type MotifRule,
	type SplitRule
} from './split';

const RULE: SplitRule = {
	root: [192, 96],
	levels: 4,
	minSize: 12,
	stop: 0.15,
	always: 1,
	across: 0.25,
	upright: null,
	snap: 2
};

/** Every leaf of one root cell, found by sampling it on a 1 m grid. */
function leavesOf(rule: SplitRule, cell: [number, number]): Map<string, Leaf> {
	const leaves = new Map<string, Leaf>();
	const [w, h] = rule.root;
	for (let y = 0.5; y < h; y += 1) {
		for (let x = 0.5; x < w; x += 1) {
			const leaf = leafAt([cell[0] * w + x, cell[1] * h + y], rule);
			leaves.set(`${leaf.lo}|${leaf.hi}`, leaf);
		}
	}
	return leaves;
}

describe('the hash (mirrored in GLSL)', () => {
	it('is a 32-bit integer mix, the same on every run', () => {
		expect(hashMix(0)).toBe(0);
		expect(hashMix(1)).toBe(hashMix(1));
		expect(hashMix(1)).not.toBe(hashMix(2));
		for (const n of [1, 2, 12345, 0xffffffff]) {
			const h = hashMix(n);
			expect(Number.isInteger(h)).toBe(true);
			expect(h).toBeGreaterThanOrEqual(0);
			expect(h).toBeLessThan(2 ** 32);
		}
	});

	it('matches an independent BigInt lowbias32, and pinned values the shader must reproduce', () => {
		const M = (1n << 32n) - 1n;
		const ref = (n: number) => {
			let x = BigInt(n >>> 0);
			x ^= x >> 16n;
			x = (x * 0x7feb352dn) & M;
			x ^= x >> 15n;
			x = (x * 0x846ca68bn) & M;
			x ^= x >> 16n;
			return Number(x);
		};
		for (const n of [1, 2, 7, 12345, 0xdeadbeef, 0xffffffff]) expect(hashMix(n)).toBe(ref(n));
		// Pinned: a change to any of these is a change to every hull layout, and
		// must be made in panels.ts PANEL_FUNCTIONS too (panels.test.ts runs that GLSL).
		expect(hashMix(1)).toBe(1753845952);
		expect(hashMix(0xdeadbeef)).toBe(3861431939);
		expect(rand(12345, 3)).toBe(0.9164354205131531);
		expect(rootSeed(0, 0, 1)).toBe(3640378046);
		expect(rootSeed(-3, 7, 4)).toBe(4181513400);
		expect(childSeed(99, true)).toBe(3363312289);
		expect(childSeed(99, false)).toBe(266701016);
	});

	it('draws uniform numbers in [0, 1) on a 24-bit grid', () => {
		let sum = 0;
		const n = 20_000;
		for (let i = 0; i < n; i++) {
			const r = rand(hashMix(i + 1), 3);
			expect(r).toBeGreaterThanOrEqual(0);
			expect(r).toBeLessThan(1);
			expect(r * 2 ** 24).toBe(Math.floor(r * 2 ** 24));
			sum += r;
		}
		expect(sum / n).toBeCloseTo(0.5, 1);
	});

	it('seeds each root cell apart, negative cells too', () => {
		const seeds = new Set<number>();
		for (let y = -3; y < 3; y++) for (let x = -3; x < 3; x++) seeds.add(rootSeed(x, y, 7));
		expect(seeds.size).toBe(36);
		expect(rootSeed(0, 0, 7)).not.toBe(rootSeed(0, 0, 8));
		// Cells are offset into unsigned range before hashing, as the shader must.
		expect(ROOT_OFFSET).toBeGreaterThan(1000);
	});
});

describe('leafAt: uneven subdivision of a root cell', () => {
	it('tiles the root with no gaps or overlaps', () => {
		for (const cell of [
			[0, 0],
			[-2, 5],
			[7, -1]
		] as [number, number][]) {
			const leaves = [...leavesOf(RULE, cell).values()];
			const area = leaves.reduce((a, l) => a + (l.hi[0] - l.lo[0]) * (l.hi[1] - l.lo[1]), 0);
			expect(area).toBeCloseTo(RULE.root[0] * RULE.root[1], 6);
			for (const l of leaves) {
				expect(l.lo[0]).toBeGreaterThanOrEqual(cell[0] * RULE.root[0]);
				expect(l.hi[0]).toBeLessThanOrEqual((cell[0] + 1) * RULE.root[0]);
				expect(l.lo[1]).toBeGreaterThanOrEqual(cell[1] * RULE.root[1]);
				expect(l.hi[1]).toBeLessThanOrEqual((cell[1] + 1) * RULE.root[1]);
			}
		}
	});

	it('never cuts a piece under the minimum size, and snaps every cut', () => {
		for (const l of leavesOf(RULE, [3, 2]).values()) {
			expect(l.hi[0] - l.lo[0]).toBeGreaterThanOrEqual(RULE.minSize);
			expect(l.hi[1] - l.lo[1]).toBeGreaterThanOrEqual(RULE.minSize);
			for (const s of l.splits) {
				expect(s.at / RULE.snap).toBeCloseTo(Math.round(s.at / RULE.snap), 6);
			}
		}
	});

	it('is uneven: pieces of many sizes, not a regular grid', () => {
		const sizes = new Set<string>();
		let leaves = 0;
		for (let cy = 0; cy < 4; cy++) {
			for (let cx = 0; cx < 4; cx++) {
				for (const l of leavesOf(RULE, [cx, cy]).values()) {
					leaves++;
					sizes.add(`${l.hi[0] - l.lo[0]}x${l.hi[1] - l.lo[1]}`);
				}
			}
		}
		// Sixteen roots cut four times would be up to 256 leaves; stops make fewer.
		expect(leaves).toBeGreaterThan(80);
		expect(sizes.size).toBeGreaterThan(leaves / 3);
	});

	it('gives neighbouring root cells different layouts', () => {
		const layout = (cell: [number, number]) =>
			[...leavesOf(RULE, cell).values()]
				.map((l) => `${l.lo[0] - cell[0] * 192},${l.lo[1] - cell[1] * 96}`)
				.sort()
				.join(';');
		expect(layout([0, 0])).not.toBe(layout([1, 0]));
		expect(layout([0, 0])).not.toBe(layout([0, 1]));
	});

	it('records each cut on the way down: its level, axis, place and the span it cut', () => {
		const leaf = leafAt([50.5, 30.5], RULE);
		expect(leaf.splits.length).toBeGreaterThan(0);
		expect(leaf.splits.length).toBeLessThanOrEqual(RULE.levels);
		leaf.splits.forEach((s, i) => {
			expect(s.level).toBe(i);
			expect([0, 1]).toContain(s.axis);
			expect(s.span).toBeGreaterThanOrEqual(2 * RULE.minSize);
		});
		// Each cut is an edge of the leaf or lies outside it on its axis.
		for (const s of leaf.splits) {
			const inside = s.at > leaf.lo[s.axis] && s.at < leaf.hi[s.axis];
			expect(inside).toBe(false);
		}
	});

	it('always cuts at the first level, so no root cell is one blank plate', () => {
		for (let i = 0; i < 50; i++) {
			expect(leafAt([i * 192 + 1, 7], RULE).splits.length).toBeGreaterThan(0);
		}
	});

	it('always cuts the first levels it is told to', () => {
		const rule = { ...RULE, stop: 1, always: 3 };
		for (let i = 0; i < 50; i++) {
			expect(leafAt([i * 192 + 1, 7], rule).splits).toHaveLength(3);
			expect(leafAt([i * 192 + 1, 7], { ...rule, always: 1 }).splits).toHaveLength(1);
		}
	});

	it('with a grain, cuts mostly one way: tall strips, not courses of bricks', () => {
		const rule: SplitRule = { ...RULE, root: [256, 640], levels: 5, upright: 0.85 };
		let cuts = 0,
			vertical = 0,
			tall = 0,
			leaves = 0;
		for (let c = 0; c < 8; c++) {
			for (const l of leavesOf(rule, [c, 0]).values()) {
				leaves++;
				if (l.hi[1] - l.lo[1] > 2 * (l.hi[0] - l.lo[0])) tall++;
				for (const s of l.splits) {
					cuts++;
					if (s.axis === 0) vertical++;
				}
			}
		}
		expect(vertical / cuts).toBeGreaterThan(0.75);
		expect(tall / leaves).toBeGreaterThan(0.6);
	});

	it('leaves a strip whole once it is too narrow for its grain, rather than chopping it', () => {
		const leaf = leafAt([5, 5], { ...RULE, root: [20, 640], upright: 1 });
		expect(leaf.splits).toHaveLength(0);
	});

	it('stops at a root that is too small to cut', () => {
		const leaf = leafAt([3, 3], { ...RULE, root: [20, 20] });
		expect(leaf.splits).toHaveLength(0);
		expect(leaf.lo).toEqual([0, 0]);
		expect(leaf.hi).toEqual([20, 20]);
	});

	it('is deterministic', () => {
		expect(leafAt([123.4, -56.7], RULE)).toEqual(leafAt([123.4, -56.7], RULE));
	});
});

describe('placeMotif: detail tiles in a panel', () => {
	const MOTIF: MotifRule = { share: 1, kinds: [...MOTIFS], margin: 1.5, minHalf: 1.5, scale: 1 };
	const leaves = (): Leaf[] => {
		const all: Leaf[] = [];
		for (let c = 0; c < 6; c++) all.push(...leavesOf(RULE, [c, 0]).values());
		return all;
	};

	it('fits each tile inside its panel, short of the margin', () => {
		for (const l of leaves()) {
			const p = placeMotif(l, MOTIF);
			if (!p.motif) continue;
			const [ua, va] = p.long === 0 ? [0, 1] : [1, 0];
			const lo = [l.lo[ua]!, l.lo[va]!],
				hi = [l.hi[ua]!, l.hi[va]!];
			for (const k of [0, 1]) {
				expect(p.centre[k]! - p.half[k]!).toBeGreaterThanOrEqual(lo[k]! + MOTIF.margin - 1e-9);
				expect(p.centre[k]! + p.half[k]!).toBeLessThanOrEqual(hi[k]! - MOTIF.margin + 1e-9);
			}
			// Laid along the panel's long side.
			expect(p.half[0]).toBeGreaterThanOrEqual(p.half[1]! - 1e-9);
		}
	});

	it('uses every kind, turned and mirrored at random', () => {
		const kinds = new Set<string>();
		const flips = new Set<string>();
		for (const l of leaves()) {
			const p = placeMotif(l, MOTIF);
			if (p.motif) kinds.add(p.motif);
			flips.add(p.flip.join());
		}
		expect(kinds).toEqual(new Set(MOTIFS));
		expect(flips.size).toBe(4);
	});

	it('places tiles in about the share of panels asked', () => {
		const all = leaves();
		const placed = (share: number) =>
			all.filter((l) => placeMotif(l, { ...MOTIF, share }).motif).length / all.length;
		expect(placed(0)).toBe(0);
		expect(placed(0.3)).toBeGreaterThan(0.15);
		expect(placed(0.3)).toBeLessThan(0.45);
		expect(placed(1)).toBeGreaterThan(0.9);
	});

	it('only uses the kinds it is given', () => {
		for (const l of leaves()) {
			const p = placeMotif(l, { ...MOTIF, kinds: ['vent', 'perf'] });
			if (p.motif) expect(['vent', 'perf']).toContain(p.motif);
		}
	});

	it('scales every tile', () => {
		let bigger = 0;
		for (const l of leaves()) {
			const one = placeMotif(l, MOTIF);
			const two = placeMotif(l, { ...MOTIF, scale: 2 });
			if (!two.motif) continue;
			const max = MOTIF_HALF[two.motif];
			expect(two.half[0]).toBeLessThanOrEqual(max[0] * 2);
			expect(two.half[1]).toBeLessThanOrEqual(max[1] * 2);
			if (one.motif && two.half[0] > one.half[0]) bigger++;
		}
		expect(bigger).toBeGreaterThan(0);
	});

	it('puts nothing in a panel too small for a tile', () => {
		const tiny: Leaf = { lo: [0, 0], hi: [5, 5], seed: 99, splits: [] };
		expect(placeMotif(tiny, MOTIF).motif).toBeNull();
	});
});
