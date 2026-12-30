// The Earth evaluator (#3512): a run proved for other weights is the run they would have had.
import { describe, expect, it } from 'vitest';
import { REFERENCE, type InstinctTable } from '../../../src/core/earth/instincts';
import { NO_NEIGHBORS } from '../../../src/core/earth/neighbors';
import type { Asked } from '../../../src/core/earth/swarm';
import { AUDIT, earth, flips, Runs, stands, type Kept } from './earth';
import { finalists } from './optimize';
import { tableOf } from './optimize.checkpoint';
import { casesOf, seedsOf, type Arm } from './protocol';
import { groundOf, play, siteFor } from './scenarios';

const TOWN = 'development-01';
const g = groundOf(seedsOf('development', { purpose: 'course' }).get(TOWN)!);
const [c] = casesOf('development', [TOWN], [{ total: 3, leaders: 0 }]).filter(
	(o) => o.kind === 'lost'
);
const site = siteFor(c!, 'main', g).site;
const NOTHING = tableOf([0, 0, 0, 0, 0, 0]);
const NO_ONE = tableOf([1, 0.95, 0.6, 0.35, 0, 0]);

const way = { ahead: 1, right: 0 };
const base = { feasible: true, toward: way } as const;
const asked: Asked = {
	...{ id: 1, over: 'quarry or cell', view: NO_NEIGHBORS, took: 0 },
	choices: [
		{ ...base, does: 'chase', goal: 0, cues: { contact: 0.8 } },
		{ ...base, does: 'feel', goal: 0, cues: { protoculture: 0.7 } }
	]
};
const weights = (more: Partial<InstinctTable['weights']>) => ({ ...REFERENCE.weights, ...more });

describe('a kept run', () => {
	it('is not theirs who would have settled one of its choices otherwise', () => {
		expect(flips([asked], REFERENCE.weights, true)).toBe(0);
		expect(flips([asked], weights({ contact: 0.1 }), true)).toBe(1);
		expect(flips([asked, { ...asked, took: 1 }], REFERENCE.weights, true)).toBe(1);
	});

	it('stands only for an arm that had no more to go by', () => {
		const kept = (arm: Arm) => ({ arm, asked: [asked] }) as unknown as Kept;
		expect(stands(kept('B'), 'B', REFERENCE)).toBe(true);
		expect(stands(kept('B'), 'A', REFERENCE)).toBe(true);
		expect(stands(kept('A'), 'B', REFERENCE)).toBe(false);
		expect(stands(kept('B'), 'C', REFERENCE)).toBe(false);
		expect(stands(kept('shipped'), 'A', REFERENCE)).toBe(false);
		expect(stands(kept('B'), 'shipped', null)).toBe(false);
		expect(stands(kept('shipped'), 'shipped', null)).toBe(true);
	});

	describe('is, played, the very run it was proved to be', () => {
		const runs = new Runs();
		let kept: ReturnType<Runs['get']> | undefined;
		const played = () => (kept ??= runs.get(c!, 'B', REFERENCE, g, site));

		it('from one that was played', () => {
			const first = played();
			expect(first.how).toBe('played');
			expect(first.run.asked.length).toBeGreaterThan(0);
		});

		// Each arm a test of its own: played runs are slow.
		it.each([
			['A', 'the reference', REFERENCE],
			['B', 'no one', NO_ONE],
			['B', 'nothing', NOTHING]
		] as const)('as %s, going by %s', (arm, _, table) => {
			played();
			const now = runs.get(c!, arm, table, g, site);
			const { encounter } = play(c!, 'main', g, arm, site, table);
			expect(now.encounter.digest).toBe(encounter!.digest);
			expect(now.encounter.events).toEqual(encounter!.events);
			expect(now.encounter).toMatchObject({ arm, inputs: encounter!.inputs });
		});
	});

	it('that was proved wrongly stops everything', () => {
		const runs = new Runs();
		const { run } = runs.get(c!, 'B', REFERENCE, g, site);
		runs.kept.set(c!.id, [{ ...run, encounter: { ...run.encounter, digest: 'other' } }]);
		// One in AUDIT is played: some vector near the reference is.
		const near = Array.from({ length: 8 * AUDIT }, (_, k) =>
			tableOf([1, 0.95, 0.6, 0.35, 0.8, 0.3 + k / 1e4])
		);
		expect(() => near.forEach((t) => runs.get(c!, 'A', t, g, site))).toThrow('proved the same run');
	});
});

describe('the evaluator', () => {
	it('gives each case under the name it was asked by, and no town but development', async () => {
		const e = earth();
		const { signal } = new AbortController();
		const job = { id: 'x', arm: 'B', table: REFERENCE, weights: 'v', cases: [c!] } as const;
		const [got] = await e.play(job, signal);
		expect(got).toMatchObject({ case: c!.id, arm: 'B', weights: 'v' });
		expect([...(await e.ineligible([c!], signal))]).toEqual([]);
		const shut = casesOf('validation', ['validation-01'], [{ total: 1, leaders: 0 }]);
		await expect(e.play({ ...job, cases: shut }, signal)).rejects.toThrow();
		await expect(e.play(job, AbortSignal.abort())).rejects.toThrow('time is up');
	});

	it('has nobody to show where no generation is whole', () => {
		expect(finalists({ history: [] } as never)).toEqual([]);
	});
});
