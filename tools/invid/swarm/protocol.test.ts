import { describe, expect, it } from 'vitest';
import {
	BUDGET,
	CONTRASTS,
	ARMS,
	casesOf,
	fitCases,
	FITNESS,
	KINDS,
	protocolHash,
	seedsOf,
	siteOf,
	SPLITS,
	townLine,
	townNames,
	TOWNS,
	type Key,
	type Split
} from './protocol';
import manifest from './protocol.manifest.json';

const artifact = 'a'.repeat(64);
const KEYS: Record<Split, Key> = {
	development: { purpose: 'fit' },
	validation: { purpose: 'select' },
	final: { purpose: 'final', artifact },
	reserve: { purpose: 'final', artifact, spoiled: 'a test of this file' }
};
const seeds = (split: Split) => [...seedsOf(split, KEYS[split], false).values()];
const one = [{ total: 5, leaders: 0 }] as const;

describe('the swarm protocol (#3499)', () => {
	it('is frozen: a change here needs a new VERSION and a reason in protocol.md', () => {
		expect(protocolHash()).toBe('28bbea3a0c10b9bd');
	});

	it('gives every split towns of its own, none of them used before', () => {
		const all = SPLITS.flatMap(seeds);
		expect(all.length).toBe(84);
		expect(new Set(all).size).toBe(all.length);
		expect(Math.min(...all)).toBeGreaterThanOrEqual(TOWNS.from);
		// Two seeds that laid the same town would be one town in two splits.
		expect(manifest.towns.map((t) => t.town)).toEqual(SPLITS.flatMap(townNames));
		expect(new Set(manifest.towns.map((t) => t.layout)).size).toBe(all.length);
	});

	it('draws the seeds the manifest was made from', () => {
		// The town may be laid otherwise by now: its seed may not.
		const [town, seed] = [...seedsOf('development', KEYS.development)][0]!;
		expect(townLine(town, seed).seed).toBe(manifest.towns[0]!.seed);
	});

	it('gives every split script families of its own, one of each kind', () => {
		const ids = Object.values(KINDS).flatMap((k) => SPLITS.map((s) => k.families[s][0]));
		expect(new Set(ids).size).toBe(ids.length);
	});

	it('keeps a mirror in its own town, and the random stream off arm and size', () => {
		const sizes = [1, 16].map((total) => ({ total, leaders: 0 as const }));
		const cases = casesOf('development', townNames('development'), sizes);
		expect(new Set(cases.map((c) => c.mirror)).size).toBe(2);
		const bySite = new Map<string, Set<string>>();
		for (const c of cases)
			bySite.set(siteOf(c), (bySite.get(siteOf(c)) ?? new Set()).add(`${c.rng} ${c.mirror}`));
		expect([...bySite.values()].every((s) => s.size === 1)).toBe(true);
	});

	it('opens the held-out towns only to what they are for, and never the last in CI', () => {
		const shut = (split: Split, key: Key, ci = false) =>
			expect(() => seedsOf(split, key, ci), `${split} ${JSON.stringify(key)}`).toThrow('stay shut');
		for (const split of ['validation', 'final', 'reserve'] as const)
			for (const purpose of ['fit', 'course'] as const) shut(split, { purpose });
		shut('final', { purpose: 'select' });
		shut('final', KEYS.final, true);
		shut('reserve', KEYS.reserve, true);
		shut('final', { purpose: 'final', artifact: 'not yet' });
		// The reserve is for spoiled final towns alone, and then those are done with.
		shut('reserve', KEYS.final);
		shut('final', KEYS.reserve);
	});

	it('searches on development towns alone, a few more each generation, inside its budget', () => {
		const [a, b] = [fitCases(0), fitCases(1)];
		expect([...a, ...b].every((c) => c.split === 'development' && c.leaders === 0)).toBe(true);
		const towns = (list: typeof a) => new Set(list.map((c) => c.town));
		expect(towns(a).size).toBe(FITNESS.townsPerGeneration);
		expect([...towns(b)].some((t) => towns(a).has(t))).toBe(false);
		expect(a.length * BUDGET.vectors * BUDGET.generations).toBeLessThanOrEqual(BUDGET.encounters);
	});

	it('changes one thing at a time where it claims a cause', () => {
		const differ = (name: 'neighbors' | 'orders') => {
			const { control, treatment } = CONTRASTS[name];
			expect(control.leaders).toBe(treatment.leaders);
			const [a, b] = [ARMS[control.arm], ARMS[treatment.arm]];
			return (['weights', 'neighbors', 'orders'] as const).filter((k) => a[k] !== b[k]);
		};
		expect(differ('neighbors')).toEqual(['neighbors']);
		expect(differ('orders')).toEqual(['orders']);
	});

	it('refuses a town of another split', () => {
		expect(() => casesOf('development', ['final-01'], one)).toThrow('not a development town');
	});
});
