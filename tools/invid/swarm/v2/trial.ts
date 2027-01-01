/**
 * The colony's cases played in the game (#4063, ./trial.md): development towns alone.
 *
 *   npx tsx tools/invid/swarm/v2/trial.ts --case development-01/relay/linked/n3l0 --arm candidate
 *   npx tsx tools/invid/swarm/v2/trial.ts --arms directed,reference --towns 1 --sizes 5 --workers 4
 *   npx tsx tools/invid/swarm/v2/trial.ts --chains 3 --towns 8
 *   npx tsx tools/invid/swarm/v2/trial.ts --controls all --towns 2
 *   npx tsx tools/invid/swarm/v2/trial.ts --ground final --towns 24
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { readCurious } from '../../../../src/core/earth/colony/curiosity';
import { readInstincts, REFERENCE } from '../../../../src/core/earth/instincts';
import { revision } from '../runner';
import {
	ARMS,
	casesOf,
	KIND_NAMES,
	planOf,
	SPLITS,
	townNames,
	type Arm,
	type Case,
	type KindName,
	type Population,
	type Split
} from './scorecard.plan';
import { reduce } from './scorecard.reduce';
import { causesOf, chainOf, countsOf } from './trial.cause';
import { control, CONTROL_NAMES, type ControlName } from './trial.controls';
import { HANDSET, type Weights } from './trial.play';
import { linesOf, reportOf, rowOf, type Row } from './trial.report';
import { eligible, groundOf, seedFor, stage } from './trial.sites';
import { audit, tell } from './trial.tell';

export const COMMAND = 'npx tsx tools/invid/swarm/v2/trial.ts';
const FILE = fileURLToPath(import.meta.url);
const MOST_WORKERS = 4;
/** One run in so many is made twice (./scorecard.plan `BARS.audited` asks for one in 32). */
const AUDITED = 16;

/** The case called `id`: a development one, at any size the live cap allows. */
export function caseNamed(id: string): Case {
	const [town = '', kind = '', variant = '', size = ''] = id.split('/');
	const [, total, leaders] = /^n(\d+)l([01])$/.exec(size) ?? [];
	if (!townNames('development').includes(town)) throw new Error(`No development town ${town}`);
	if (!(KIND_NAMES as readonly string[]).includes(kind)) throw new Error(`No kind ${kind}`);
	const as = { total: Number(total), leaders: Number(leaders) as 0 | 1 };
	if (!(as.total >= 1 && as.total <= 16)) throw new Error(`No size ${size}`);
	const all = casesOf('development', [town], [as], [kind as KindName]);
	const c = all.find((o) => o.variant === variant);
	if (!c) throw new Error(`No variant ${variant} of ${kind}`);
	return c;
}

/** `c` in `arm`, as a row; null if its town has no ground for it. */
export function rowFor(c: Case, arm: Arm, artifact?: Weights, twice = false): Row | null {
	const seed = seedFor(c);
	const { fixture, faults } = stage(c, groundOf(seed));
	if (!fixture || faults.length) return null;
	const told = (twice ? audit : tell)(c, fixture, seed, {
		...{ arm, ...(artifact ? { artifact } : {}) }
	});
	return rowOf(told, countsOf(causesOf(told)));
}

// ---- The command ----

const WORDS = [
	...['case', 'arm', 'arms', 'towns', 'sizes', 'kinds', 'chains', 'controls', 'ground'],
	...['weights', 'workers', 'shard', 'out', 'from']
];

function said(args: readonly string[]) {
	const all = new Map<string, string>();
	for (let k = 0; k < args.length; k += 2) {
		const name = args[k]!.replace(/^--/, '');
		const value = args[k + 1];
		if (!WORDS.includes(name) || value === undefined)
			throw new Error(`What is ${args[k]}? It takes ${WORDS.map((w) => `--${w}`).join(', ')}`);
		all.set(name, value);
	}
	return all;
}
const picked = <T extends string>(list: string | undefined, all: readonly T[]): readonly T[] =>
	!list || list === 'all'
		? all
		: list.split(',').map((n) => {
				const got = all.find((o) => o === n);
				if (!got) throw new Error(`${n} is none of ${all.join(', ')}`);
				return got;
			});
/** `5`, `5l1`: how many in all, and a Soldier among them. */
const populationOf = (text: string): Population => {
	const [, n, l] = /^(\d+)(?:l([01]))?$/.exec(text) ?? [];
	if (!n || Number(n) < 1 || Number(n) > 16) throw new Error(`No size ${text}`);
	return { total: Number(n), leaders: Number(l ?? 0) as 0 | 1 };
};

/** Two tables in one file: `{ "table": …, "curious": … }`. */
function weightsIn(file: string | undefined): Weights | undefined {
	if (!file) return undefined;
	const raw = JSON.parse(readFileSync(file, 'utf8')) as { table?: unknown; curious?: unknown };
	const table = readInstincts(raw.table ?? REFERENCE);
	const curious = readCurious(raw.curious ?? HANDSET.curious);
	if (!table.ok) throw new Error(table.why);
	if (!curious.ok) throw new Error(curious.why);
	return { table: table.table, curious: curious.table };
}

function planOfArgs(all: ReadonlyMap<string, string>) {
	const names = townNames('development');
	const n = Number(all.get('towns') ?? 1);
	if (!(Number.isInteger(n) && n >= 1 && n <= names.length))
		throw new Error(`--towns wants 1 to ${names.length}`);
	const towns = names.slice(0, n);
	const kinds = picked(all.get('kinds'), KIND_NAMES);
	const sizes = all.get('sizes');
	const wanted = sizes?.split(',').map(populationOf);
	const cases = kinds.flatMap((kind) => {
		if (!wanted) return casesOf('development', towns, 'primary', [kind]);
		// A size by its total alone is the kind's own of that many, its Soldier with it.
		const own = wanted.flatMap((w) => {
			const [as] = planOf(kind).sizes.filter((s) => s.total === w.total);
			return sizes!.includes('l') ? [w] : as ? [as] : [];
		});
		return casesOf('development', towns, own, [kind]);
	});
	return { towns, cases };
}

async function playAll(
	cases: readonly Case[],
	arms: readonly Arm[],
	all: ReadonlyMap<string, string>
): Promise<Row[]> {
	const jobs = cases.flatMap((c) => arms.map((arm) => ({ c, arm })));
	const workers = Math.min(MOST_WORKERS, Number(all.get('workers') ?? 1));
	const shard = all.get('shard');
	if (shard === undefined && workers > 1) {
		const dir = mkdtempSync(join(tmpdir(), 'trial-'));
		try {
			const args = [...all].filter(([k]) => !['workers', 'out'].includes(k));
			const files = await Promise.all(
				Array.from({ length: workers }, (_, k) => {
					const out = join(dir, `${k}.jsonl`);
					const own = [...args, ['shard', `${k}/${workers}`], ['out', out]] as const;
					const words = own.flatMap(([name, value]) => [`--${name}`, value!]);
					return new Promise<string>((done, failed) => {
						const child = spawn(process.execPath, [...process.execArgv, FILE, ...words], {
							stdio: ['ignore', 'ignore', 'inherit']
						});
						child.on('exit', (code) =>
							code ? failed(new Error(`worker ${k} ended with ${code}`)) : done(out)
						);
						child.on('error', failed);
					});
				})
			);
			return files.flatMap(rowsIn);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	}
	const [k, of] = (shard ?? '0/1').split('/').map(Number) as [number, number];
	const artifact = weightsIn(all.get('weights'));
	// A town at a time to a worker: laying one out and finding its sites is not free.
	const towns = [...new Set(cases.map((c) => c.town))];
	const cells = [...new Set(jobs.map(({ c }) => `${c.town}/${c.kind}`))];
	const mine = jobs.filter(({ c }) =>
		towns.length >= of
			? towns.indexOf(c.town) % of === k
			: cells.indexOf(`${c.town}/${c.kind}`) % of === k
	);
	return mine.flatMap(({ c, arm }) => {
		const twice = jobs.findIndex((j) => j.c === c && j.arm === arm) % AUDITED === 0;
		return rowFor(c, arm, artifact, twice) ?? [];
	});
}
const rowsIn = (file: string): Row[] =>
	readFileSync(file, 'utf8')
		.split('\n')
		.filter(Boolean)
		.map((line) => JSON.parse(line) as Row);
function write(file: string, lines: readonly unknown[]) {
	mkdirSync(dirname(file), { recursive: true });
	writeFileSync(file, lines.map((l) => `${JSON.stringify(l)}\n`).join(''));
}

function showCase(id: string, arm: Arm, artifact?: Weights) {
	const c = caseNamed(id);
	const seed = seedFor(c);
	const { fixture, faults } = stage(c, groundOf(seed));
	if (!fixture || faults.length) throw new Error(`${id}: ${faults.join('; ')}`);
	const muted = c.kind === 'relay' && arm !== 'socialMuted' && arm !== 'bothMuted';
	const asked = { arm, ...(artifact ? { artifact } : {}) };
	const told = tell(c, fixture, seed, asked);
	const twin = muted ? tell({ ...c, variant: 'muted' }, fixture, seed, asked) : undefined;
	const got = reduce(c, fixture.staging, told.encounter);
	console.log(
		JSON.stringify(
			{
				...{ id, arm, ...revision(), replay: `${COMMAND} --case ${id} --arm ${arm}` },
				...{ digest: told.encounter.digest, before: told.encounter.before },
				...{
					staging: fixture.staging,
					end: told.encounter.end,
					broken: got.broken,
					hard: got.hard
				},
				...{ episodes: causesOf(told, twin), spells: got.facts?.spells ?? null },
				...{ guard: got.facts?.guard ?? null, provenance: told.provenance, time: told.time },
				suspects: told.jams.suspects
			},
			null,
			'\t'
		)
	);
	if (got.broken.length || got.hard.length) process.exitCode = 1;
}

function showChains(size: number, towns: readonly string[], artifact?: Weights) {
	const tally: Record<string, number> = {};
	let [eligibleLinks, sight, whole, leaked, played] = [0, 0, 0, 0, 0];
	for (const town of towns) {
		const id = (variant: string) => `${town}/relay/${variant}/n${size}l0`;
		const seed = seedFor({ town, split: 'development' });
		const [a, b] = ['linked', 'broken'].map((v) => stage(caseNamed(id(v)), groundOf(seed)));
		if (!a!.fixture || !b!.fixture || a!.faults.length || b!.faults.length) {
			console.log(`${id('linked')}: ${[...a!.faults, ...b!.faults].join('; ')}`);
			continue;
		}
		const { report: r } = chainOf(a!.case, { linked: a!.fixture, cut: b!.fixture }, seed, artifact);
		played++;
		for (const l of r.links) {
			const name = `${l.from} to ${l.to}: ${l.outcome}`;
			tally[name] = (tally[name] ?? 0) + 1;
			if (l.eligible) eligibleLinks++;
			if (l.outcome === 'by sight') sight++;
		}
		if (r.whole) whole++;
		if (r.leaked) leaked++;
		const links = r.links.map(
			(l) =>
				`${l.from} to ${l.to} ${l.outcome}${l.afterMs === null ? '' : ` after ${l.afterMs} ms`}${l.noticed ? ', and noticed' : ''}`
		);
		console.log(`${r.case}: ${links.join('; ')}${r.leaked ? '; the hidden link leaked' : ''}`);
	}
	console.log(
		JSON.stringify({
			...revision(),
			...{ size, played, links: tally, eligible: eligibleLinks, bySight: sight, whole, leaked }
		})
	);
}

async function main(args: readonly string[]) {
	const all = said(args);
	const artifact = weightsIn(all.get('weights'));
	const armNames = Object.keys(ARMS) as Arm[];
	const id = all.get('case');
	if (id) return showCase(id, picked(all.get('arm') ?? 'candidate', armNames)[0]!, artifact);
	const { towns, cases } = planOfArgs(all);
	const ground = all.get('ground');
	if (ground) {
		// Any split's scripts, on development ground: none of the towns they are for is opened.
		for (const split of picked(ground, SPLITS) as readonly Split[])
			for (const town of towns)
				for (const e of eligible(seedFor({ town, split: 'development' }), town, split))
					console.log(
						`${e.faults.length ? 'NO' : 'ok'} ${e.site} ${e.family} ${e.faults.join('; ') || JSON.stringify(e.proof)}`
					);
		return;
	}
	if (all.has('chains')) return showChains(Number(all.get('chains')), towns, artifact);
	if (all.has('controls')) {
		for (const town of towns)
			for (const name of picked(all.get('controls'), CONTROL_NAMES) as readonly ControlName[]) {
				const h = control(name, town, seedFor({ town, split: 'development' }));
				if (h.wrong.length) process.exitCode = 1;
				console.log(
					`${h.wrong.length ? 'WRONG' : 'ok'} ${h.id}: ${h.wrong.join('; ') || JSON.stringify(h.causes)}, ended ${h.end}`
				);
			}
		return;
	}
	const arms = picked(all.get('arms') ?? 'directed,reference', armNames);
	const from = all.get('from');
	const rows = from ? from.split(',').flatMap(rowsIn) : await playAll(cases, arms, all);
	const out = all.get('out');
	if (out) write(out, rows);
	if (all.has('shard')) return;
	const staged = new Map(
		cases.map((c) => {
			const { fixture, faults } = stage(c, groundOf(seedFor(c)));
			return [c.id, { staging: fixture?.staging ?? null, faults }] as const;
		})
	);
	const report = reportOf(cases, staged, rows);
	for (const line of linesOf(report)) console.log(line);
	const { revision: at, dirty, node } = revision();
	console.log(`${at}${dirty ? ' and changes' : ''}, Node ${node}; ${COMMAND} ${args.join(' ')}`);
	if (report.arms.some((a) => a.broken.length || a.hard.length) || report.parity.length)
		process.exitCode = 1;
}

if (process.argv[1] === FILE) await main(process.argv.slice(2));
