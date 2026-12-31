/**
 * One staged case played (#4063): the game's own `stepRun` with evidence kept (../colony.md),
 * every arm as Directed till the handover and by its own rules from there. What the arms
 * differ in is put on between two steps and never in the run: whose weights, whether a Scout
 * is given what its neighbors do, whether a Soldier's words are heard. Every body is there in all.
 */
import { createHash } from 'node:crypto';
import { PRODUCERS, withColony } from '../../../../src/core/earth/colony';
import { withCuriosity } from '../../../../src/core/earth/colony/attend';
import { CURIOUS_REFERENCE, type CuriousTable } from '../../../../src/core/earth/colony/curiosity';
import { REFERENCE, type InstinctTable } from '../../../../src/core/earth/instincts';
import { MINE } from '../../../../src/core/earth/mines';
import { scoutAt, scoutUp, type Scout } from '../../../../src/core/earth/scout';
import { soldierAt } from '../../../../src/core/earth/soldier';
import { withSwarm } from '../../../../src/core/earth/swarm';
import { startRun } from '../../../../src/core/net/start';
import { applyHit, stepRun, type Run, type RunRules, type RunStep } from '../../../../src/core/run';
import type { SwarmCase } from '../cases';
import { scripted } from '../colony.inject';
import { beginRun, handsAt, rulesFor } from '../runner';
import { HANDS } from './colony.scene';
import { disturb } from './disturb';
import { canonical } from './encounter';
import { ARMS, planOf, sha, type Arm, type Case } from './scorecard.plan';
import { boundFor, HANDOVER, ticksAt, TOWN_CASE, type Doing, type Fixture } from './trial.lay';
import { blockedTo } from './trial.town';
import { unobserved, withoutPilot, worldOf, type Placeholder } from './unobserved';

/** What an arm's Scouts go by. No `curious`: they sense and do nothing about it, as today's do. */
export interface Weights {
	readonly table: InstinctTable;
	readonly curious: CuriousTable | null;
}
export const DIRECTED: Weights = { table: REFERENCE, curious: null };
export const HANDSET: Weights = { table: REFERENCE, curious: CURIOUS_REFERENCE };
/** `arm`'s: `artifact` is the pair put forward, the hand-set one till a search has made another. */
export const weightsOf = (arm: Arm, artifact: Weights = HANDSET): Weights =>
	({ directed: DIRECTED, reference: HANDSET, artifact })[ARMS[arm].weights];
export const weightsHash = (w: Weights) => sha(JSON.stringify([w.table, w.curious]));

/**
 * Where the missing player is put: far out of any town. A Soldier never lands on whoever plays
 * (#4163), sensed or not, so one anywhere in the town is somebody still (#4067).
 */
const NOBODY: readonly Placeholder[] = [
	{ x: 20_000.5, y: 0, z: 20_000.5 },
	{ x: -30_121.5, y: 0, z: 24_060.5 }
];
export interface Asked {
	readonly arm: Arm;
	readonly artifact?: Weights;
	/** Which of the missing player's two places: no run is to be any other for it. */
	readonly placeholder?: 0 | 1;
	/** Nothing happens in it, and all else is as staged: what a chain is held against (./trial.cause). */
	readonly still?: true;
	/** Its ticks, if fewer than the kind's own. */
	readonly ticks?: number;
}

/** One step, for whoever listens. They are the game's own records: read them only. */
export interface Tick {
	/** From 0. */
	readonly t: number;
	readonly was: Run;
	readonly step: RunStep;
	readonly rules: RunRules;
	/** Still stood where it starts: it is to be put back there. */
	readonly held: boolean;
}

export interface Playing {
	/** The whole world as the handover came, by its hash: the same in every arm and variant, or they are no pair. */
	readonly before: string;
	/** Of every Invid on every tick, and of the run as it ended. */
	readonly digest: string;
	readonly ticks: number;
	readonly run: Run;
}

/** `s` stood where and as `start` is, with all it remembers of what it has noticed. */
export const stoodBack = (s: Scout, start: Scout): Scout => ({
	...start,
	...{ health: s.health, alert: s.alert },
	...(s.attention ? { attention: s.attention } : {}),
	...(s.told ? { told: s.told } : {}),
	...(s.bleed ? { bleed: s.bleed } : {})
});

function done(run: Run, d: Doing, starts: readonly Scout[], rules: RunRules): Run {
	switch (d.does) {
		case 'back':
			return {
				...run,
				scouts: run.scouts!.map((s, k) =>
					d.ids.includes(s.id) && scoutUp(s) ? stoodBack(s, starts[k]!) : s
				)
			};
		case 'mine': {
			const { set } = run.mines!;
			const id = Math.max(-1, ...set.map((m) => m.id)) + 1;
			const at = { x: d.at.x, y: 0, z: d.at.z };
			const mine = { id, at, yaw: 0, setAt: run.clock - MINE.armMs, goesAt: run.clock };
			return { ...run, mines: { ...run.mines!, set: [...set, mine] } };
		}
		case 'kill': {
			const s = run.scouts!.find((o) => o.id === d.id)!;
			const victim = { kind: 'scout', id: d.id } as const;
			return applyHit(run, { victim, damage: s.health.max * 4, source: s.position }, rules).run;
		}
		case 'cell':
		case 'flower': {
			// Where, by where they all began: the same in every arm, wherever they have got to by now.
			const by = d.by === 'all' ? starts : starts.slice(-1);
			const put = disturb({ ...run, scouts: by }, rules, { kind: d.does, at: d.at });
			return { ...put.run, scouts: run.scouts! };
		}
	}
}

/** `rules` with nobody's sight of one another but as the arm has it. `hides`: one that never sees another, by where they stand. */
function minded(base: RunRules, arm: Arm, muted: boolean, artifact?: Weights): RunRules {
	const { social, orders } = ARMS[arm];
	const { table, curious } = weightsOf(arm, artifact);
	const plan = { table, tells: true, orderLog: true } as const;
	const { rules, why } = withSwarm(base, {
		...{ ...plan, mind: social && !muted ? 'B' : 'A' },
		...(orders ? {} : { orders: 'muted' as const })
	});
	if (why) throw new Error(why);
	if (!curious) return rules;
	const got = withCuriosity(rules, { table: curious, tells: true });
	if (got.why) throw new Error(got.why);
	return got.rules;
}

export function playFixture(
	c: Case,
	f: Fixture,
	town: number,
	asked: Asked,
	see?: (tick: Tick) => void,
	/** Whether it is over before its time. */
	over: () => boolean = () => false
): Playing {
	const { arm, artifact, placeholder = 0 } = asked;
	const { rng } = c;
	const own = rulesFor({ ...TOWN_CASE, town, rng });
	const at = NOBODY[placeholder]!;
	const open = f.player ? own : unobserved(own, at).rules;
	const { storm } = open;
	/** Where the one that is not to see, and the one it is not to see, stand as this step begins. */
	let link: readonly [Scout, Scout] | null = null;
	const cut: RunRules =
		f.hidden && storm
			? {
					...open,
					storm: {
						...storm,
						stormHides: (a, b) => {
							const [from, of] = link ?? [];
							const theirs =
								!!from &&
								a.x === from.position.x &&
								a.z === from.position.z &&
								b.x === of!.position.x &&
								b.z === of!.position.z;
							return theirs || storm.stormHides(a, b);
						}
					}
				}
			: open;
	const producers =
		f.script.length && !asked.still ? [...PRODUCERS, scripted(f.script)] : PRODUCERS;
	const evident = withColony(cut, producers);
	const first = minded(evident, 'directed', false);
	const muted = c.variant === 'muted';
	const then = blockedTo(minded(evident, arm, muted, artifact), f.blocks);

	const { world } = own.scouts!;
	const starts = f.starts.map((p, k) =>
		boundFor((p.role === 'soldier' ? soldierAt : scoutAt)(world, p, p.heading, k + 1), p)
	);
	let run = f.player ? playerRun(c, f, town, first) : aloneRun(own, starts, at);
	const roster = run.scouts!.map((s) => s.id).join();
	const doings = asked.still ? [] : f.doings;
	const ticks = Math.min(asked.ticks ?? Infinity, ticksAt(planOf(c.kind).horizonMs));
	const hash = createHash('sha256');
	let before = '';
	let t = 0;
	for (; t < ticks && !over(); t++) {
		if (t === HANDOVER) before = sha(canonical(f.player ? run : worldOf(run)));
		const rules = t < HANDOVER ? first : then;
		if (t < f.held) run = { ...run, scouts: starts.map((s, k) => stoodBack(run.scouts![k]!, s)) };
		for (const d of doings) if (d.step === t) run = done(run, d, starts, rules);
		link = f.hidden && t >= HANDOVER ? linkIn(run, f.hidden) : null;
		const was = run;
		const step = stepRun(was, f.player ? handsAt(f.hands, t) : HANDS, rules);
		run = step.run;
		if (run.scouts!.map((s) => s.id).join() !== roster)
			throw new Error(`${c.id}: somebody came or went on step ${t}`);
		hash.update(JSON.stringify(run.scouts));
		see?.({ t, was, step, rules, held: t < f.held });
	}
	hash.update(canonical(f.player ? run : worldOf(run)));
	return { before, digest: hash.digest('hex'), ticks: t, run };
}
const linkIn = (run: Run, { from, of }: { from: number; of: number }) =>
	[run.scouts!.find((s) => s.id === from)!, run.scouts!.find((s) => s.id === of)!] as const;

/** The town with nobody in it but the Invid, and no birds: what sends them up is not in the script. */
function aloneRun(rules: RunRules, scouts: readonly Scout[], at: Placeholder): Run {
	const made = startRun(rules, { from: 'deck', speed: 0, stages: [] });
	return { ...withoutPilot(made, at), birds: [], scouts };
}
function playerRun(c: Case, f: Fixture, town: number, rules: RunRules): Run {
	const as: SwarmCase = {
		...{ id: c.id, scenario: c.family, town, words: TOWN_CASE.words, rng: c.rng },
		...{ mind: 'B', death: false, scouts: c.total - c.leaders, soldiers: c.leaders },
		...{ horizon: ticksAt(planOf(c.kind).horizonMs), player: f.player!, invid: f.starts },
		script: f.hands
	};
	return beginRun(as, rules);
}
