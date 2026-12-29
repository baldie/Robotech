// The first search's own rules (#3512, ./first.md): what is played when, and who is picked.
import { describe, expect, it } from 'vitest';
import { pick, queue, type Side } from './first';
import { CONTRASTS, KINDS } from './protocol';
import type { Estimate, Outcome } from './protocol.judge';

const side = (outcome: Outcome, gain: number, beyond: number | null): Side => {
	const about = (mean: number): Estimate => ({
		mean,
		low: mean - 0.01,
		high: mean + 0.01,
		towns: 8
	});
	return {
		overall: { outcome, gain: about(gain) } as Side['overall'],
		beyond: beyond === null ? null : about(beyond)
	};
};

describe('the pick', () => {
	const reference = ['reference', side('positive', 0.2, null)] as const;

	it('is the reference unless one is surely better than what ships and than the reference', () => {
		expect(pick(new Map([reference]))).toBeNull();
		for (const s of [
			side('inconclusive', 0.3, 0.3),
			side('negative', 0.3, 0.3),
			side('invalid', 0.3, 0.3),
			side('positive', 0.3, 0.005)
		])
			expect(pick(new Map([reference, ['a', s]]))).toBeNull();
		expect(pick(new Map([reference, ['a', side('positive', 0.1, 0.05)]]))).toBe('a');
	});

	it('is one alone: the most gained, whatever order they come in', () => {
		const two = [
			['a', side('positive', 0.1, 0.05)],
			['b', side('positive', 0.2, 0.05)]
		] as const;
		expect(pick(new Map(two))).toBe('b');
		expect(pick(new Map([...two].reverse()))).toBe('b');
	});
});

describe('the queue', () => {
	it('has whole towns in order, all that a verdict wants of each, and opens no final town', () => {
		const units = queue();
		const open = units.filter((u) => u.split === 'validation');
		const towns = [...new Set(open.map((u) => u.cases[0]!.town))];
		expect(towns).toEqual([...towns].sort());
		expect(towns).toHaveLength(12);
		const kinds = Object.keys(KINDS).length;
		expect(open).toHaveLength(12 * kinds);
		for (const u of open) expect(u.cases.map((c) => c.total)).toEqual(CONTRASTS.overall.totals);
		expect(new Set(units.map((u) => u.split))).toEqual(new Set(['validation', 'development']));
		// Soldiers are for the check that comes after, never for the search or the pick.
		expect(units.filter((u) => u.cases[0]!.leaders).every((u) => u.split === 'development')).toBe(
			true
		);
	});
});
