/**
 * What the colony costs (#4066, ./colony.bench.md): the scenes, the arms and the clock. Each
 * scene is a real town stepped by the game's own `stepRun`, played by every arm at once, a tick
 * of each in turn, so whatever slows the machine slows them all.
 *
 * The parts are timed through the functions a run's rules carry (`Colony.code`,
 * `Curiosity.code`, `Colony.producers`): nothing in `src/` has a clock in it for this. Nothing here needs
 * Node, so a throttled browser can run the same (./colony.bench --phone).
 */
import { citySim } from '../../../src/core/city/simCity';
import { PRODUCERS, sensesOf, withColony } from '../../../src/core/earth/colony';
import type { Channel, Fact } from '../../../src/core/earth/colony/evidence';
import type { Producer } from '../../../src/core/earth/colony/producers';
import { shown } from '../../../src/core/earth/colony/shown';
import { herless } from '../../../src/core/earth/regis';
import { openGroundOf, type Spot } from '../../../src/core/earth/openGround';
import type { Scout } from '../../../src/core/earth/scout';
import { soldierAt } from '../../../src/core/earth/soldier';
import { createSwarmProfile, type SwarmProfile } from '../../../src/core/earth/swarm';
import { stepGuardian } from '../../../src/core/guardian/guardian';
import { gunAim } from '../../../src/core/guardian/view';
import { buildCityRules } from '../../../src/core/net/cityRules';
import { cityRulesData } from '../../../src/core/net/rules';
import { startRun } from '../../../src/core/net/start';
import * as onFoot from '../../../src/core/onfoot';
import { placePilot } from '../../../src/core/onfoot/placePilot';
import {
	stepRun,
	type Run,
	type RunInput,
	type RunRules,
	type RunStep
} from '../../../src/core/run';
import { armRules, type ColonyArm } from './colony.arms';
import { blastSeen } from './colony.seen';
import { recorder } from './colony.trace';
import { HANDS, PLACEHOLDERS, startsOf } from './v2/colony.scene';
import { unobserved, withoutPilot } from './v2/unobserved';

/** `development-01` (./protocol.manifest.json): a development town, as nothing here is a score. */
export const TOWN = 1315271014;

/**
 * | Scene | What goes on |
 * |---|---|
 * | `quiet` | Nobody there, and nothing happens |
 * | `blasts` | Nobody there, and every second a mine goes off in plain view of one Scout |
 * | `player` | Somebody runs about before them and fires twice a second: the older senses are busy |
 * | `flood` | Nobody there, and for a while more happens each tick, all about them and every way it can be sensed, than there is room for |
 */
export const BENCH_SCENES = ['quiet', 'blasts', 'player', 'flood'] as const;
export type BenchScene = (typeof BENCH_SCENES)[number];

/** Ticks a play lasts, and how many of its first are not counted: a town works out its ways as it is first asked. */
export const LASTS = 900;
export const SETTLES = 60;
/** The flood, from the first tick to the one after its last; and what each of its ticks brings. */
export const FLOOD = { from: 120, to: 360, facts: 96, stay: 32, life: 30, phases: 8 } as const;
/** The last of a play that floods, or as much of it as comes once the flood is all forgotten: this long after its last. */
export const AFTER = 240;
const FORGOTTEN = FLOOD.to + 122;

/** One in five of them is a Soldier, from five up. */
export const soldiersAmong = (units: number) => Math.floor(units / 5);

const CODE = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
/** The town by the game's own rules, but for the Regis (#4340), its Invid as they were before the swarm: ./colony.arms puts an arm on. Built afresh, as a town keeps what is broken in it. */
export function townRules(words = '&swarm=current', lowPower = false, seed = TOWN): RunRules {
	const search = `?biome=earth&cityseed=${seed}&death=off&bigger=waves${words}`;
	const data = cityRulesData(search, { seed, lowPower, arrival: false, supplySeed: 1 });
	const sim = citySim(data.search, seed, { lowPower, graze: data.graze });
	return herless(buildCityRules(data, CODE, { sim }));
}

const EVERY_WAY: readonly Channel[] = ['sight', 'flash', 'pulse', 'sound', 'shake'];
/** `FLOOD.facts` things a tick round `spots`, the same few hundred over and over, so those that stay are renewed. */
function flooding(spots: readonly Spot[]): Producer {
	const channels = Object.fromEntries(EVERY_WAY.map((c) => [c, { strength: 0.9, reach: 90 }]));
	const phases = Array.from({ length: FLOOD.phases }, (_, phase) =>
		Array.from({ length: FLOOD.facts }, (_, k): Fact => {
			const { x, z } = spots[k % spots.length]!;
			const [far, way] = [12 + ((k * 7 + phase) % 17), (k + phase / FLOOD.phases) * 2.399963];
			return {
				...{ source: 'script', key: `flood:${phase}:${k}`, channels },
				at: { x: x + Math.sin(way) * far, y: 1, z: z + Math.cos(way) * far },
				...(k < FLOOD.stay ? { life: FLOOD.life } : {}),
				...(k % 8 ? {} : { danger: true as const })
			};
		})
	);
	return ({ tick }) => (tick > FLOOD.from && tick <= FLOOD.to ? phases[tick % FLOOD.phases]! : []);
}

/** Runs about in a wide ring, and fires. */
function hands(t: number): RunInput {
	const foot = { ...onFoot.STAND_STILL, forward: 1, turn: 0.02 };
	return { ...HANDS, foot: () => foot, shoot: () => t % 30 === 15 };
}

/** A run under way: `next` is all that is timed. */
export interface Play {
	readonly rules: RunRules;
	run: Run;
	/** What the script does before tick `t`. */
	ready(t: number): void;
	next(t: number): RunStep;
}

/** Somewhere open some way from all of `them`. */
function clearing(rules: RunRules, them: readonly Scout[]): Spot {
	const { world } = rules.scouts!;
	const ground = openGroundOf(world.layout, world.world, rules.ruins?.fallen);
	const least = (p: Spot) =>
		Math.min(...them.map(({ position: s }) => Math.hypot(s.x - p.x, s.z - p.z)));
	const far = world.places.rounds.filter((p) => p.plant === undefined && least(p) >= 25);
	const [at] = far.sort((a, b) => least(a) - least(b));
	if (!at) throw new Error('This town has nowhere for somebody to stand');
	return ground.free(at);
}

/** What an arm's rules are wrapped in, once all else about them is settled. */
type Wrap = (rules: RunRules) => RunRules;

export interface Opening {
	readonly scene: BenchScene;
	/** Scouts and Soldiers together. */
	readonly units: number;
	readonly arm: ColonyArm;
	readonly wrap?: Wrap;
	readonly profile?: SwarmProfile;
	readonly lowPower?: boolean;
	readonly tells?: true;
}

export function open({ scene, units, arm, wrap, profile, lowPower, tells }: Opening): Play {
	const town = townRules(undefined, lowPower);
	const alone = scene !== 'player';
	const at = PLACEHOLDERS[0];
	const base = alone ? unobserved(town, at).rules : { ...town, invid: null, opening: null };
	const { world } = base.scouts!;
	const soldiers = soldiersAmong(units);
	const scouts = startsOf(base, units, TOWN).map((s, k) =>
		k < units - soldiers ? s : soldierAt(world, s.position, s.heading, s.id)
	);
	const more = scene === 'flood' ? [flooding(scouts.map((s) => s.position))] : [];
	const armed = armRules(withColony(base, [...PRODUCERS, ...more]), arm, {
		...(profile ? { profile } : {}),
		...(tells ? { tells, orderLog: tells } : {})
	});
	const curious = tells && armed.scouts?.colony?.curious;
	const told: RunRules = curious
		? {
				...armed,
				scouts: {
					...armed.scouts!,
					colony: { ...armed.scouts!.colony!, curious: { ...curious, tells: true } }
				}
			}
		: armed;
	const rules = wrap ? wrap(told) : told;
	const made = startRun(town, { from: 'deck', speed: 0, stages: [] });
	const placed = () => {
		const p = clearing(base, scouts);
		return { ...placePilot(made, rules, { x: p.x, y: 0, z: p.z }, 0), waves: null };
	};
	return {
		rules,
		run: { ...(alone ? withoutPilot(made, at) : placed()), scouts },
		ready(t) {
			if (scene !== 'blasts' || t < SETTLES || t % 60) return;
			this.run = blastSeen(this.run, rules, t / 60)?.run ?? this.run;
		},
		next(t) {
			const step = stepRun(this.run, alone ? HANDS : hands(t), rules);
			this.run = step.run;
			return step;
		}
	};
}

/** `play` from tick `from` to before `to`; `each` told of every tick. */
export function go(play: Play, to: number, each?: (run: Run, t: number) => void, from = 0): Play {
	for (let t = from; t < to; t++) {
		play.ready(t);
		const { run } = play.next(t);
		each?.(run, t);
	}
	return play;
}

// ---- The clock ----

/** What of the colony's own a step spent its time on, ms. `reports` is within `sense`. */
export interface Parts {
	sense: number;
	/** The producers, looking for what happened. */
	reports: number;
	/** Attention, choices, and turning to look. What a choice has a Scout's older step do is not in it. */
	act: number;
	/** Working out what of it is to be heard (core's half: the page's is ./colony.bench.page). */
	cues: number;
}
export const noParts = (): Parts => ({ sense: 0, reports: 0, act: 0, cues: 0 });

/** `rules` with each of the colony's functions adding its time to `parts`; they do the same. */
export function timed(rules: RunRules, parts: Parts): RunRules {
	const { colony } = rules.scouts!;
	if (!colony) return rules;
	const on =
		<A extends readonly unknown[], R>(part: keyof Parts, f: (...args: A) => R) =>
		(...args: A): R => {
			const from = performance.now();
			const out = f(...args);
			parts[part] += performance.now() - from;
			return out;
		};
	const { curious, code } = colony;
	return {
		...rules,
		scouts: {
			...rules.scouts!,
			colony: {
				...colony,
				producers: colony.producers.map((p) => on('reports', p)),
				code: { ...code, sealed: on('sense', code.sealed) },
				...(curious
					? {
							curious: {
								...curious,
								code: {
									attending: on('act', (...args: Parameters<typeof curious.code.attending>) => {
										const all = curious.code.attending(...args);
										return all && { ...all, turned: on('act', all.turned) };
									}),
									cuesOf: on('cues', curious.code.cuesOf)
								}
							}
						}
					: {})
			}
		}
	};
}

/** The arms side by side. `again` is Directed once more: what it differs from Directed by is the machine's noise. */
export const COURSE = ['directed', 'again', 'senses', 'reference', 'parts'] as const;
/** What a trace takes (./colony.trace), by itself: it keeps so much that the collector would hold up the rest. */
export const TRACED = ['directed', 'reference', 'traced'] as const;
export type Course = (typeof COURSE | typeof TRACED)[number];

export interface Quantiles {
	readonly p50: number;
	readonly p95: number;
	readonly p99: number;
}
export function quantiles(all: readonly number[]): Quantiles {
	const sorted = [...all].sort((a, b) => a - b);
	const at = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? 0;
	return { p50: at(0.5), p95: at(0.95), p99: at(0.99) };
}

/** Which of a play's ticks its times are taken over. */
export const busy = (scene: BenchScene, t: number): boolean =>
	scene === 'flood' ? t >= FLOOD.from && t < FLOOD.to : t >= SETTLES;

export interface Timing {
	readonly steps: Readonly<Partial<Record<Course, Quantiles>>>;
	/** The same once a flood is long over: `AFTER` ticks at the end. */
	readonly after: Readonly<Partial<Record<Course, Quantiles>>>;
	readonly parts: Readonly<Record<keyof Parts | 'all', Quantiles>>;
	/** How each arm's run ended (`printOf`). */
	readonly ends: Readonly<Partial<Record<Course, string>>>;
}

/** A number of `text` (FNV-1a): that two runs came to the same. */
export function printOf(text: string): string {
	let h = 0x811c9dc5;
	for (let k = 0; k < text.length; k++) h = Math.imul(h ^ text.charCodeAt(k), 0x01000193) >>> 0;
	return `${h.toString(16).padStart(8, '0')}/${text.length}`;
}

const ARM_OF: Readonly<Record<Course, ColonyArm>> = {
	...{ directed: 'directed', again: 'directed', senses: 'senses' },
	...{ reference: 'reference', parts: 'reference', traced: 'reference' }
};

/** One repeat of `scene`: every arm a tick each, whoever goes first moving round with the tick and `repeat`. */
export function timeScene(
	scene: BenchScene,
	units: number,
	repeat = 0,
	lasts: number = LASTS,
	course: readonly Course[] = COURSE
): Timing {
	const parts = noParts();
	const plays = course.map((name) =>
		open({
			...{ scene, units, arm: ARM_OF[name] },
			...(name === 'parts' ? { wrap: (r) => timed(r, parts) } : {}),
			...(name === 'traced' ? { tells: true as const } : {})
		})
	);
	const traced = plays[course.indexOf('traced')];
	const trace = traced && recorder(traced.rules);
	const took = course.map((): number[] => []);
	const spent: Record<keyof Parts | 'all', number[]> = {
		...{ sense: [], reports: [], act: [], cues: [], all: [] }
	};
	for (let t = 0; t < lasts; t++)
		for (let n = 0; n < course.length; n++) {
			const k = (n + t + repeat) % course.length;
			const play = plays[k]!;
			play.ready(t);
			Object.assign(parts, noParts());
			const from = performance.now();
			const step = play.next(t);
			if (play === traced) trace!.after(step);
			took[k]!.push(performance.now() - from);
			if (course[k] !== 'parts') continue;
			for (const p of ['sense', 'reports', 'act', 'cues'] as const) spent[p].push(parts[p]);
			spent.all.push(parts.sense + parts.act + parts.cues);
		}
	const by = <T>(f: (k: number) => T) =>
		Object.fromEntries(course.map((name, k) => [name, f(k)])) as Partial<Record<Course, T>>;
	const counted = (all: readonly number[]) => quantiles(all.filter((_, t) => busy(scene, t)));
	return {
		steps: by((k) => counted(took[k]!)),
		after: by((k) => quantiles(took[k]!.slice(Math.max(lasts - AFTER, FORGOTTEN)))),
		parts: {
			...{ sense: counted(spent.sense), reports: counted(spent.reports) },
			...{ act: counted(spent.act), cues: counted(spent.cues), all: counted(spent.all) }
		},
		ends: by((k) => printOf(JSON.stringify(plays[k]!.run)))
	};
}

// ---- The counts: the same on any machine ----

export interface Counts {
	/** Occurrences put to an Invid, and how many of those came to a look along a line. The most in one tick beside each. */
	readonly asked: number;
	readonly askedMost: number;
	readonly looks: number;
	readonly looksMost: number;
	readonly told: number;
	/** Looks at the others round them: Directed's own, and the colony's on top. */
	readonly neighborLooks: { readonly directed: number; readonly reference: number };
	readonly chose: number;
	readonly cues: number;
	/** The most there ever were in the ledger, which has its own limits (`LIMITS`). */
	readonly pendingMost: number;
	readonly patchesMost: number;
	readonly dropped: Readonly<Record<string, number>>;
	/** Bytes of JSON, at their most: the ledger, all their minds, and what of those a page is sent. */
	readonly bytes: { readonly ledger: number; readonly minds: number; readonly page: number };
	/** Ticks after the flood until nothing of it was sensed, and until nobody had it in mind; null for no flood, -1 for not in this run. */
	readonly settledIn: { readonly senses: number; readonly minds: number } | null;
	readonly end: string;
}

const size = (x: unknown) => (x === undefined ? 0 : JSON.stringify(x).length);
const bare = ({ senses, attention, ...rest }: Scout) => (void [senses, attention], rest);

export function countScene(scene: BenchScene, units: number, lasts: number = LASTS): Counts {
	const looksAt = (arm: ColonyArm) => {
		const profile = createSwarmProfile();
		const play = open({ scene, units, arm, profile });
		return { profile, play };
	};
	const { profile: own, play: directed } = looksAt('directed');
	const { profile, play } = looksAt('reference');
	const n = { asked: 0, askedMost: 0, looks: 0, looksMost: 0, told: 0, chose: 0, cues: 0 };
	const most = { pending: 0, patches: 0, ledger: 0, minds: 0, page: 0 };
	let [sensedLast, mindedLast] = [0, 0];
	for (let t = 0; t < lasts; t++) {
		directed.ready(t);
		directed.next(t);
		play.ready(t);
		const was = play.run;
		const step = play.next(t);
		const { colony, scouts } = step.run;
		let [asked, looks] = [0, 0];
		for (const s of scouts!)
			// Asked again now, it is what they were told (`sensesOf`).
			sensesOf(s, colony!, play.rules, (_, sensed, missed) => {
				asked++;
				const seen = sensed?.by.some((c) => c === 'sight' || c === 'flash');
				// Sight and flash go by one line between them.
				const not =
					typeof missed === 'object' && (missed.sight === 'hidden' || missed.flash === 'hidden');
				if (seen || not) looks++;
			});
		n.asked += asked;
		n.looks += looks;
		n.askedMost = Math.max(n.askedMost, asked);
		n.looksMost = Math.max(n.looksMost, looks);
		n.told += scouts!.reduce((sum, s) => sum + (s.senses?.length ?? 0), 0);
		n.cues += step.invidCues?.length ?? 0;
		n.chose += scouts!.filter((s, k) => {
			const [had, has] = [was.scouts![k]!.attention, s.attention];
			return !!has?.doing && has.doing.since !== had?.doing?.since;
		}).length;
		if (scouts!.some((s) => s.senses)) sensedLast = t;
		if (scouts!.some((s) => s.attention?.focus)) mindedLast = t;
		most.pending = Math.max(most.pending, colony!.sealed.length + colony!.waiting.length);
		most.patches = Math.max(most.patches, colony!.patches.length);
		const plain = size(scouts!.map(bare));
		most.ledger = Math.max(most.ledger, size(colony));
		most.minds = Math.max(most.minds, size(scouts) - plain);
		most.page = Math.max(most.page, size(shown(scouts!, colony!.tick)) - plain);
	}
	const over = (last: number) => (last >= lasts - 1 ? -1 : Math.max(0, last + 1 - FLOOD.to));
	return {
		...n,
		neighborLooks: { directed: own.neighbors.views, reference: profile.neighbors.views },
		...{ pendingMost: most.pending, patchesMost: most.patches },
		dropped: play.run.colony!.dropped,
		bytes: { ledger: most.ledger, minds: most.minds, page: most.page },
		settledIn:
			scene === 'flood' && lasts > FLOOD.to
				? { senses: over(sensedLast), minds: over(mindedLast) }
				: null,
		end: printOf(JSON.stringify(play.run))
	};
}
