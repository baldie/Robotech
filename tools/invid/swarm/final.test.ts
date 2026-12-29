// The final run (#3513): its plan, what it holds before it opens a town, and that its scripts come off.
// On development ground: no test opens a final town.
import { describe, expect, it } from 'vitest';
import { checks, encountersIn, playUnit, queue, seedsFor, SETS } from './final';
import { BUDGET, casesOf, CONTRASTS, KINDS, seedsOf, townNames, type Case } from './protocol';
import { groundOf, play, siteFor } from './scenarios';
import { FINAL } from './scenarios.final';
import { CROWD } from './scenarios.sites';

const dev = seedsOf('development', { purpose: 'course' });
const g = groundOf(dev.get('development-02')!);
const theirs = (kind: string, total = 1): Case =>
	casesOf('final', ['final-01'], [{ total, leaders: 0 }]).find((c) => c.kind === kind)!;

describe("the final run's plan", () => {
	const units = queue();
	const judged = units.filter((u) => u.set === 'judged');

	it('is inside the frozen budget, and has the first towns in order', () => {
		expect(encountersIn(units)).toBeLessThanOrEqual(BUDGET.encounters);
		const towns = [...new Set(units.map((u) => u.town))];
		expect(towns).toEqual(townNames('final').slice(0, towns.length));
		expect(new Set(units.map((u) => u.name)).size).toBe(units.length);
		expect(new Set(units.map((u) => u.set))).toEqual(new Set(SETS));
	});

	it('has every case and arm that each verdict wants, of every kind', () => {
		const asked = new Set(judged.flatMap((u) => u.asks.map((a) => `${a.c.id} ${a.arm}`)));
		for (const { control, treatment, totals } of Object.values(CONTRASTS))
			for (const { arm, leaders } of [control, treatment])
				for (const c of casesOf(
					'final',
					townNames('final').slice(0, 9),
					totals.map((total) => ({ total, leaders }))
				))
					expect(asked.has(`${c.id} ${arm}`), `${c.id} ${arm}`).toBe(true);
		expect(new Set(judged.map((u) => u.kind)).size).toBe(Object.keys(KINDS).length);
	});

	it('takes out the Soldier and nobody else, where a leader is lost', () => {
		for (const { c, arm, kills } of units.filter((u) => u.set === 'loss').flatMap((u) => u.asks))
			expect([c.leaders, arm, kills!.map((k) => k.id)]).toEqual([1, 'C', [c.total]]);
	});
});

describe('the final towns', () => {
	it('stay shut without a rehearsal by the same code', () => {
		expect(() => checks(undefined, 'any')).toThrow('Not opened');
	});

	it('have development ground in their place in a rehearsal', () => {
		const all = new Set(dev.values());
		for (const seed of seedsFor(true).values()) expect(all.has(seed)).toBe(true);
	});
});

describe('the final scripts', () => {
	it('are there for every kind', () => {
		expect(Object.keys(FINAL).sort()).toEqual(Object.keys(KINDS).sort());
	});

	it.each(['pursuit', 'tend', 'blocked', 'lost', 'sealed'])('come off for %s', (kind) => {
		const c = theirs(kind);
		const { site } = siteFor(c, 'main', g);
		expect(site!.starts.length).toBeGreaterThanOrEqual(CROWD);
		const { row } = play(c, 'main', g);
		expect([row.outcome, row.faults]).toEqual(['played', []]);
	});

	it('shut the way behind the quarry, and only then', () => {
		const { site } = siteFor(theirs('blocked'), 'main', g);
		const { shuts, starts, player, ends } = site!;
		const over = g.town.plugged(shuts!.rect);
		expect(g.town.ground.straight(player, ends!)).toBe(true);
		expect(over.straight(player, ends!)).toBe(false);
		for (const o of starts) expect(over.way(o, ends!).length).toBeGreaterThan(1);
	});
});

describe('a unit', () => {
	it('is every arm on one site, and one Scout alone is the same in A and B', () => {
		const [u] = queue().filter((o) => o.kind === 'pursuit');
		const one = { ...u!, asks: u!.asks.filter((a) => a.c.total === 1) };
		const { runs } = playUnit(one, g, false);
		expect(runs.map((r) => [r.arm, r.how, r.outcome])).toEqual(
			['B', 'A', 'shipped'].map((arm) => [arm, 'played', 'played'])
		);
		expect(runs[1]!.row!.digest).toBe(runs[0]!.row!.digest);
		expect(new Set(runs.map((r) => r.encounter!.inputs)).size).toBe(1);
	});
});
