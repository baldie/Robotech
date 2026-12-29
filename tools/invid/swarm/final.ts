/**
 * The one final run (#3513): the frozen table (./frozen) on the final towns, against what
 * ships, in the protocol's arms and beside their controls. The rules it goes by were
 * written down before a final town was opened: ./final.md.
 *
 *   npx tsx tools/invid/swarm/final.ts rehearse --dir test-results/swarm/dry     # all of it, small, on development towns
 *   npx tsx tools/invid/swarm/final.ts run --dir test-results/swarm/final --rehearsed test-results/swarm/dry
 *   npx tsx tools/invid/swarm/final.ts report --dir test-results/swarm/final     # count it up again
 *   npx tsx tools/invid/swarm/final.ts replay --case final-01/pursuit-weave/n5l0 --arm B
 *
 * What was played is a file a unit, and is never played again: a run cut off goes on
 * from the first unit that has no file, whatever came of the others.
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
import { createSwarmProfile, type Asked } from '../../../src/core/earth/swarm';
import type { ScheduledKill } from './cases';
import { stands, type How } from './earth';
import { frozen } from './frozen';
import { codeNow, outsideGit, sha, writeWhole } from './optimize.checkpoint';
import {
	BUDGET,
	casesOf,
	CONTRASTS,
	KINDS,
	protocolHash,
	seedsOf,
	SPLITS,
	townNames,
	type Arm,
	type Case
} from './protocol';
import { reduce, type Encounter } from './protocol.reduce';
import { groundOf, nameOf, play, siteFor, type Ground, type Row, type Side } from './scenarios';
import type { Site } from './scenarios.sites';

// ---- The plan: ./final.md has the reasons ----

export const PLAN = {
	/** Whole towns, from the first: at every size that is judged, and the first of them past the live cap too. */
	towns: 9,
	stress: 3,
	/** Every run of the first town is played: nothing in it is taken as proved. */
	audited: 1,
	/** The Soldier is taken out on this tick, for the control with a leader lost: 3.5 s in, its first orders given. */
	lossTick: 210,
	/** No unit is begun after this (ms). What is not whole by then is counted and not judged. */
	wallMs: 4 * 3_600_000,
	workers: 4
} as const;

export const SETS = ['judged', 'stress', 'twin', 'loss', 'parity'] as const;
export type Set_ = (typeof SETS)[number];
/** One run asked for. */
export interface Ask {
	readonly c: Case;
	readonly side: Side;
	readonly arm: Arm;
	readonly kills?: readonly ScheduledKill[];
}
/** One kind in one town, by every arm at once: a pair is never half played. */
export interface Unit {
	readonly name: string;
	readonly set: Set_;
	readonly town: string;
	readonly kind: string;
	readonly asks: readonly Ask[];
}

const JUDGED = { 0: CONTRASTS.overall.totals, 1: CONTRASTS.orders.totals } as const;
const STRESS = CONTRASTS.overall.stress;
/** B comes first: a run of A may be proved by it (./earth). */
const ARMS_OF = { 0: ['B', 'A', 'shipped'], 1: ['B', 'C', 'shipped'] } as const;

export interface Size {
	readonly towns: number;
	readonly stress: number;
	/** Only these sizes: a rehearsal's. */
	readonly only?: readonly number[];
}
/** In the order they are played: town by town, each at every size it is to have before the next. */
export function queue({ towns, stress, only }: Size = PLAN): readonly Unit[] {
	const sized = (list: readonly number[]) => list.filter((n) => !only || only.includes(n));
	return townNames('final')
		.slice(0, towns)
		.flatMap((town, t) => {
			const unit = (
				set: Set_,
				totals: readonly number[],
				leaders: 0 | 1,
				ask: (c: Case) => readonly Ask[],
				kinds: readonly string[] = Object.keys(KINDS)
			) =>
				kinds.map((kind): Unit => ({
					...{ name: `${town}-${kind}-${set}-l${leaders}`, set, town, kind },
					asks: casesOf(
						'final',
						[town],
						sized(totals).map((total) => ({ total, leaders }))
					)
						.filter((c) => c.kind === kind)
						.flatMap(ask)
				}));
			const arms =
				(side: Side = 'main') =>
				(c: Case) =>
					ARMS_OF[c.leaders].map((arm): Ask => ({ c, side, arm }));
			const scored = Object.keys(KINDS).filter((k) =>
				['contact', 'escape', 'decoy'].includes(KINDS[k]!.role)
			);
			return [
				...unit('judged', JUDGED[0], 0, arms()),
				...unit('judged', JUDGED[1], 1, arms()),
				...(t < stress
					? [...unit('stress', STRESS, 0, arms()), ...unit('stress', STRESS, 1, arms())]
					: []),
				...unit('twin', JUDGED[0], 0, arms('twin'), ['decoy', 'cascade']),
				...unit(
					'loss',
					JUDGED[1],
					1,
					(c) => [{ c, side: 'main', arm: 'C', kills: [{ id: c.total, tick: PLAN.lossTick }] }],
					scored
				),
				// With no Soldier there are no orders: C has to be B.
				...(t ? [] : unit('parity', [3, 16], 0, (c) => [{ c, side: 'main', arm: 'C' }]))
			].filter((u) => u.asks.length);
		});
}
export const encountersIn = (units: readonly Unit[]) =>
	units.reduce((n, u) => n + u.asks.length, 0);

// ---- One unit ----

export interface Filed {
	readonly site: Site | null;
	readonly tried: readonly [number, number];
	readonly runs: readonly Played[];
	readonly ms: number;
}
export interface Played {
	readonly case: string;
	readonly side: Side;
	readonly arm: Arm;
	readonly how: How;
	/** `failed`: it was not staged as laid, or it threw. `room`: past the live cap, and the site has not so many places. Neither has a result. */
	readonly outcome: 'played' | 'failed' | 'room';
	readonly why: readonly string[];
	/** What the scorecard gives, and what it does not ask for. */
	readonly row: Pick<Row, 'measures' | 'truth' | 'agents' | 'spread' | 'digest' | 'faults'> | null;
	readonly asked: number;
	readonly encounter: Encounter | null;
}

export const fileOf = (dir: string, u: Pick<Unit, 'name'>) =>
	join(dir, 'units', `${u.name}.json.gz`);
export const readUnit = (dir: string, u: Pick<Unit, 'name'>): Filed | null =>
	existsSync(fileOf(dir, u))
		? JSON.parse(gunzipSync(readFileSync(fileOf(dir, u))).toString('utf8'))
		: null;

const TABLE = frozen();
/** `ask`, played. */
export function playAsk({ c, side, arm, kills }: Ask, g: Ground, site: Site | null) {
	const asked: Asked[] = [];
	const profile = { ...createSwarmProfile(), asked };
	const { row, encounter } = play(c, side, g, arm, site, TABLE.table, profile, kills);
	return { row, encounter, asked };
}

export function playUnit(u: Unit, g: Ground, prove: boolean): Filed {
	const from = performance.now();
	const [first] = u.asks as [Ask];
	const { site, tried, places } = siteFor(first.c, first.side, g);
	const runs: Played[] = [];
	const kept = new Map<string, { run: Played; asked: readonly Asked[] }[]>();
	for (const ask of site ? u.asks : []) {
		const { c, side, arm } = ask;
		const base = { case: c.id, side, arm } as const;
		const own = kept.get(c.id) ?? [];
		kept.set(c.id, own);
		const had =
			prove &&
			own.find(
				({ run, asked }) =>
					run.encounter &&
					stands({ arm: run.arm, encounter: run.encounter, asked, told: null }, arm, TABLE.table)
			);
		if (had) {
			const encounter = { ...had.run.encounter!, arm };
			runs.push({ ...had.run, ...base, how: 'proved', encounter });
			continue;
		}
		try {
			const { row, encounter, asked } = playAsk(ask, g, site);
			const { measures, truth, agents, spread, digest, faults } = row;
			// What the scorecard finds in what they did is its own to judge; the rest is how it was staged.
			const as = { ...c, id: nameOf(c, side) };
			const found = new Set(encounter ? reduce(as, encounter).faults : []);
			const staged = faults.filter((f) => !found.has(f));
			const room = !encounter && staged.some((f) => f.includes('room for'));
			const outcome = room ? 'room' : !encounter || staged.length ? 'failed' : 'played';
			const run: Played = {
				...{ ...base, how: 'played', outcome, why: faults, asked: asked.length },
				row: encounter ? { measures, truth, agents, spread, digest, faults } : null,
				// One that was not staged as laid is no result: the scorecard has it as missing.
				encounter: outcome === 'played' ? encounter : null
			};
			runs.push(run);
			own.push({ run, asked });
		} catch (e) {
			const why = [String(e).slice(0, 400)];
			runs.push({
				...base,
				how: 'played',
				outcome: 'failed',
				why,
				row: null,
				asked: 0,
				encounter: null
			});
		}
	}
	return { site, tried: [tried, places], runs, ms: performance.now() - from };
}

// ---- The run ----

export interface Begun {
	readonly at: number;
	readonly revision: string;
	readonly code: string;
	readonly node: string;
	readonly protocol: string;
	readonly artifact: string;
	readonly learned: boolean;
	/** Development towns in the final ones' place. */
	readonly rehearse: Size | null;
	readonly checks: readonly string[];
	/** The queue's names, hashed: a plan is not changed half way. */
	readonly plan: string;
}
export const begunIn = (dir: string): Begun =>
	JSON.parse(readFileSync(join(dir, 'begun.json'), 'utf8'));
const planHash = (units: readonly Unit[]) =>
	sha(
		JSON.stringify(units.map((u) => [u.name, u.asks.map((a) => [a.c.id, a.side, a.arm, a.kills])]))
	);

/** The seed of each final town. In a rehearsal, of the development town of its number, from the end. */
export function seedsFor(rehearse: boolean): ReadonlyMap<string, number> {
	if (!rehearse) return seedsOf('final', { purpose: 'final', artifact: TABLE.artifact });
	const dev = [...seedsOf('development', { purpose: 'course' }).values()].reverse();
	return new Map(townNames('final').map((t, k) => [t, dev[k]!]));
}

/** All that has to hold before a final town is opened, each told in a line. Throws on the first that does not. */
export function checks(rehearsed: string | undefined, code: string): string[] {
	const out: string[] = [];
	const hold = (ok: boolean, what: string) => {
		if (!ok) throw new Error(`Not opened: ${what}: does not hold`);
		out.push(what);
	};
	hold(protocolHash() === '28bbea3a0c10b9bd', 'the protocol is the one frozen in #3499');
	hold(
		TABLE.artifact === '29544dc3600b117efd4bebc361352d4f07d9e9eeb1a94bf6587f402606dcac50',
		'the table is the one frozen in #3512, by its SHA-256'
	);
	const names = SPLITS.flatMap((s) => [...townNames(s)]);
	hold(new Set(names).size === 84, 'no town is in two splits');
	const families = Object.values(KINDS).flatMap((k) => SPLITS.map((s) => k.families[s][0]));
	hold(new Set(families).size === families.length, 'no script is in two splits');
	const n = encountersIn(queue());
	hold(n <= BUDGET.encounters, `${n} encounters are planned, of ${BUDGET.encounters} at most`);
	if (!rehearsed) throw new Error('Not opened: say which rehearsal, with --rehearsed');
	const dry = begunIn(rehearsed);
	hold(!!dry.rehearse && dry.code === code, 'a rehearsal was played by this very code');
	const units = queue(dry.rehearse!);
	const filed = units.map((u) => readUnit(rehearsed, u));
	hold(!filed.includes(null), `the rehearsal is whole: ${units.length} units`);
	const runs = filed.flatMap((f) => f!.runs);
	const asked = units.reduce((s, u, k) => s + (filed[k]!.site ? u.asks.length : 0), 0);
	hold(runs.length === asked, `every encounter asked for is there: ${asked}`);
	hold(
		runs.every((r) => r.outcome !== 'failed' && !r.row?.faults.length),
		'none failed, leaked, did what a body cannot, or went another way when played again'
	);
	return out;
}

const HERE = fileURLToPath(import.meta.url);
function start(dir: string, name: string, args: readonly string[], heap: number) {
	const out = openSync(join(dir, 'logs', `${name}.log`), 'a');
	const child = spawn(
		process.execPath,
		[`--max-old-space-size=${heap}`, '--import', 'tsx', HERE, ...args],
		{ stdio: ['ignore', out, out] }
	);
	return new Promise<number>((go) => child.on('exit', (code) => go(code ?? 1)));
}

async function run(dir: string, rehearse: Size | null, rehearsed: string | undefined) {
	outsideGit(dir);
	const now = codeNow();
	const units = queue(rehearse ?? PLAN);
	const file = join(dir, 'begun.json');
	if (!existsSync(file)) {
		const passed = rehearse ? [] : checks(rehearsed, now.code);
		const begun: Begun = {
			...{ at: Date.now(), ...now, node: process.version, protocol: protocolHash() },
			...{ artifact: TABLE.artifact, learned: TABLE.learned, rehearse, checks: passed },
			plan: planHash(units)
		};
		writeWhole(file, `${JSON.stringify(begun, null, '\t')}\n`);
	}
	const begun = begunIn(dir);
	if (begun.code !== now.code) throw new Error(`Begun with other code (${begun.revision})`);
	if (begun.plan !== planHash(units)) throw new Error('Begun with another plan');
	for (const d of ['logs', 'units']) mkdirSync(join(dir, d), { recursive: true });
	rmSync(join(dir, 'locks'), { recursive: true, force: true });
	mkdirSync(join(dir, 'locks'));
	const workers = Array.from({ length: PLAN.workers }, (_, k) =>
		start(dir, `worker-${k + 1}`, ['work', '--dir', dir], 3000)
	);
	const codes = await Promise.all(workers);
	const done = units.filter((u) => existsSync(fileOf(dir, u))).length;
	console.log(
		`${done} of ${units.length} units, ${((Date.now() - begun.at) / 60_000).toFixed(1)} min`
	);
	if (codes.some(Boolean))
		throw new Error(`A worker stopped (${codes.join()}): run it again to go on`);
	if (await start(dir, 'report', ['report', '--dir', dir], 11_000))
		throw new Error('It could not be counted up: see logs/report.log');
}

/** Plays what is next and nobody else is at, until there is none or the time is up. */
function work(dir: string) {
	const begun = begunIn(dir);
	const seeds = seedsFor(!!begun.rehearse);
	const audited = new Set(townNames('final').slice(0, PLAN.audited));
	for (const u of queue(begun.rehearse ?? PLAN)) {
		if (Date.now() > begun.at + PLAN.wallMs) break;
		if (existsSync(fileOf(dir, u))) continue;
		try {
			mkdirSync(join(dir, 'locks', u.name));
		} catch {
			continue;
		}
		if (existsSync(fileOf(dir, u))) continue;
		const filed = playUnit(u, groundOf(seeds.get(u.town)!), !audited.has(u.town));
		const part = `${fileOf(dir, u)}.${process.pid}`;
		writeFileSync(part, gzipSync(JSON.stringify(filed), { level: 1 }));
		renameSync(part, fileOf(dir, u));
		console.log(
			`${u.name}: ${filed.site ? filed.runs.length : 'no ground'}, ${(filed.ms / 1000).toFixed(0)} s`
		);
	}
}

/** One run of the final towns again, and nothing but it: its row, with the replay's digest. */
function replay(args: ReadonlyMap<string, string>) {
	const m = /^(final-\d\d)\/([\w-]+)\/n(\d+)l([01])$/.exec(args.get('--case') ?? '');
	if (!m) throw new Error('Say --case final-01/pursuit-weave/n5l0');
	const [, town, family, total, leaders] = m as unknown as [string, string, string, string, string];
	const size = { total: Number(total), leaders: Number(leaders) as 0 | 1 };
	const c = casesOf('final', [town], [size]).find((o) => o.family === family);
	const arm = (args.get('--arm') ?? 'B') as Arm;
	if (!c) throw new Error('No such case');
	const g = groundOf(seedsFor(false).get(town)!);
	const side = (args.get('--side') ?? 'main') as Side;
	const kills = args.has('--loss') ? [{ id: c.total, tick: PLAN.lossTick }] : undefined;
	const { row } = playAsk(
		{ c, side, arm, ...(kills ? { kills } : {}) },
		g,
		siteFor(c, side, g).site
	);
	console.log(JSON.stringify({ ...row, by: codeNow() }, null, '\t'));
}

async function main([command, ...rest]: readonly string[]) {
	const args = new Map<string, string>();
	for (let k = 0; k < rest.length; k += 2) args.set(rest[k]!, rest[k + 1] ?? '');
	if (command === 'replay') return replay(args);
	const dir = args.get('--dir');
	if (!dir) throw new Error('Say rehearse, run, report or replay, and --dir');
	if (command === 'rehearse') return run(dir, { towns: 1, stress: 1, only: [1, 3, 20] }, undefined);
	if (command === 'run') return run(dir, null, args.get('--rehearsed'));
	if (command === 'work') return work(dir);
	if (command !== 'report') throw new Error(`What is ${command}?`);
	const { report } = await import('./final.report');
	report(dir, queue(begunIn(dir).rehearse ?? PLAN));
	console.log(readdirSync(dir).join(' '));
}
// Not awaited: ./final.report imports this file, and would wait for it to end.
if (process.argv[1] === HERE) void main(process.argv.slice(2));
