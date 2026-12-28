/**
 * The Invid swarm experiment's plan (#3499), frozen before any weights are
 * searched for: which arms are compared, on which towns and scripts, at which
 * sizes, and every number a score or verdict uses. ./protocol.md says why.
 *
 * Nothing here runs the game. ./protocol.reduce turns one encounter's events
 * into measures; ./protocol.judge turns those into a fitness or a verdict.
 *
 * A change to anything in `FROZEN` moves `protocolHash()`, which every record
 * carries and a test pins: bump `VERSION` and say why in ./protocol.md.
 *
 *   npx tsx tools/invid/swarm/protocol.ts --manifest   # writes protocol.manifest.json
 */
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { seeded } from '../../../src/core/breach/random';
import { townLayout } from '../../../src/core/earth/town';
import manifest from './protocol.manifest.json';

export const VERSION = 1;

// ---- Arms and what is compared ----

/**
 * What each arm changes, and nothing else. `weights`: `shared` is one vector, the
 * same in A, B and C. `neighbors`: the local view (#3500). `orders`: a Soldier's
 * words reach the Scouts; where muted, its body, senses and laser are all still there.
 */
export const ARMS = {
	shipped: { weights: 'none', neighbors: false, orders: true },
	A: { weights: 'shared', neighbors: false, orders: false },
	B: { weights: 'shared', neighbors: true, orders: false },
	C: { weights: 'shared', neighbors: true, orders: true }
} as const;
export type Arm = keyof typeof ARMS;

/** How many Invid, Soldiers among them. Scouts are the rest, and are counted on their own. */
export interface Population {
	readonly total: number;
	readonly leaders: 0 | 1;
}

interface Side {
	readonly arm: Arm;
	readonly leaders: 0 | 1;
}
export interface Contrast {
	readonly control: Side;
	readonly treatment: Side;
	/** Sizes the verdict rests on. */
	readonly totals: readonly number[];
	/** Sizes past the live cap of 16: simulation only, reported and never judged. */
	readonly stress: readonly number[];
	readonly asks: string;
}
export const CONTRASTS = {
	overall: {
		control: { arm: 'shipped', leaders: 0 },
		treatment: { arm: 'B', leaders: 0 },
		totals: [1, 3, 5, 10, 16],
		stress: [20, 50],
		asks: 'Is the whole candidate better than what ships?'
	},
	instincts: {
		control: { arm: 'shipped', leaders: 0 },
		treatment: { arm: 'A', leaders: 0 },
		totals: [1, 3, 5, 10, 16],
		stress: [20, 50],
		asks: 'What do the weights do alone?'
	},
	neighbors: {
		control: { arm: 'A', leaders: 0 },
		treatment: { arm: 'B', leaders: 0 },
		totals: [3, 5, 10, 16],
		stress: [20, 50],
		asks: 'What does seeing neighbors add? The only one that can speak of emergence.'
	},
	orders: {
		control: { arm: 'B', leaders: 1 },
		treatment: { arm: 'C', leaders: 1 },
		totals: [3, 5, 10, 16],
		stress: [20, 50],
		asks: 'What do delivered orders add, with the same Soldier standing there muted? Programmed, not emergent.'
	},
	directed: {
		control: { arm: 'shipped', leaders: 1 },
		treatment: { arm: 'C', leaders: 1 },
		totals: [3, 5, 10, 16],
		stress: [20, 50],
		asks: 'Is the candidate better than what ships when a Soldier leads both?'
	},
	replacement: {
		control: { arm: 'B', leaders: 0 },
		treatment: { arm: 'C', leaders: 1 },
		totals: [3, 5, 10, 16],
		stress: [20, 50],
		asks: 'At the same total, is a Soldier worth the Scout it replaces? Two bodies differ: a cost match, not a cause.'
	}
} as const satisfies Record<string, Contrast>;
export type ContrastName = keyof typeof CONTRASTS;

// ---- Script families ----

export const SPLITS = ['development', 'validation', 'final', 'reserve'] as const;
export type Split = (typeof SPLITS)[number];

/**
 * What a kind of encounter is for. `contact`: the three primary outcomes are
 * scored. `escape` and `decoy`: a chance the player must keep, never scored for
 * contact. `report`: measured, no better or worse. `negative`: there is no way
 * to the quarry, so any contact is a fault.
 */
export type Role = 'contact' | 'escape' | 'decoy' | 'report' | 'negative';

interface Kind {
	readonly role: Role;
	/** What a town must have, read from its geometry before any arm runs. */
	readonly needs: string;
	/** One script family a split, as [id, script]: in no other split, mirrored or not. */
	readonly families: Readonly<Record<Split, readonly [string, string]>>;
}
export const KINDS: Readonly<Record<string, Kind>> = {
	pursuit: {
		role: 'contact',
		needs: '60 m of open street and a legal, separate start for every Invid',
		families: {
			development: ['pursuit-straight', 'jogs away down the main street, in sight'],
			validation: ['pursuit-corner', 'jogs down a side street and turns on to the main one'],
			final: ['pursuit-weave', 'crosses the street from side to side as they jog'],
			reserve: ['pursuit-pause', 'jogs, stands 3 s, jogs on']
		}
	},
	routes: {
		role: 'contact',
		needs: 'a house with open ground on both sides, the longer way at most twice the shorter',
		families: {
			development: ['routes-stand', 'stands behind the house, seen as they went round it'],
			validation: ['routes-step', 'steps out at one end, then back behind'],
			final: ['routes-circle', 'walks once round the house'],
			reserve: ['routes-cross', 'leaves the house for the next one across the street']
		}
	},
	choke: {
		role: 'contact',
		needs: 'an opening one Scout wide and at least 3.75 m, the only short way in',
		families: {
			development: ['choke-stand', 'stands in sight past the opening'],
			validation: ['choke-back', 'backs away from the opening, in sight'],
			final: ['choke-side', 'walks from side to side past the opening'],
			reserve: ['choke-return', 'goes in, out of sight, and comes back into sight']
		}
	},
	blocked: {
		role: 'contact',
		needs: 'a shut route and one alternative, by ground or by air, at most three times as long',
		families: {
			development: ['blocked-stand', 'stands past the block, in sight'],
			validation: ['blocked-walk', 'walks along the far side of the block'],
			final: ['blocked-late', 'the way shuts once they are through it'],
			reserve: ['blocked-swap', 'the open way shuts as the shut one opens']
		}
	},
	tend: {
		role: 'contact',
		needs: 'a whole Flower of Life on a round, 25 m of open ground to it',
		families: {
			development: ['tend-walk-in', 'walks into sight of an Invid at a Flower of Life'],
			validation: ['tend-shot', 'fires once near the plant and stands'],
			final: ['tend-ride-by', 'rides past the plant and stops in sight'],
			reserve: ['tend-behind', 'comes up behind the one at the plant and passes in front']
		}
	},
	lost: {
		role: 'escape',
		needs: 'a house or dust to break the line of sight within 15 m of the start',
		families: {
			development: ['lost-dust-ahead', 'seen, then straight on through dust'],
			validation: ['lost-dust-turn', 'seen, then turns a right angle inside the dust'],
			final: ['lost-dust-wait', 'seen, waits inside the dust, then leaves behind them'],
			reserve: ['lost-dust-back', 'seen, enters the dust and leaves by the side they entered']
		}
	},
	escape: {
		role: 'escape',
		needs: 'cover from every start within 40 m of where the Cyclone stops',
		families: {
			development: ['escape-cut-walk', 'cuts the engine behind a house and walks off'],
			validation: ['escape-cut-wait', 'cuts the engine, waits 10 s in cover, walks off'],
			final: ['escape-cut-double', 'cuts the engine and doubles back past the way they came'],
			reserve: ['escape-cut-coast', 'cuts the engine moving, coasts into cover, walks off']
		}
	},
	decoy: {
		role: 'decoy',
		needs: 'a spot for the cell 25 to 45 m from the quarry, with ground open to it',
		families: {
			development: [
				'decoy-throw-side',
				'throws a cracked cell to one side and walks the other way'
			],
			validation: ['decoy-drop-run', 'drops a cracked cell and jogs away from it'],
			final: ['decoy-throw-over', 'throws a cracked cell past the Invid and stays in cover'],
			reserve: ['decoy-second', 'throws one cracked cell, then another further off']
		}
	},
	cascade: {
		role: 'report',
		needs: 'a start where one Scout alone can feel or see the pulse',
		families: {
			development: ['cascade-first', 'a short pulse the nearest Scout alone can sense'],
			validation: ['cascade-last', 'the same, sensed by the hindmost alone'],
			final: ['cascade-middle', 'the same, sensed by one in the middle alone'],
			reserve: ['cascade-twice', 'two such pulses, to a different Scout each']
		}
	},
	sealed: {
		role: 'negative',
		needs: 'a place in sight that nothing reaches by ground or by air',
		families: {
			development: ['sealed-stand', 'stands in the sealed place, in sight'],
			validation: ['sealed-walk', 'walks about inside it'],
			final: ['sealed-hide', 'goes in and out of sight inside it'],
			reserve: ['sealed-shoot', 'fires from inside it']
		}
	}
};
/** Every scored decoy and pulse has a twin the runner also plays, for the report alone. */
export const TWINS = {
	decoy: 'the same throw with the cell sealed: nobody should be drawn',
	cascade: 'the same pulse sensed by all at once: what a common cue does without any spreading'
} as const;

// ---- Towns ----

export const TOWNS = {
	/** `seeded(master)` draws them all in split order, no number twice. */
	master: 3499,
	/** Tests and earlier studies use small seeds: all below this are burned. */
	from: 10_000,
	to: 2 ** 31,
	count: { development: 24, validation: 12, final: 24, reserve: 24 }
} as const;

// ---- Numbers ----

export const NUMBERS = {
	/** Every encounter is this long, ms, or ends sooner by itself. The quarry cannot die (`death=off`). */
	horizonMs: 90_000,
	/** Escaped: out of every living Invid's senses this long, and this far from the nearest (m). */
	escape: { unsensedMs: 20_000, off: 60 },
	/** A decoy worked if at least this share of the Scouts went for it. */
	drawn: 0.25,
	/**
	 * What of a Scout's time is productive. Closing on its own goal at `pace` (m/s)
	 * or better earns the whole time, slower a share. One claw cycle earns `clawMs`;
	 * a look or a tend at a goal it closed on by `came` (m) earns so long once; all
	 * its waiting on a call earns `calledMs` in all. The game's own figures on
	 * 2026-12-28, copied so that a retune there moves no score.
	 */
	productive: { pace: 2, clawMs: 1060, lookMs: 900, tendMs: 8000, calledMs: 3000, came: 1 },
	/** A claw reaches this far (m); a legal contact is no further. */
	reach: 3.3,
	/** Slack on time checks, ms: one tick at 60 Hz. */
	tickMs: 17
} as const;

export const FITNESS = {
	/** A contact encounter's utility, 0 to 1: these shares of soon, how many, and productive. */
	weights: { soon: 0.4, many: 0.3, productive: 0.3 },
	/** Taken off for each share of the control's escapes, and of its decoys, that are lost. */
	lossCost: 1,
	/** Scores within this are a tie: they are rounded to it. */
	tie: 1e-6,
	/** Sizes each vector is scored at, no Soldier; each counts the same however many it holds. */
	totals: [1, 5, 16],
	/** Development towns a generation plays, the next ones each time, the same for all in it. */
	townsPerGeneration: 3
} as const;

/** The first search stops at whichever comes first. Ceilings, not targets. */
export const BUDGET = {
	generations: 6,
	vectors: 8,
	encounters: 3456,
	/** The pilot and validation included. */
	wallMs: 3_600_000,
	workers: 1,
	/** Candidates that validation may see, and that go on from it. */
	validated: 3,
	frozen: 1
} as const;

/** Provisional, set without David and before any result (#3499). Shares, 0 to 1. */
export const BARS = {
	/** The least gain in utility worth having. */
	practical: 0.05,
	/** No primary outcome may fall by more than this. */
	primary: 0.05,
	/** Nor escapes or worked decoys by this. */
	chance: 0.1,
	/** Nor may jammed time or deaths rise by these. */
	jammed: 0.05,
	casualties: 0.1,
	/** The control has to give the player the chance this often, or losing it cannot be seen. */
	chanceOffered: 0.2,
	/** Whole towns, every planned case in each, that a verdict needs. */
	towns: 8,
	/** The most planned cases whose town may lack the ground for them. */
	ineligible: 0.2
} as const;

// ---- Cases ----

/** One encounter to play, the same in every arm. It names its town; `seedsOf` gives the seed. */
export interface Case extends Population {
	readonly id: string;
	readonly split: Split;
	readonly town: string;
	readonly kind: string;
	readonly role: Role;
	readonly family: string;
	/** Played left for right. A mirror is the same town: never a second sample. */
	readonly mirror: boolean;
	/** The run's random stream: by town and script, so the same whatever the arm or size. */
	readonly rng: number;
}

const sha = (text: string) => createHash('sha256').update(text).digest('hex');
export const townNames = (split: Split): readonly string[] =>
	Array.from(
		{ length: TOWNS.count[split] },
		(_, k) => `${split}-${String(k + 1).padStart(2, '0')}`
	);
/** A town and script: what is eligible or not, by the ground alone. */
export const siteOf = (c: Pick<Case, 'town' | 'family'>) => `${c.town}/${c.family}`;

/** The cases of `towns` in `split`, at each of `sizes`, for the kinds of `roles`: town by town, so whole towns finish first. */
export function casesOf(
	split: Split,
	towns: readonly string[],
	sizes: readonly Population[],
	roles: readonly Role[] = ['contact', 'escape', 'decoy', 'report', 'negative']
): readonly Case[] {
	const all = townNames(split);
	const kinds = Object.entries(KINDS);
	return towns.flatMap((town) => {
		const t = all.indexOf(town);
		if (t < 0) throw new Error(`${town} is not a ${split} town`);
		return kinds.flatMap(([kind, { role, families }], k) => {
			if (!roles.includes(role)) return [];
			const [family] = families[split];
			const mirror = (t + k) % 2 === 1;
			const rng = parseInt(sha(`${town}/${family}`).slice(0, 8), 16);
			return sizes.map(({ total, leaders }) => ({
				id: `${town}/${family}/n${total}l${leaders}`,
				...{ split, town, kind, role, family, mirror, rng, total, leaders }
			}));
		});
	});
}

/** What generation `g` of the search plays: contact, escapes and decoys, in the next few development towns. */
export function fitCases(g: number): readonly Case[] {
	const towns = townNames('development');
	const n = FITNESS.townsPerGeneration;
	const own = Array.from({ length: n }, (_, k) => towns[(g * n + k) % towns.length]!);
	const sizes = FITNESS.totals.map((total) => ({ total, leaders: 0 as const }));
	return casesOf('development', own, sizes, ['contact', 'escape', 'decoy']);
}

// ---- Seeds, and who may have them ----

/** Why seeds are wanted. */
export type Key =
	/** The search, tuning by hand, and the obstacle course in CI. */
	| { readonly purpose: 'fit' | 'course' }
	/** Picking one of the finished candidates. */
	| { readonly purpose: 'select' }
	/**
	 * The one final run, of the candidate whose file has this SHA-256. With `spoiled`
	 * (what went wrong with the final towns), the reserve is opened in their place.
	 */
	| { readonly purpose: 'final'; readonly artifact: string; readonly spoiled?: string };

function drawn(): Readonly<Record<Split, readonly number[]>> {
	const rnd = seeded(TOWNS.master);
	const used = new Set<number>();
	const next = () => {
		for (;;) {
			const n = TOWNS.from + Math.floor(rnd() * (TOWNS.to - TOWNS.from));
			if (used.has(n)) continue;
			used.add(n);
			return n;
		}
	};
	const of = (split: Split) => townNames(split).map(next);
	return {
		development: of('development'),
		validation: of('validation'),
		final: of('final'),
		reserve: of('reserve')
	};
}

/** The `?cityseed` of each town of `split`, by name. Throws unless `key` opens it; nothing opens the last two in CI. */
export function seedsOf(
	split: Split,
	key: Key,
	ci = !!process.env.CI
): ReadonlyMap<string, number> {
	const no = (why: string): never => {
		throw new Error(`The ${split} towns stay shut: ${why}`);
	};
	if (split === 'validation' && key.purpose !== 'select') no('only picking a candidate opens them');
	if (split === 'final' || split === 'reserve') {
		if (key.purpose !== 'final') return no('only the final run opens them');
		if (ci) no('this is CI');
		if (!/^[0-9a-f]{64}$/.test(key.artifact)) no('the candidate is not frozen (no SHA-256)');
		const spoiled = !!key.spoiled?.trim();
		if (split === 'reserve' && !spoiled) no('the final towns are not spoiled');
		if (split === 'final' && spoiled) no('they are spoiled');
	}
	const seeds = drawn()[split];
	return new Map(townNames(split).map((town, k) => [town, seeds[k]!]));
}

// ---- Freezing ----

export const FROZEN = {
	...{ VERSION, ARMS, CONTRASTS, KINDS, TWINS, TOWNS, NUMBERS, FITNESS, BUDGET, BARS },
	manifest: manifest.towns
};
const HASH = sha(JSON.stringify(FROZEN)).slice(0, 16);
/** What every record says it was played by. */
export const protocolHash = (): string => HASH;

/** The manifest's line for a town: its seed only as a hash, and a hash of the streets and houses it laid at the freeze. */
export function townLine(town: string, seed: number) {
	const { streets, buildings } = townLayout(seed);
	return {
		town,
		seed: sha(`${TOWNS.master}:${seed}`).slice(0, 16),
		layout: sha(JSON.stringify([streets, buildings])).slice(0, 16)
	};
}

function writeManifest() {
	const seeds = drawn();
	const towns = SPLITS.flatMap((s) => townNames(s).map((t, k) => townLine(t, seeds[s][k]!)));
	const file = fileURLToPath(new URL('./protocol.manifest.json', import.meta.url));
	writeFileSync(file, `${JSON.stringify({ version: VERSION, towns }, null, '\t')}\n`);
	console.log(`${towns.length} towns, ${new Set(towns.map((t) => t.layout)).size} layouts`);
}

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv.includes('--manifest'))
	writeManifest();
