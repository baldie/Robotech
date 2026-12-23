/**
 * Regult Gen 3's rollouts (#2672): paired training data, the closed-loop
 * comparison and the hidden-target audit. See README.md beside it.
 *
 *   npx tsx tools/regult/gen3/harness.ts collect --split train --policy random --memory on --round 0 --out pairs.jsonl
 *   npx tsx tools/regult/gen3/harness.ts eval --split test --policy rules --policy gen1 --policy mem=table.json --out eval.jsonl
 *   npx tsx tools/regult/gen3/harness.ts report --in eval.jsonl
 *   npx tsx tools/regult/gen3/harness.ts cost --policy gen1 --policy mem=table.json
 */
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import gen1 from '../../../src/core/guide/regultPolicy.json';
import gen2 from '../../../src/core/guide/regultGen2.candidate.json';
import type { Gen2Policy } from '../../../src/core/guide/regultGen2';
import {
	constantGen3,
	GEN3,
	gen3Policy,
	gen3Row,
	MOVES,
	validGen3,
	type Engagement,
	type Gen3Obs,
	type Gen3Policy,
	type Move,
	type View
} from '../../../src/core/guide/regultGen3';
import type { Experiment, Policy } from '../../../src/core/guide/regultLab';
import {
	begin,
	encounters,
	flat,
	HORIZON_MS,
	LAYOUTS,
	play,
	rng,
	score,
	SCRIPTS,
	sites,
	type Encounter,
	type Fight,
	type Outcome,
	type Script,
	type Tick
} from './encounters';

const PER_SITE = { edge: 4, open: 1, blocked: 1 } as const;
/** States branched from one fight, and how long a branch is held to its move, ms. */
const STATES = 8;
const COMMIT_MS = 2 * GEN3.everyMs;
/** Share of the behaviour policy's decisions made at random, so every move is tried everywhere. */
const EXPLORE = 0.35;
const WINDOWS = 3;

const lab = (gen3: Gen3Policy | null): Experiment => ({
	policy: gen1 as Policy,
	alarms: () => [],
	...(gen3 ? { gen3 } : {})
});

const shuffled = (r: () => number): Move[] => {
	const m = [...MOVES];
	for (let k = m.length - 1; k > 0; k--) {
		const j = Math.floor(r() * (k + 1));
		[m[k], m[j]] = [m[j]!, m[k]!];
	}
	return m;
};
const randomly = (seed: number, memory: boolean): Gen3Policy => {
	const r = rng(seed);
	return { id: 'random', memory, rank: () => shuffled(r) };
};

/** What the network reads: the observation before it is cut into buckets. The last five are memory. */
export function features(o: Gen3Obs, e: Engagement, v: View, memory: boolean): number[] {
	const near = Math.min(...e.spots.map((s) => flat(s, v.eye)), 1e3);
	return [
		...[0, 1, 2, 3].map((k) => Number(o.contact === k)),
		Math.min(2, flat(v.eye, v.at) / v.standoff),
		Number(v.weak),
		Math.exp(-e.hitMs / GEN3.hitMs),
		Math.min(1, e.coldMs / 5000),
		...(memory
			? [
					Math.min(1, e.failed / 3),
					Math.exp(-e.firedMs / GEN3.firedMs),
					Math.exp(-near / 20),
					Math.min(1, e.stuckMs / 2000),
					v.sees ? Math.min(1, e.lookMs / GEN3.lookMs) : 0
				]
			: [0, 0, 0, 0, 0])
	];
}

export interface PairRow {
	readonly id: string;
	readonly seed: number;
	readonly row: number;
	readonly x: readonly number[];
	/** Each move's score over the horizon from this same state, in MOVES order; null where illegal. */
	readonly r: readonly (number | null)[];
	/** Whether each killed the pod inside the horizon: the trainer prices that itself (#2762). */
	readonly dead: readonly (boolean | null)[];
}

/** Paired rollouts: from one state, each legal move, then the same follow-up policy. */
export function collect(e: Encounter, base: Gen3Policy, round: number, states = STATES): PairRow[] {
	const r = rng(e.salt ^ Math.imul(round + 1, 40503));
	let seen: { o: Gen3Obs; x: number[] } | null = null;
	const explorer: Gen3Policy = {
		id: 'explore',
		memory: base.memory,
		rank(o, g, v) {
			seen = { o, x: features(o, g, v, base.memory) };
			return r() < EXPLORE ? shuffled(r) : base.rank(o, g, v);
		}
	};
	const decisions: { at: Fight; legal: readonly Move[]; o: Gen3Obs; x: number[] }[] = [];
	play(e, begin(e), lab(explorer), WINDOWS * HORIZON_MS, {
		tick({ before, trace }) {
			const made = trace.duel?.decided;
			if (made && seen && made.legal.length > 1)
				decisions.push({ at: before, legal: made.legal, ...seen });
		}
	});
	const rows: PairRow[] = [];
	for (let k = 0; k < states && decisions.length; k++) {
		const [d] = decisions.splice(Math.floor(r() * decisions.length), 1);
		const tried = MOVES.map((move) => {
			if (!d!.legal.includes(move)) return null;
			let now = d!.at.ms;
			const forced: Gen3Policy = {
				id: `forced-${move}`,
				memory: base.memory,
				rank: (o, g, v) => (now < d!.at.ms + COMMIT_MS ? [move, ...MOVES] : base.rank(o, g, v))
			};
			return play(e, d!.at, lab(forced), HORIZON_MS, { tick: (t) => (now = t.after.ms) }).out;
		});
		rows.push({
			id: e.id,
			seed: e.site.seed,
			row: gen3Row(d!.o),
			x: d!.x,
			r: tried.map((o) => o && score(o)),
			dead: tried.map((o) => o && o.dead)
		});
	}
	return rows;
}

export interface EvalRow {
	readonly controller: string;
	/** `scripts` known from training or held out. */
	readonly group: 'known scripts' | 'held-out scripts';
	readonly id: string;
	readonly seed: number;
	readonly kind: string;
	readonly script: Script;
	readonly score: number;
	readonly out: Outcome;
	/** Lost-contact moments replayed with the machine somewhere else, and how many changed the pod. */
	readonly audits: number;
	readonly leaks: number;
	/** ...and how many changed only its prowl back toward the player, once it had no lead left (#691). */
	readonly prowls: number;
}

/** A whole fight, scored window by window; nothing scored once it is down. */
export function evaluate(e: Encounter, l: Experiment | null): { score: number; out: Outcome } {
	let f = begin(e);
	let total = 0;
	let all: Outcome | null = null;
	for (let k = 0; k < WINDOWS; k++) {
		const { fight, out } = play(e, f, l, HORIZON_MS);
		total += score(out);
		if (!all) all = out;
		else {
			const was: Outcome = all;
			const sum = Object.fromEntries(
				Object.entries(out).map(([key, v]) => [
					key,
					typeof v === 'number' ? v + (was[key as keyof Outcome] as number) : v
				])
			) as unknown as Outcome;
			all = {
				...sum,
				firstMs: was.firstMs >= 0 ? was.firstMs : out.firstMs >= 0 ? was.ms + out.firstMs : -1,
				shield: out.shield,
				weak: was.weak
			};
		}
		f = fight;
		if (out.dead) break;
	}
	return { score: total / WINDOWS, out: all! };
}

/**
 * Out of its sight and silent, where the machine really is must change nothing
 * about the pod: its whole record is compared, not only where it walks. One
 * thing may, on purpose: a pod with no lead left prowls back toward the player
 * (#691, kept by #2687). A replay that first parts there is counted apart.
 */
export function audit(
	e: Encounter,
	make: () => Experiment | null
): { audits: number; leaks: number; prowls: number } {
	const quiet = { ...e, loud: false, armed: false };
	const starts: Fight[] = [];
	let blind = 0;
	play(quiet, begin(quiet), make(), WINDOWS * HORIZON_MS, {
		tick({ after, sees }) {
			blind = sees ? 0 : blind + 1;
			if (blind === 6 && starts.length < 4) starts.push(after);
		}
	});
	let leaks = 0;
	let prowls = 0;
	for (const s of starts) {
		const go = (x: number, tick?: (t: Tick) => void) =>
			JSON.stringify(
				play(quiet, s, make(), 4000, { quarryAt: () => ({ x, z: x }), ...(tick ? { tick } : {}) })
					.fight.lead
			);
		if (go(5000) === go(-7000)) continue;
		// Step by step only now: was it prowling, with nothing learned at work, when they parted?
		const steps: string[] = [];
		go(5000, (t) => steps.push(JSON.stringify(t.after.lead)));
		let k = 0;
		let prowling: boolean | null = null;
		go(-7000, ({ after, trace }) => {
			if (prowling === null && JSON.stringify(after.lead) !== steps[k])
				prowling = !after.lead.roam!.alert!.at && trace.action === 'wander' && !trace.duel;
			k++;
		});
		if (prowling) prowls++;
		else leaks++;
	}
	return { audits: starts.length, leaks, prowls };
}

// ---- Policies by name -------------------------------------------------------

interface Controller {
	readonly name: string;
	/** Made afresh for each fight, so a random one starts from the same seed. */
	readonly make: (e: Encounter) => Experiment | null;
}

function controller(word: string, memory: boolean): Controller {
	const [name, path] = word.split('=') as [string, string | undefined];
	if (path) {
		const table: unknown = JSON.parse(readFileSync(path, 'utf8'));
		if (!validGen3(table)) throw new Error(`Malformed Gen 3 table: ${path}`);
		const l = lab(gen3Policy(table));
		return { name, make: () => l };
	}
	if (name === 'rules') return { name, make: () => null };
	if (name === 'gen1') return { name, make: () => lab(null) };
	if (name === 'gen2')
		return { name, make: () => ({ ...lab(null), gen2: gen2 as unknown as Gen2Policy }) };
	if (name === 'random') return { name, make: (e) => lab(randomly(e.salt, memory)) };
	const move = MOVES.find((m) => m === name);
	if (!move) throw new Error(`Unknown policy ${word}`);
	const l = lab(constantGen3(move));
	return { name: `always ${move}`, make: () => l };
}

// ---- Report -------------------------------------------------------------------

const mean = (v: readonly number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0);

/** Mean difference and its 95% interval, resampling whole city layouts. */
export function paired(
	a: readonly EvalRow[],
	b: readonly EvalRow[],
	of: (r: EvalRow) => number = (r) => r.score
): [number, number, number] {
	const other = new Map(b.map((r) => [r.id, of(r)]));
	const bySeed = new Map<number, number[]>();
	for (const r of a) bySeed.set(r.seed, [...(bySeed.get(r.seed) ?? []), of(r) - other.get(r.id)!]);
	const groups = [...bySeed.values()];
	const r = rng(2672);
	const means = Array.from({ length: 2000 }, () =>
		mean(groups.flatMap(() => groups[Math.floor(r() * groups.length)]!))
	).sort((x, y) => x - y);
	return [mean(groups.flat()), means[50]!, means[1949]!];
}

export function report(rows: readonly EvalRow[], against: readonly string[]): string {
	const names = [...new Set(rows.map((r) => r.controller))];
	const lines: string[] = [];
	for (const group of ['known scripts', 'held-out scripts'] as const) {
		const here = rows.filter((r) => r.group === group);
		if (!here.length) continue;
		lines.push(
			`\n**${group}** (${here.filter((r) => r.controller === names[0]).length} fights each)\n`,
			'| Controller | Score | Fired at all | First clear shot (s) | Bursts | Looks | Empty | Repeated empty | New-side bursts | Exposed, no fire (s) | Hits taken | Died | Retreats recovered | Lost it nearby | Stuck (s) | Leaks | Prowls |',
			'|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|'
		);
		for (const name of names) {
			const all = here.filter((r) => r.controller === name);
			const m = (f: (o: Outcome) => number, d = 2) => mean(all.map((r) => f(r.out))).toFixed(d);
			const fired = all.filter((r) => r.out.firstMs >= 0);
			const sum = (f: (r: EvalRow) => number) => all.reduce((n, r) => n + f(r), 0);
			lines.push(
				`| ${[
					name,
					mean(all.map((r) => r.score)).toFixed(3),
					(fired.length / all.length).toFixed(2),
					(mean(fired.map((r) => r.out.firstMs)) / 1000).toFixed(1),
					m((o) => o.bursts, 1),
					m((o) => o.looks),
					m((o) => o.empty),
					m((o) => o.repeats),
					m((o) => o.angles),
					m((o) => o.exposedMs / 1000),
					m((o) => o.damage),
					m((o) => Number(o.dead)),
					`${sum((r) => r.out.recovered)} of ${sum((r) => r.out.retreats)}`,
					m((o) => Number(o.lost)),
					m((o) => o.stuckMs / 1000),
					`${sum((r) => r.leaks)} of ${sum((r) => r.audits)}`,
					sum((r) => r.prowls)
				].join(' | ')} |`
			);
		}
		const pairs = against.flatMap((p) => {
			const [a, b] = p.split(':') as [string, string];
			const [x, y] = [a, b].map((n) => here.filter((r) => r.controller === n));
			if (!x!.length || !y!.length) return [];
			const say = (of: (r: EvalRow) => number) => {
				const [d, lo, hi] = paired(x!, y!, of);
				return `${d.toFixed(3)} (95% ${lo.toFixed(3)} to ${hi.toFixed(3)})`;
			};
			return [
				`- ${a} minus ${b}: score ${say((r) => r.score)}, died ${say((r) => Number(r.out.dead))}`
			];
		});
		if (pairs.length) lines.push('', 'Differences on matched fights, layouts resampled:', ...pairs);
	}
	return lines.join('\n');
}

// ---- CLI ----------------------------------------------------------------------

const args = process.argv.slice(2);
const arg = (name: string) => {
	const i = args.indexOf(`--${name}`);
	return i >= 0 ? args[i + 1] : undefined;
};
const every = (name: string) => args.flatMap((a, i) => (a === `--${name}` ? [args[i + 1]!] : []));

/**
 * The independent pieces of a run, so every core has work: a city and one script
 * to branch, or a city and one policy to play. In a fixed order.
 */
function pieces(mode: string, seeds: readonly number[]): string[] {
	const parts = mode === 'collect' ? SCRIPTS.train : every('policy');
	return seeds.flatMap((s) => parts.map((_, k) => `${s}:${k}`));
}

function work(mode: string, piece: string): object[] {
	const [seed, part] = piece.split(':').map(Number) as [number, number];
	const split = (arg('split') ?? 'train') as keyof typeof LAYOUTS;
	const memory = arg('memory') !== 'off';
	const words = every('policy');
	const all = sites(seed, PER_SITE);
	if (mode === 'collect') {
		const c = controller(words[0]!, memory);
		const mine = encounters(all, SCRIPTS.train).filter((e) => e.script === SCRIPTS.train[part]);
		return mine.flatMap((e) =>
			collect(e, { ...c.make(e)!.gen3!, memory }, Number(arg('round') ?? 0))
		);
	}
	const groups = [
		['known scripts', SCRIPTS.train],
		...(split === 'test' ? [['held-out scripts', SCRIPTS.test]] : [])
	] as [EvalRow['group'], readonly Script[]][];
	const c = controller(words[part]!, memory);
	const draws = Array.from({ length: Number(arg('draws') ?? 1) }, (_, k) => k);
	return groups.flatMap(([group, scripts]) =>
		draws
			.flatMap((draw) => encounters(all, scripts, draw))
			.map((e): EvalRow => {
				const got = evaluate(e, c.make(e));
				const seen =
					split === 'test' || args.includes('--audit')
						? audit(e, () => c.make(e))
						: { audits: 0, leaks: 0, prowls: 0 };
				return {
					controller: c.name,
					group,
					id: e.id,
					seed,
					kind: e.site.kind,
					script: e.script,
					...got,
					...seen
				};
			})
	);
}

async function fanOut(jobs: readonly string[]): Promise<string> {
	const self = fileURLToPath(import.meta.url);
	const width = Math.max(1, Math.min(jobs.length, cpus().length - 8, 20));
	const parts: string[] = new Array(jobs.length).fill('');
	let next = 0;
	const run = async () => {
		while (next < jobs.length) {
			const k = next++;
			parts[k] = await new Promise<string>((done, fail) => {
				const child = spawn(
					process.execPath,
					[...process.execArgv, self, ...args, '--worker', jobs[k]!],
					{ stdio: ['ignore', 'pipe', 'inherit'] }
				);
				let text = '';
				child.stdout.on('data', (d) => (text += d));
				child.on('exit', (code) =>
					code === 0 ? done(text) : fail(new Error(`${jobs[k]}: exit ${code}`))
				);
			});
		}
	};
	await Promise.all(Array.from({ length: width }, run));
	return parts.join('');
}

async function main() {
	const mode = args[0];
	if (mode === 'report') {
		const rows = readFileSync(arg('in')!, 'utf8').split('\n').filter(Boolean);
		console.log(
			report(
				rows.map((r) => JSON.parse(r) as EvalRow),
				every('against')
			)
		);
		return;
	}
	if (mode === 'cost') {
		// One process, one fight after another: a mean step, whole pod included.
		const all = encounters(sites(1, PER_SITE), SCRIPTS.train);
		for (const c of every('policy').map((w) => controller(w, true)))
			for (const pass of ['warm-up', 'timed']) {
				let steps = 0;
				const start = performance.now();
				for (const e of all) steps += evaluate(e, c.make(e)).out.ms / (1000 / 60);
				if (pass === 'timed')
					console.log(
						`${c.name}: ${(((performance.now() - start) * 1000) / steps).toFixed(1)} µs a step`
					);
			}
		return;
	}
	if (mode !== 'collect' && mode !== 'eval')
		throw new Error('usage: harness.ts collect|eval|report|cost …');
	if (arg('worker')) {
		const rows = work(mode, arg('worker')!);
		process.stdout.write(rows.map((r) => JSON.stringify(r) + '\n').join(''));
		return;
	}
	const [a, b] = LAYOUTS[(arg('split') ?? 'train') as keyof typeof LAYOUTS];
	const start = performance.now();
	const seeds = Array.from({ length: b - a + 1 }, (_, k) => a + k);
	const text = await fanOut(pieces(mode, seeds));
	writeFileSync(arg('out')!, text);
	console.error(
		`${text.split('\n').length - 1} rows in ${((performance.now() - start) / 1000).toFixed(1)} s`
	);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main();
