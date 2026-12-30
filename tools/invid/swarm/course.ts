/**
 * The swarm's obstacle course as a gate (#3510): shipped, A and B on the same
 * development towns, and a nonzero exit if any of them breaks. ./course.md says what
 * fails a run and what is only told.
 *
 *   npx tsx tools/invid/swarm/course.ts                      # what CI plays
 *   npx tsx tools/invid/swarm/course.ts --case <id> --arm B  # one of them again
 *
 * It plays nothing itself: ./scenarios stages and plays a case twice, ./jams.run
 * watches it once more. No bar here is about balance or speed.
 */
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { STEP_MS } from '../../../src/core/loop';
import { scoutUp } from '../../../src/core/earth/scout';
import { SIZES, type SwarmCase } from './cases';
import { JAMS, type Cause as Loop } from './jams';
import { watchCase } from './jams.frame';
import { inspect, type Finding } from './jams.run';
import { ARMS, casesOf, seedsOf, townNames, type Case } from './protocol';
import { make, runCase, type Summary, type Tick } from './runner';
import { groundOf, play, siteFor, stage, type Row } from './scenarios';

export const MODES = ['shipped', 'A', 'B', 'C'] as const;
export type Mode = (typeof MODES)[number];

/** What CI plays in each mode: each kind at one size, plus a small directed swarm (#3514). */
export const PLAN = [
	{ kind: 'pursuit', total: 1, leaders: 0 },
	{ kind: 'routes', total: 3, leaders: 0 },
	{ kind: 'lost', total: 3, leaders: 0 },
	{ kind: 'decoy', total: 5, leaders: 0 },
	{ kind: 'choke', total: 16, leaders: 0 },
	{ kind: 'routes', total: 5, leaders: 1 }
] as const;
/** Small directed case whose Soldier is taken out once orders have gone out (#3514). */
export const LOSS = { kind: 'routes', total: 5, leaders: 1, killTick: 210 } as const;
/** Two runs that have to stop before their horizon. */
export const ENDS = ['killed', 'cleared'] as const;
type End = (typeof ENDS)[number];

/** A loop that lasts this long without a break (ms), the same in two plays, fails the run. */
export const SUSTAINED = 20_000;
/**
 * How long after a cell goes quiet Scouts may still crowd round it, ms. One alone is
 * over it for 36.8 s, and so is each of five: a crowd there is the lure at work.
 */
export const LINGER = 40_000;
/** The causes known to be told rightly on the real runner, both ways (./course.md). The rest are advice. */
export const GATED: readonly Loop[] = ['stuck', 'jam'];

export type Cause =
	'leak' | 'illegal' | 'nondeterminism' | 'ending' | 'ids' | 'coverage' | 'invalid' | 'loop';

export interface Failure {
	readonly cause: Cause;
	readonly case: string;
	readonly mode: Mode;
	/** The town's `?cityseed`, and the run's random stream. */
	readonly town: number | null;
	readonly rng: number | null;
	/** Whose doing it is; empty if it is the run's own. */
	readonly ids: readonly number[];
	/** First and last tick, from 1; null if it is of no one time. */
	readonly ticks: readonly [number, number] | null;
	readonly evidence: string;
	readonly replay: string;
}

/** What the course has to have met, in every mode, or it has shown nothing. */
export const NEEDS = [
	...['alone', 'small crowd', 'full wave', 'a way round', 'lost contact', 'decoy'],
	...['crowd at an opening', 'directed', 'commander loss', 'killed', 'cleared']
] as const;
export type Need = (typeof NEEDS)[number];

export interface Result {
	readonly case: string;
	readonly mode: Mode;
	readonly outcome: 'played' | 'ineligible' | 'failed';
	/** Hash of all that was the same for every mode. */
	readonly inputs: string | null;
	readonly digest: string | null;
	readonly met: readonly Need[];
	readonly failures: readonly Failure[];
	/** Seen, and no failure: somebody may want to look. */
	readonly advice: readonly Advice[];
	/** Times the simulation was run. */
	readonly plays: number;
}

export interface Advice extends Finding {
	/** Why it fails nothing. */
	readonly spared: string;
}

const COMMAND = 'npx tsx tools/invid/swarm/course.ts';
export const replayFor = (id: string, mode: Mode) => `${COMMAND} --case ${id} --arm ${mode}`;
const tickAt = (ms: number) => Math.max(1, Math.round(ms / STEP_MS));

// ---- The end of a run ----

/** Follows a run and says what is wrong with its roll and its end: `fault` is told once it is over. */
export function watchEnd() {
	const down = new Set<number>();
	const wrong: Pick<Failure, 'cause' | 'ids' | 'ticks' | 'evidence'>[] = [];
	const once = new Set<string>();
	let over: Summary['end'] | null = null;
	let last = 0;
	const bad = (cause: Cause, tick: number, ids: number[], evidence: string) => {
		if (once.has(evidence)) return;
		once.add(evidence);
		wrong.push({ cause, ids, ticks: [tick, tick], evidence });
	};
	return {
		see({ tick, invid, player }: Pick<Tick, 'tick' | 'player'> & { invid: Tick['invid'] }) {
			if (over) bad('ending', tick, [], `went on after it was over (${over})`);
			if (tick !== last + 1) bad('ending', tick, [], `tick ${tick} came after ${last}`);
			last = tick;
			const ids = invid.map((f) => f.id);
			const twice = [...new Set(ids.filter((id, k) => ids.indexOf(id) !== k))];
			if (twice.length) bad('ids', tick, twice, `two Invid are called ${twice.join()}`);
			for (const { id, up } of invid) {
				if (!up) down.add(id);
				else if (down.has(id)) bad('ending', tick, [id], `${id} got up again`);
			}
			over = player.killed ? 'killed' : invid.some((f) => f.up) ? null : 'cleared';
		},
		faults({ end, ticks }: Pick<Summary, 'end' | 'ticks'>) {
			const is = over ?? 'horizon';
			if (end !== is) bad('ending', last, [], `it says ${end}, and was ${is}`);
			if (ticks !== last) bad('ending', last, [], `it says ${ticks} ticks, and had ${last}`);
			return wrong;
		}
	};
}

// ---- Judging ----

type Cells = NonNullable<Row['truth']>['cells'];

/** How long `f` lasted, less what of it was spent round a cell that drew them, ms. */
function heldMs(f: Finding, endMs: number, cells: Cells): number {
	const [from, to] = [f.fromMs, f.overMs ?? endMs];
	const { x, z, r } = f.region;
	const round = cells.filter((c) => Math.hypot(c.at.x - x, c.at.z - z) <= r + JAMS.pack.near);
	const lured = round.map(
		(c) => Math.min(to, c.crackedMs + c.calledMs + LINGER) - Math.max(from, c.crackedMs)
	);
	return to - from - Math.max(0, ...lured);
}

/** Why `f` is no failure; null if it is one: a cause to be relied on, the same twice, unbroken, and long enough. */
export function sparedBy(f: Finding, endMs: number, cells: Cells = []): string | null {
	if (f.status !== 'repeats') return 'not the same when played again';
	if (!GATED.includes(f.cause)) return `${f.cause} is not relied on yet`;
	if (f.later) return 'it came and went';
	if ((f.overMs ?? endMs) - f.fromMs < SUSTAINED) return 'too short';
	return heldMs(f, endMs, cells) < SUSTAINED ? 'they are round a cell that drew them' : null;
}

type Where = Pick<Failure, 'case' | 'mode' | 'town' | 'rng' | 'replay'>;

/** `findings` as failures and advice. */
export function sorted(
	findings: readonly Finding[],
	endMs: number,
	where: Where,
	cells: Cells = []
): { failures: Failure[]; advice: Advice[] } {
	const failures: Failure[] = [];
	const advice: Advice[] = [];
	for (const f of findings) {
		const spared = sparedBy(f, endMs, cells);
		if (spared !== null) {
			advice.push({ ...f, spared });
			continue;
		}
		const { x, z, r } = f.region;
		const { gained, walked, turns } = f.progress;
		failures.push({
			...where,
			...{ cause: 'loop', ids: f.ids, ticks: [tickAt(f.fromMs), tickAt(f.overMs ?? endMs)] },
			evidence:
				`${f.cause} of a ${f.scope}, ${f.most} at the most, within ${r} m of (${x}, ${z}), ` +
				`going for ${f.goals.join(', ')}: gained ${gained} m, walked ${walked} m, ${turns} turns`
		});
	}
	return { failures, advice };
}

/** What the scorecard's faults and the adapter's events say of `row`, one failure a cause. */
export function faultsIn({ row, encounter }: ReturnType<typeof play>, where: Where): Failure[] {
	const out: Failure[] = [];
	for (const cause of ['leak', 'illegal'] as const) {
		const all = (encounter?.events ?? []).filter((v) => v.type === cause);
		const [first] = all;
		if (!first || first.type !== cause) continue;
		const same = all.filter((v) => v.type === cause && v.what === first.what);
		out.push({
			...{ ...where, cause, ids: [...new Set(same.map((v) => v.id))].sort((a, b) => a - b) },
			ticks: [tickAt(first.t), tickAt(same.at(-1)!.t)],
			evidence: `${first.what} (${same.length} times)`
		});
	}
	if (encounter && encounter.digest !== encounter.again)
		out.push({
			...{ ...where, cause: 'nondeterminism', ids: [], ticks: null },
			evidence: `played again it went another way: ${encounter.digest}, ${encounter.again}`
		});
	// Anything else that voids it: a site gone bad, a script that did not come off, a claw out of reach.
	if (row.outcome === 'invalid' && !out.length)
		out.push({
			...{ ...where, cause: 'invalid', ids: [], ticks: null },
			evidence: row.faults.join('; ')
		});
	return out;
}

/** What `row` did meet, off what happened in it and not off its name. */
export function metIn(row: Row, mode: Mode = row.arm): Need[] {
	const { total, leaders, kind, truth, agents } = row;
	if (row.outcome !== 'played' || !truth || !agents) return [];
	const out: Need[] = [];
	if (total === 1) out.push('alone');
	if (total >= 3 && total <= 5) out.push('small crowd');
	if (total === 16) out.push('full wave');
	if (kind === 'routes') out.push('a way round');
	if (kind === 'lost' && truth.firstHand.length && agents.recentMs) out.push('lost contact');
	if (truth.cells.some((c) => c.calledMs > 0)) out.push('decoy');
	// Up against each other, and still no jam: silence of the observer means something here.
	if (kind === 'choke' && total === 16 && agents.jammedMs) out.push('crowd at an opening');
	if (leaders === 1) {
		const live = ARMS[mode].orders;
		if (live ? agents.orders.received > 0 : agents.orders.received === 0) out.push('directed');
	}
	return out;
}

// ---- Playing ----

/** `c` as `mode` plays it: twice for the scorecard, and once more for the jams and the end. */
export function judge(c: Case, mode: Mode): Result {
	const town = seedsOf('development', { purpose: 'course' }).get(c.town);
	if (town === undefined) throw new Error(`${c.town} is no development town`);
	const where = { case: c.id, mode, town, rng: c.rng, replay: replayFor(c.id, mode) };
	const g = groundOf(town);
	const played = play(c, 'main', g, mode);
	const { row, encounter } = played;
	const base = { case: c.id, mode, inputs: encounter?.inputs ?? null, digest: row.digest };
	const none = { met: [], failures: [], advice: [] };
	if (row.outcome === 'ineligible') return { ...base, ...none, outcome: 'ineligible', plays: 0 };

	const failures = faultsIn(played, where);
	if (!encounter) return { ...base, ...none, failures, outcome: 'failed', plays: 0 };
	const staged = stage(c, 'main', siteFor(c, 'main', g).site!, town, mode);
	const { findings, extra, summary, plays } = watched(staged, where.replay);
	if (summary.digest !== row.digest && !failures.some((f) => f.cause === 'nondeterminism'))
		failures.push({
			...{ ...where, cause: 'nondeterminism', ids: [], ticks: null },
			evidence: `the third play went another way: ${row.digest}, ${summary.digest}`
		});
	// What the observer saw was not there again: the run is not the same one, whatever it was.
	if (findings.some((f) => f.status === 'inspect'))
		failures.push({
			...{ ...where, cause: 'nondeterminism', ids: [], ticks: null },
			evidence: 'played again to confirm a loop, it went another way'
		});
	const loops = sorted(findings, summary.ms, where, row.truth?.cells);
	failures.push(...extra.map((f) => ({ ...where, ...f })), ...loops.failures);
	return {
		...{ ...base, met: metIn(row, mode), failures, advice: loops.advice, plays: plays + 2 },
		outcome: failures.length ? 'failed' : 'played'
	};
}

/** `c` watched for jams, and again if there were any, with its end held to what it was. */
function watched(
	c: SwarmCase,
	replay: string,
	onTick?: (t: Tick, game: Parameters<NonNullable<Parameters<typeof watchCase>[1]>>[1]) => void
) {
	let first: { summary: Summary; extra: ReturnType<ReturnType<typeof watchEnd>['faults']> } | null =
		null;
	let plays = 0;
	const { findings } = inspect(c, replay, (o) => {
		plays++;
		const end = watchEnd();
		const seen = watchCase(o, (t, game) => {
			end.see(t);
			if (plays === 1) onTick?.(t, game);
		});
		first ??= { summary: seen.summary, extra: end.faults(seen.summary) };
		return seen;
	});
	return { findings, plays, ...first! };
}

/** The small commander-loss case: the Soldier is taken out once its first orders have gone out. */
export function lossCase(): Case {
	return casesOf(
		'development',
		['development-01'],
		[{ total: LOSS.total, leaders: LOSS.leaders }]
	).find((o) => o.kind === LOSS.kind)!;
}

export const lossId = () => `loss/${lossCase().id}`;

/** Plays the commander-loss case in `mode`: Soldier falls at `LOSS.killTick`, no stale authority, no loops. */
export function judgeLoss(mode: Mode): Result {
	const c = lossCase();
	const id = `loss/${c.id}`;
	const town = seedsOf('development', { purpose: 'course' }).get(c.town)!;
	const where = { case: id, mode, town, rng: c.rng, replay: replayFor(id, mode) };
	const g = groundOf(town);
	const kills = [{ id: LOSS.total, tick: LOSS.killTick }] as const;
	const played = play(c, 'main', g, mode, undefined, undefined, undefined, kills);
	const { row, encounter } = played;
	const base = { case: id, mode, inputs: encounter?.inputs ?? null, digest: row.digest };
	const none = { met: [], failures: [], advice: [] };
	if (row.outcome === 'ineligible') return { ...base, ...none, outcome: 'ineligible', plays: 0 };

	const failures = faultsIn(played, where);
	if (!encounter) return { ...base, ...none, failures, outcome: 'failed', plays: 0 };
	const staged = stage(c, 'main', siteFor(c, 'main', g).site!, town, mode, undefined, kills);
	let staleTick: number | null = null;
	const { findings, extra, summary, plays } = watched(staged, where.replay, (t, { step }) => {
		if (t.tick <= LOSS.killTick || staleTick !== null) return;
		const stale = step.run.scouts!.some(
			(s) => scoutUp(s) && s.told?.by === LOSS.total && s.told.phase !== 'lost'
		);
		if (stale) staleTick = t.tick;
	});
	if (summary.digest !== row.digest && !failures.some((f) => f.cause === 'nondeterminism'))
		failures.push({
			...{ ...where, cause: 'nondeterminism', ids: [], ticks: null },
			evidence: `the third play went another way: ${row.digest}, ${summary.digest}`
		});
	if (findings.some((f) => f.status === 'inspect'))
		failures.push({
			...{ ...where, cause: 'nondeterminism', ids: [], ticks: null },
			evidence: 'played again to confirm a loop, it went another way'
		});
	if (!summary.down.some((d) => d.id === LOSS.total))
		failures.push({
			...{ ...where, cause: 'ending', ids: [LOSS.total], ticks: [LOSS.killTick, summary.ticks] },
			evidence: 'the Soldier was not taken out'
		});
	if (staleTick !== null)
		failures.push({
			...{ ...where, cause: 'ending', ids: [LOSS.total], ticks: [staleTick, staleTick] },
			evidence: 'stale authority remained after the Soldier fell'
		});
	const received = row.agents?.orders.received ?? 0;
	if (ARMS[mode].orders && received === 0)
		failures.push({
			...{ ...where, cause: 'invalid', ids: [LOSS.total], ticks: null },
			evidence: 'no leader order or cut was delivered'
		});
	if (!ARMS[mode].orders && received > 0)
		failures.push({
			...{ ...where, cause: 'invalid', ids: [LOSS.total], ticks: null },
			evidence: `muted mode delivered ${received} orders`
		});
	const loops = sorted(findings, summary.ms, where, row.truth?.cells);
	failures.push(...extra.map((f) => ({ ...where, ...f })), ...loops.failures);
	return {
		...{ ...base, failures, advice: loops.advice, plays: plays + 2 },
		met: failures.length ? [] : ['commander loss'],
		outcome: failures.length ? 'failed' : 'played'
	};
}

/** The case that has to end by `end`: a claw that kills, or a blaster that does not stop. */
function endingCase(end: End, town: number, mode: Mode): SwarmCase {
	const c = make({
		...{
			scenario: 'stand',
			town,
			rng: 1,
			mind: mode === 'C' ? 'B' : mode,
			death: end === 'killed'
		},
		...(ARMS[mode].orders ? {} : { orders: 'muted' as const }),
		scouts: end === 'killed' ? 5 : 1
	});
	if (end === 'killed') return c;
	const { x, z, yaw } = c.player;
	const [one] = c.invid;
	return {
		...c,
		invid: [{ ...one!, x: x + Math.sin(yaw) * 14, z: z + Math.cos(yaw) * 14, heading: yaw }],
		script: Array.from({ length: 260 }, (_, k) => ({
			...{ from: 1 + k * 20, ticks: 1, press: ['shoot'] as const }
		}))
	};
}

/** One of `ENDS`, played twice. */
export function judgeEnd(end: End, mode: Mode): Result {
	const [town] = seedsOf('development', { purpose: 'course' }).values();
	const id = `ends/${end}`;
	const where = { case: id, mode, town: town!, rng: 1, replay: replayFor(id, mode) };
	const c = endingCase(end, town!, mode);
	const watch = watchEnd();
	const summary = runCase(c, (t) => watch.see(t));
	const again = runCase(c);
	const failures: Failure[] = watch.faults(summary).map((f) => ({ ...where, ...f }));
	if (summary.end !== end)
		failures.push({
			...{ ...where, cause: 'ending', ids: [], ticks: [1, summary.ticks] },
			evidence: `it had to end ${end}, and ended ${summary.end}`
		});
	if (JSON.stringify(again) !== JSON.stringify(summary))
		failures.push({
			...{ ...where, cause: 'nondeterminism', ids: [], ticks: null },
			evidence: `played again it went another way: ${summary.digest}, ${again.digest}`
		});
	return {
		...{ case: id, mode, digest: summary.digest, failures, advice: [], plays: 2 },
		inputs: JSON.stringify([c.player, c.invid]),
		met: failures.length ? [] : [end],
		outcome: failures.length ? 'failed' : 'played'
	};
}

// ---- The whole of it ----

/** `planned` against what came back: each once, alike in every mode, and nothing in `NEEDS` unmet. */
export function gaps(
	planned: readonly string[],
	modes: readonly Mode[],
	results: readonly Result[],
	needs: readonly Need[] = NEEDS
): Failure[] {
	const out: Failure[] = [];
	const gap = (id: string, mode: Mode, evidence: string, cause: Cause = 'coverage') =>
		void out.push({
			...{ cause, case: id, mode, town: null, rng: null, ids: [], ticks: null, evidence },
			replay: id === 'course' ? `${COMMAND} --arm ${mode}` : replayFor(id, mode)
		});
	for (const mode of modes) {
		const own = results.filter((r) => r.mode === mode);
		for (const id of new Set([...planned, ...own.map((r) => r.case)])) {
			const n = own.filter((r) => r.case === id).length;
			if (!planned.includes(id)) gap(id, mode, 'nobody planned it');
			else if (!n) gap(id, mode, 'never played');
			else if (n > 1) gap(id, mode, `counted ${n} times`, 'ids');
		}
		const met = new Set(own.flatMap((r) => r.met));
		const lacks = needs.filter((n) => !met.has(n));
		// What failed is told of already; it may be all that is missing.
		if (lacks.length && !own.some((r) => r.outcome === 'failed'))
			gap('course', mode, `never met: ${lacks.join(', ')}`);
	}
	for (const id of planned) {
		const all = results.filter((r) => r.case === id && r.inputs !== null);
		const odd = all.find((r) => r.inputs !== all[0]!.inputs);
		if (odd) gap(id, odd.mode, `not the case ${all[0]!.mode} played`, 'invalid');
	}
	return out;
}

/** The cases of `PLAN` in the first `towns` development towns, at its own sizes or at `sizes`. */
export function planned(towns = 1, sizes?: readonly number[]): Case[] {
	const names = townNames('development').slice(0, towns);
	const specs = sizes
		? [...new Set(PLAN.map((p) => p.kind))].flatMap((kind) =>
				sizes.map((total) => ({ kind, total, leaders: 0 as const }))
			)
		: PLAN;
	return names.flatMap((town) =>
		specs.flatMap(({ kind, total, leaders }) =>
			casesOf('development', [town], [{ total, leaders }]).filter((c) => c.kind === kind)
		)
	);
}

/** Everything `cases`, `loss` and `ends` come to in `modes`. `told` hears of each as it is done. */
export function runCourse(
	cases: readonly Case[],
	modes: readonly Mode[] = MODES,
	{ ends = ENDS as readonly End[], loss = true, needs = NEEDS as readonly Need[] } = {},
	told: (r: Result) => void = () => {}
) {
	const results: Result[] = [];
	const add = (r: Result) => {
		results.push(r);
		told(r);
	};
	for (const mode of modes) {
		for (const c of cases) add(judge(c, mode));
		if (loss) add(judgeLoss(mode));
		for (const end of ends) add(judgeEnd(end, mode));
	}
	const ids = [
		...cases.map((c) => c.id),
		...(loss ? [lossId()] : []),
		...ends.map((e) => `ends/${e}`)
	];
	const failures = [...results.flatMap((r) => r.failures), ...gaps(ids, modes, results, needs)];
	return { results, failures };
}

/** `f` as somebody reads it in a log. */
export const lineOf = (f: Failure) =>
	[
		`FAILED ${f.cause}: ${f.case}, mode ${f.mode}`,
		...(f.town === null ? [] : [`  seed ${f.town}, stream ${f.rng}`]),
		...(f.ids.length ? [`  Invid ${f.ids.join(', ')}`] : []),
		...(f.ticks ? [`  ticks ${f.ticks[0]} to ${f.ticks[1]}`] : []),
		`  ${f.evidence}`,
		`  ${f.replay}`
	].join('\n');

// ---- The command ----

/** What `args` ask for. */
export function askedOf(args: readonly string[]) {
	const text = { type: 'string' } as const;
	const { values: v } = parseArgs({
		args: [...args],
		options: { arm: text, case: text, towns: text, sizes: text }
	});
	if (v.arm !== undefined && !(MODES as readonly string[]).includes(v.arm))
		throw new Error(`--arm wants one of ${MODES.join()}`);
	const modes = v.arm === undefined ? MODES : [v.arm as Mode];
	if (v.case !== undefined) {
		if (v.towns !== undefined || v.sizes !== undefined)
			throw new Error('--case has its own town and size');
		if (v.case === lossId()) return { modes, cases: [], ends: [], loss: true, needs: [] };
		const end = ENDS.find((e) => v.case === `ends/${e}`);
		if (end) return { modes, cases: [], ends: [end], loss: false, needs: [] };
		const m = /^(development-\d\d)\/[\w-]+\/n(\d+)l([01])$/.exec(v.case);
		const [c] = m
			? casesOf(
					'development',
					[m[1]!],
					[{ total: Number(m[2]), leaders: Number(m[3]) as 0 | 1 }]
				).filter((o) => o.id === v.case)
			: [];
		if (!c) throw new Error(`There is no development case ${v.case}`);
		return { modes, cases: [c], ends: [], loss: false, needs: [] };
	}
	const towns = Number(v.towns ?? 1);
	const most = townNames('development').length;
	if (!(Number.isInteger(towns) && towns > 0 && towns <= most))
		throw new Error(`--towns wants 1 to ${most}`);
	const sizes = v.sizes === undefined ? undefined : [...new Set(v.sizes.split(',').map(Number))];
	if (sizes?.some((n) => !(SIZES as readonly number[]).includes(n)))
		throw new Error(`--sizes wants some of ${SIZES.join()}`);
	// Other sizes are not all the course has to meet.
	const needs = sizes ? [] : NEEDS;
	return { modes, cases: planned(towns, sizes), ends: ENDS, loss: !sizes, needs };
}

function main(args: readonly string[]) {
	const { modes, cases, ends, loss, needs } = askedOf(args);
	const began = performance.now();
	let from = began;
	const { results, failures } = runCourse(cases, modes, { ends, loss, needs }, (r) => {
		const seconds = Math.round((performance.now() - from) / 100) / 10;
		from = performance.now();
		console.log(JSON.stringify({ ...r, inputs: undefined, seconds }));
	});
	for (const { mode, advice } of results)
		for (const f of advice)
			console.error(
				`advice: ${f.case}, mode ${mode}: ${f.cause} of Invid ${f.ids.join(', ')}, ` +
					`seen from tick ${tickAt(f.fromMs)}, no failure: ${f.spared}. ${f.replay}`
			);
	for (const f of failures) console.error(lineOf(f));
	const of = (o: Result['outcome']) => results.filter((r) => r.outcome === o).length;
	console.log(
		JSON.stringify({
			...{ cases: results.length, played: of('played'), ineligible: of('ineligible') },
			...{ failed: of('failed'), failures: failures.length },
			advice: results.reduce((n, r) => n + r.advice.length, 0),
			plays: results.reduce((n, r) => n + r.plays, 0),
			seconds: Math.round((performance.now() - began) / 1000),
			first: failures[0] ?? null
		})
	);
	if (failures.length) process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
