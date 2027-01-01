/**
 * The one vector the search put forward, in the validation towns (#4068, ./README.md): three whole
 * arms by the lock's own rule. A town is opened only once the lock holds, one table is picked and
 * the search is over, and each run is made once: nothing here plays them again for another answer.
 *
 *   npx tsx tools/colony-search/validate.ts --dir test-results/colony --lock <scorecard.locked.json> --out test-results/colony/verdict.json
 */
import { fork } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { outsideGit, writeWhole } from '../invid/swarm/optimize.checkpoint';
import { workersFor } from '../invid/swarm/v2/batch';
import { judge, parity, type Verdict } from '../invid/swarm/v2/scorecard.judge';
import {
	lockHash,
	manifestFaults,
	seedsOf,
	type Manifest
} from '../invid/swarm/v2/scorecard.manifest';
import { casesOf, type Arm, type Case } from '../invid/swarm/v2/scorecard.plan';
import type { Encounter } from '../invid/swarm/v2/scorecard.reduce';
import type { Staging } from '../invid/swarm/v2/scorecard.staging';
import { weightsHash, type Weights } from '../invid/swarm/v2/trial.play';
import type { Row } from '../invid/swarm/v2/trial.report';
import { groundOf, stage } from '../invid/swarm/v2/trial.sites';
import { heldLock } from './lock';
import { sha, weightsFor } from './plan';
import { candidateIn, load, Spent } from './run';
import { opportunities } from './score';

/** ../invid/swarm/colony-v2.md section 9: validation's own, all sittings together. */
export const WALL_MS = 2 * 3_600_000;
export const PLAYED = ['directed', 'reference', 'candidate'] as const satisfies readonly Arm[];
/** One run in so many is made twice: the study asks for one in 32 of every arm. */
const AUDITED = 16;

/** What a worker is sent: where the picked manifest and the table are, and the towns that are its own. */
export interface Share {
	readonly dir: string;
	readonly towns: readonly string[];
}
export interface Task {
	readonly case: Case;
	readonly arm: Arm;
	readonly twice: boolean;
}
export const tasksOf = (towns: readonly string[]): Task[] =>
	PLAYED.flatMap((arm) =>
		casesOf('validation', towns).map((c, k) => ({ case: c, arm, twice: k % AUDITED === 0 }))
	);
export const fileOf = (dir: string, { case: c, arm }: Task) =>
	join(dir, 'rows', `${sha(`${arm}/${c.id}`).slice(0, 32)}.json`);
/** What was kept of `task`; null for nothing, or for what is not whole. */
export function readRow(dir: string, task: Task): Row | null {
	const file = fileOf(dir, task);
	if (!existsSync(file)) return null;
	const { checksum, row } = JSON.parse(readFileSync(file, 'utf8')) as {
		checksum: string;
		row: Row;
	};
	return checksum === sha(JSON.stringify(row)) && row.case === task.case.id && row.arm === task.arm
		? row
		: null;
}
export const pickedIn = (dir: string) =>
	JSON.parse(readFileSync(join(dir, 'picked.json'), 'utf8')) as {
		readonly manifest: Manifest;
		readonly weights: Weights;
	};

/** The lock with the search's one table in it. Throws unless there is one and the lock holds. */
export function pickedBy(searched: string, lockFile: string) {
	const lock = heldLock(lockFile);
	const s = load(searched);
	if (!s?.runoff) throw new Error('The validation towns stay shut: no search is over');
	if (s.stop) throw new Error(`The validation towns stay shut: ${s.stop}`);
	if (!s.replay?.same) throw new Error('The validation towns stay shut: nothing was replayed');
	if (s.code !== lock.pins.game) throw new Error('The search was made by other code');
	const { pick } = s.runoff;
	if (!pick) throw new Error('The validation towns stay shut: the runoff put nobody forward');
	const weights = weightsFor(candidateIn(searched, pick).vector);
	const manifest: Manifest = { ...lock, artifact: weightsHash(weights) };
	const faults = manifestFaults(manifest, 'picked');
	if (faults.length || lockHash(manifest) !== lockHash(lock)) throw new Error(faults.join('; '));
	return { manifest, weights, key: pick };
}

async function playAll(dir: string, towns: readonly string[], spent: Spent) {
	const workers = Math.min(towns.length, workersFor(4));
	const file = fileURLToPath(new URL('./validate.worker.ts', import.meta.url));
	const hands = Array.from({ length: workers }, (_, k) => {
		const share: Share = { dir, towns: towns.filter((_, n) => n % workers === k) };
		const child = fork(file, [JSON.stringify(share)], {
			execArgv: ['--max-old-space-size=1400', '--import', 'tsx']
		});
		const over = new Promise<void>((done, fail) => {
			child.on('error', fail);
			child.on('exit', (code, by) =>
				code === 0 ? done() : fail(new Error(`worker ${k}: ${by ?? code}`))
			);
		});
		return { child, over };
	});
	const late = setTimeout(
		() => hands.forEach((h) => h.child.kill()),
		Math.max(0, WALL_MS - spent.ms)
	);
	try {
		await Promise.all(hands.map((h) => h.over));
	} finally {
		clearTimeout(late);
		for (const h of hands) h.child.kill();
	}
}

async function main(args: readonly string[]) {
	const said = (word: string, other: string) =>
		args.includes(word) ? args[args.indexOf(word) + 1]! : other;
	const searched = said('--dir', 'test-results/colony');
	const lock = said('--lock', 'tools/invid/swarm/v2/scorecard.locked.json');
	const dir = join(searched, 'validation');
	outsideGit(dir);
	const { manifest, weights, key } = pickedBy(searched, lock);
	const file = join(dir, 'picked.json');
	const text = JSON.stringify({ manifest, weights });
	if (!existsSync(file)) writeWhole(file, text);
	else if (readFileSync(file, 'utf8') !== text) throw new Error(`${file} has another pick`);
	const towns = manifest.played!.validation;
	const spent = new Spent(join(dir, 'elapsed.json'));
	try {
		await playAll(dir, towns, spent);
	} finally {
		spent.stop();
	}
	// The code the runs were made by, still what the lock pins now that they are over.
	heldLock(lock);
	const seeds = seedsOf('validation', { purpose: 'play', manifest });
	const stagings = new Map<string, Staging>(
		casesOf('validation', towns).map((c) => {
			const { fixture, faults } = stage(c, groundOf(seeds.get(c.town)!));
			if (!fixture || faults.length) throw new Error(`${c.id}: ${faults.join('; ')}`);
			return [c.id, fixture.staging];
		})
	);
	const rows = tasksOf(towns).flatMap((t) => readRow(dir, t) ?? []);
	const encounters: Encounter[] = rows.map((r) => r.encounter);
	const told = { split: 'validation', towns, stagings, encounters, manifest } as const;
	const verdicts: Readonly<Record<'overall' | 'handset' | 'learning', Verdict>> = {
		overall: judge('overall', told),
		handset: judge('handset', told),
		learning: judge('learning', told)
	};
	const better = verdicts.overall.outcome === 'positive';
	const out = {
		...{ key, artifact: manifest.artifact, lock: lockHash(manifest), weights },
		...{ minutes: Math.round(spent.ms / 6000) / 10, runs: rows.length, towns },
		...{ verdicts, better, learned: better && verdicts.learning.outcome === 'positive' },
		parity: parity(casesOf('validation', towns), encounters),
		opportunities: Object.fromEntries(
			PLAYED.map((arm) => [
				arm,
				opportunities(new Map(rows.filter((r) => r.arm === arm).map((r) => [r.case, r])))
			])
		)
	};
	writeWhole(said('--out', join(dir, 'verdict.json')), `${JSON.stringify(out, null, '\t')}\n`);
	for (const [name, v] of Object.entries(verdicts))
		console.log(`${name}: ${v.outcome}${v.why.length ? `, ${v.why.slice(0, 4).join('; ')}` : ''}`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
