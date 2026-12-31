/**
 * The pilot before the second study is locked (#4067, ./pilot.md): what each weight changes,
 * whether the scorecard has room, whether runs can be stopped and gone on with, how long a search
 * would take and whether there are towns for it. Then the lock, or why there is none.
 *
 *   npx tsx tools/invid/swarm/v2/pilot.ts --play vectors --dir test-results/pilot     # and primary, generation, restore, chains
 *   npx tsx tools/invid/swarm/v2/pilot.ts --ground --dir test-results/pilot
 *   npx tsx tools/invid/swarm/v2/pilot.ts --report --dir test-results/pilot --out tools/invid/swarm/v2/pilot.results.json
 *   npx tsx tools/invid/swarm/v2/pilot.ts --freeze --dir test-results/pilot --out test-results/pilot/locked.json
 *   npx tsx tools/invid/swarm/v2/pilot.ts --vector bold                                # its two tables, for ./trial.ts --weights
 *
 * Development towns are played. The ground of the others is read, by `--ground` alone, and nobody
 * is ever stood on it here.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { REFERENCE } from '../../../../src/core/earth/instincts';
import { codeNow, outsideGit, writeWhole } from '../optimize.checkpoint';
import v1Manifest from '../protocol.manifest.json';
import { revision } from '../runner';
import { BOUNDS, keptIn, runBatch, type Batch } from './batch';
import {
	capacityGate,
	capacityOf,
	cardFrom,
	chainsOf,
	effectOf,
	flatKinds,
	groundGate,
	guardGate,
	headroomGate,
	inertIn,
	learningGate,
	pairsGate,
	paceOf,
	restoreGate,
	round,
	SEARCH,
	sensitivityGate,
	spreadOf,
	topsOf,
	type Gate,
	type GroundRead,
	type Rows
} from './pilot.report';
import { EXTREMES, PARAMS, VECTORS, type Param } from './pilot.vectors';
import { BROKEN, played as madeUp, TEMPERS } from './scorecard.checks';
import type { Card } from './scorecard.judge';
import {
	lockHash,
	manifestFaults,
	playedBy,
	reserved,
	seedsOf,
	SHUT,
	type Manifest
} from './scorecard.manifest';
import {
	AXES,
	BARS,
	casesOf,
	fitCases,
	KIND_NAMES,
	NUMBERS,
	planOf,
	protocolHash,
	sha,
	TOWNS,
	townNames,
	type Case,
	type Split
} from './scorecard.plan';
import { stagingHash, type Staging } from './scorecard.staging';
import { printOf } from './towns';
import { chainJob, trialJob, type TrialJob, type TrialResult } from './trial.job';
import { HANDSET } from './trial.play';
import { scriptHash } from './trial.scripts';
import { eligible, groundOf, seedFor, stage } from './trial.sites';

const FILE = fileURLToPath(import.meta.url);
export const COMMAND = 'npx tsx tools/invid/swarm/v2/pilot.ts';
const DEV = townNames('development');

/**
 * What a search may move. `table.protoculture` stays as the hand set it: it speaks only where a
 * Scout has a quarry in sight and a cell cracked open both (`src/core/earth/swarm.ts`), and no
 * case gave one that choice (./pilot.md).
 */
export const SEARCHED: readonly Param[] = PARAMS.filter((p) => p !== 'table.protoculture');

// ---- What is played ----

/** Taken on to the full scorecard beside the hand-set one: the likeliest to better it, which goes as far to see a thing as it may, and one that goes all one way. */
export const TAKEN = ['curious.stretch:least', 'bold'] as const;
/** As many as a generation has, and unlike each other. */
export const GENERATION = [
	...['reference', ...Object.keys(EXTREMES)],
	...['curious.stretch:least', 'curious.alarm:least']
];

/** The hand-set one, the one that goes most by the others, and the one whose first witness goes the furthest. */
const CHAINED = ['reference', 'follower', 'bold'] as const;

const arms = (vectors: readonly string[], cases: readonly Case[]): TrialJob[] => [
	...cases.map((c) => trialJob(c, 'directed', 'directed')),
	...vectors.flatMap((v) => cases.map((c) => trialJob(c, 'candidate', v, VECTORS.get(v)!)))
];
export const STAGES = {
	/** Every vector on what one plays in a generation, in two towns. */
	vectors: () => arms([...VECTORS.keys()], fitCases(DEV.slice(0, 2))),
	/** The full scorecard, at every size, in as many towns as development has to a verdict. */
	primary: () =>
		arms(['reference', ...TAKEN], casesOf('development', DEV.slice(0, TOWNS.played.development))),
	/** One generation as the search would have it, for the clock: its towns are its own. */
	generation: () => arms(GENERATION, fitCases(DEV.slice(8, 8 + SEARCH.towns))),
	/** Few enough to play four ways. */
	restore: () => arms(['reference'], fitCases(DEV.slice(10, 11))),
	chains: () =>
		CHAINED.flatMap((v) =>
			casesOf(
				'development',
				DEV,
				[3, 5].map((total) => ({ total, leaders: 0 as const })),
				['relay']
			)
				.filter((c) => c.variant === 'linked')
				.map((c) => chainJob(c, v, VECTORS.get(v)!))
		)
} as const satisfies Record<string, () => TrialJob[]>;
export type StageName = keyof typeof STAGES;

type Got = Batch<TrialResult>;
const play = (jobs: readonly TrialJob[], dir: string, more: Parameters<typeof runBatch>[1] = {}) =>
	runBatch<TrialJob, TrialResult>(jobs, { workers: BOUNDS.workers, dir, ...more });

/** What a stage took, kept beside its runs. */
interface Clock {
	readonly runs: number;
	readonly resumed: number;
	readonly seconds: number;
	readonly workers: number;
	readonly rssMb: readonly number[];
	readonly jobMs: Readonly<Record<string, number>>;
	readonly ways?: Readonly<Record<string, readonly string[]>>;
}
const clockOf = ({ stats }: Got): Clock => ({
	...{ runs: stats.played, resumed: stats.resumed, seconds: stats.wallMs / 1000 },
	...{ workers: stats.workers, rssMb: stats.rssMb, jobMs: stats.jobMs }
});

/** `restore`, four ways: kept towns, one worker and other order, a fresh town for each run, and cut off and gone on with. */
async function restored(dir: string): Promise<Clock> {
	const jobs = STAGES.restore();
	const told = (b: Got) => {
		const by = new Map(b.results.map((r) => [r.id, sha(JSON.stringify(r.row))]));
		return jobs.flatMap((j) => by.get(j.id) ?? []);
	};
	const whole = await play(jobs, join(dir, 'whole'));
	const cold = await play(jobs, join(dir, 'cold'), { plain: true });
	const back = await play([...jobs].reverse(), join(dir, 'reversed'), { workers: 2 });
	const stop = new AbortController();
	const cut = play(jobs, join(dir, 'cut'), { signal: stop.signal });
	const results = join(dir, 'cut', 'results');
	const watch = setInterval(() => {
		if (existsSync(results) && readdirSync(results).length >= jobs.length / 3) stop.abort();
	}, 200);
	const half = await cut.finally(() => clearInterval(watch));
	if (!half.missing.length) throw new Error('It was over before it was cut off');
	const on = await play(jobs, join(dir, 'cut'));
	const ways = { kept: told(whole), fresh: told(cold), reversed: told(back), resumed: told(on) };
	return { ...clockOf(on), ways };
}

async function playStage(name: StageName, dir: string) {
	const own = join(dir, name);
	let clock: Clock;
	if (name === 'restore') clock = await restored(own);
	else {
		const got = await play(STAGES[name](), own);
		if (got.missing.length) throw new Error(`${got.missing.length} not played in time: again`);
		clock = clockOf(got);
	}
	// A sitting that only went on with another says nothing of how long the whole takes.
	const file = join(own, 'clock.json');
	if (clock.runs && (!clock.resumed || name === 'restore')) writeWhole(file, JSON.stringify(clock));
	console.log(
		`${name}: ${clock.runs} runs in ${Math.round(clock.seconds)} s, ${clock.resumed} kept`
	);
}

// ---- The ground kept back ----

/** Every town kept back, laid out and asked whether each script has its place there. No seed is told, and nobody is played. */
function readGround(): GroundRead {
	const all = SHUT.flatMap((split) =>
		[...seedsOf(split, { purpose: 'ground' })].map(([town, seed]) => ({ split, town, seed }))
	);
	const read = all.map(({ split, town, seed }) => {
		const { layout } = printOf(town, seed);
		const faults = eligible(seed, town, split).flatMap((e) =>
			e.faults.length ? [{ site: e.site, why: e.faults.join('; ') }] : []
		);
		console.log(`${town}: ${faults.length ? faults.map((f) => f.why).join('; ') : 'will do'}`);
		return { town, layout, faults };
	});
	return {
		towns: read.map(({ town, layout }) => ({ town, layout })),
		earlier: [
			...[...seedsOf('development', { purpose: 'fit' })].map(([t, s]) => printOf(t, s).layout),
			...v1Manifest.towns.map((t) => t.layout)
		],
		ineligible: read.flatMap((r) => r.faults)
	};
}

// ---- What came of it ----

const json = <T>(file: string): T => {
	if (!existsSync(file)) throw new Error(`${file} is not there: play that stage first`);
	return JSON.parse(readFileSync(file, 'utf8')) as T;
};
/** Everything of `name`, played already, and the code that played it. */
function kept(name: StageName, dir: string) {
	const { begun, results, missing } = keptIn<TrialResult>(join(dir, name), STAGES[name]());
	if (missing) throw new Error(`${name}: ${missing} runs are not there`);
	return { name, begun, results };
}
const rowsBy = (all: readonly TrialResult[]) => {
	const by = new Map<string, Map<string, NonNullable<TrialResult['row']>>>();
	for (const { vector, row } of all) {
		if (!row) continue;
		const own = by.get(vector) ?? new Map<string, NonNullable<TrialResult['row']>>();
		by.set(vector, own.set(row.case, row));
	}
	return by;
};
function staged(cases: readonly Case[]): ReadonlyMap<string, Staging> {
	return new Map(
		cases.flatMap((c) => {
			const { fixture, faults } = stage(c, groundOf(seedFor(c)));
			return fixture && !faults.length ? [[c.id, fixture.staging] as const] : [];
		})
	);
}
const cardsOf = (
	cases: readonly Case[],
	stagings: ReadonlyMap<string, Staging>,
	by: ReadonlyMap<string, Rows>
) =>
	new Map(
		[...by].map(([v, rows]) => [
			v,
			cardFrom(v === 'directed' ? 'directed' : 'candidate', cases, stagings, rows)
		])
	);

/** Made-up colonies that must not win, on the ground and the chances really staged. */
function brokenCards(cases: readonly Case[], stagings: ReadonlyMap<string, Staging>) {
	return Object.fromEntries(
		BROKEN.map((name): [string, Card] => {
			const rows = cases.map((c) => {
				const encounter = madeUp(c, stagings.get(c.id)!, 'candidate', TEMPERS[name], name);
				return [c.id, { encounter }] as const;
			});
			return [name, cardFrom('candidate', cases, stagings, new Map(rows) as unknown as Rows)];
		})
	);
}

/** The kinds with a player in them, in a case's name. */
const PLAYER = new RegExp(`/(${KIND_NAMES.filter((k) => !planOf(k).axis).join('|')})/`);

const shown = (c: Card) => ({
	composite: c.composite === null ? null : round(c.composite),
	...Object.fromEntries(AXES.map((a) => [a, c.axes[a] === undefined ? null : round(c.axes[a]!)]))
});

/** All that was played and read in `dir`, and the gates. */
export function reportOn(dir: string) {
	const stages = (['vectors', 'primary', 'chains', 'generation'] as const).map((n) => kept(n, dir));
	const [{ begun }] = stages as [(typeof stages)[number]];
	const other = stages.find((s) => s.begun.code !== begun.code || s.begun.node !== begun.node);
	if (other) throw new Error(`${other.name} was played by other code than vectors`);
	const [vectors, primary] = stages.slice(0, 2).map((s) => rowsBy(s.results)) as [
		ReturnType<typeof rowsBy>,
		ReturnType<typeof rowsBy>
	];
	const chained = stages[2]!.results;

	const few = fitCases(DEV.slice(0, 2));
	const fewCards = cardsOf(few, staged(few), vectors);
	const reference = { rows: vectors.get('reference')!, card: fewCards.get('reference')! };
	const effects = new Map(
		[...vectors].flatMap(([v, rows]) =>
			v === 'reference'
				? []
				: [
						[
							v,
							effectOf(v, few, rows, reference.rows, {
								own: fewCards.get(v)!,
								reference: reference.card
							})
						] as const
					]
		)
	);

	const all = casesOf('development', DEV.slice(0, TOWNS.played.development));
	const stagings = staged(all);
	const cards = cardsOf(all, stagings, primary);
	const directed = cards.get('directed')!;
	const others = new Map([...cards].filter(([v]) => v !== 'directed'));
	const broken = brokenCards(all, stagings);
	const spread = Object.fromEntries(
		[...others].map(([v, card]) => [v, spreadOf(directed, card)] as const)
	);

	const met = [...primary].flatMap(([v, rows]) =>
		v === 'directed'
			? []
			: [...rows.values()].filter((r) => r.encounter.case.match(PLAYER)).map((r) => r.provenance)
	);
	const withPlayer = { runs: met.length, choices: met.reduce((n, p) => n + p.choices, 0) };

	const clocks = {
		primary: json<Clock>(join(dir, 'primary', 'clock.json')),
		generation: json<Clock>(join(dir, 'generation', 'clock.json')),
		restore: json<Clock>(join(dir, 'restore', 'clock.json'))
	};
	const sizeOf = (id: string) => Number(/\/n(\d+)l/.exec(id)![1]);
	const each = paceOf(
		Object.entries(clocks.primary.jobMs).map(([id, ms]) => ({ total: sizeOf(id), ms }))
	);
	// What the workers' own time does not have in it, start-up and waiting, is in the wall's.
	const busy = Object.values(clocks.primary.jobMs).reduce((a, b) => a + b, 0) / 1000;
	const pace = Object.fromEntries(
		Object.entries(each).map(([n, ms]) => [n, (3.6e6 / ms) * (busy / clocks.primary.seconds)])
	);
	const { runs, seconds } = clocks.generation;
	const capacity = capacityOf({ runs, seconds }, fitCases([DEV[0]!]).length, pace);
	const ground = json<GroundRead>(join(dir, 'ground.json'));

	const room = headroomGate(directed, others, broken);
	const gates: Gate[] = [
		sensitivityGate(effects, Object.keys(EXTREMES), SEARCHED),
		{ name: room.name, ok: room.ok, why: room.why },
		learningGate('reference', others),
		pairsGate({ primary: cards, vectors: fewCards }),
		restoreGate(clocks.restore.ways ?? {}),
		guardGate(spread.reference!, withPlayer.choices),
		capacityGate(capacity),
		groundGate(ground)
	];
	const chains = Object.fromEntries(
		CHAINED.map((v) => [
			v,
			Object.fromEntries(
				[3, 5].map((n) => [
					n,
					chainsOf(
						chained.flatMap((r) =>
							r.vector === v && r.chain && r.id.includes(`/n${n}l`) ? [r.chain] : []
						)
					)
				])
			)
		])
	);
	return {
		go: gates.every((g) => g.ok),
		gates,
		pins: pins(ground, begun),
		figures: {
			cards: Object.fromEntries([...cards].map(([v, c]) => [v, shown(c)])),
			broken: Object.fromEntries(Object.entries(broken).map(([v, c]) => [v, shown(c)])),
			best: room.best,
			tops: { few: topsOf(fewCards), primary: topsOf(others) },
			inert: inertIn(effects),
			flat: flatKinds([...fewCards.values()]),
			effects: [...effects.values()].map((e) => ({
				...e,
				...{ composite: e.composite === null ? null : round(e.composite) },
				axes: Object.fromEntries(Object.entries(e.axes).map(([a, n]) => [a, round(n)]))
			})),
			reference: { composite: round(reference.card.composite ?? 0) },
			spread,
			withPlayer,
			chains,
			capacity: {
				...{ runs, seconds: Math.round(seconds), rssMb: clocks.generation.rssMb },
				runsPerHour: Object.fromEntries(Object.entries(pace).map(([n, r]) => [n, Math.round(r)])),
				generationsPerHour: round(capacity.search.generationsPerHour),
				searchHours: round(capacity.search.hours),
				stageHours: Object.fromEntries(
					Object.entries(capacity.stages).map(([s, h]) => [s, round(h)])
				),
				within: round(capacity.within)
			},
			ground: Object.fromEntries(
				SHUT.map((s) => [
					s,
					{
						drawn: TOWNS.count[s],
						willDo: townNames(s).filter(
							(t) => !ground.ineligible.some((i) => i.site.startsWith(`${t}/`))
						).length,
						wanted: TOWNS.played[s]
					}
				])
			)
		}
	};
}

/** Everything a result rests on, each by a hash of its own, so that whatever is changed says which it was. */
function pins(ground: GroundRead, begun: ReturnType<typeof kept>['begun']) {
	const here = fileURLToPath(new URL('./', import.meta.url));
	const files = readdirSync(here).filter((f) => /^(trial|scorecard)\.[a-z.]*ts$/.test(f));
	const evaluator = files
		.filter((f) => !f.includes('.test.'))
		.sort()
		.map((f) => [f, sha(readFileSync(join(here, f), 'utf8'))]);
	return {
		/** Of the code that played the runs. */
		...{ revision: begun.revision, node: begun.node, code: begun.code },
		protocol: protocolHash(),
		manifest: sha(JSON.stringify(reserved())),
		evaluator: sha(JSON.stringify(evaluator)),
		scripts: sha(JSON.stringify(SHUT.flatMap((s) => KIND_NAMES.map((k) => scriptHash(k, s))))),
		geometry: sha(JSON.stringify([ground.towns, ground.earlier, ground.ineligible])),
		thresholds: sha(JSON.stringify([NUMBERS, BARS])),
		budget: sha(JSON.stringify([SEARCH, BOUNDS])),
		directed: sha(JSON.stringify(REFERENCE)),
		reference: sha(JSON.stringify([HANDSET.table, HANDSET.curious]))
	};
}

type Pins = ReturnType<typeof pins>;
/** The manifest at `locked` (./scorecard.manifest), of ground that was read. `staged` hashes a case as it is staged. */
export function lockOf(
	{ towns, earlier, ineligible }: GroundRead,
	by: Pick<Pins, 'code' | 'evaluator' | 'directed' | 'reference' | 'node'>,
	staged: (c: Case) => string
): Manifest {
	const layouts = new Map(towns.map((t) => [t.town, t.layout]));
	const base = reserved();
	const played = Object.fromEntries(SHUT.map((s) => [s, playedBy(s, ineligible)])) as NonNullable<
		Manifest['played']
	>;
	return {
		...base,
		towns: base.towns.map((t) => ({ ...t, layout: layouts.get(t.town) ?? null })),
		scripts: Object.fromEntries(SHUT.flatMap((s) => KIND_NAMES.map((k) => scriptHash(k, s)))),
		pins: {
			...{ game: by.code, tools: by.evaluator, directed: by.directed },
			...{ reference: by.reference, node: sha(by.node) }
		},
		...{ earlier, ineligible, played },
		stagings: Object.fromEntries(
			SHUT.flatMap((s) => casesOf(s, played[s]).map((c) => [c.id, staged(c)] as const))
		)
	};
}

/** The lock, of what `dir` shows. Throws, naming every gate not passed, before any case of a town kept back is staged. */
export function freeze(dir: string): Manifest {
	const { go, gates, pins: by } = reportOn(dir);
	if (!go)
		throw new Error(
			`Not frozen.\n${gates.flatMap((g) => (g.ok ? [] : [`${g.name}: ${g.why.join('; ')}`])).join('\n')}`
		);
	if (by.code !== codeNow().code) throw new Error('Not frozen: the runs are of other code');
	if (revision().dirty) throw new Error('Not frozen: files are not committed');
	const seeds = new Map(SHUT.map((s) => [s as Split, seedsOf(s, { purpose: 'ground' })]));
	const locked = lockOf(json<GroundRead>(join(dir, 'ground.json')), by, (c) => {
		const { fixture, faults } = stage(c, groundOf(seeds.get(c.split)!.get(c.town)!));
		if (!fixture || faults.length) throw new Error(`${c.id}: ${faults.join('; ')}`);
		return stagingHash(fixture.staging);
	});
	const faults = manifestFaults(locked, 'locked');
	if (faults.length) throw new Error(`Not frozen. ${faults.join('\n')}`);
	return locked;
}

// ---- The command ----

async function main(args: readonly string[]) {
	const after = (word: string) => {
		const next = args.includes(word) ? args[args.indexOf(word) + 1] : undefined;
		return next?.startsWith('--') ? undefined : next;
	};
	const vector = after('--vector');
	if (vector) {
		const w = VECTORS.get(vector);
		if (!w) throw new Error(`${vector} is none of ${[...VECTORS.keys()].join(', ')}`);
		return console.log(JSON.stringify(w, null, '\t'));
	}
	const dir = after('--dir') ?? 'test-results/pilot';
	outsideGit(dir);
	const out = after('--out');
	if (args.includes('--play')) {
		const name = after('--play') ?? '';
		if (!Object.hasOwn(STAGES, name))
			throw new Error(`${name} is none of ${Object.keys(STAGES).join(', ')}`);
		return playStage(name as StageName, dir);
	}
	if (args.includes('--ground'))
		return writeWhole(join(dir, 'ground.json'), `${JSON.stringify(readGround())}\n`);
	if (args.includes('--report')) {
		const report = reportOn(dir);
		for (const g of report.gates)
			console.log(`${g.ok ? 'passed' : 'FAILED'} ${g.name}${g.ok ? '' : `: ${g.why.join('; ')}`}`);
		console.log(report.go ? 'GO' : 'NO GO');
		if (out) writeWhole(out, `${JSON.stringify(report, null, '\t')}\n`);
		return;
	}
	if (args.includes('--freeze')) {
		const locked = freeze(dir);
		if (!out) throw new Error('Say --out');
		writeWhole(out, `${JSON.stringify(locked, null, '\t')}\n`);
		return console.log(`locked, ${lockHash(locked)}`);
	}
	throw new Error('--play, --ground, --report, --freeze or --vector');
}
if (process.argv[1] === FILE) await main(process.argv.slice(2));
