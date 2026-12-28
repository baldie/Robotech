// What both sweeps of the obstacle course hold every kind to (#3504).
import { expect, it } from 'vitest';
import { casesOf, seedsOf, type Case } from './protocol';
import { groundOf, playPair, report, siteFor, unproven, type Pair } from './scenarios';

const seeds = seedsOf('development', { purpose: 'course' });
export const groundAt = (town: string) => groundOf(seeds.get(town)!);

/** `kinds` in `town`, both sides of each played, and held to what all of them must be. Gives the pair of a kind. */
export function course(town: string, total: number, leaders: 0 | 1, kinds: readonly string[]) {
	const g = groundAt(town);
	const cases = casesOf('development', [town], [{ total, leaders }]).filter((c) =>
		kinds.includes(c.kind)
	);
	const pairs = new Map<Case, Pair>(cases.map((c) => [c, playPair(c, g)]));

	it('is played whole, with no leak, no illegal step and nothing staged wrong', () => {
		const summary = report(cases, [...pairs.values()]);
		expect(summary.wrong).toEqual([]);
		// Every one of these has its ground in these two towns.
		expect(summary).toMatchObject({
			...{ planned: 2 * kinds.length, played: 2 * kinds.length },
			...{ ineligible: 0, invalid: 0, complete: true }
		});
	});

	it('is on ground that still is what it was found to be', () => {
		for (const c of cases)
			expect(unproven(c.kind, g.town, siteFor(c, 'main', g).site!), c.id).toEqual([]);
	});
	return (kind: string) => pairs.get(cases.find((c) => c.kind === kind)!)!;
}
