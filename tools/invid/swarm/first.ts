/**
 * The first search on the real game, pilot to pick, inside one hour (#3512). The rules
 * it goes by were written down before it ran: ./first.md.
 *
 *   npx tsx tools/invid/swarm/first.ts run --dir test-results/swarm/first      # or go on with it
 *   npx tsx tools/invid/swarm/first.ts rehearse --dir test-results/swarm/try    # all of it, small: opens no validation town
 *   npx tsx tools/invid/swarm/first.ts report --dir test-results/swarm/first   # count it up again
 */
import { spawn } from 'node:child_process';
import {
	existsSync,
	mkdirSync,
	openSync,
	readdirSync,
	readFileSync,
	renameSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';
import {
	RANGES,
	readInstincts,
	REFERENCE,
	TERMS,
	type InstinctTable
} from '../../../src/core/earth/instincts';
import { earth, flips, Runs, type How, type Kept } from './earth';
import { finalists, PLAN, search } from './optimize';
import { TOY } from './optimize.toy';
import {
	codeNow,
	keyOf,
	load,
	outsideGit,
	sha,
	writeWhole,
	type State
} from './optimize.checkpoint';
import {
	casesOf,
	CONTRASTS,
	KINDS,
	protocolHash,
	seedsOf,
	siteOf,
	townNames,
	type Arm,
	type Case,
	type ContrastName,
	type Split
} from './protocol';
import { estimate, judge, parity, utility, type Estimate, type Verdict } from './protocol.judge';
import { reduce, type Encounter, type Measures } from './protocol.reduce';
import { groundOf, siteFor } from './scenarios';
import type { Site } from './scenarios.sites';

const MIN = 60_000;
/** When each part has to be over, from the start (min). ./first.md. */
export const CLOCK = { search: 35, begin: 53, all: 60 } as const;
export const SEEDS = [3506, 3512] as const;
const SEARCH = { vectors: 8, towns: 1, generations: 6, encounters: 1600, minutes: 26 } as const;

// ---- What is played beside the search ----

/** One kind in one town, at every size, by every arm: the least that is played, kept or lost. */
export interface Unit {
	readonly name: string;
	readonly split: Split;
	readonly cases: readonly Case[];
	/** Of each table. `shipped` is always played. */
	readonly arms: readonly Arm[];
}
const unitsOf = (split: Split, town: string, totals: readonly number[], leaders: 0 | 1) =>
	Object.keys(KINDS)
		.filter((kind) => split === 'validation' || !['report', 'negative'].includes(KINDS[kind]!.role))
		.map((kind): Unit => ({
			name: `${town}-${kind}-l${leaders}`,
			split,
			cases: casesOf(
				split,
				[town],
				totals.map((total) => ({ total, leaders }))
			).filter((c) => c.kind === kind),
			arms: leaders ? ['B', 'C'] : ['B', 'A']
		}));
/** In the order they are played: four towns, the Soldiers, four more to make a verdict of, and then what there is time for. */
export function queue(rehearse = false): readonly Unit[] {
	if (rehearse)
		return [
			...unitsOf('validation', townNames('validation')[0]!, [1, 3], 0),
			...unitsOf('development', townNames('development').at(-1)!, [3], 1).slice(0, 2)
		];
	const towns = townNames('validation').map((t) =>
		unitsOf('validation', t, CONTRASTS.overall.totals, 0)
	);
	const led = unitsOf('development', townNames('development').at(-1)!, [5], 1);
	return [...towns.slice(0, 4).flat(), ...led, ...towns.slice(4).flat()];
}

interface Filed {
	readonly site: Site | null;
	readonly runs: readonly (Kept & { readonly case: string })[];
	/** Who is each run's own: `case arm vector` to a place in `runs`. */
	readonly who: Readonly<Record<string, { readonly run: number; readonly how: How }>>;
	readonly ms: number;
}
interface Tables {
	readonly tables: readonly InstinctTable[];
	/** No more will come. */
	readonly last: boolean;
}
const fileOf = (dir: string, u: Unit) => join(dir, 'units', `${u.name}.json.gz`);
const readUnit = (dir: string, u: Unit): Filed | null =>
	existsSync(fileOf(dir, u))
		? JSON.parse(gunzipSync(readFileSync(fileOf(dir, u))).toString('utf8'))
		: null;
const vectorOf = (t: InstinctTable) => keyOf(TERMS.map((k) => t.weights[k]));
const whoOf = (id: string, arm: Arm, t: InstinctTable | null) => `${id} ${arm} ${t && vectorOf(t)}`;

/** Every arm of `u` with every one of `tables`, by whom and which first. */
const wantedOf = (u: Unit, tables: readonly InstinctTable[]) =>
	u.cases.flatMap((c) => [
		{ c, arm: 'shipped' as Arm, table: null },
		...tables.flatMap((table) => u.arms.map((arm) => ({ c, arm, table })))
	]);

/** The seed of `town`. In a rehearsal validation's scripts are played on a development town in its place. */
function seedFor(split: Split, town: string, rehearse: boolean): number {
	// Validation opens for picking alone, and here is where that is.
	if (split === 'validation' && !rehearse)
		return seedsOf('validation', { purpose: 'select' }).get(town)!;
	const seeds = seedsOf('development', { purpose: 'fit' });
	return seeds.get(town) ?? seeds.get(townNames('development')[9]!)!;
}

function playUnit(
	dir: string,
	u: Unit,
	tables: readonly InstinctTable[],
	rehearse: boolean
): Filed {
	const from = performance.now();
	const had = readUnit(dir, u);
	const [first] = u.cases as [Case];
	const g = groundOf(seedFor(u.split, first.town, rehearse));
	const site = had ? had.site : siteFor(first, 'main', g).site;
	const kept = new Map<string, Kept[]>();
	for (const { case: id, ...run } of had?.runs ?? []) kept.set(id, [...(kept.get(id) ?? []), run]);
	const runs = new Runs(kept);
	const found = new Map<string, { run: Kept; how: How }>();
	if (site)
		for (const { c, arm, table } of wantedOf(u, tables)) {
			const who = whoOf(c.id, arm, table);
			if (!had?.who[who]) found.set(who, runs.get(c, arm, table, g, site));
		}
	const all = [...kept].flatMap(([id, list]) => list.map((run) => ({ id, run })));
	const at = (run: Kept) => all.findIndex((r) => r.run === run);
	const out: Filed = {
		site,
		runs: all.map(({ id, run }) => ({ case: id, ...run })),
		who: {
			...Object.fromEntries(
				Object.entries(had?.who ?? {}).map(([who, w]) => {
					const { case: id, encounter } = had!.runs[w.run]!;
					const run = kept.get(id)!.find((k) => k.encounter === encounter)!;
					return [who, { run: at(run), how: w.how }];
				})
			),
			...Object.fromEntries([...found].map(([who, { run, how }]) => [who, { run: at(run), how }]))
		},
		ms: (had?.ms ?? 0) + performance.now() - from
	};
	mkdirSync(join(dir, 'units'), { recursive: true });
	const part = `${fileOf(dir, u)}.${process.pid}`;
	writeFileSync(part, gzipSync(JSON.stringify(out), { level: 1 }));
	renameSync(part, fileOf(dir, u));
	return out;
}

const complete = (f: Filed | null, u: Unit, tables: readonly InstinctTable[]) =>
	!!f &&
	(!f.site || wantedOf(u, tables).every(({ c, arm, table }) => f.who[whoOf(c.id, arm, table)]));

const sleep = (ms: number) => new Promise((go) => setTimeout(go, ms));

/** Plays what is next in the queue and nobody else is at, until there is none or `until` has come. */
async function work(dir: string, until: number, rehearse: boolean) {
	const units = queue(rehearse);
	const doneFor = new Map<string, string>();
	while (Date.now() < until) {
		const { tables, last }: Tables = JSON.parse(readFileSync(join(dir, 'tables.json'), 'utf8'));
		const asked = tables.map(vectorOf).join();
		const next = units.find((u) => {
			if (doneFor.get(u.name) === asked) return false;
			if (existsSync(join(dir, 'locks', u.name))) return false;
			if (complete(readUnit(dir, u), u, tables)) {
				doneFor.set(u.name, asked);
				return false;
			}
			try {
				mkdirSync(join(dir, 'locks', u.name));
			} catch {
				return false;
			}
			return true;
		});
		if (!next) {
			if (last) return;
			await sleep(1000);
			continue;
		}
		try {
			const { ms } = playUnit(dir, next, tables, rehearse);
			console.log(`${next.name}: ${(ms / 1000).toFixed(0)} s, ${tables.length} tables`);
		} catch (e) {
			// Counted, and the town is not whole: never left out in silence.
			writeFileSync(join(dir, 'failed', `${next.name}.txt`), String(e));
			console.log(`${next.name} failed: ${String(e)}`);
			doneFor.set(next.name, asked);
		} finally {
			rmSync(join(dir, 'locks', next.name), { recursive: true, force: true });
		}
	}
}

// ---- The hour ----

interface Begun {
	readonly at: number;
	readonly revision: string;
	readonly code: string;
	readonly rehearse: boolean;
	/** What an earlier go in the same hour left: said in the ledger. */
	readonly before?: unknown;
}
const HERE = fileURLToPath(import.meta.url);
const CLI = fileURLToPath(new URL('./optimize.cli.ts', import.meta.url));

/** `script` in a process of its own, its words in `dir`/logs. */
function start(dir: string, name: string, script: string, args: readonly string[], heap = 3000) {
	const out = openSync(join(dir, 'logs', `${name}.log`), 'a');
	const child = spawn(
		process.execPath,
		[`--max-old-space-size=${heap}`, '--import', 'tsx', script, ...args],
		{ stdio: ['ignore', out, out] }
	);
	const over = new Promise<number>((go) => child.on('exit', (code) => go(code ?? 1)));
	return { child, over };
}

const searchDir = (dir: string, seed: number) => join(dir, `search-${seed}`);
const loaded = (dir: string): State | null => {
	try {
		return load(dir);
	} catch {
		return null;
	}
};

async function run(dir: string, rehearse: boolean) {
	outsideGit(dir);
	for (const d of ['logs', 'units', 'failed']) mkdirSync(join(dir, d), { recursive: true });
	rmSync(join(dir, 'locks'), { recursive: true, force: true });
	mkdirSync(join(dir, 'locks'));
	const file = join(dir, 'begun.json');
	const now = codeNow();
	if (!existsSync(file)) writeWhole(file, JSON.stringify({ at: Date.now(), ...now, rehearse }));
	const begun: Begun = JSON.parse(readFileSync(file, 'utf8'));
	if (begun.code !== now.code) throw new Error(`Begun with other code (${begun.revision})`);
	const at = (minutes: number) => begun.at + minutes * MIN;
	const say = (what: string) =>
		console.log(`${((Date.now() - begun.at) / MIN).toFixed(1)} min: ${what}`);
	const tell = (tables: readonly InstinctTable[], last: boolean) =>
		writeWhole(join(dir, 'tables.json'), JSON.stringify({ tables, last }));

	// What ships and the hand-made reference are settled already, so their side of validation needs
	// no candidate. Nothing of it is read before the searches are over.
	tell([REFERENCE], false);
	const worker = (n: number) => start(dir, `worker-${n}`, HERE, ['work', '--dir', dir]);
	const workers = [worker(1), worker(2)];

	const left = Math.min(SEARCH.minutes, (at(CLOCK.search) - Date.now()) / MIN);
	const searches = SEEDS.map((seed) => {
		const own = searchDir(dir, seed);
		if (loaded(own)) return start(dir, `search-${seed}`, CLI, ['resume', '--dir', own]);
		const words = ['search', '--dir', dir, String(seed), left.toFixed(2)];
		return start(dir, `search-${seed}`, HERE, words);
	});
	const codes = await Promise.all(searches.map((s) => s.over));
	say(`the searches are over (${codes.join()})`);
	const found: InstinctTable[] = [];
	for (const seed of SEEDS) {
		const own = searchDir(dir, seed);
		const state = loaded(own);
		if (!state || !finalists(state).length) {
			say(`search ${seed} has nothing better than the reference`);
			continue;
		}
		const out = join(dir, `candidate-${seed}.json`);
		const code = await start(dir, `export-${seed}`, CLI, ['export', '--dir', own, '--out', out])
			.over;
		if (code) throw new Error(`No export of ${seed}: see its log`);
		const read = readInstincts(JSON.parse(readFileSync(out, 'utf8')));
		if (!read.ok) throw new Error(read.why);
		if (!found.some((t) => vectorOf(t) === vectorOf(read.table))) found.push(read.table);
	}
	say(
		`${found.length} candidates go to validation: ${found.map((t) => t.id).join(', ') || 'none'}`
	);
	tell([REFERENCE, ...found], true);
	workers.push(worker(3), worker(4));
	await Promise.all(workers.map((w) => w.over));
	say('validation is over');
	// It holds every encounter at once.
	const counted = await start(dir, 'report', HERE, ['report', '--dir', dir], 11_000).over;
	if (counted) throw new Error('It could not be counted up: see logs/report.log');
	say(`reported, ${Date.now() < at(CLOCK.all) ? 'inside' : 'PAST'} the hour`);
	writeWhole(join(dir, 'over.json'), JSON.stringify({ minutes: (Date.now() - begun.at) / MIN }));
}

/** One of the two searches, in this process. */
async function seek(dir: string, seed: number, minutes: number, rehearse: boolean) {
	const { minutes: _m, ...plan } = SEARCH;
	void _m;
	const state = await search(
		{ ...PLAN, ...plan, seed, wallMs: Math.round(minutes * MIN) },
		{
			...{ dir: searchDir(dir, seed), evaluator: rehearse ? TOY : earth() },
			...{ made: codeNow(), log: console.log }
		}
	);
	if (state.stop?.why === 'failed') process.exitCode = 1;
	// An evaluator that was given up on may still be holding on.
	else process.exit();
}

// ---- What it came to ----

/** Each town's mean over sizes of `f`, `now` less `was`: the scorecard's own way (./protocol.judge). */
function paired(
	cases: readonly Case[],
	was: ReadonlyMap<string, Measures>,
	now: ReadonlyMap<string, Measures>,
	f: (m: Measures) => number
): Estimate {
	const mean = (list: readonly number[]) => list.reduce((a, b) => a + b, 0) / list.length;
	const towns = [...new Set(cases.map((c) => c.town))];
	const totals = [...new Set(cases.map((c) => c.total))];
	return estimate(
		towns.map((town) =>
			mean(
				totals.flatMap((total) => {
					const own = cases.filter(
						(c) => c.town === town && c.total === total && was.has(c.id) && now.has(c.id)
					);
					return own.length ? [mean(own.map((c) => f(now.get(c.id)!) - f(was.get(c.id)!)))] : [];
				})
			)
		)
	);
}

const tidy = (v: unknown) =>
	JSON.parse(
		JSON.stringify(v, (_, x) =>
			typeof x === 'number' && !Number.isInteger(x)
				? Number.isFinite(x)
					? Math.round(x * 1e4) / 1e4
					: null
				: x
		)
	);

export interface Side {
	readonly overall: Verdict;
	/** Its utility on contact cases, less the reference's. Null for the reference. */
	readonly beyond: Estimate | null;
}
/** The rule of ./first.md: the one to freeze, or null for the reference. */
export function pick(sides: ReadonlyMap<string, Side>): string | null {
	const fit = [...sides].filter(
		([, s]) => s.overall.outcome === 'positive' && !!s.beyond && s.beyond.low > 0
	);
	fit.sort(([a, x], [b, y]) => y.overall.gain.mean - x.overall.gain.mean || (a < b ? -1 : 1));
	return fit[0]?.[0] ?? null;
}

function report(dir: string) {
	const { tables }: Tables = JSON.parse(readFileSync(join(dir, 'tables.json'), 'utf8'));
	const begun: Begun = JSON.parse(readFileSync(join(dir, 'begun.json'), 'utf8'));
	const units = queue(begun.rehearse);
	const filed = new Map(units.map((u) => [u.name, readUnit(dir, u)]));
	const names = townNames('validation');
	const ofTown = (t: string) => units.filter((u) => u.cases[0]!.town === t);
	const whole = names.map(
		(t) => !!ofTown(t).length && ofTown(t).every((u) => complete(filed.get(u.name)!, u, tables))
	);
	// Whole towns alone, in order: the first that is not ends it.
	const towns = names.slice(0, whole.includes(false) ? whole.indexOf(false) : names.length);
	const kept = towns.flatMap(ofTown);
	const out = new Set(kept.filter((u) => !filed.get(u.name)!.site).map((u) => siteOf(u.cases[0]!)));
	const cases = kept.flatMap((u) => u.cases);
	const fit = cases.filter((c) => !out.has(siteOf(c)));
	const unitOf = new Map(units.flatMap((u) => u.cases.map((c) => [c.id, u] as const)));
	const runOf = (c: Case, arm: Arm, t: InstinctTable | null) => {
		const f = filed.get(unitOf.get(c.id)!.name)!;
		const w = f.who[whoOf(c.id, arm, t)]!;
		return { ...f.runs[w.run]!, how: w.how };
	};
	const played = (list: readonly Case[], arm: Arm, t: InstinctTable | null): Encounter[] =>
		list.map((c) => ({ ...runOf(c, arm, t).encounter, arm, weights: t && vectorOf(t) }));
	const contact = fit.filter((c) => c.role === 'contact');
	const measured = (list: readonly Case[], arm: Arm, t: InstinctTable | null) =>
		new Map(
			list.flatMap((c, k) => {
				const m = reduce(c, played(list.slice(k, k + 1), arm, t)[0]!).measures;
				return m ? [[c.id, m] as const] : [];
			})
		);
	const shipped = played(fit, 'shipped', null);
	const reference = measured(contact, 'B', REFERENCE);

	const sides = new Map<string, Side>();
	const told: Record<string, unknown> = {};
	for (const t of tables) {
		const [a, b] = [played(fit, 'A', t), played(fit, 'B', t)];
		const verdict = (name: ContrastName, list: readonly Encounter[]) =>
			judge(name, 'validation', list, out);
		const overall = verdict('overall', [...shipped, ...b]);
		const is = vectorOf(t) === vectorOf(REFERENCE);
		const mine = measured(contact, 'B', t);
		const beyond = is ? null : paired(contact, reference, mine, utility);
		sides.set(t.id, { overall, beyond });
		const asked = fit.map((c) => runOf(c, 'B', t));
		const crowds = fit.filter((c) => c.total > 1);
		const crowd = (f: (k: Kept) => number, arm: Arm, w: InstinctTable | null) =>
			crowds.reduce((s, c) => s + f(runOf(c, arm, w)), 0) / Math.max(1, crowds.length);
		const alone = (arm: Arm, w: InstinctTable | null) => ({
			goalsAtOnce: crowd((k) => k.told!.goalsAtOnce, arm, w),
			mostOnOne: crowd((k) => k.told!.mostOnOne, arm, w),
			routes: crowd((k) => Object.keys(k.told!.routes).length, arm, w)
		});
		const drawn = (arm: Arm, w: InstinctTable | null) => {
			const lures = fit.filter((c) => c.role === 'decoy');
			const all = [...measured(lures, arm, w).values()];
			return all.reduce((s, m) => s + m.drawn, 0) / Math.max(1, all.length);
		};
		told[t.id] = {
			vector: vectorOf(t),
			weights: t.weights,
			overall,
			neighbors: verdict(
				'neighbors',
				[...a, ...b].filter((e) => !e.case.endsWith('/n1l0'))
			),
			instincts: verdict('instincts', [...shipped, ...a]),
			beyondReference: beyond,
			parity: parity(fit, [...a, ...b]),
			decoysDrawn: { shipped: drawn('shipped', null), A: drawn('A', t), B: drawn('B', t) },
			individuality: { shipped: alone('shipped', null), A: alone('A', t), B: alone('B', t) },
			// At an end of its range: a weight that may have wanted to go further.
			clipped: TERMS.filter(
				(k) => t.weights[k] === RANGES[k].least || t.weights[k] === RANGES[k].most
			),
			choices: {
				asked: asked.reduce((s, r) => s + r.asked.length, 0),
				encountersWithAny: asked.filter((r) => r.asked.length).length,
				runsOtherThanWithoutNeighbors: fit.filter(
					(c, k) => a[k]!.digest !== b[k]!.digest && c.total > 1
				).length,
				runsOtherThanReference: fit.filter(
					(c) => runOf(c, 'B', t).encounter.digest !== runOf(c, 'B', REFERENCE).encounter.digest
				).length,
				ofRuns: fit.length
			}
		};
	}

	// Soldiers there, on a development town: does what was learned without them stand up?
	const led = units.filter((u) => u.cases[0]!.leaders === 1);
	const ledDone = led.filter((u) => {
		const f = filed.get(u.name)!;
		return complete(f, u, tables) && f!.site;
	});
	const ledCases = ledDone.flatMap((u) => u.cases);
	const ledMeans = (arm: Arm, t: InstinctTable | null) => {
		const all = [...measured(ledCases, arm, t)];
		const mean = (role: string, f: (m: Measures) => number) => {
			const own = all.filter(([id]) => unitOf.get(id)!.cases[0]!.role === role);
			return own.length ? own.reduce((s, [, m]) => s + f(m), 0) / own.length : null;
		};
		return {
			utility: mean('contact', utility),
			escaped: mean('escape', (m) => Number(m.escaped)),
			drawn: mean('decoy', (m) => m.drawn)
		};
	};

	const searches = Object.fromEntries(
		SEEDS.map((s) => searchDir(dir, s)).map((d) => {
			const s = loaded(d);
			return [
				d.split('/').at(-1)!,
				s && {
					...{ config: s.config, identity: s.identity, spent: s.spent, stop: s.stop },
					unfinished: s.current && {
						generation: s.current.generation,
						jobsDone: s.current.done.length
					},
					generations: s.history.map((h) => ({
						generation: h.generation,
						towns: [...new Set(h.cases.map((c) => c.split('/')[0]!))],
						ineligible: h.ineligible,
						ranked: h.ranked.map(({ key, vector, lineage, fitness }) => ({
							...{ key, vector, lineage: `${lineage.how}@${lineage.born}`, from: lineage.from },
							...{ score: fitness.score, utility: fitness.utility, lost: fitness.lost },
							...(fitness.why.length ? { why: fitness.why.slice(0, 3) } : {})
						}))
					})),
					vectors: new Set(s.history.flatMap((h) => h.ranked.map((c) => c.key))).size,
					finalists: finalists(s).map((c) => c.key)
				}
			];
		})
	);
	const hows = { played: 0, proved: 0, audited: 0 };
	for (const f of filed.values())
		for (const { how } of Object.values(f?.who ?? {})) hows[how as How]++;
	const picked = pick(sides);
	const ledger = tidy({
		...{ revision: begun.revision, code: begun.code, node: process.version },
		...(begun.rehearse ? { rehearsal: true } : {}),
		...(begun.before ? { before: begun.before } : {}),
		...{ protocol: protocolHash(), begun: new Date(begun.at).toISOString(), clock: CLOCK },
		command: 'npx tsx tools/invid/swarm/first.ts run --dir <dir>',
		searches,
		validation: {
			...{ towns, cases: cases.length, ineligible: [...out] },
			begunNotWhole: names.filter(
				(t) => !towns.includes(t) && ofTown(t).some((u) => filed.get(u.name))
			),
			sides: told
		},
		soldiers: {
			...{ town: led[0]!.cases[0]!.town, total: 5, units: ledDone.length, of: led.length },
			shipped: ledMeans('shipped', null),
			...Object.fromEntries(tables.map((t) => [t.id, { B: ledMeans('B', t), C: ledMeans('C', t) }]))
		},
		encounters: hows,
		failed: readdirSync(join(dir, 'failed')).map((f) => ({
			unit: f.replace('.txt', ''),
			why: readFileSync(join(dir, 'failed', f), 'utf8').slice(0, 400)
		})),
		picked: picked ?? 'reference'
	});
	writeWhole(join(dir, 'ledger.json'), `${JSON.stringify(ledger, null, '\t')}\n`);

	// The choices the frozen one was put to, for whoever has only the file: every one it would settle otherwise is a fault.
	const table = tables.find((t) => t.id === picked) ?? REFERENCE;
	const choices = fit
		.flatMap((c) => runOf(c, 'B', table).asked.map((a) => ({ case: c.id, ...a })))
		.filter((a) => a.choices.length > 1);
	if (flips(choices, table.weights, true)) throw new Error('The export does not choose as it did');
	writeWhole(
		join(dir, 'choices.json'),
		JSON.stringify({ sha: sha(JSON.stringify(choices)), choices })
	);
	console.log(`picked ${ledger.picked}; ${towns.length} whole towns; ${choices.length} choices`);
}

const rehearsing = (dir: string) =>
	(JSON.parse(readFileSync(join(dir, 'begun.json'), 'utf8')) as Begun).rehearse;

async function main([command, ...rest]: readonly string[]) {
	const dir = rest[0] === '--dir' ? rest[1] : undefined;
	if (!dir) throw new Error('Say run, rehearse or report, and --dir');
	if (command === 'run' || command === 'rehearse') return run(dir, command === 'rehearse');
	if (command === 'report') return report(dir);
	if (command === 'search') return seek(dir, Number(rest[2]), Number(rest[3]), rehearsing(dir));
	if (command !== 'work') throw new Error(`What is ${command}?`);
	const { at, rehearse }: Begun = JSON.parse(readFileSync(join(dir, 'begun.json'), 'utf8'));
	await work(dir, at + CLOCK.begin * MIN, rehearse);
}
if (process.argv[1] === HERE) await main(process.argv.slice(2));
