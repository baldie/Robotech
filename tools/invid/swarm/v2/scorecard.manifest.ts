/**
 * The towns and scripts the second study keeps back, and whether they may be opened yet
 * (#4055, ./scorecard.md). Three stages, each a file that this can check:
 *
 * - `reserved`: the seeds are drawn and told as hashes. Nothing has been laid out. This is
 *   what ./scorecard.manifest.json is today.
 * - `locked`: the ground was read and everything it is to be played by is pinned (#4067),
 *   before any search.
 * - `picked`: the one table that is to be played is named. Only now does a town open to play.
 */
import { seeded } from '../../../../src/core/breach/random';
import { KINDS as V1_KINDS, TOWNS as V1_TOWNS, seedsOf as v1SeedsOf } from '../protocol';
import v1Manifest from '../protocol.manifest.json';
import {
	casesOf,
	KIND_NAMES,
	planOf,
	protocolHash,
	sha,
	SPLITS,
	TOWNS,
	townNames,
	VERSION,
	type Split
} from './scorecard.plan';

export type Shut = Exclude<Split, 'development'>;
export const SHUT: readonly Shut[] = ['validation', 'final', 'reserve'];

export interface Manifest {
	readonly version: number;
	/** `protocolHash()`. */
	readonly protocol: string;
	readonly towns: readonly {
		readonly town: string;
		/** `seedHash`. */
		readonly seed: string;
		/** What is laid out in it, by #4053's recipe; null until the ground is read. */
		readonly layout: string | null;
	}[];
	/** Each script family's own code or data, SHA-256, by its id; null until it is written. */
	readonly scripts: Readonly<Record<string, string | null>>;
	/** Hashes of what they are played by. */
	readonly pins: Readonly<Record<Pin, string | null>>;
	/** Layouts already looked at, by the same recipe: the development towns' at least. None may turn up again. */
	readonly earlier: readonly string[];
	/** Sites whose ground will not do, found before any arm ran: `siteOf`, and why. */
	readonly ineligible: readonly { readonly site: string; readonly why: string }[];
	readonly played: Readonly<Record<Shut, readonly string[]>> | null;
	/** `stagingHash` of every planned case in those towns. */
	readonly stagings: Readonly<Record<string, string>> | null;
	/** SHA-256 of the one table; null until one is picked. */
	readonly artifact: string | null;
}
/** The game's own code, the runner and adapter, what ships, v2 as set by hand, and the Node version. */
export const PINS = ['game', 'tools', 'directed', 'reference', 'node'] as const;
export type Pin = (typeof PINS)[number];

// ---- Drawing the towns ----

const seedHash = (master: number, seed: number) => sha(`${master}:${seed}`).slice(0, 16);
/** Every seed v1 drew for any split, by its hash: none of its shut towns has to be opened to keep off them. */
const SPENT: ReadonlySet<string> = new Set(v1Manifest.towns.map((t) => t.seed));
export const spentInV1 = (seed: number) => SPENT.has(seedHash(V1_TOWNS.master, seed));

function drawn(): Readonly<Record<Shut, readonly number[]>> {
	const rnd = seeded(TOWNS.master);
	const used = new Set<number>();
	const next = () => {
		for (;;) {
			const n = TOWNS.from + Math.floor(rnd() * (TOWNS.to - TOWNS.from));
			if (used.has(n) || spentInV1(n)) continue;
			used.add(n);
			return n;
		}
	};
	const of = (split: Shut) => townNames(split).map(next);
	return { validation: of('validation'), final: of('final'), reserve: of('reserve') };
}

/** The manifest as it is before any ground is read. */
export function reserved(): Manifest {
	const seeds = drawn();
	const ids = SHUT.flatMap((s) => KIND_NAMES.map((k) => planOf(k).families[s][0]));
	return {
		...{ version: VERSION, protocol: protocolHash() },
		towns: SHUT.flatMap((split) =>
			townNames(split).map((town, k) => ({
				...{ town, seed: seedHash(TOWNS.master, seeds[split][k]!) },
				layout: null
			}))
		),
		scripts: Object.fromEntries(ids.map((id) => [id, null])),
		pins: { game: null, tools: null, directed: null, reference: null, node: null },
		...{ earlier: [], ineligible: [], played: null, stagings: null, artifact: null }
	};
}

/**
 * The towns that are played: the first so many whose ground does for every kind, in the
 * order they were drawn. Settled from `ineligible` alone, so nobody has a say in which.
 */
export function playedBy(split: Shut, ineligible: Manifest['ineligible']): readonly string[] {
	const out = new Set(ineligible.map((i) => i.site.split('/')[0]!));
	return townNames(split)
		.filter((t) => !out.has(t))
		.slice(0, TOWNS.played[split]);
}

// ---- Checking one ----

export type Stage = 'reserved' | 'locked' | 'picked';
const HEX = /^[0-9a-f]{16,64}$/;
const twice = (list: readonly string[]) => list.find((v, k) => list.indexOf(v) !== k);

/** Why `m` has not got to `stage`: nothing, if it has. */
export function manifestFaults(m: Manifest, stage: Stage): string[] {
	const out: string[] = [];
	const wants = reserved();
	if (m.version !== VERSION) out.push(`version ${m.version}, not ${VERSION}`);
	if (m.protocol !== wants.protocol) out.push('another protocol');
	const lines = (list: Manifest['towns']) => list.map((t) => `${t.town} ${t.seed}`).join();
	if (lines(m.towns) !== lines(wants.towns)) out.push('not the towns that were drawn');
	const seed = twice(m.towns.map((t) => t.seed));
	if (seed) out.push(`one seed in two towns: ${seed}`);
	const ids = Object.keys(wants.scripts);
	if (Object.keys(m.scripts).sort().join() !== [...ids].sort().join())
		out.push('not the scripts that were set down');
	const used = new Set([
		...Object.values(V1_KINDS).flatMap((k) => SPLITS.map((s) => k.families[s][0])),
		...KIND_NAMES.map((k) => planOf(k).families.development[0])
	]);
	for (const id of ids) if (used.has(id)) out.push(`${id} has been used`);
	if (twice(SHUT.flatMap((s) => KIND_NAMES.map((k) => planOf(k).families[s][0]))))
		out.push('one script in two splits');
	if (stage === 'reserved') return out;

	const bare = m.towns.filter((t) => !t.layout || !HEX.test(t.layout));
	if (bare.length) out.push(`${bare.length} towns not laid out, ${bare[0]!.town} first`);
	const layouts = m.towns.flatMap((t) => t.layout ?? []);
	const alias = twice(layouts) ?? layouts.find((l) => m.earlier.includes(l));
	if (alias) out.push(`a town under two names: ${alias}`);
	if (new Set(m.earlier).size < TOWNS.count.development)
		out.push('the development towns are not among the earlier ones');
	const unwritten = ids.filter((id) => !HEX.test(m.scripts[id] ?? ''));
	if (unwritten.length) out.push(`${unwritten.length} scripts not pinned, ${unwritten[0]} first`);
	const copy = twice(ids.flatMap((id) => m.scripts[id] ?? []));
	if (copy) out.push(`one script under two names: ${copy}`);
	for (const p of PINS) if (!m.pins[p]) out.push(`${p} is not pinned`);
	for (const { site, why } of m.ineligible) {
		const [town = '', kind = ''] = site.split('/');
		if (!m.towns.some((t) => t.town === town) || !(KIND_NAMES as readonly string[]).includes(kind))
			out.push(`${site} is no site`);
		if (!why.trim()) out.push(`${site}: ruled out for no reason`);
	}
	for (const split of SHUT) {
		const by = playedBy(split, m.ineligible);
		if (by.length < TOWNS.played[split])
			out.push(`${split}: ground in ${by.length} towns, not ${TOWNS.played[split]}`);
		if (m.played?.[split]?.join() !== by.join())
			out.push(`${split}: not the first towns that will do`);
		const cases = casesOf(split, by);
		const unstaged = cases.filter((c) => !HEX.test(m.stagings?.[c.id] ?? ''));
		if (unstaged.length)
			out.push(`${split}: ${unstaged.length} cases not staged, ${unstaged[0]!.id} first`);
	}
	if (stage === 'picked' && !/^[0-9a-f]{64}$/.test(m.artifact ?? ''))
		out.push('no table is picked');
	return out;
}

/** Of all that was locked, whatever was picked since: what a search and its final run have both to say. */
export const lockHash = (m: Manifest) => sha(JSON.stringify({ ...m, artifact: null })).slice(0, 16);

// ---- Opening one ----

/** Why seeds are wanted. */
export type Key =
	/** Tuning, tests, the search. */
	| { readonly purpose: 'fit' }
	/** Reading the ground, before any arm has run on it (#4067). */
	| { readonly purpose: 'ground' }
	/** Playing them. `spoiled`: what went wrong with the final towns, which opens the reserve in their place. */
	| { readonly purpose: 'play'; readonly manifest: Manifest; readonly spoiled?: string };

/** `split`'s seeds by town. Throws unless `key` opens it. As in v1, this stops accidents, not intent. */
export function seedsOf(
	split: Split,
	key: Key,
	ci = !!process.env.CI
): ReadonlyMap<string, number> {
	if (split === 'development') return v1SeedsOf('development', { purpose: 'fit' });
	const no = (why: string): never => {
		throw new Error(`The ${split} towns stay shut: ${why}`);
	};
	if (ci) no('this is CI');
	if (key.purpose === 'fit') no('a search has development towns alone');
	const seeds = drawn()[split];
	const all = new Map(townNames(split).map((town, k) => [town, seeds[k]!]));
	if (key.purpose !== 'play') return all;
	const [fault] = manifestFaults(key.manifest, 'picked');
	if (fault) no(fault);
	const spoiled = !!key.spoiled?.trim();
	if (split === 'reserve' && !spoiled) no('the final towns are not spoiled');
	if (split === 'final' && spoiled) no('they are spoiled');
	return new Map(key.manifest.played![split].map((town) => [town, all.get(town)!]));
}
