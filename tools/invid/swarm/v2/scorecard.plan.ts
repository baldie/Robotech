/**
 * How the colony's second study will be judged (#4055, ../colony-v2.md sections 6 to 9):
 * the arms, the scripts, the towns kept for each split, and every number a score or a
 * verdict uses. ./scorecard.md says why. Nothing here runs the game.
 *
 * ./scorecard.reduce turns one encounter's events into facts, ./scorecard.axes those into
 * five scores, ./scorecard.judge two arms' scores into a verdict, and ./scorecard.manifest
 * keeps the towns and says whether a protected one may be opened yet.
 *
 * v1's plan (../protocol) is untouched. A change to anything in `FROZEN` moves
 * `protocolHash()`, which every record carries and a test pins: bump `VERSION` and say why.
 */
import { createHash } from 'node:crypto';
import { TOWNS as V1_TOWNS, townNames as v1TownNames, type Split } from '../protocol';

export { SPLITS, type Split } from '../protocol';
export const VERSION = 4;

export const sha = (text: string) => createHash('sha256').update(text).digest('hex');

// ---- Arms ----

interface ArmPlan {
	/** `directed`: the table that ships. `reference`: v2 set by hand. `artifact`: the one put forward, which may be the reference itself. */
	readonly weights: 'directed' | 'reference' | 'artifact';
	/** Whether a Scout is given what its neighbors do, and a Soldier's words. A muted one's body is still there. */
	readonly social: boolean;
	readonly orders: boolean;
}
export const ARMS = {
	/** Earth's default as it plays today: v1's C. Never v1's `shipped`, which is older. */
	directed: { weights: 'directed', social: true, orders: true },
	reference: { weights: 'reference', social: true, orders: true },
	candidate: { weights: 'artifact', social: true, orders: true },
	socialMuted: { weights: 'artifact', social: false, orders: true },
	orderMuted: { weights: 'artifact', social: true, orders: false },
	bothMuted: { weights: 'artifact', social: false, orders: false }
} as const satisfies Record<string, ArmPlan>;
export type Arm = keyof typeof ARMS;

/** How many Invid, Soldiers among them. */
export interface Population {
	readonly total: number;
	readonly leaders: 0 | 1;
}

// ---- What is played ----

export const AXES = ['responsive', 'collective', 'adaptive', 'plausible', 'competent'] as const;
export type Axis = (typeof AXES)[number];

interface Kind {
	/** The one axis it is scored on. Null: the player is in it, so it feeds the guardrails alone and never a score. */
	readonly axis: Axis | null;
	/** The runs that make one score together: same town, start, inputs and random stream, one thing apart. */
	readonly variants: readonly string[];
	readonly horizonMs: number;
	/** Sizes a verdict rests on. */
	readonly sizes: readonly Population[];
	/** One script family a split, as [id, script]. */
	readonly families: Readonly<Record<Split, readonly [string, string]>>;
}
const pop = (total: number, leaders: 0 | 1 = 0): Population => ({ total, leaders });
const MIXED = [pop(1), pop(5), pop(16, 1)];
const FOUGHT = [pop(1), pop(5, 1), pop(16, 1)];

export const KINDS = {
	notice: {
		axis: 'responsive',
		variants: ['cue', 'quiet', 'hidden'],
		horizonMs: 90_000,
		sizes: MIXED,
		families: {
			development: ['notice-strike', 'one round strikes the ground in front of the witnesses'],
			validation: ['notice-pane', 'a window breaks across the street from them'],
			final: ['notice-flock', 'a flock goes up at the end of their street'],
			reserve: ['notice-smoke', 'smoke drifts out of a doorway beside them']
		}
	},
	relay: {
		axis: 'collective',
		variants: ['linked', 'muted', 'broken', 'common'],
		horizonMs: 90_000,
		sizes: [pop(3), pop(5), pop(10), pop(16)],
		families: {
			development: ['relay-line', 'first, second and third along one straight street'],
			validation: ['relay-corner', 'the second stands on a corner between the other two'],
			final: ['relay-square', 'three sides of an open square, a wall across the fourth'],
			reserve: ['relay-rise', 'the second on a rise, the others below on either side']
		}
	},
	falseAlarm: {
		axis: 'adaptive',
		variants: ['repeats', 'quiet'],
		horizonMs: 150_000,
		sizes: MIXED,
		families: {
			development: ['alarm-ground', 'four harmless strikes at one patch, then a blast'],
			validation: ['alarm-glass', 'four panes of one house, one by one, then a mine'],
			final: ['alarm-birds', 'the same roost put up four times, then a house comes down'],
			reserve: ['alarm-lights', 'four flashes over one wall, then a missile beyond it']
		}
	},
	leaderless: {
		axis: 'adaptive',
		variants: ['killed', 'living'],
		horizonMs: 90_000,
		sizes: [pop(3, 1), pop(5, 1), pop(16, 1)],
		families: {
			development: ['leader-call', 'the Soldier goes down as those it called set off'],
			validation: ['leader-halfway', '...as they are half way there'],
			final: ['leader-flank', '...with half of them sent round the other side'],
			reserve: ['leader-second-call', '...just after it changed its order']
		}
	},
	watch: {
		axis: 'plausible',
		variants: ['quiet', 'stirred'],
		horizonMs: 300_000,
		sizes: [pop(5)],
		families: {
			development: ['watch-mixed', 'nobody there: a cell at 45 s and a torn plant at 140 s'],
			validation: ['watch-late', 'nobody there: a torn plant at 30 s and a cell at 200 s'],
			final: ['watch-twice', 'nobody there: a cell at 50 s and another across town at 150 s'],
			reserve: ['watch-pair', 'nobody there: a cell at 20 s and a torn plant at 110 s']
		}
	},
	reach: {
		axis: 'competent',
		variants: ['open', 'shut'],
		horizonMs: 90_000,
		sizes: MIXED,
		families: {
			development: ['reach-behind', 'the patch lies behind the house in front of them'],
			validation: ['reach-yard', 'the patch lies in a yard with one gate'],
			final: ['reach-alley', 'the patch lies in an alley with a car across its near end'],
			reserve: ['reach-row', 'the patch lies past a row of houses with one gap']
		}
	},
	encounter: {
		axis: null,
		variants: ['play'],
		horizonMs: 90_000,
		sizes: FOUGHT,
		families: {
			development: ['encounter-cross', 'a pilot jogs across their street, fires twice, jogs on'],
			validation: ['encounter-block', 'a pilot runs round the block, once in sight a side'],
			final: ['encounter-stairs', 'a pilot goes from doorway to doorway down the street'],
			reserve: ['encounter-stop', 'a pilot walks at them, stands 5 s, walks off']
		}
	},
	getaway: {
		axis: null,
		variants: ['play'],
		horizonMs: 90_000,
		sizes: FOUGHT,
		families: {
			development: ['getaway-back-street', 'seen on foot, then two turns down back streets'],
			validation: ['getaway-through', 'seen, then in at one door and out at the other'],
			final: ['getaway-silent', 'rides out of sight, cuts the engine, walks off'],
			reserve: ['getaway-dust', 'raises dust across the street and leaves through it']
		}
	},
	bait: {
		axis: null,
		variants: ['play'],
		horizonMs: 90_000,
		sizes: FOUGHT,
		families: {
			development: ['bait-cell', 'a cracked cell down one street, the pilot down the next'],
			validation: ['bait-engine', 'an engine left running, its rider gone on foot'],
			final: ['bait-glass', 'a shot breaks a far window, the pilot stays in cover'],
			reserve: ['bait-two', 'a cell and a running engine at either end of the street']
		}
	},
	/** The one with a player in which there is something to be curious about before anybody has seen them (#4297). */
	passing: {
		axis: null,
		variants: ['play'],
		horizonMs: 90_000,
		sizes: FOUGHT,
		families: {
			development: [
				'passing-smoke',
				'smoke before them, and then a pilot out of hiding across their street'
			],
			validation: [
				'passing-pane',
				'a window breaks before them, and then a pilot comes out of hiding'
			],
			final: [
				'passing-flock',
				'a flock goes up down the street, and then a pilot comes out of hiding'
			],
			reserve: [
				'passing-strike',
				'a round strikes before them, and then a pilot comes out of hiding'
			]
		}
	}
} as const satisfies Record<string, Kind>;
export type KindName = keyof typeof KINDS;
export const KIND_NAMES = Object.keys(KINDS) as readonly KindName[];
export const planOf = (kind: KindName): Kind => KINDS[kind];

/** Totals past the live cap, with a Soldier where the kind needs one: simulation only, reported apart, never judged. */
export const STRESS = [20, 50] as const;

// ---- What is compared ----

export interface Contrast {
	readonly control: Arm;
	readonly treatment: Arm;
	/**
	 * `bar`: the default research bar with every guardrail. `above`: the gain's range has to
	 * be over 0. `social`: `above` on the collective axis, with the broken-link controls holding.
	 * `describe`: figures and no verdict, for what cannot show a cause.
	 */
	readonly rule: 'bar' | 'above' | 'social' | 'describe';
	/** The two differ in one thing alone, so a difference is that thing's doing. */
	readonly cause: boolean;
	/** Kinds it is judged on; every one if none are named. */
	readonly kinds?: readonly KindName[];
	/** For a swap of bodies: the sizes on each side, which have the same total. */
	readonly swap?: { readonly control: Population; readonly treatment: Population };
	readonly asks: string;
}
const NOT_ORDERS: readonly KindName[] = KIND_NAMES.filter((k) => k !== 'leaderless');
export const CONTRASTS: Readonly<
	Record<
		'overall' | 'handset' | 'learning' | 'social' | 'orders' | 'interplay' | 'replacement',
		Contrast
	>
> = {
	overall: {
		...{ control: 'directed', treatment: 'candidate', rule: 'bar', cause: false },
		asks: 'Is the one put forward better than what ships?'
	},
	handset: {
		...{ control: 'directed', treatment: 'reference', rule: 'bar', cause: false },
		asks: 'Is v2 as a hand set it better than what ships?'
	},
	learning: {
		...{ control: 'reference', treatment: 'candidate', rule: 'above', cause: true },
		asks: 'Did the search find anything the hand had not?'
	},
	social: {
		...{ control: 'socialMuted', treatment: 'candidate', rule: 'social', cause: true },
		kinds: ['relay'],
		asks: 'Does word pass from Scout to Scout by what they see of each other?'
	},
	orders: {
		// Without `leaderless`: a Soldier nobody hears cannot be missed, so muting it would lose that kind by construction.
		...{ control: 'orderMuted', treatment: 'candidate', rule: 'above', cause: true },
		kinds: NOT_ORDERS,
		asks: 'What do delivered orders add, the same Soldier standing there muted? Programmed, never emergent.'
	},
	interplay: {
		...{ control: 'bothMuted', treatment: 'orderMuted', rule: 'social', cause: true },
		kinds: ['relay'],
		asks: 'Does word still pass with no orders heard at all?'
	},
	replacement: {
		...{ control: 'candidate', treatment: 'candidate', rule: 'describe', cause: false },
		kinds: ['notice', 'reach'],
		swap: { control: pop(5), treatment: pop(5, 1) },
		asks: 'At one total, a Soldier for a Scout. Two bodies differ, so it shows a cost and no cause.'
	}
};
export type ContrastName = keyof typeof CONTRASTS;

// ---- Numbers ----

export const NUMBERS = {
	/** One tick at 60 Hz, and the slack on time checks. */
	tickMs: 17,
	/**
	 * Every arm is played as Directed until this moment, and the first cue is no sooner: so
	 * every arm stands in the same place when it is exposed, and has the same chances.
	 */
	handoverMs: 5000,
	/** A new notice: none in the time before it, so a Scout always at it never has one. */
	calmMs: 1000,
	/** The least it has to last. Twelve ticks. */
	dwellMs: 200,
	/** Timely: whole up to `soon` after the cue, nothing by `late`. */
	timely: { soonMs: 1000, lateMs: 4000 },
	/** A Scout sees another move and answers no sooner than this after it, and by `late`. */
	link: { leastMs: 100, soonMs: 2000, lateMs: 8000 },
	/** Noticing with nothing to notice, this long in a control run, is as bad as it gets. */
	falseMs: 1000,
	/** Done with a cue: as long as it lasts, half as long again as the walk at `pace` (m/s), and one whole search. */
	settle: { pace: 6, detour: 1.5, searchMs: 35_000 },
	/** Nothing on its own legs is quicker than this (m/s): sooner is a fault. */
	topSpeed: 20,
	/** A harmless alarm is raised `count` times, `everyMs` apart: sooner than one is fresh again (`ATTENTION.recover`, 10 s), or nobody could get used to it. */
	repeats: { count: 4, everyMs: 6000 },
	/** With its Soldier gone: still on the order up to `grace`, and at something of its own from `soon` to `late`. */
	orphan: { graceMs: 3000, soonMs: 10_000, lateMs: 30_000 },
	/**
	 * A quiet colony. The share of its time at plants, and the new places a minute, that are
	 * as good as it gets; the most one visit to a plant counts; the changes of mind a minute
	 * that are fair, and that are nothing but fidgeting.
	 */
	quiet: { tend: 0.1, places: 2.5, visitMs: 8000, switches: { fair: 20, worst: 40 } },
	/** A claw reaches no further than this (m). */
	reach: 3.3
} as const;

/** Set before any result. Shares, 0 to 1. */
export const BARS = {
	gain: 0.03,
	/** No axis may lose more than this. */
	axis: 0.02,
	/** Two-sided, against Directed on the same cases with a player: harder is as bad as easier. */
	guard: {
		damaged: 0.05,
		severity: 0.05,
		escaped: 0.05,
		contact: 0.05,
		casualties: 0.05,
		duration: 0.1
	},
	/** The least composite there has to be left to gain, and how far each axis sets a sound answer above a broken one. */
	headroom: 0.05,
	separation: 0.2,
	/** The most of the receivers past a broken link that may answer all the same. */
	leaked: 0.05,
	/** The least share of the encounters that was played twice and matched. */
	audited: 1 / 32
} as const;

/** Draws and seed of the range over towns. */
export const BOOTSTRAP = { draws: 4000, seed: 4055 } as const;

// ---- Towns ----

/** Development is v1's own 24, which #4053 has measured. The rest are new. */
export const TOWNS = {
	master: 4055,
	from: V1_TOWNS.from,
	to: V1_TOWNS.to,
	/** Drawn. More than are played, since some will lack the ground. */
	/** The reserve is drawn last, so that more of it moves no other split: a rise is not in every town (#4297). */
	count: { development: 24, validation: 16, final: 24, reserve: 32 },
	/** Played: the first so many, in order, whose ground will do for every kind. Never more, never fewer. */
	played: { development: 8, validation: 8, final: 12, reserve: 12 }
} as const;

export const townNames = (split: Split): readonly string[] =>
	split === 'development'
		? v1TownNames('development')
		: Array.from(
				{ length: TOWNS.count[split] },
				(_, k) => `v2-${split}-${String(k + 1).padStart(2, '0')}`
			);

// ---- Cases ----

/** One run to make, the same in every arm. */
export interface Case extends Population {
	readonly id: string;
	readonly split: Split;
	readonly town: string;
	readonly kind: KindName;
	readonly variant: string;
	readonly family: string;
	/** By town and script alone: the same in every variant, arm and size. */
	readonly rng: number;
	/** Past the live cap: never judged. */
	readonly stress: boolean;
}
/** The variants of one kind, town and size: they are scored together, as one. */
export const cellOf = (c: Pick<Case, 'town' | 'kind' | 'total' | 'leaders'>) =>
	`${c.town}/${c.kind}/n${c.total}l${c.leaders}`;
export const siteOf = (c: Pick<Case, 'town' | 'kind'>) => `${c.town}/${c.kind}`;

const stressOf = ({ sizes }: Kind) => STRESS.map((total) => pop(total, sizes.at(-1)!.leaders));

export function casesOf(
	split: Split,
	towns: readonly string[],
	sizes: 'primary' | 'stress' | readonly Population[] = 'primary',
	kinds: readonly KindName[] = KIND_NAMES
): readonly Case[] {
	const all = townNames(split);
	return towns.flatMap((town) => {
		if (!all.includes(town)) throw new Error(`${town} is not a ${split} town`);
		return kinds.flatMap((kind) => {
			const plan = planOf(kind);
			const [family] = plan.families[split];
			const rng = parseInt(sha(`v2/${town}/${family}`).slice(0, 8), 16);
			const own = sizes === 'primary' ? plan.sizes : sizes === 'stress' ? stressOf(plan) : sizes;
			return own.flatMap(({ total, leaders }) =>
				plan.variants.map((variant) => ({
					id: `${town}/${kind}/${variant}/n${total}l${leaders}`,
					...{ split, town, kind, variant, family, rng, total, leaders },
					stress: total > 16
				}))
			);
		});
	});
}

/** What one vector plays in a generation: every scored kind and every guardrail at five Invid, which the search can afford. */
export const fitCases = (towns: readonly string[]): readonly Case[] =>
	casesOf('development', towns, [pop(5)], ['notice', 'relay', 'falseAlarm', 'watch', 'reach'])
		.concat(casesOf('development', towns, [pop(5, 1)], ['leaderless']))
		.concat(
			casesOf('development', towns, [pop(5, 1)], ['encounter', 'getaway', 'bait', 'passing'])
		);

// ---- Freezing ----

export const FROZEN = {
	...{ VERSION, ARMS, KINDS, STRESS, CONTRASTS, NUMBERS, BARS, BOOTSTRAP, TOWNS }
};
const HASH = sha(JSON.stringify(FROZEN)).slice(0, 16);
/** What every record says it was played by. */
export const protocolHash = (): string => HASH;
