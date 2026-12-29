/**
 * The real game as the search's evaluator (#3512, ./optimize.md "The Earth evaluator"):
 * ./scenarios stages and plays, twice each, and this remembers.
 *
 * A Scout goes by its weights only when it has a choice, and a run is otherwise the
 * same whatever they are. So a run keeps every choice it put to the table (`Asked`).
 * If other weights would take each of those the same way, the first choice they would
 * settle otherwise never comes, and theirs is that very run: it is `proved`, and not
 * played again. Some that are proved are played all the same (`AUDIT`), and one that
 * then goes another way stops everything.
 */
import { choose, type InstinctTable, type Instincts } from '../../../src/core/earth/instincts';
import { NO_NEIGHBORS } from '../../../src/core/earth/neighbors';
import { createSwarmProfile, type Asked } from '../../../src/core/earth/swarm';
import type { Evaluator, Job } from './optimize';
import { keyOf, sha } from './optimize.checkpoint';
import { TERMS } from '../../../src/core/earth/instincts';
import { ARMS, seedsOf, siteOf, type Arm, type Case } from './protocol';
import type { Encounter } from './protocol.reduce';
import { groundOf, play, siteFor, type Ground, type Row } from './scenarios';
import type { Site } from './scenarios.sites';

/** One in this many of the proved runs is played as well. */
export const AUDIT = 16;

/** What a run leaves beside its encounter. */
export type Told = Pick<
	NonNullable<Row['agents']>,
	'goalsAtOnce' | 'mostOnOne' | 'jammedMs' | 'routes' | 'flanking' | 'orders'
>;
export interface Kept {
	readonly arm: Arm;
	readonly encounter: Encounter;
	readonly asked: readonly Asked[];
	readonly told: Told | null;
}
export type How = 'played' | 'proved' | 'audited';

/** How many of `asked` `weights` would settle otherwise: 0, and the run is theirs too. */
export function flips(asked: readonly Asked[], weights: Instincts, neighbors: boolean): number {
	return asked.filter(({ choices, view, took }) => {
		const now = choose(weights, choices, neighbors ? view : NO_NEIGHBORS);
		return now !== (choices[took] ?? null);
	}).length;
}

/** Whether `kept` is what `arm` with `table` would do. What ships asks no table, so it stands for nobody else. */
export function stands(kept: Kept, arm: Arm, table: InstinctTable | null): boolean {
	if (arm === 'shipped' || kept.arm === 'shipped') return arm === kept.arm;
	if (ARMS[kept.arm].orders !== ARMS[arm].orders) return false;
	// One that was told of nobody cannot say what seeing somebody would have done.
	if (ARMS[arm].neighbors && !ARMS[kept.arm].neighbors) return false;
	return flips(kept.asked, table!.weights, ARMS[arm].neighbors) === 0;
}

const vectorKey = (t: InstinctTable | null) => t && keyOf(TERMS.map((k) => t.weights[k]));

/** Runs of cases, played once for all who would play them alike. */
export class Runs {
	readonly count = { played: 0, proved: 0, audited: 0 };
	constructor(readonly kept = new Map<string, Kept[]>()) {}

	/** `c` as `arm`. Throws where the case could not be staged: that is no fault of the weights. */
	get(
		c: Case,
		arm: Arm,
		table: InstinctTable | null,
		g: Ground,
		site: Site | null
	): { readonly run: Kept; readonly encounter: Encounter; readonly how: How } {
		const own = this.kept.get(c.id) ?? [];
		this.kept.set(c.id, own);
		const key = vectorKey(table);
		const as = (run: Kept, how: How) => {
			this.count[how]++;
			return { run, encounter: { ...run.encounter, arm, weights: key }, how };
		};
		const had = own.find((k) => stands(k, arm, table));
		const audit = had && parseInt(sha(`${c.id} ${arm} ${key}`).slice(0, 8), 16) % AUDIT === 0;
		if (had && !audit) return as(had, 'proved');
		const profile = { ...createSwarmProfile(), asked: [] as Asked[] };
		const { row, encounter } = play(c, 'main', g, arm, site, table ?? undefined, profile);
		if (!encounter) throw new Error(`${c.id} as ${arm}: ${row.outcome}, ${row.faults.join('; ')}`);
		if (had) {
			if (had.encounter.digest !== encounter.digest)
				throw new Error(`${c.id} as ${arm} (${key}): proved the same run, and it is not`);
			return as(had, 'audited');
		}
		// A fault in what it did goes with its events, and the scorecard finds it there. This is any other.
		const staged = row.faults.filter((f) => !/^(leak|illegal|not deterministic)/.test(f));
		if (row.outcome === 'invalid' && staged.length)
			throw new Error(`${c.id} as ${arm}: ${staged.join('; ')}`);
		const a = row.agents;
		const told = a && {
			...{ goalsAtOnce: a.goalsAtOnce, mostOnOne: a.mostOnOne, jammedMs: a.jammedMs },
			...{ routes: a.routes, flanking: a.flanking, orders: a.orders }
		};
		const run: Kept = { arm, encounter, asked: profile.asked, told };
		own.push(run);
		return as(run, 'played');
	}
}

const breath = () => new Promise((go) => setImmediate(go));

/** Development towns alone: `seedsOf` opens no others for `fit`. */
export function earth(runs = new Runs()): Evaluator {
	const seeds = seedsOf('development', { purpose: 'fit' });
	const ground = (c: Case) => groundOf(seeds.get(c.town)!);
	const inTime = async (signal: AbortSignal) => {
		// Lets the clock's word in: a run keeps the thread to itself.
		await breath();
		if (signal.aborted) throw new Error('time is up');
	};
	return {
		id: 'earth@1',
		async ineligible(cases, signal) {
			const out = new Set<string>();
			for (const c of cases) {
				await inTime(signal);
				if (!siteFor(c, 'main', ground(c)).site) out.add(siteOf(c));
			}
			return out;
		},
		async play({ arm, table, weights, cases }: Job, signal) {
			const out: Encounter[] = [];
			for (const c of cases) {
				await inTime(signal);
				const g = ground(c);
				const { encounter } = runs.get(c, arm, table, g, siteFor(c, 'main', g).site);
				out.push({ ...encounter, weights });
			}
			return out;
		}
	};
}
