/**
 * The colony with nobody watching (#4053, ../colony-v2.md section 6): ordinary Scouts in
 * the real Earth town for five minutes, with no player in it (./unobserved), left quiet or
 * disturbed on a script. ./colony.md has the commands and what each number means.
 *
 *   npx tsx tools/invid/swarm/v2/colony.ts                             # every script, one town
 *   npx tsx tools/invid/swarm/v2/colony.ts --case <id> --twice         # one of them again
 */
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { SCOUT, SCOUT_SEARCH, scoutUp, type Scout } from '../../../../src/core/earth/scout';
import { createSwarmProfile, type Asked } from '../../../../src/core/earth/swarm';
import { STEP_MS } from '../../../../src/core/loop';
import type { Run, RunRules, RunStep } from '../../../../src/core/run';
import { seedsOf, townNames } from '../protocol';
import { revision, rulesFor } from '../runner';
import { SCRIPTS, type Done, type ScriptName } from './disturb';
import {
	begin,
	COLONY_SIZES,
	PLACEHOLDERS,
	stepColony,
	TICKS,
	type ColonyCase
} from './colony.scene';
import { movedIn, printOf } from './towns';
import { worldOf } from './unobserved';

const TOWN = /^development-\d\d$/;

/** A case by its name: `development-01/quiet/n5`. */
export function caseNamed(id: string): ColonyCase {
	const [town = '', script = '', size = ''] = id.split('/');
	const scouts = Number(/^n(\d+)$/.exec(size)?.[1]);
	const seed = TOWN.test(town) && seedsOf('development', { purpose: 'course' }).get(town);
	if (!seed || !(script in SCRIPTS) || !(COLONY_SIZES as readonly number[]).includes(scouts))
		throw new Error(`There is no colony ${id}`);
	return {
		...{ id: `${town}/${script}/n${scouts}`, town: seed, rng: 1, scouts },
		...{ script: script as ScriptName, mind: 'B', ticks: TICKS, placeholder: PLACEHOLDERS[0] }
	};
}

// ---- What came of it ----

/** What one is at, each tick: these are all of a living Scout's time. */
export const ACTS = ['tends', 'explores', 'idles', 'investigates', 'flees', 'flies'] as const;
export type Act = (typeof ACTS)[number];

/**
 * How long one may go before something is wrong (ms). Set from the development towns before
 * any other was looked at, with room to spare; ./colony.md has what was measured.
 */
export const DEADLINES = {
	/** Standing in one place, not tending and with nothing to investigate. */
	still: 5_000,
	/** At one plant. */
	tend: 12_000,
	/** Between two places on its rounds. */
	round: 180_000,
	/** Back on its rounds from a disturbance, over and above getting there (`settleBy`). */
	settle: 15_000
} as const;

/**
 * How long after `d` the last it drew should be back on its rounds (ms): the walk there from the
 * furthest, half as long again as the crow flies, as long as it calls, and one whole search.
 */
export const settleBy = (d: Pick<Done, 'far' | 'lastsMs'>): number =>
	((1.5 * d.far) / SCOUT.speed.search) * 1000 + d.lastsMs + SCOUT_SEARCH.maxMs + DEADLINES.settle;

export interface Individual {
	readonly id: number;
	readonly up: boolean;
	readonly metres: number;
	readonly ms: Readonly<Record<Act, number>>;
	/** Places it got to and left on its rounds, and how many were plants. */
	readonly visits: number;
	readonly tended: number;
	/** Its longest spells, ms: standing about, at one plant, from one place to the next, off its rounds. */
	readonly longest: Readonly<Record<'still' | 'tend' | 'round' | 'away', number>>;
	/** Choices put to the table, and how many of them had a plant, and a place that is none, to take. */
	readonly choices: {
		readonly rounds: number;
		readonly withPlant: number;
		readonly withWalk: number;
		readonly searches: number;
		/** Searches with nowhere left to look: it gives up and goes back to its rounds. */
		readonly nowhere: number;
		/** The table took none of what there was, and the order from before it stood in. */
		readonly fallbacks: number;
	};
	/** Ticks it was making for somewhere it knew no way to. */
	readonly stuckMs: number;
}

/** One disturbance, and who took notice. */
export interface Noticed extends Done {
	/** Each that left its rounds while it called, how long after it began, and when it was back; null if the run was over first. */
	readonly drew: readonly {
		readonly id: number;
		readonly afterMs: number;
		readonly backMs: number | null;
	}[];
}

export interface ColonySummary {
	readonly ticks: number;
	readonly ms: number;
	/** SHA-256 of every tick's Scouts, and of all the world at the end: neither has the placeholder in it. */
	readonly digest: string;
	readonly final: string;
	readonly scouts: readonly Individual[];
	readonly disturbances: readonly Noticed[];
	/** Flocks sent up, and blasts. */
	readonly birds: number;
	readonly blasts: number;
	/** Every sign of a player or of a missed deadline. Any at all, and the run counts for nothing. */
	readonly faults: readonly string[];
}

/** Told every tick, from 1; it can change nothing. */
export type ColonySink = (tick: number, step: RunStep, did: Done | null) => void;

const sha = (text: string) => createHash('sha256').update(text).digest('hex');
/** At a stand, m/s. */
const STILL = 0.2;

function actOf(s: Scout, fleeing: boolean): Act {
	if (s.flight) return 'flies';
	if (fleeing) return 'flees';
	if (s.alert.state !== 'unaware') return 'investigates';
	if (s.mind.tends) return 'tends';
	return s.speed > STILL ? 'explores' : 'idles';
}

/** One Scout's time, as it goes by. */
function diary(id: number, plants: readonly number[]) {
	const ms = Object.fromEntries(ACTS.map((a) => [a, 0])) as Record<Act, number>;
	const longest = { still: 0, tend: 0, round: 0, away: 0 };
	const spell = { still: 0, tend: 0, round: 0, away: 0 };
	let [visits, tended, stuckMs, tick] = [0, 0, 0, 0];
	const away: { from: number; to: number | null }[] = [];
	const goes = (name: keyof typeof spell, on: boolean) => {
		spell[name] = on ? spell[name] + STEP_MS : 0;
		longest[name] = Math.max(longest[name], spell[name]);
	};
	return {
		away,
		sees(was: Scout, s: Scout, fleeing: boolean) {
			tick++;
			if (!scoutUp(s)) return;
			const act = actOf(s, fleeing);
			ms[act] += STEP_MS;
			const off = act === 'investigates' || act === 'flees';
			const left = s.mind.been[was.mind.next] !== was.mind.been[was.mind.next];
			if (left) {
				visits++;
				if (plants.includes(was.mind.next)) tended++;
			}
			goes('still', act === 'idles');
			goes('tend', act === 'tends');
			goes('round', !off && !left);
			goes('away', off);
			if (off && spell.away === STEP_MS) away.push({ from: tick, to: null });
			else if (!off && away.at(-1)?.to === null) away.at(-1)!.to = tick;
			if (s.mind.stuck) stuckMs += STEP_MS;
		},
		done(s: Scout, asked: readonly Asked[]): Individual {
			const own = asked.filter((a) => a.id === id);
			const rounds = own.filter((a) => a.over === 'round');
			const having = (does: string) =>
				rounds.filter((a) => a.choices.some((c) => c.feasible && c.does === does)).length;
			return {
				...{ id, up: scoutUp(s), metres: Math.round(s.walked), ms, visits, tended, longest },
				choices: {
					...{ rounds: rounds.length, withPlant: having('tend'), withWalk: having('walk') },
					searches: own.filter((a) => a.over === 'place').length,
					nowhere: own.filter((a) => !a.choices.length).length,
					fallbacks: own.filter((a) => a.choices.length && a.took < 0).length
				},
				stuckMs
			};
		}
	};
}

/** The rules of `c`'s town, as a server builds them. Afresh for every run: a town keeps what broke in it. */
export const townOf = ({ town, rng }: Pick<ColonyCase, 'town' | 'rng'>): RunRules =>
	rulesFor({ town, rng, words: '', death: false, soldiers: 0 });

/** `c` from its start to its end. `sink` is told of every tick. */
export function playColony(c: ColonyCase, sink?: ColonySink): ColonySummary {
	const asked: Asked[] = [];
	const { alone, run: first } = begin(c, townOf(c), { ...createSwarmProfile(), asked });
	let run: Run = first;
	const roster = run.scouts!.map((s) => s.id).join();
	const plants = alone.rules.scouts!.world.places.rounds.flatMap((p, k) =>
		p.plant === undefined ? [] : [k]
	);
	const diaries = run.scouts!.map((s) => diary(s.id, plants));
	const hash = createHash('sha256');
	const faults = new Map<string, number>();
	const fault = (why: string, tick: number) => faults.has(why) || faults.set(why, tick);
	const done: { did: Done; tick: number }[] = [];
	let [birds, blasts] = [0, 0];
	for (let t = 0; t < c.ticks; t++) {
		const { step, did, leaks } = stepColony(c, run, alone, t);
		const was = run;
		run = step.run;
		const tick = t + 1;
		if (run.scouts!.map((s) => s.id).join() !== roster)
			throw new Error(`${c.id}: somebody came or went on tick ${tick}`);
		for (const why of leaks) fault(why, tick);
		if (run.clock <= was.clock) fault('the clock stood still', tick);
		run.scouts!.forEach((s, k) => {
			const fleeing = step.minds?.find((m) => m.id === s.id)?.override === 'falling house';
			diaries[k]!.sees(was.scouts![k]!, s, fleeing);
		});
		if (did) done.push({ did, tick });
		birds += step.birds?.startled.length ?? 0;
		blasts += step.mines?.blew?.length ?? 0;
		hash.update(JSON.stringify(run.scouts));
		sink?.(tick, step, did);
	}
	const scouts = run.scouts!.map((s, k) => diaries[k]!.done(s, asked));
	for (const s of scouts) {
		const late = (what: 'still' | 'tend' | 'round') => {
			if (s.longest[what] > DEADLINES[what])
				fault(`${s.id}: ${what} for ${(s.longest[what] / 1000).toFixed(1)} s`, c.ticks);
		};
		(['still', 'tend', 'round'] as const).forEach(late);
	}
	const disturbances = done.map(({ did, tick }): Noticed => {
		// A second over: a cell has to fall and crack first.
		const until = tick + (did.lastsMs + 1000) / STEP_MS;
		const drew = diaries.flatMap(({ away }, k) => {
			const a = away.find((o) => o.from >= tick && o.from < until);
			if (!a) return [];
			const id = k + 1;
			const backMs = a.to === null ? null : (a.to - tick) * STEP_MS;
			// One still away at the end is late only if its time was up by then.
			if ((backMs ?? (c.ticks - tick) * STEP_MS) > settleBy(did))
				fault(`${id}: not back from the ${did.kind} in time`, a.from);
			return [{ id, afterMs: (a.from - tick) * STEP_MS, backMs }];
		});
		return { ...did, drew };
	});
	return {
		...{ ticks: c.ticks, ms: c.ticks * STEP_MS },
		...{ digest: hash.digest('hex'), final: sha(JSON.stringify(worldOf(run))) },
		...{ scouts, disturbances, birds, blasts },
		faults: [...faults].map(([why, tick]) => `tick ${tick}: ${why}`)
	};
}

/** What all of them came to, for a table. */
export function totals({ scouts, disturbances }: ColonySummary) {
	const all = scouts.reduce((sum, s) => sum + ACTS.reduce((t, a) => t + s.ms[a], 0), 0);
	const sum = (f: (s: Individual) => number) => scouts.reduce((n, s) => n + f(s), 0);
	const most = (what: keyof Individual['longest']) =>
		Math.round(Math.max(...scouts.map((s) => s.longest[what])) / 100) / 10;
	return {
		/** Shares of all their time. */
		shares: Object.fromEntries(
			ACTS.map((a) => [a, Math.round((1000 * sum((s) => s.ms[a])) / all) / 1000])
		) as Record<Act, number>,
		visits: sum((s) => s.visits),
		tended: sum((s) => s.tended),
		choices: sum((s) => s.choices.rounds),
		withPlant: sum((s) => s.choices.withPlant),
		withWalk: sum((s) => s.choices.withWalk),
		searches: sum((s) => s.choices.searches),
		nowhere: sum((s) => s.choices.nowhere),
		fallbacks: sum((s) => s.choices.fallbacks),
		stuckS: Math.round(sum((s) => s.stuckMs) / 100) / 10,
		longestS: {
			still: most('still'),
			tend: most('tend'),
			round: most('round'),
			away: most('away')
		},
		up: scouts.filter((s) => s.up).length,
		drew: disturbances.map((d) => `${d.kind} ${d.drew.length}/${scouts.length}`)
	};
}

// ---- The command ----

const VALUES = ['--towns', '--sizes', '--scripts', '--case', '--out'];
const COMMAND = 'npx tsx tools/invid/swarm/v2/colony.ts';

/** The cases `args` ask for. */
export function planOf(args: readonly string[]) {
	const said = new Map<string, string>();
	let twice = false;
	for (let k = 0; k < args.length; k++) {
		const name = args[k]!;
		if (name === '--twice') twice = true;
		else if (!VALUES.includes(name)) throw new Error(`What is ${name}?`);
		else {
			const value = args[++k];
			if (value === undefined) throw new Error(`${name} wants a value`);
			said.set(name, value);
		}
	}
	const out = said.get('--out') ?? null;
	const one = said.get('--case');
	if (one !== undefined) return { cases: [caseNamed(one)], twice, out };
	const all = townNames('development');
	const towns = Number(said.get('--towns') ?? 1);
	if (!(Number.isInteger(towns) && towns > 0 && towns <= all.length))
		throw new Error(`--towns wants 1 to ${all.length}`);
	const sizes = (said.get('--sizes') ?? '5').split(',');
	const scripts = said.get('--scripts')?.split(',') ?? Object.keys(SCRIPTS);
	const cases = all
		.slice(0, towns)
		.flatMap((t) => scripts.flatMap((s) => sizes.map((n) => caseNamed(`${t}/${s}/n${n}`))));
	return { cases, twice, out };
}

function main(args: readonly string[]) {
	const { cases, twice, out } = planOf(args);
	const lines: string[] = [];
	for (const c of cases) {
		const began = performance.now();
		const summary = playColony(c);
		const took = ((performance.now() - began) / 1000).toFixed(1);
		// Again, with the player missing from somewhere else.
		if (twice) {
			const again = playColony({ ...c, placeholder: PLACEHOLDERS[1] });
			if (JSON.stringify(again) !== JSON.stringify(summary))
				throw new Error(`${c.id}: it went another way with the placeholder moved`);
		}
		const { faults } = summary;
		if (faults.length) process.exitCode = 1;
		process.stderr.write(`${c.id}: ${faults.length ? faults.join('; ') : 'sound'}, ${took} s\n`);
		const moved = movedIn(printOf(c.id.split('/')[0]!, c.town));
		if (moved.length) process.stderr.write(`${c.id}: the town's ${moved.join(', ')} moved\n`);
		const record = { id: c.id, ...revision(), moved, replay: `${COMMAND} --case ${c.id}` };
		lines.push(JSON.stringify({ ...record, totals: totals(summary), summary }));
		if (out === null) {
			const { digest, disturbances } = summary;
			const told = { digest, totals: totals(summary), disturbances, faults };
			console.log(JSON.stringify({ ...record, ...told }));
		}
	}
	if (out !== null) {
		mkdirSync(dirname(out), { recursive: true });
		writeFileSync(out, `${lines.join('\n')}\n`);
	}
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
