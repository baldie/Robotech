import { describe, expect, it } from 'vitest';
import { KINDS as V1_KINDS, seedsOf as v1SeedsOf, SPLITS } from '../protocol';
import v1Manifest from '../protocol.manifest.json';
import kept from './scorecard.locked.json';
import pinned from './scorecard.manifest.json';
import {
	lockHash,
	manifestFaults,
	PINS,
	playedBy,
	reserved,
	seedsOf,
	SHUT,
	spentInV1,
	type Manifest
} from './scorecard.manifest';
import {
	ARMS,
	casesOf,
	cellOf,
	fitCases,
	CONTRASTS,
	KIND_NAMES,
	planOf,
	protocolHash,
	sha,
	TOWNS,
	townNames
} from './scorecard.plan';

/** A manifest as it would be with everything read and pinned: made up, and no town looked at. */
function locked(ineligible: Manifest['ineligible'] = []): Manifest {
	const m = reserved();
	const played = {
		validation: playedBy('validation', ineligible),
		final: playedBy('final', ineligible),
		reserve: playedBy('reserve', ineligible)
	};
	const cases = SHUT.flatMap((s) => casesOf(s, played[s]));
	return {
		...m,
		towns: m.towns.map((t) => ({ ...t, layout: sha(`laid ${t.town}`) })),
		scripts: Object.fromEntries(Object.keys(m.scripts).map((id) => [id, sha(id)])),
		pins: Object.fromEntries(PINS.map((p) => [p, sha(p)])) as Manifest['pins'],
		earlier: townNames('development').map((t) => sha(`laid ${t}`)),
		...{ ineligible, played, stagings: Object.fromEntries(cases.map((c) => [c.id, sha(c.id)])) }
	};
}

describe('the colony scorecard is settled beforehand (#4055)', () => {
	it('is frozen: a change here needs a new VERSION and a reason in scorecard.md', () => {
		expect(protocolHash()).toBe('e05a0a50c954bb39');
	});

	it('keeps back towns that are neither v1’s nor the development ones, told by hash alone', () => {
		expect(pinned).toEqual(reserved());
		expect(manifestFaults(pinned as Manifest, 'reserved')).toEqual([]);
		const count = SHUT.reduce((n, s) => n + TOWNS.count[s], 0);
		expect(new Set(pinned.towns.map((t) => t.seed)).size).toBe(count);
		const v1 = new Set(v1Manifest.towns.map((t) => t.town));
		expect(pinned.towns.some((t) => v1.has(t.town))).toBe(false);
		// The draw passes over a seed of v1's. #4053's towns are v1's development ones.
		const measured = [...v1SeedsOf('development', { purpose: 'fit' }).values()];
		expect(measured.every(spentInV1)).toBe(true);
		expect(spentInV1(measured[0]! + 1)).toBe(false);
	});

	it('gives every split scripts of its own, none of them v1’s', () => {
		const ids = KIND_NAMES.flatMap((k) => SPLITS.map((s) => planOf(k).families[s]));
		const v1 = Object.values(V1_KINDS).flatMap((k) => SPLITS.map((s) => k.families[s]));
		for (const n of [0, 1]) {
			const own = ids.map((f) => f[n]);
			expect(new Set(own).size).toBe(own.length);
			expect(own.filter((f) => v1.some((o) => o[n] === f))).toEqual([]);
		}
	});

	it('changes one thing alone wherever it claims a cause, and a swap of bodies claims none', () => {
		const differ = (name: keyof typeof CONTRASTS) => {
			const { control, treatment } = CONTRASTS[name];
			const [a, b] = [ARMS[control], ARMS[treatment]];
			return (['weights', 'social', 'orders'] as const).filter((k) => a[k] !== b[k]);
		};
		expect(differ('social')).toEqual(['social']);
		expect(differ('interplay')).toEqual(['social']);
		expect(differ('orders')).toEqual(['orders']);
		expect(differ('learning')).toEqual(['weights']);
		const { cause, rule, swap } = CONTRASTS.replacement;
		expect([cause, rule]).toEqual([false, 'describe']);
		expect(swap!.control.total).toBe(swap!.treatment.total);
		expect(swap!.control.leaders).not.toBe(swap!.treatment.leaders);
		// Muting leaves the Soldier standing: the same case, so the same roster, on both sides.
		expect(CONTRASTS.orders.swap).toBeUndefined();
	});

	it('gives every variant and size of a script the same random stream', () => {
		const cases = casesOf('development', ['development-01']);
		const by = new Map<string, Set<number>>();
		for (const c of cases) by.set(c.kind, (by.get(c.kind) ?? new Set()).add(c.rng));
		expect([...by.values()].every((s) => s.size === 1)).toBe(true);
		expect(new Set(cases.map((c) => c.id)).size).toBe(cases.length);
		expect(cases.every((c) => !c.stress)).toBe(true);
		const past = casesOf('development', ['development-01'], 'stress');
		expect(past.every((c) => c.stress && c.total > 16)).toBe(true);
		expect(new Set([...cases, ...past].map(cellOf)).size).toBeGreaterThan(by.size);
		// The search's share: every kind with all its controls, at one size.
		const fit = fitCases(['development-01']);
		expect([fit.length, new Set(fit.map((c) => c.kind)).size]).toEqual([19, KIND_NAMES.length]);
		expect(() => casesOf('development', ['v2-final-01'])).toThrow('not a development town');
	});
});

describe('no protected town opens early (#4055)', () => {
	it('to a search, in CI, or before a manifest is locked and one table picked', () => {
		const shut = (why: string, ...args: Parameters<typeof seedsOf>) =>
			expect(() => seedsOf(...args)).toThrow(why);
		for (const split of SHUT) {
			shut('development towns alone', split, { purpose: 'fit' }, false);
			shut('this is CI', split, { purpose: 'ground' }, true);
			shut('not laid out', split, { purpose: 'play', manifest: reserved() }, false);
			shut('no table is picked', split, { purpose: 'play', manifest: locked() }, false);
		}
		const manifest = { ...locked(), artifact: sha('a table') };
		shut('not spoiled', 'reserve', { purpose: 'play', manifest }, false);
		shut('they are spoiled', 'final', { purpose: 'play', manifest, spoiled: 'seen' }, false);
		expect(seedsOf('development', { purpose: 'fit' }).size).toBe(TOWNS.count.development);
	});

	it('and a manifest is locked only with all of it there', () => {
		const good = locked();
		expect(manifestFaults(good, 'locked')).toEqual([]);
		const picked = { ...good, artifact: sha('a table') };
		expect(manifestFaults(picked, 'picked')).toEqual([]);
		// Picking a table is not a new lock; anything else is.
		expect(lockHash(picked)).toBe(lockHash(good));
		expect(lockHash({ ...good, earlier: [] })).not.toBe(lockHash(good));

		const [first, second, ...rest] = good.towns;
		const [id, other] = Object.keys(good.scripts);
		const said = (m: Partial<Manifest>) => manifestFaults({ ...good, ...m }, 'locked').join('; ');
		expect(said({ protocol: 'v1' })).toContain('another protocol');
		expect(said({ towns: [second!, first!, ...rest] })).toContain('not the towns that were drawn');
		expect(said({ towns: [{ ...first!, layout: null }, second!, ...rest] })).toContain('laid out');
		const twin = [{ ...first!, layout: second!.layout }, second!, ...rest];
		expect(said({ towns: twin })).toContain('under two names');
		const seen = [{ ...first!, layout: good.earlier[3]! }, second!, ...rest];
		expect(said({ towns: seen })).toContain('under two names');
		expect(said({ earlier: [] })).toContain('development towns are not among');
		expect(said({ scripts: { ...good.scripts, [id!]: null } })).toContain('scripts not pinned');
		const copied = { ...good.scripts, [id!]: good.scripts[other!]! };
		expect(said({ scripts: copied })).toContain('one script under two names');
		expect(said({ pins: { ...good.pins, game: null } })).toContain('game is not pinned');
		expect(said({ stagings: {} })).toContain('cases not staged');
	});

	it('the lock that was made is whole, and opens nothing until a table is picked (#4297)', () => {
		const manifest = kept as unknown as Manifest;
		expect(manifestFaults(manifest, 'locked')).toEqual([]);
		expect(lockHash(manifest)).toBe('cb5e6d91a08f3a04');
		for (const split of SHUT)
			expect(() => seedsOf(split, { purpose: 'play', manifest }, false)).toThrow(
				'no table is picked'
			);
	});

	it('takes the first towns that will do, and nobody’s pick of them', () => {
		const out = [{ site: 'v2-final-02/relay', why: 'no corner to stand on' }];
		const good = locked(out);
		expect(manifestFaults(good, 'locked')).toEqual([]);
		expect(good.played!.final).not.toContain('v2-final-02');
		expect(good.played!.final.length).toBe(TOWNS.played.final);
		// A town left out with no reason given, or for one that names no site.
		const chosen = { ...good, ineligible: [] };
		expect(manifestFaults(chosen, 'locked').join()).toContain('not the first towns that will do');
		const vague = { ...good, ineligible: [{ site: 'v2-final-02', why: ' ' }] };
		expect(manifestFaults(vague, 'locked').join()).toContain('no site');
	});

	it('refuses to lock with too few towns left', () => {
		const spare = TOWNS.count.validation - TOWNS.played.validation;
		const out = townNames('validation')
			.slice(0, spare + 1)
			.map((t) => ({ site: `${t}/reach`, why: 'no way round' }));
		expect(manifestFaults(locked(out.slice(1)), 'locked')).toEqual([]);
		expect(manifestFaults(locked(out), 'locked').join()).toContain('validation: ground in 7 towns');
	});
});
