// Every camera rig kept off the hull's corners and bulges (#1401),
// exhaustively: eight cities, every other point of every face, street to
// roof, the boom every 15 degrees round at five pitches and two lengths, and
// the craft slid along every face with the seat swung toward the wall.
import { describe, expect, it } from 'vitest';
import { checkHullEdges, RIGS, slideAlong } from './hullEdge.checks';

const SEEDS = Array.from({ length: 8 }, (_, i) => i + 1);

describe('every rig, every hull face, every heading (#1401): every seed', () => {
	for (const seed of SEEDS)
		it(`city ${seed}`, () => {
			checkHullEdges(seed, {
				every: 2,
				heights: [2, 120, 418],
				offs: [0.25, 4, 30],
				yaws: 24,
				pitches: [-1.2, -0.4, 0, 0.4, 1.2],
				lengths: [8, 32]
			});
			for (const rig of RIGS)
				for (const swing of [0, 0.8])
					for (const y of [12, 410]) {
						const r = slideAlong(seed, rig, { off: 12, swing, boom: 32, step: 0.5, y });
						const where = `${rig} swing ${swing} y ${y}`;
						expect(r.faults, where).toEqual([]);
						expect(r.outward, `${where} at ${r.at}`).toBeLessThan(0.75);
						expect(r.reversals, where).toBeLessThanOrEqual(4);
					}
		}, 300_000);
});

describe('the hold less the hull (#1401)', () => {
	it('every rig, a sample of faces, heights and headings', () => {
		checkHullEdges(5, {
			every: 5,
			heights: [2, 120, 418],
			offs: [0.25, 4, 30],
			yaws: 12,
			pitches: [-0.4, 0, 0.4],
			lengths: [8, 32]
		});
	}, 60_000);
});
