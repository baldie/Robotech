/**
 * A colony to look at (#4053): what a case is, how it starts, and one tick of it. ./colony
 * measures one without a screen, and ./watch.page puts the same one on the game's own page,
 * so nothing here needs Node.
 */
import { seeded } from '../../../../src/core/breach/random';
import type { InstinctTable } from '../../../../src/core/earth/instincts';
import type { Spot } from '../../../../src/core/earth/openGround';
import { scoutAt, type Scout } from '../../../../src/core/earth/scout';
import { createSwarmProfile, withSwarm, type Mind } from '../../../../src/core/earth/swarm';
import { STEP_MS } from '../../../../src/core/loop';
import { startRun } from '../../../../src/core/net/start';
import {
	stepRun,
	type Run,
	type RunInput,
	type RunRules,
	type RunStep
} from '../../../../src/core/run';
import { disturb, SCRIPTS, type Done, type ScriptName } from './disturb';
import { leaksOf, unobserved, withoutPilot, type Placeholder, type Unobserved } from './unobserved';

/** Five minutes. */
export const TICKS = Math.round(300_000 / STEP_MS);
/** Two places for the player that is not there: in the middle of town, and well off to one side. */
export const PLACEHOLDERS = [
	{ x: 0, y: 0, z: 0 },
	{ x: 120, y: 0, z: -60 }
] as const satisfies readonly Placeholder[];
/** Live totals, and two that are offline only. */
export const COLONY_SIZES = [1, 3, 5, 10, 16, 20, 50] as const;

export interface ColonyCase {
	readonly id: string;
	/** `?cityseed`. */
	readonly town: number;
	readonly rng: number;
	readonly scouts: number;
	readonly script: ScriptName;
	/** Whose mind they have: `B` with its orders live is Directed C, which ships. */
	readonly mind: Mind;
	readonly table?: InstinctTable;
	readonly ticks: number;
	/** Changes nothing: a test proves it. */
	readonly placeholder: Placeholder;
}

/** Nobody's. */
export const HANDS: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false })
};

// ---- Starting ----

/** No two begin nearer than this (m), so nobody starts in a crowd. */
const SPREAD = 12;

/** `n` of them, each at a place on its own rounds, scattered over the town by the seed alone. */
export function startsOf(rules: RunRules, n: number, seed: number): Scout[] {
	const { world } = rules.scouts!;
	const rnd = seeded((seed ^ 0x4053) >>> 0);
	const left = world.places.rounds.filter((p) => p.plant === undefined);
	const out: Scout[] = [];
	while (out.length < n && left.length) {
		const [p] = left.splice(Math.floor(rnd() * left.length), 1);
		const s = scoutAt(world, p!, Math.atan2(p!.look.x - p!.x, p!.look.z - p!.z), out.length + 1);
		if (out.every((o) => apart(o.position, s.position) >= SPREAD)) out.push(s);
	}
	if (out.length < n) throw new Error(`Room for ${out.length} Scouts, not ${n}`);
	return out;
}
const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);

/** A run of `c` in the town `base` is of, and the rules it goes by, ready for its first tick. */
export function begin(
	c: ColonyCase,
	base: RunRules,
	profile = createSwarmProfile()
): { readonly alone: Unobserved; readonly run: Run } {
	const { town, mind, table, placeholder } = c;
	const plan = { mind, ...(table ? { table } : {}), tells: true, orderLog: true } as const;
	const { rules: minded, why } = withSwarm(base, { ...plan, profile });
	if (why) throw new Error(`${c.id}: ${why}`);
	// The town is laid as for any run; the pilot it is laid for is taken out before the first tick.
	const alone = unobserved(minded, placeholder);
	const made = startRun(minded, { from: 'deck', speed: 0, stages: [] });
	const scouts = startsOf(alone.rules, c.scouts, town);
	return { alone, run: { ...withoutPilot(made, placeholder), scouts } };
}

/** `run` as `c`'s script leaves it just before its `t`th tick, from 0. */
export function scriptAt(
	c: ColonyCase,
	run: Run,
	rules: RunRules,
	t: number
): { readonly run: Run; readonly did: Done | null } {
	const now = SCRIPTS[c.script].find((d) => Math.round((d.at * 1000) / STEP_MS) === t);
	return now ? disturb(run, rules, now) : { run, did: null };
}

/** One tick of `c`, the `t`th from 0: what the script does, then the game's own step with nobody's hands on it. */
export function stepColony(
	c: ColonyCase,
	run: Run,
	{ rules, refused }: Unobserved,
	t: number
): { readonly step: RunStep; readonly did: Done | null; readonly leaks: readonly string[] } {
	const { run: was, did } = scriptAt(c, run, rules, t);
	refused();
	const step = stepRun(was, HANDS, rules);
	return { step, did, leaks: leaksOf(was, step, c.placeholder, refused()) };
}
