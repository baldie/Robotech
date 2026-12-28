/**
 * What a search over Scout instincts (#3506, ./optimize) keeps on disk: one
 * `checkpoint.json`, replaced whole after every step, and the raw encounters beside
 * it. A search goes on only from a checkpoint that is whole and was made by the
 * same code, schema, weights and towns; anything else is refused with the reason.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
	closeSync,
	existsSync,
	fsyncSync,
	mkdirSync,
	openSync,
	readFileSync,
	renameSync,
	writeSync
} from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import {
	INSTINCT_SCHEMA,
	INSTINCT_VERSION,
	RANGES,
	readInstincts,
	REFERENCE,
	TERMS,
	type InstinctTable
} from '../../../src/core/earth/instincts';
import { fitCases, protocolHash, type Case } from './protocol';
import type { Fitness } from './protocol.judge';
import manifest from './protocol.manifest.json';
import type { Encounter } from './protocol.reduce';

export const SEARCH_SCHEMA = 'invid-swarm-search';
/** Any change to how vectors are made, scored or kept is a new version. */
export const SEARCH_VERSION = 1;

export const sha = (text: string) => createHash('sha256').update(text).digest('hex');

// ---- Vectors ----

/** One population's weights, in the order of TERMS. */
export type Vector = readonly number[];
export const REFERENCE_VECTOR: Vector = TERMS.map((t) => REFERENCE.weights[t]);
/** What a vector is called everywhere: in lineage, in jobs, and as an encounter's `weights`. */
export const keyOf = (v: Vector) =>
	sha(JSON.stringify([INSTINCT_SCHEMA, INSTINCT_VERSION, v])).slice(0, 16);

/** `v` as the game reads it. Throws where the game would refuse it. */
export function tableOf(v: Vector, id = keyOf(v)): InstinctTable {
	if (v.length !== TERMS.length) throw new Error(`${v.length} weights, not ${TERMS.length}`);
	const weights = Object.fromEntries(TERMS.map((t, k) => [t, v[k]]));
	const read = readInstincts({ schema: INSTINCT_SCHEMA, version: INSTINCT_VERSION, id, weights });
	if (!read.ok) throw new Error(`No such weights: ${read.why}`);
	return read.table;
}

// ---- What a search is ----

export interface Config {
	readonly seed: number;
	/** How many generations, and vectors in each, the reference among them. */
	readonly generations: number;
	readonly vectors: number;
	/** The best kept as they are, and the best that are mutated. */
	readonly elites: number;
	readonly parents: number;
	/** A mutation's widest step, as a share of a weight's range, and what each generation makes of it. */
	readonly step: number;
	readonly cool: number;
	/** Of the generation's development towns, how many are played: all, but in a smoke run. */
	readonly towns: number;
	/** The budget: encounters asked for, what ships included; time; and jobs at once. */
	readonly encounters: number;
	readonly wallMs: number;
	readonly workers: number;
}

export interface Lineage {
	readonly how: 'reference' | 'random' | 'mutation';
	/** The generation it was made in, and the vector it was made from. */
	readonly born: number;
	readonly from: string | null;
}
export interface Candidate {
	readonly key: string;
	readonly vector: Vector;
	readonly lineage: Lineage;
}
export interface Scored extends Candidate {
	readonly fitness: Fitness;
}

/** A generation that is over. No times in it: the same search always leaves the same ones. */
export interface Generation {
	readonly generation: number;
	readonly cases: readonly string[];
	readonly ineligible: readonly string[];
	/** Vectors drawn again because they had been tried before. */
	readonly duplicates: number;
	/** The random stream after its vectors were drawn. */
	readonly rng: number;
	/** The best first. */
	readonly ranked: readonly Scored[];
}

/** One arm in one town: the least that is played, kept or lost. */
export interface Done {
	readonly job: string;
	readonly cases: readonly string[];
	/** SHA-256 of its raw file. */
	readonly raw: string;
}
export interface Current extends Omit<Generation, 'ranked'> {
	readonly population: readonly Candidate[];
	readonly done: readonly Done[];
}

/** What must be the same for a search to go on. */
export interface Identity {
	/** Hash of the sources and lockfile, uncommitted edits included; and the Node version. */
	readonly code: string;
	readonly node: string;
	readonly protocol: string;
	readonly manifest: string;
	/** Hash of the development cases its generations play. */
	readonly split: string;
	readonly scorer: string;
	/** Hash of the hand-made reference and of how far each weight may go. */
	readonly weights: string;
	readonly evaluator: string;
}

/** `generations`, `encounters` and `wall` are the end of it; after the others `resume` goes on. */
export type Why = 'generations' | 'encounters' | 'wall' | 'cancelled' | 'failed';

export interface State {
	readonly schema: typeof SEARCH_SCHEMA;
	readonly version: typeof SEARCH_VERSION;
	/** The commit, to find it again; `identity.code` is what is held to. */
	readonly revision: string;
	readonly identity: Identity;
	readonly config: Config;
	readonly rng: number;
	readonly history: readonly Generation[];
	readonly current: Current | null;
	/** Encounters asked for (whether or not they came back), those that did and their job time, and the time gone. */
	readonly spent: {
		readonly encounters: number;
		readonly played: number;
		readonly playedMs: number;
		readonly longestMs: number;
		readonly ms: number;
	};
	readonly stop: { readonly why: Why; readonly what: string } | null;
}

/** The cases generation `g` plays under `config`. */
export function casesFor(config: Pick<Config, 'towns'>, g: number): readonly Case[] {
	const all = fitCases(g);
	const towns = [...new Set(all.map((c) => c.town))].slice(0, config.towns);
	return all.filter((c) => towns.includes(c.town));
}

export function identityOf(config: Config, evaluator: string, code: string): Identity {
	const plan = Array.from({ length: config.generations }, (_, g) => casesFor(config, g));
	return {
		...{ code, evaluator, node: process.version, protocol: protocolHash() },
		manifest: sha(JSON.stringify(manifest)),
		split: sha(JSON.stringify(plan)),
		scorer: `${INSTINCT_SCHEMA}@${INSTINCT_VERSION}`,
		weights: sha(JSON.stringify([TERMS, RANGES, REFERENCE]))
	};
}

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const git = (...args: string[]) =>
	execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 2 ** 28 });

/** The commit, and a hash of all that a score can depend on, as it is on disk now. */
export function codeNow(): { readonly revision: string; readonly code: string } {
	const paths = ['--', 'src', 'tools/invid', 'package-lock.json'];
	const fresh = git('ls-files', '-o', '-z', '--exclude-standard', ...paths)
		.split('\0')
		.filter(Boolean)
		.map((f) => [f, sha(readFileSync(join(ROOT, f), 'base64'))]);
	const made = [git('ls-tree', '-r', 'HEAD', ...paths), git('diff', 'HEAD', '--binary', ...paths)];
	return { revision: git('rev-parse', 'HEAD').trim(), code: sha(JSON.stringify([made, fresh])) };
}

// ---- Files ----

/** Throws if `dir` is where git would pick its files up. */
export function outsideGit(dir: string): void {
	const inside = relative(ROOT, resolve(dir));
	if (inside.startsWith('..') || resolve(dir) !== join(ROOT, inside)) return;
	try {
		git('check-ignore', '-q', join(inside, 'checkpoint.json'));
	} catch {
		throw new Error(`${dir} is not git-ignored: keep runs under test-results/`);
	}
}

/** `text` in `file`, all of it or none, whenever this is cut off. */
export function writeWhole(file: string, text: string): void {
	mkdirSync(dirname(file), { recursive: true });
	const part = `${file}.${process.pid}.tmp`;
	const out = openSync(part, 'w');
	try {
		for (let rest = Buffer.from(text); rest.length;) rest = rest.subarray(writeSync(out, rest));
		fsyncSync(out);
	} finally {
		closeSync(out);
	}
	renameSync(part, file);
}

const fileIn = (dir: string) => join(dir, 'checkpoint.json');
export const begun = (dir: string) => existsSync(fileIn(dir));

export function save(dir: string, state: State): void {
	const body = JSON.stringify(state);
	writeWhole(fileIn(dir), `{"checksum":"${sha(body)}","state":${body}}\n`);
}

/** The checkpoint in `dir`, if it is whole. Whose code made it is `compatible`'s to say. */
export function load(dir: string): State {
	const no = (why: string) => new Error(`${fileIn(dir)}: ${why}`);
	let raw: { checksum?: unknown; state?: State };
	try {
		raw = JSON.parse(readFileSync(fileIn(dir), 'utf8'));
	} catch (e) {
		throw no(`cannot be read (${(e as Error).message})`);
	}
	const { checksum, state } = raw ?? {};
	if (!state || checksum !== sha(JSON.stringify(state))) throw no('it is damaged or was edited');
	if (state.schema !== SEARCH_SCHEMA || state.version !== SEARCH_VERSION)
		throw no(`it is ${state.schema}@${state.version}, not ${SEARCH_SCHEMA}@${SEARCH_VERSION}`);
	return state;
}

/** Throws unless a search by `now` may go on from `state`, naming all that differs. */
export function compatible(state: State, now: Identity): void {
	const names = Object.keys({ ...now, ...state.identity }) as (keyof Identity)[];
	const other = names.filter((k) => now[k] !== state.identity[k]);
	if (other.length)
		throw new Error(
			`This search was made with another ${other.join(', ')} (commit ${state.revision}): start a new one`
		);
	const vectors = [...state.history.flatMap((g) => g.ranked), ...(state.current?.population ?? [])];
	for (const { key, vector } of vectors) {
		tableOf(vector);
		if (keyOf(vector) !== key) throw new Error(`${key} is not the name of its weights`);
	}
}

const rawIn = (dir: string, generation: number, job: string) =>
	join(dir, 'raw', `g${generation}`, `${job.replace('/', '-')}.json`);

export function saveRaw(dir: string, g: number, job: string, list: readonly Encounter[]): string {
	const text = JSON.stringify(list);
	writeWhole(rawIn(dir, g, job), text);
	return sha(text);
}
export function loadRaw(dir: string, g: number, { job, raw }: Done): readonly Encounter[] {
	const text = readFileSync(rawIn(dir, g, job), 'utf8');
	if (sha(text) !== raw) throw new Error(`${rawIn(dir, g, job)} is not what was played`);
	return JSON.parse(text);
}
