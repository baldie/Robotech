/**
 * The swarm's obstacle course (#3504): each case of the frozen protocol
 * (./protocol), staged on its town's own ground (./scenarios.sites), played by
 * ./runner, and handed to the scorecard as events (./scenarios.events).
 * ./scenarios.md says what each scenario is and what it cannot show.
 *
 *   npx tsx tools/invid/swarm/scenarios.ts                    # one town, 1 and 5 Scouts
 *   npx tsx tools/invid/swarm/scenarios.ts --case <id>        # one of them again
 *
 * Every case is played beside another it can be set against: a decoy or a pulse
 * beside its control (`TWINS`), any other beside itself left for right. Only the
 * development towns are ever opened here.
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { REFERENCE, type InstinctTable } from '../../../src/core/earth/instincts';
import type { SwarmProfile } from '../../../src/core/earth/swarm';
import { SCOUT } from '../../../src/core/earth/scout';
import { STEP_MS } from '../../../src/core/loop';
import { BLASTER } from '../../../src/core/onfoot/blaster';
import { SIZES, type ScheduledKill, type SwarmCase } from './cases';
import {
	ARMS,
	casesOf,
	KINDS,
	NUMBERS,
	protocolHash,
	seedsOf,
	townNames,
	TWINS,
	type Arm,
	type Case,
	type Split
} from './protocol';
import { reduce, type Encounter, type Measures } from './protocol.reduce';
import { rulesFor, runCase } from './runner';
import { watcher, type Agents, type Truth, type Watched } from './scenarios.events';
import { apart, gapsOf, townOf, type Town } from './scenarios.ground';
import {
	BLOCKED,
	CHOKE,
	CROWD,
	findSites,
	NEAR_ENOUGH,
	PULSE,
	SEALED,
	THROW,
	BUILDERS,
	type Builder,
	type Found,
	type Hand,
	type Site
} from './scenarios.sites';
import { FINAL } from './scenarios.final';
import { DROPPED, PACE, VALIDATION } from './scenarios.validation';

/** Beside each case: its control, or itself left for right. */
export type Side = 'main' | 'mirror' | 'twin';
export const besideOf = (c: Case): Side => (c.kind in TWINS ? 'twin' : 'mirror');
const HORIZON = Math.round(NUMBERS.horizonMs / STEP_MS);

// ---- Staging ----

/** Who lays out `kind` for `split`. The reserve has none yet. */
function builderOf(kind: string, split: Split): Builder<never> {
	const by = { development: BUILDERS, validation: VALIDATION, final: FINAL, reserve: {} };
	const own = (by[split] as Readonly<Record<string, Builder<never>>>)[kind];
	if (!own) throw new Error(`Nobody has written the ${split} script for ${kind}`);
	return own;
}

/** A town, opened once: its ground, and the sites found in it. */
export interface Ground {
	readonly seed: number;
	readonly town: Town;
	readonly sites: (kind: string, rng: number, split?: Split) => Readonly<Record<Hand, Found>>;
}
const opened = new Map<number, Ground>();
export function groundOf(seed: number): Ground {
	const had = opened.get(seed);
	if (had) return had;
	const rules = rulesFor({ town: seed, words: '', rng: 1, death: false, soldiers: 0 });
	const town = townOf(rules.scouts!.world, rules.drive?.cars);
	const found = new Map<string, Readonly<Record<Hand, Found>>>();
	const sites = (kind: string, rng: number, split: Split = 'development') => {
		const key = `${split} ${kind} ${rng}`;
		const f =
			found.get(key) ??
			findSites(kind, town, rng, (site) => rehearsed(site, seed), builderOf(kind, split));
		found.set(key, f);
		return f;
	};
	const ground = { seed, town, sites };
	opened.set(seed, ground);
	return ground;
}

/** Whether `site`'s script does what it says, played with one Scout, off at the edge of the town. */
function rehearsed({ player, script, ends, lands, paces }: Site, seed: number): boolean {
	const over = Math.max(...script.map((b) => b.from + b.ticks));
	// A cell has to come down as well.
	const horizon = over + (lands ? 240 : 0);
	let went = 0;
	let at = { x: player.x, z: player.z };
	const alone: SwarmCase = {
		...{ id: 'rehearsal', scenario: 'rehearsal', town: seed, words: '', rng: 1, mind: 'shipped' },
		...{ death: false, scouts: 1, soldiers: 0, horizon, player, script },
		invid: [{ role: 'scout', x: 0, z: 560, heading: 0 }]
	};
	let cracked: number | null = null;
	runCase(alone, (t, { step }) => {
		at = t.player;
		went = Math.max(went, apart(at, player));
		const cell = step.run.cells?.thrown?.find((c) => c.crackedAt !== undefined);
		if (cell) cracked ??= apart(cell.at, at);
	});
	if (lands && (cracked === null || cracked < lands.near || cracked > lands.far)) return false;
	if (paces && (went < 0.8 * paces || apart(at, player) > 0.75)) return false;
	return !ends || apart(at, ends) <= NEAR_ENOUGH;
}

const handOf = (c: Case, side: Side): Hand => (c.mirror === (side === 'mirror') ? 1 : -1);
export const siteFor = (c: Case, side: Side, g: Ground): Found =>
	g.sites(c.kind, c.rng, c.split)[handOf(c, side)];

/** `c`'s name, played on `side`. */
export const nameOf = (c: Case, side: Side) => (side === 'main' ? c.id : `${c.id}/${side}`);

/** `site` with as many Invid as `c` has, for ./runner. Throws if it has no room for them. */
export function stage(
	c: Case,
	side: Side,
	site: Site,
	seed: number,
	arm: Arm = 'shipped',
	table?: InstinctTable,
	kills?: readonly ScheduledKill[]
): SwarmCase {
	const id = nameOf(c, side);
	const starts = site.starts.slice(0, c.total);
	if (starts.length < c.total)
		throw new Error(`${id}: ${c.total} Invid, and room for ${starts.length}`);
	const scouts = c.total - c.leaders;
	const cue = side !== 'twin' ? {} : ({ cue: c.kind === 'decoy' ? 'sealed' : 'common' } as const);
	const mind = arm === 'C' ? 'B' : arm;
	return {
		...{ id, scenario: c.family, town: seed, words: '', rng: c.rng, mind },
		...(mind !== 'shipped' && table ? { table } : {}),
		...(ARMS[arm].orders ? {} : { orders: 'muted' as const }),
		...{ death: false, scouts, soldiers: c.leaders, horizon: HORIZON, player: site.player },
		invid: starts.map((p, k) => ({ role: k < scouts ? 'scout' : 'soldier', ...p })),
		script: site.script,
		...(site.shuts ? { shuts: site.shuts } : {}),
		...(kills ? { kills } : {}),
		...cue
	};
}

/**
 * What is wrong with `site` as ground for `kind`, looked at afresh: a fixture that
 * no longer is what it says must fail, not be played as something else.
 */
export function unproven(kind: string, t: Town, site: Site): string[] {
	const out: string[] = [];
	const { player: q, starts } = site;
	if (starts.length < CROWD) out.push(`room for ${starts.length}, not ${CROWD}`);
	const lost = starts.findIndex((o) => !t.stands(o));
	if (lost >= 0) out.push(`nobody can stand at start ${lost + 1}`);
	const none = (what: string, ok: (o: Site['starts'][number], k: number) => boolean) => {
		const k = starts.findIndex((o, i) => !ok(o, i));
		if (k >= 0) out.push(`start ${k + 1}: ${what}`);
	};
	if (kind === 'sealed') {
		const off = apart(t.ground.free(q), q);
		if (off < SEALED.least) out.push(`a Scout can stand ${off.toFixed(2)} m from the quarry`);
		none('cannot see the quarry', (o) => t.spies(o, q));
	} else if (kind === 'blocked') {
		// One that shuts later is looked at shut, from where the quarry ends up.
		const over = site.shuts ? t.plugged(site.shuts.rect) : t.ground;
		const end = site.shuts ? site.ends! : q;
		none('nothing in the way', (o) => !over.straight(o, end));
		none('no way there', (o) => t.way(o, end, over).there);
		none(
			'the way round is too long',
			(o) => t.way(o, end, over).long <= BLOCKED.most * apart(o, end)
		);
		if (site.shuts && !t.ground.straight(q, end)) out.push('it is shut from the start');
	} else if (kind === 'choke') {
		// The opening on the way of the first is what all of them have to have.
		const gap = gapsOf(t, CHOKE.least, CHOKE.most).find((g) => {
			const shut = t.plugged(g.rect);
			return starts.every((o) => {
				const by = t.way(o, q, shut);
				return !by.there || by.long >= CHOKE.round * t.way(o, q).long;
			});
		});
		if (!gap) out.push('no opening they all have to come by');
	} else if (kind === 'cascade') {
		const reach = BLASTER.ping;
		none('sees the quarry', (o) => !t.spies(o, q));
		none('on the wrong side of the end of the pulse', (o, k) =>
			k ? apart(o, q) >= reach + PULSE.clear : apart(o, q) <= PULSE.far
		);
	} else if (kind === 'escape') {
		const { stop = q } = site;
		none('sees where it stops', (o) => !t.spies(o, stop));
	} else if (kind === 'pursuit' || kind === 'tend')
		none('no way to the quarry', (o) => t.way(o, q).there);
	return out;
}

/** What the script was to do and did not, off the run itself: only what no Invid's choices can change. */
export function unstaged(c: Case, side: Side, w: Watched, site: Site): string[] {
	const out: string[] = [];
	const { pulses, cells, engineOffMs, quarryMoved, quarrySoon } = w.truth;
	const shots = pulses.filter((p) => !p.runs);
	if (c.kind === 'cascade') {
		if (shots.length !== 1) out.push(`${shots.length} shots, not one`);
		const all = c.total - c.leaders;
		const felt = shots[0]?.reached ?? [];
		if (side === 'main' && felt.join() !== '1') out.push(`felt by ${felt.join() || 'nobody'}`);
		if (side === 'twin' && felt.length !== all) out.push(`felt by ${felt.length} of ${all}`);
	} else if (shots.length !== Number(c.family === 'tend-shot'))
		out.push(shots.length ? 'a shot nobody asked for' : 'the shot was never fired');
	if (c.kind === 'decoy') {
		const [cell] = cells;
		if (cells.length !== 1 || !cell) out.push(`${cells.length} cells cracked, not one`);
		else {
			const [near, far] = c.family === 'decoy-drop-run' ? [0, DROPPED] : [THROW.near, THROW.far];
			if (cell.off < near || cell.off > far) out.push(`it cracked ${cell.off.toFixed(1)} m off`);
			if (side === 'twin' && cell.calledMs) out.push('the sealed cell called');
			if (side === 'main' && !cell.calledMs) out.push('the cracked cell never called');
		}
	} else if (cells.length) out.push('a cell nobody asked for');
	if (c.kind === 'escape') {
		if (engineOffMs === null) out.push('the engine never ran');
		else if (engineOffMs > 4000) out.push('the engine was never cut');
	} else if (c.family === 'tend-ride-by') {
		if (engineOffMs === null) out.push('the engine never ran');
	} else if (engineOffMs !== null) out.push('an engine nobody asked for');
	// Up against them, a Scout may shove the quarry along; behind a sealed wall nobody can.
	const paces = c.family === 'sealed-walk' ? PACE : site.paces;
	if (paces && w.truth.quarryWent < paces) out.push('the quarry was to walk about, and did not');
	if (paces && quarryMoved > 2 * paces) out.push('the quarry left its place');
	const moved = paces ? 0 : c.kind === 'sealed' ? quarryMoved : site.script.length ? 0 : quarrySoon;
	if (moved > 0.5) out.push(`the quarry was to stand, and moved ${moved.toFixed(1)} m`);
	return out;
}

// ---- Playing ----

/** How far something spread from Scout to Scout, by setting the run beside the same one without the shot. */
export interface Spread {
	/** When the shot was, ms. */
	readonly pulseMs: number;
	/** Each Scout that ever did otherwise than with no shot: how long after, how far from the shot it was, and what it had of its own by then. */
	readonly stirred: readonly {
		readonly id: number;
		readonly afterMs: number;
		readonly off: number;
		readonly by: 'pulse' | 'sight' | 'others';
	}[];
	/** The furthest (m) and the soonest (ms) of those that had only the others to go by; null if there were none. */
	readonly furthest: number | null;
	readonly soonestMs: number | null;
}

/** One case, on one side of its pair. */
export interface Row {
	readonly id: string;
	readonly pair: string;
	readonly side: Side;
	readonly kind: string;
	readonly family: string;
	readonly role: Case['role'];
	readonly town: string;
	readonly total: number;
	readonly leaders: number;
	readonly hand: Hand;
	readonly arm: Arm;
	readonly protocol: string;
	readonly replay: string;
	/** `ineligible`: the town has no such ground, and nothing was played. `invalid`: it counts for nothing, and `faults` says why. */
	readonly outcome: 'played' | 'ineligible' | 'invalid';
	readonly faults: readonly string[];
	/** What the ground promised, in metres unless ./scenarios.sites says otherwise. */
	readonly proof: Site['proof'] | null;
	readonly digest: string | null;
	readonly measures: Measures | null;
	readonly truth: Truth | null;
	readonly agents: Agents | null;
	readonly spread: Spread | null;
}
export interface Played {
	readonly row: Row;
	/** For the scorecard: null when nothing was played. */
	readonly encounter: Encounter | null;
}

/** Where each part of a row comes from: nothing in one group may be read as another. */
export const PROVENANCE: Readonly<
	Record<keyof Row, 'plan' | 'ground' | 'score' | 'truth' | 'agents'>
> = {
	...{ id: 'plan', pair: 'plan', side: 'plan', kind: 'plan', family: 'plan', role: 'plan' },
	...{ town: 'plan', total: 'plan', leaders: 'plan', hand: 'plan', arm: 'plan' },
	...{ protocol: 'plan', replay: 'plan', proof: 'ground', outcome: 'score', faults: 'score' },
	...{ digest: 'truth', measures: 'score', truth: 'truth', spread: 'truth', agents: 'agents' }
};

const COMMAND = 'npx tsx tools/invid/swarm/scenarios.ts';
const sha = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');

/** The first tick, from 0, at which Invid `k` of `n` is anywhere or faces any way but as in `b`; -1 if never. */
function parts(a: Float64Array, b: Float64Array, k: number, n: number): number {
	const long = Math.min(a.length, b.length) / (n * 3);
	for (let t = 0; t < long; t++) {
		const at = (t * n + k) * 3;
		if (a[at] !== b[at] || a[at + 1] !== b[at + 1] || a[at + 2] !== b[at + 2]) return t;
	}
	return -1;
}

/** `w` beside `still`, the same case with no shot fired. */
function spreadOf(w: Watched, still: Watched, scouts: number, n: number): Spread | null {
	const [shot] = w.truth.pulses;
	if (!shot) return null;
	const stirred = Array.from({ length: scouts }, (_, k) => {
		const tick = parts(w.poses, still.poses, k, n);
		if (tick < 0) return [];
		const ms = (tick + 1) * STEP_MS;
		const at = (tick * n + k) * 3;
		const own = w.truth.firstHand.find((f) => f.id === k + 1);
		const by = shot.reached.includes(k + 1)
			? ('pulse' as const)
			: own && own.ms <= ms
				? ('sight' as const)
				: ('others' as const);
		const off = apart({ x: w.poses[at]!, z: w.poses[at + 1]! }, shot.at);
		return [{ id: k + 1, afterMs: ms - shot.ms, off, by }];
	}).flat();
	const told = stirred.filter((s) => s.by === 'others');
	return {
		pulseMs: shot.ms,
		stirred,
		furthest: told.length ? Math.max(...told.map((s) => s.off)) : null,
		soonestMs: told.length ? Math.min(...told.map((s) => s.afterMs)) : null
	};
}

/** `c` on `side` of its pair, as `arm`. `site` stands in for the town's own, for a test of a bad one. */
export function play(
	c: Case,
	side: Side,
	g: Ground,
	arm: Arm = 'shipped',
	site: Site | null = siteFor(c, side, g).site,
	table?: InstinctTable,
	/** Told what the first of its two runs asked of the table (#3512). */
	profile?: SwarmProfile,
	/** Who is taken out, and when: a control the protocol's own arms do not have (#3513). */
	kills?: readonly ScheduledKill[]
): Played {
	const id = nameOf(c, side);
	const own: Case = { ...c, id, mirror: side === 'mirror' ? !c.mirror : c.mirror };
	const base = {
		...{ id, pair: c.id, side, kind: c.kind, family: c.family, role: c.role, town: c.town },
		...{ total: c.total, leaders: c.leaders, hand: handOf(c, side), arm },
		replay: `${COMMAND} --case ${id}${arm === 'shipped' ? '' : ` --arm ${arm}`}`,
		...{ protocol: protocolHash(), proof: site?.proof ?? null }
	};
	const none = { digest: null, measures: null, truth: null, agents: null, spread: null };
	const over = (outcome: Row['outcome'], faults: readonly string[]): Played => ({
		row: { ...base, ...none, outcome, faults },
		encounter: null
	});
	if (!site) return over('ineligible', [KINDS[c.kind]!.needs]);
	const wrong = unproven(c.kind, g.town, site);
	if (wrong.length) return over('invalid', wrong);

	const runs = (played: SwarmCase, probe?: SwarmProfile) => {
		const { sink, done } = watcher(c);
		const summary = runCase(played, sink, false, true, probe);
		return { summary, watched: done(summary) };
	};
	let staged: SwarmCase;
	let first: ReturnType<typeof runs>;
	try {
		staged = stage(c, side, site, g.seed, arm, table, kills);
		first = runs(staged, profile);
	} catch (e) {
		return over('invalid', [e instanceof Error ? e.message : String(e)]);
	}
	const { summary, watched } = first;
	const encounter: Encounter = {
		...{ case: id, arm, protocol: protocolHash(), rng: c.rng },
		weights: arm === 'shipped' ? null : sha(table ?? REFERENCE),
		inputs: sha([
			...[staged.player, staged.invid, staged.script, staged.cue ?? null],
			...(staged.shuts ? [staged.shuts] : []),
			...(kills ? [kills] : [])
		]),
		// What every arm has alike: who tends which plant, and bodies keeping apart.
		shared: sha([SCOUT.apart, SCOUT.tend, SCOUT.stand, staged.words]),
		digest: summary.digest,
		again: runCase(staged).digest,
		...{ end: watched.end, endMs: watched.endMs, events: watched.events },
		roster: staged.invid.map(({ role }, k) => ({
			id: k + 1,
			role: role === 'scout' ? 'scout' : 'soldier'
		}))
	};
	const { faults, measures } = reduce(own, encounter);
	const all = [...unstaged(c, side, watched, site), ...faults];
	const spread =
		c.kind === 'cascade'
			? spreadOf(watched, runs({ ...staged, script: [] }).watched, staged.scouts, c.total)
			: null;
	return {
		row: {
			...base,
			outcome: all.length ? 'invalid' : 'played',
			// The first few say it: a leak every tick is one leak.
			faults: all.slice(0, 8),
			...{ digest: summary.digest, measures: all.length ? null : measures },
			...{ truth: watched.truth, agents: watched.agents, spread }
		},
		encounter
	};
}

/** Both sides of one case. */
export interface Pair {
	readonly pair: string;
	readonly main: Row;
	readonly beside: Row;
}
export function playPair(c: Case, g: Ground, arm: Arm = 'shipped', table?: InstinctTable): Pair {
	const [main, beside] = (['main', besideOf(c)] as const).map(
		(side) => play(c, side, g, arm, undefined, table).row
	);
	return { pair: c.id, main: main!, beside: beside! };
}

// ---- What it came to ----

export interface Tally {
	readonly planned: number;
	readonly played: number;
	readonly ineligible: number;
	readonly invalid: number;
}
export interface Report extends Tally {
	/** Every planned row is there, once, and none is invalid. */
	readonly complete: boolean;
	readonly wrong: readonly string[];
	readonly kinds: Readonly<
		Record<string, Tally & { readonly means: Readonly<Record<string, number>> }>
	>;
}
const mean = (list: readonly number[]) => list.reduce((a, b) => a + b, 0) / list.length;

const tally = (planned: number, rows: readonly Row[]): Tally => {
	const of = (o: Row['outcome']) => rows.filter((r) => r.outcome === o).length;
	return { planned, played: of('played'), ineligible: of('ineligible'), invalid: of('invalid') };
};

/** What `pairs` came to, held against what was `planned`. */
export function report(planned: readonly Case[], pairs: readonly Pair[]): Report {
	const rows = pairs.flatMap((p) => [p.main, p.beside]);
	const wrong: string[] = [];
	const got = new Map<string, number>();
	for (const r of rows) got.set(r.id, (got.get(r.id) ?? 0) + 1);
	const wanted = planned.flatMap((c) => [nameOf(c, 'main'), nameOf(c, besideOf(c))]);
	for (const id of wanted) if (!got.has(id)) wrong.push(`${id}: never played`);
	for (const [id, n] of got) {
		if (n > 1) wrong.push(`${id}: counted ${n} times`);
		if (!wanted.includes(id)) wrong.push(`${id}: nobody planned it`);
	}
	for (const r of rows) if (r.outcome === 'invalid') wrong.push(`${r.id}: ${r.faults.join('; ')}`);

	const kinds: Record<string, Tally & { means: Record<string, number> }> = {};
	for (const kind of new Set(planned.map((c) => c.kind)))
		for (const beside of [false, true]) {
			const own = rows.filter((r) => r.kind === kind && (r.side !== 'main') === beside);
			const cases = planned.filter((c) => c.kind === kind);
			const means: Record<string, number> = {};
			const good = own.filter((r) => r.outcome === 'played');
			const tell = (name: string, f: (r: Row) => number) => {
				if (good.length) means[name] = Math.round(1000 * mean(good.map(f))) / 1000;
			};
			tell('many', (r) => r.measures!.many);
			tell('firstS', (r) => r.measures!.firstMs / 1000);
			tell('productive', (r) => r.measures!.terms.productive);
			tell('thrown', (r) => r.truth!.thrown.length);
			tell('jammed', (r) => r.measures!.jammed);
			tell('escaped', (r) => Number(r.measures!.escaped));
			tell('drawn', (r) => r.measures!.drawn);
			kinds[beside ? `${kind}/${besideOf(cases[0]!)}` : kind] = {
				...tally(cases.length, own),
				means
			};
		}
	return { ...tally(wanted.length, rows), complete: !wrong.length, wrong, kinds };
}

// ---- The command ----

const VALUES = ['--towns', '--sizes', '--kinds', '--leaders', '--case', '--arm', '--out'];

/** The cases `args` ask for, and which side of them: null is both. */
export function planOf(args: readonly string[]) {
	const said = new Map<string, string>();
	for (let k = 0; k < args.length; k += 2) {
		const [name, value] = [args[k]!, args[k + 1]];
		if (!VALUES.includes(name)) throw new Error(`What is ${name}?`);
		if (value === undefined) throw new Error(`${name} wants a value`);
		said.set(name, value);
	}
	const arm = said.get('--arm') ?? 'shipped';
	if (!(arm in ARMS)) throw new Error(`No arm called ${arm}`);
	const out = said.get('--out') ?? null;
	const all = townNames('development');
	const id = said.get('--case');
	if (id !== undefined) {
		const m = /^(development-\d\d)\/([\w-]+)\/n(\d+)l([01])(?:\/(mirror|twin))?$/.exec(id);
		if (!m) throw new Error(`${id} is no development case`);
		const size = { total: Number(m[3]), leaders: Number(m[4]) as 0 | 1 };
		const c = casesOf('development', [m[1]!], [size]).find((o) => o.family === m[2]);
		if (!c || (m[5] && m[5] !== besideOf(c))) throw new Error(`There is no case ${id}`);
		return { arm: arm as Arm, out, cases: [c], side: (m[5] ?? 'main') as Side };
	}
	const towns = Number(said.get('--towns') ?? 1);
	if (!(Number.isInteger(towns) && towns > 0 && towns <= all.length))
		throw new Error(`--towns wants 1 to ${all.length}`);
	const leaders = Number(said.get('--leaders') ?? 0);
	if (leaders !== 0 && leaders !== 1) throw new Error('--leaders wants 0 or 1');
	const sizes = (said.get('--sizes') ?? '1,5').split(',').map(Number);
	for (const n of sizes)
		if (!(SIZES as readonly number[]).includes(n) || n <= leaders)
			throw new Error(`--sizes wants some of ${SIZES.join()}, with a Scout in each`);
	const kinds = said.get('--kinds')?.split(',') ?? Object.keys(KINDS);
	for (const k of kinds) if (!(k in KINDS)) throw new Error(`No kind called ${k}`);
	const cases = casesOf(
		'development',
		all.slice(0, towns),
		[...new Set(sizes)].map((total) => ({ total, leaders }))
	).filter((c) => kinds.includes(c.kind));
	return { arm: arm as Arm, out, cases, side: null };
}

function main(args: readonly string[]) {
	const { arm, out, cases, side } = planOf(args);
	const seeds = seedsOf('development', { purpose: 'course' });
	const lines: string[] = [];
	const say = (v: unknown) => {
		const line = JSON.stringify(v);
		lines.push(line);
		if (out === null) console.log(line);
	};
	const git = (...words: string[]) => execFileSync('git', words, { encoding: 'utf8' }).trim();
	say({
		build: {
			revision: git('rev-parse', 'HEAD'),
			dirty: !!git('status', '--porcelain', '--', 'src', 'tools/invid', 'package-lock.json'),
			node: process.version
		},
		...{ protocol: protocolHash(), arm, provenance: PROVENANCE }
	});
	let right: boolean;
	if (side) {
		const { row } = play(cases[0]!, side, groundOf(seeds.get(cases[0]!.town)!), arm);
		say(row);
		right = row.outcome !== 'invalid';
	} else {
		const pairs = cases.map((c) => {
			const began = performance.now();
			const pair = playPair(c, groundOf(seeds.get(c.town)!), arm);
			const took = ((performance.now() - began) / 1000).toFixed(1);
			process.stderr.write(`${c.id}: ${pair.main.outcome}, ${pair.beside.outcome}, ${took} s\n`);
			say(pair);
			return pair;
		});
		const summary = report(cases, pairs);
		say({ summary });
		right = summary.complete;
		for (const w of summary.wrong) process.stderr.write(`${w}\n`);
	}
	if (out !== null) {
		mkdirSync(dirname(out), { recursive: true });
		writeFileSync(out, `${lines.join('\n')}\n`);
	}
	if (!right) process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
