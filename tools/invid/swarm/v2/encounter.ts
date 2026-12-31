/**
 * One encounter for the v2 runner (#4051): plain data in, plain data out, so it can be
 * played in another process and set beside the same one played anywhere else.
 *
 * Every job is stepped, start to end. v1's reuse of one run for other weights that would
 * have chosen alike (../earth `stands`) is not used here, and must not be: a v2 Scout
 * decides at more moments than that ever looked at (../colony-v2.md §9).
 */
import { createHash } from 'node:crypto';
import type { SwarmCase } from '../cases';
import type { Case } from '../protocol';
import type { Event } from '../protocol.reduce';
import { runCase, type Sink, type Summary } from '../runner';
import { watcher } from '../scenarios.events';
import type { Scenes } from './scene';

export interface Job {
	/** Its own among the jobs of a batch. */
	readonly id: string;
	readonly case: SwarmCase;
	/** As `runCase` has them. */
	readonly tells?: boolean;
	readonly orderLog?: boolean;
	/** Hash what every step said and the whole run once a second, to hold two runs side by side. */
	readonly trace?: boolean;
	/** Hand back the scorecard's events (../scenarios.events) of a case with this role and size. */
	readonly watch?: Pick<Case, 'role' | 'total'>;
}

export interface Trace {
	/** Of everything every step said but the run itself, in order. */
	readonly events: string;
	/** Of the whole run after each second, and as it ended: the first that differs says when. */
	readonly states: readonly string[];
}
export interface Outcome {
	readonly summary: Summary;
	readonly trace: Trace | null;
	readonly watched: {
		readonly events: readonly Event[];
		readonly end: string;
		readonly endMs: number;
	} | null;
}

/** `v` as text that also tells apart what JSON does not: maps, sets, and numbers it has no word for. */
export const canonical = (v: unknown): string =>
	JSON.stringify(v, (_, o: unknown) => {
		if (o instanceof Map) return { map: [...(o as Map<unknown, unknown>)] };
		if (o instanceof Set) return { set: [...(o as Set<unknown>)] };
		if (typeof o === 'number' && (!Number.isFinite(o) || Object.is(o, -0)))
			return `number ${Object.is(o, -0) ? '-0' : o}`;
		return o;
	});
export const sha = (text: string) => createHash('sha256').update(text).digest('hex');

const EVERY = 60;
function tracer(): { readonly sink: Sink; readonly done: () => Trace } {
	const events = createHash('sha256');
	const states: string[] = [];
	let last: unknown = null;
	let ticks = 0;
	const mark = () => states.push(sha(canonical(last)).slice(0, 16));
	return {
		sink: ({ tick }, { step }) => {
			const { run, ...said } = step;
			events.update(`${tick}${canonical(said)}\n`);
			last = run;
			ticks = tick;
			if (tick % EVERY === 0) mark();
		},
		done: () => {
			if (ticks % EVERY) mark();
			return { events: events.digest('hex'), states };
		}
	};
}

/** `job`, played: on a town of `scenes`, or with none given on one laid out for it alone, as v1 does. */
export function playJob(job: Job, scenes?: Scenes): Outcome {
	const traced = job.trace ? tracer() : null;
	const watching = job.watch ? watcher(job.watch) : null;
	const sinks = [traced?.sink, watching?.sink].filter((s) => s !== undefined);
	const sink: Sink | undefined = sinks.length
		? (tick, game) => {
				for (const s of sinks) s(tick, game);
			}
		: undefined;
	const { case: c, tells = false, orderLog = false } = job;
	const summary = scenes ? scenes.run(c, sink, tells, orderLog) : runCase(c, sink, tells, orderLog);
	const seen = watching?.done(summary);
	return {
		summary,
		trace: traced?.done() ?? null,
		watched: seen ? { events: seen.events, end: seen.end, endMs: seen.endMs } : null
	};
}

/** Whether `job` is one of the one in `every` that are played twice: by its name, so in any order the same. */
export const audited = (job: Pick<Job, 'id'>, every: number) =>
	every > 0 && parseInt(sha(job.id).slice(0, 8), 16) % every === 0;

export interface Result {
	readonly id: string;
	/** Null if it could not be played, and `failed` says why: a case's own fault, the same every time. */
	readonly outcome: Outcome | null;
	readonly failed: string | null;
	readonly audited: boolean;
}

export function played(job: Job, scenes?: Scenes): Result {
	const { id } = job;
	try {
		return { id, outcome: playJob(job, scenes), failed: null, audited: false };
	} catch (e) {
		return {
			...{ id, outcome: null, audited: false },
			failed: e instanceof Error ? e.message : String(e)
		};
	}
}

/** `job` on a kept town, and if it is `audited` on one of its own as well. Throws if the two part. */
export function checked(job: Job, scenes: Scenes, every: number): Result {
	const got = played(job, scenes);
	if (!audited(job, every)) return got;
	if (JSON.stringify(played(job)) !== JSON.stringify(got))
		throw new Error(`${job.id}: went another way on a town of its own`);
	return { ...got, audited: true };
}
