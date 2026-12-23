import { describe, expect, it } from 'vitest';
import {
	constantGen3,
	gen3Policy,
	MOVES,
	validGen3,
	type Move
} from '../../../src/core/guide/regultGen3';
import type { Experiment } from '../../../src/core/guide/regultLab';
import type { RoamTrace } from '../../../src/core/guide/roam';
import { begin, flat, LAYOUTS, play, SCRIPTS } from './encounters';
import { controllers, encounter, streetEdge } from '../occlusion/scenario';
import { collect } from './harness';
import run2 from './run2.json';
import run3 from './run3.json';
import { lab, open, edge } from './harness.checks';

describe('Regult Gen 3 fights (#2672)', () => {
	it('keeps its held-out streets, scripts and the #2671 case out of training', () => {
		const { train, val, test } = LAYOUTS;
		expect(train[1]).toBeLessThan(val[0]);
		expect(val[1]).toBeLessThan(test[0]);
		expect(SCRIPTS.train.filter((s) => (SCRIPTS.test as readonly string[]).includes(s))).toEqual(
			[]
		);
		// The first pass read these, so they can never be a clean test again (#2762).
		expect(test[0]).toBeGreaterThan(52);
		expect(342230).toBeGreaterThan(test[1]);
	});

	it('goes four different ways on the four moves', () => {
		const go = (m: Move) => play(open, begin(open), lab(m), 6000).fight.lead.position;
		const end = {
			hold: go('hold'),
			advance: go('advance'),
			backpedal: go('backpedal'),
			reposition: go('reposition')
		};
		for (const a of MOVES)
			for (const b of MOVES)
				if (a < b) expect(flat(end[a], end[b]), `${a}, ${b}`).toBeGreaterThan(8);
		const gap = (m: Move) => flat(end[m], open.site.target);
		expect(gap('advance')).toBeLessThan(gap('hold') - 8);
		expect(gap('backpedal')).toBeGreaterThan(gap('hold') + 8);
	});

	it('says what it chose, what it did and why they differ', () => {
		const seen: NonNullable<RoamTrace['duel']>[] = [];
		play(edge, begin(edge), lab('backpedal'), 8000, {
			tick: ({ trace }) => trace.duel && seen.push(trace.duel)
		});
		expect(seen.every((d) => d.selected === 'backpedal')).toBe(true);
		const kept = seen.filter((d) => d.override === 'keeps its shot');
		expect(kept.length).toBeGreaterThan(0);
		expect(kept.every((d) => d.executed === 'hold')).toBe(true);
	});

	it('gives way to a retreat', () => {
		const hurt = { ...open, weak: true };
		const seen: RoamTrace[] = [];
		play(hurt, begin(hurt), lab('advance'), 3000, { tick: ({ trace }) => seen.push(trace) });
		const back = seen.filter((t) => t.source === 'retreat');
		expect(back.length).toBeGreaterThan(0);
		expect(back.every((t) => t.duel?.executed === 'retreat')).toBe(true);
	});

	it('never shortens its telegraph or fires blind, whatever the move', () => {
		for (const m of MOVES)
			for (const e of [open, edge]) {
				let windup = 0;
				play(e, begin(e), lab(m), 14000, {
					tick({ after, trace, sees }) {
						if (trace.action !== 'hunt') windup = 0;
						if (trace.shots) {
							expect(sees).toBe(true);
							expect(after.lead.roam!.actionMs).toBeGreaterThanOrEqual(trace.tell);
							expect(windup).toBeGreaterThan(0);
						}
						windup++;
					}
				});
			}
	});

	it('leaves the pod no memory without Gen 3', () => {
		const run = (l: Experiment | null) => play(open, begin(open), l, 2000).fight.lead.roam!;
		expect(run(null)).not.toHaveProperty('duel');
		expect(run(lab(null))).not.toHaveProperty('duel');
		expect(run(lab('hold')).duel).toBeDefined();
	});

	it('keeps the tables runs 2 and 3 made, and they still take the #2671 shot', async () => {
		const scene = streetEdge();
		const rules = encounter(scene, scene.lead(), (await controllers()).gen1);
		for (const table of [run2.mem, run2.nomem, run3.picked]) {
			if (!validGen3(table)) throw new Error('Malformed table');
			const l = { ...lab(null), gen3: gen3Policy(table) };
			const o = encounter(scene, scene.lead(), l);
			expect(o.legalShots).toBeGreaterThan(rules.legalShots);
			expect(o.emptyRun).toBeLessThanOrEqual(2);
		}
	});

	it('branches the legal moves from one state, and the same pairs come out twice', () => {
		const rows = collect(edge, constantGen3('hold'), 0, 2);
		expect(rows).toHaveLength(2);
		for (const r of rows) {
			expect(r.x).toHaveLength(13);
			expect(r.r.filter((v) => v !== null).length).toBeGreaterThan(1);
			expect(r.dead.map((d) => d === null)).toEqual(r.r.map((v) => v === null));
		}
		expect(collect(edge, constantGen3('hold'), 0, 2)).toEqual(rows);
	});
});
