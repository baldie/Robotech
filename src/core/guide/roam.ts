/**
 * The intruder loose in Macross City (#411). David, 2026-12-09: "have the
 * intruder wander around the city. It will randomly shoot at buildings, and
 * cause havoc. Intruder is not afraid of you if you're on foot. It might even
 * come after you."
 *
 * The opening act is guide/lead's: it leads the arrival down the boulevard.
 * Once that is over (the route run out, or the player out of Fighter: landed
 * in Guardian or Battloid, or out on foot) it roams, and this module steps it.
 *
 * What it does is chosen by the same brain as the space intruder (core/ai: a
 * tree with a utility scorer inside, deciding at 10 Hz with commitment), from
 * the city's own table (ai/behaviour CITY_BEHAVIOUR), which the AI behaviour
 * editor (#286) edits like the space one:
 * - wander: it roams the street grid, intersection to intersection, at a
 *   height that clears the gantries, the highway and the skybridges;
 * - havoc: it slows and shoots up the buildings that front its street, in
 *   bursts with pauses: its pulse guns, and once a spell its impact cannons.
 *   Its guns heat (`ammo` falls); it roams on while they cool, and does it
 *   again two or three blocks on: a spell on the way somewhere, never a camp
 *   (#691);
 * - wary: badly hurt, it breaks off from a Veritech it has spotted, backing
 *   off down the streets and holding its fire. Only the kinds that fall back
 *   do (#2940, guide/fallback `breaksOff`); the others have no such action
 *   (#2988, `neverRuns`);
 * - hunt: a pilot on foot in the open, close enough, and in the mood (`whim`),
 *   and it comes after them: it stops square on first (the telegraph), then
 *   walks its fire in from wide, burst by burst, with room between bursts to
 *   run for a door or the Veritech. A pilot under a roof or far off, and it
 *   gives up. A Veritech it has spotted, it charges whatever its mood (#585):
 *   faster, holding further off, climbing toward a Fighter, and walking its
 *   fire in the same way, from where it last had the machine.
 *
 * Canon.md: it is a Female Power Armor; its guns are the suit's two tri-barrel
 * laser pulse guns and two impact cannon. Without death (#441) nothing it
 * fires hurts the player, and it never lands closer than `nearest`; with it
 * on (core/death deadlyRoam) the hunt walks all the way in, and its rounds
 * and shells hit what they pass (core/run reckon).
 *
 * Its fire lands on the city the way the player's does: main.ts hands every
 * round and shell to the same street hit (glass #363, props #224, the
 * buildings' sounds #225), so they follow on their own.
 *
 * Engine-free and deterministic: a seeded generator in the state, no clock.
 * Taste call (taste:pacing): every number in ROAM is a guess, not yet seen by
 * David. `?roam=off` keeps it on its route as before (a debug kill switch).
 */
import {
	createBrain,
	defaultBrainTuning,
	stepBrain,
	type Brain,
	type BrainTuning
} from '../ai/brain';
import { CITY_ACTIONS, CITY_BEHAVIOUR, type CityAction } from '../ai/behaviour';
import type { Node } from '../ai/tree';
import { curve, scoreTable, type Behaviour, type Situation } from '../ai/utility';
import type { CityLayout, Rect } from '../city/layout';
import { closedEdges, edgeKey, openNode } from '../city/ways';
import type { Partition } from '../city/interior';
import { glazingOf, holds, type Glazed } from '../city/windowSight';
import { roomAir } from '../city/bunker';
import { Panes } from '../city/glass';
import { roundEnd, type RoundEnd, type Windows } from './glassRounds';
import { decksOf, type Decks } from '../city/decks';
import { cityDecks, deckBoxes } from '../world/structure';
import { localTop, raycast, type Box } from '../collision/proxy';
import { LAYER, SOLID } from '../world/layers';
import { localeOf } from '../world/locale';
import { view, type World, type WorldBox } from '../world/world';
import { OPEN_BOUNDS } from '../world/bounds';
import { occluders as occludersOf, overFloor, ray, type Occluders } from '../world/occlusion';
import { healthFraction, isDown } from '../combat/damage';
import {
	add,
	clamp,
	decay,
	dot,
	length,
	rotateVector,
	slerp,
	sub,
	type Quat,
	type Vec3
} from '../math';
import { FOE_MUZZLES, muzzleAt, rauMuzzles } from '../foes/muzzles';
import { rauAttitude } from '../foes/rauRig';
import { FOE_LOOKS, foeModel, type FoeModelId, type PodTuning } from '../foes/pods';
import { lookRotation } from '../mission/sequencer';
import { aimedOver, inCone, missScale, overPilot, overTop } from './aimCone';
import { segmentDistance } from '../death/death';
import type { Lead, Walker } from './lead';
import type { Role } from '../waves/waves';
import {
	ALERT,
	clearLine,
	createAlert,
	sees,
	sightLine,
	stepAlert,
	type Alert,
	type AlertTuning,
	type Noise
} from './alert';
import { CREAK_IDLE, stepCreak, turnRate, type Creak } from './creak';
import type { MindState } from '../mind/learned';
import { airStep, lowAhead, refill, type Boosters, type LowAt } from '../mind/boosters';
import { SKILLS, skilled, type Skills } from './skill';
import { HIGHGROUND, createPerch, highOf, stepPerch, type Highs, type Perch } from './highground';
import { streetField, streetsTo } from './wayfind';
import {
	FOOTWORK,
	createFooting,
	footOf,
	freeHalf,
	keepShot,
	markOf,
	stepFooting,
	type Footing,
	type Footworks
} from './footwork';
import {
	FALLBACK,
	breaksOff,
	createRetreat,
	fallOf,
	hiding,
	neverRuns,
	running,
	shieldNow,
	stepRetreat,
	withdrawing,
	type Fallbacks,
	type Retreat
} from './fallback';
import { decide, type Experiment, type Decision } from './regultLab';
import {
	createEngagement,
	rememberGen3,
	stepEngagement,
	type Engagement,
	type Gen3Choice,
	type Move
} from './regultGen3';
import { WORLD_NOISE, heedOf, type WorldNoiseTuning } from './worldNoise';
import { FLANK, flankOf, stepFlank, type Flank, type Flanks } from './flank';
import { RETELL, retellOf, tellOf, type Retells } from './retell';
import { SPACING, TURN_IN, fileLat, spacerOf, stepFile, type File, type Spacings } from './spacing';
import { MIDTURN, turnerOf, turnsBack, type MidTurns } from './midturn';
import { SEARCH, searchGoal, searcherOf, stepSearch, type Search, type Searches } from './search';
import {
	BUILDING_SEARCH,
	buildingEvidenceOf,
	buildingSearchGoal,
	stepBuildingSearch,
	type BuildingSearch
} from './buildingSearch';
import {
	CORNERS,
	CORNER_DEPTH_STEP,
	CORNER_THERE,
	cornerOf,
	createPeek,
	peeking,
	stepPeek,
	type Corner,
	type CornerAt,
	type Corners,
	type Peek
} from './corner';
import { FOE_SHIELDS } from '../combat/foeShield';
import { standingCars } from '../city/dressing';
import {
	TACTICS,
	createTactic,
	stepTactic,
	tactical,
	toRect,
	type Mark,
	type Plan,
	type Tactic,
	type TacticsTuning
} from './tactics';

export const ROAM = {
	/**
	 * Height it flies at over the street, by action, metres: its 17 m of body
	 * (Canon.md) clear of the gantries (25.4 m), the highway (27 m) and the
	 * skybridges (28 m and under), under the taller towers either side.
	 */
	height: { wander: 52, havoc: 48, wary: 72, hunt: 44 } satisfies Record<CityAction, number>,
	/**
	 * Ground speed by action, m/s: a prowl, a slow drift on down its street
	 * while it shoots (havoc is a spell on the way somewhere, #691: stopped
	 * dead, it read as a camp), a back-off, a stalk.
	 */
	speed: { wander: 32, havoc: 12, wary: 60, hunt: 20 } satisfies Record<CityAction, number>,
	/** m/s², along the street, and m/s up or down. */
	accel: 28,
	climb: 12,
	/** Seconds to turn to face where it is going, or what it shoots at. */
	turnTau: 0.35,
	/** It has reached an intersection inside this, metres. */
	arrive: 4,
	/** Joining the grid from off it: below this height it climbs first, clear of every roof. */
	clear: 190,

	/** The pulse guns: ms between rounds, rounds a burst, m/s. */
	roundMs: 70,
	burstRounds: 10,
	roundSpeed: 1100,
	/** The impact cannon: a pair, on this burst of each havoc spell, m/s. */
	cannonBurst: 2,
	shellSpeed: 800,

	/** Havoc: ms between bursts, least and most. */
	gapMs: [500, 1100] as const,
	/**
	 * Heat a burst costs (`ammo` 0-1), and what it sheds a second: about four
	 * bursts a spell (some six seconds), then some fifteen seconds to cool,
	 * which it spends roaming: two or three blocks on before the next (#691).
	 */
	burstHeat: 0.26,
	cool: 0.06,
	/** Buildings it shoots at: this near and far, horizontally, metres. */
	reach: [30, 200] as const,
	/** A building fronts its street inside this of the street's edge. */
	front: 40,
	/** A burst walks this far along the wall (m), and this far up or down. */
	sweep: 14,
	rise: 5,

	/** Wary: it backs off from a Veritech inside this, metres. */
	standoff: 450,
	/**
	 * Its roaming drifts back toward the player past this, metres: a pilot on
	 * foot, or a Veritech (well beyond `standoff`), so the havoc stays where
	 * the player can see it and a pilot stays within a hunt's reach.
	 */
	prowl: 380,
	prowlArmed: 750,

	/** Hunt: it hovers square on this long before it fires (the telegraph), ms. */
	telegraphMs: 1600,
	/** ...closes to this and holds, metres. */
	stalk: 110,
	/** ...and fires a burst every this many ms. */
	huntGapMs: 1300,
	/** The first burst lands this wide of the pilot; each next one this much closer; never closer than `nearest`. */
	firstMiss: 26,
	missStep: 5,
	nearest: 3.5,
	/** A burst walks in this far, toward the pilot, metres. */
	walk: 8,

	/**
	 * Hunting a Veritech it has spotted (#585): it charges at this ground
	 * speed (m/s), without the stop it makes for a pilot on foot, holds this
	 * far off (m), climbs toward a Fighter up to this height (m), and its
	 * rounds fly this far past where they were aimed (m), as rounds at
	 * something in the air must.
	 */
	charge: { speed: 46, stalk: 170, ceiling: 160, past: 300 },

	/**
	 * The boss flies higher (#1331, split from #1289; David, 2026-12-13): her
	 * heights by action, her join height (`clear`) and her climb toward a
	 * Fighter (`ceiling`), in place of the three above for role `boss`. Up in
	 * the clear air over the tallest roofs (city/layout MAX_TOP, 202 m) and
	 * well under the ceiling's girders (422 m), so she stays in the hold, in
	 * reach of your guns and on the radar (a plan scope: height never hides a
	 * foe). A taste guess (pacing), not yet seen by David.
	 */
	boss: {
		height: { wander: 120, havoc: 96, wary: 150, hunt: 80 } satisfies Record<CityAction, number>,
		clear: 260,
		ceiling: 320
	},

	/** Its mood: a new one every this many ms, least and most, eased in over `whimTau` s. */
	whimMs: [6000, 12000] as const,
	whimTau: 2,

	/**
	 * A battle pod on its legs (#448, Lead `walker`): it keeps the street,
	 * `stand` metres up, and jumps on its sole thrusters now and then (the
	 * database: its legs "advance or jump quickly past most obstacles").
	 * Ground speeds by action and charging (m/s), well under the 282 km/h top
	 * (Canon.md); the fall's pull and its fastest fall (its thrusters brake
	 * it, m/s², m/s); a jump's lift (m/s); ms between jumps while it walks,
	 * and while it backs off or charges.
	 */
	legs: {
		speed: { wander: 24, havoc: 8, wary: 40, hunt: 16 } satisfies Record<CityAction, number>,
		charge: 36,
		gravity: 24,
		fall: 50,
		hop: 26,
		hopMs: [5000, 11000] as const,
		urgentHopMs: [1800, 4000] as const
	}
} as const;

/**
 * `nearest` is a number, not 3.5: death (#441) walks the hunt's fire all the
 * way in. The skill levers (#909, guide/skill) are numbers too.
 */
export type RoamTuning = Omit<
	typeof ROAM,
	| 'nearest'
	| 'telegraphMs'
	| 'firstMiss'
	| 'missStep'
	| 'huntGapMs'
	| 'height'
	| 'clear'
	| 'charge'
	| 'boss'
	| 'burstRounds'
	| 'speed'
	| 'accel'
	| 'turnTau'
	| 'legs'
> & {
	/** Numbers, not literals: an endless foe's edge quickens them (#1953, guide/skill `CLIMB`). */
	readonly speed: Readonly<Record<CityAction, number>>;
	readonly accel: number;
	readonly turnTau: number;
	readonly legs: Omit<(typeof ROAM)['legs'], 'speed' | 'charge'> & {
		readonly speed: Readonly<Record<CityAction, number>>;
		readonly charge: number;
	};
	/** A number, not 10: a grunt's burst is its own (#1390, guide/skill). */
	readonly burstRounds: number;
	readonly height: Readonly<Record<CityAction, number>>;
	readonly clear: number;
	readonly charge: { readonly [K in keyof (typeof ROAM)['charge']]: number };
	/** The boss's heights (#1331); absent or null, she flies a flyer's. */
	readonly boss?: {
		readonly height: Readonly<Record<CityAction, number>>;
		readonly clear: number;
		readonly ceiling: number;
	} | null;
	readonly nearest: number;
	readonly huntGapMs: number;
	readonly telegraphMs: number;
	readonly firstMiss: number;
	readonly missStep: number;
};

/** An axis-aligned volume (`x0..x1`, `y0..y1`, `z0..z1`) of an underground room, such as a bunker (#1074). */
export interface ShelterRoom extends Rect {
	readonly y0: number;
	readonly y1: number;
}

/** A building as it reads it: the lot, the roof's height, and its boxes (what rounds land on). */
export interface RoamBuilding {
	readonly lot: Rect;
	readonly top: number;
	readonly boxes: readonly Box[];
	/** A depot (#1955): a bunker no foe sets out to bring down. Rounds at a pilot by it still fly. */
	readonly bunker?: true;
}

/** The street grid it roams and the buildings it shoots at. */
export interface RoamWorld {
	/** x of every street that runs along z, ascending, and their widths. */
	readonly xs: readonly number[];
	readonly xw: readonly number[];
	/** z of every street that runs along x, ascending, and their widths. */
	readonly zs: readonly number[];
	readonly zw: readonly number[];
	readonly buildings: readonly RoamBuilding[];
	readonly seed: number;
	/** Its place's edges (core/world/locale), short of a window wall's frame: a foe past the last street keeps inside them. */
	readonly edges: Rect;
	/** The buildings whose lot, grown by `GRID_PAD`, touches each `GRID` m cell: a lookup, not a sweep. */
	readonly grid: ReadonlyMap<number, readonly number[]>;
	/** The runs of street a superblock built over (#664, city/ways closedEdges): never walked. */
	readonly closed?: ReadonlySet<number>;
	/**
	 * Each building's parts as its eyes read their windows (#731, city/windowSight),
	 * `[building][part]` beside `buildings`; absent with `?windowsight=off`, and
	 * every building is a solid box to sight.
	 */
	readonly glazing?: readonly (readonly Glazed[])[];
	/**
	 * The walls between a building's rooms, which stop a look in at its window (#4293): the
	 * Earth town's (core/earth/scout `scoutWorld`). Absent: a window shows all there is behind it.
	 */
	readonly rooms?: (building: number) => readonly Partition[];
	/**
	 * The city's panes of glass (#1391, city/glass Panes), found on demand: which
	 * pane a round meets on a facade. Built beside `glazing`; absent with it.
	 */
	readonly panes?: Panes;
	/**
	 * What stands low on the street (#770): the parked cars, the terraces'
	 * retaining walls, anything solid from the street up to `LOW_TOP`, as
	 * flat rects with their tops, for a pod that hovers over them. Absent: none.
	 */
	readonly lows?: Lows;
	/**
	 * The decks over the street (#934, city/decks): the bridges', the
	 * highway's, the tram's. They stop its rounds and its looks from either
	 * side, as a wall does. Absent: none.
	 */
	readonly decks?: Decks;
	/**
	 * The parked cars (#910, city/dressing parkedCars): where each stands, for
	 * the boss to smash where it thinks you hide. Absent: none.
	 */
	readonly cars?: readonly Vec3[];
	/**
	 * Each building's parts as `shelterOf` reads their shapes and roofs (`windowSight` `holds`).
	 * Always built by `roamWorld` regardless of `?windowsight=off`, kept off `RoamBuilding` so
	 * `roam.buildings` keeps its #971 golden shape.
	 */
	readonly shelterParts?: readonly (readonly Glazed[])[];
	/** Each bunker depot's underground room (#1074), keyed by building index. */
	readonly bunkerRooms?: ReadonlyMap<number, ShelterRoom>;
	/**
	 * The city's one box set indexed for fire and sight (#971 S2,
	 * core/world/occlusion): what its rounds, shells and looks stop on.
	 */
	readonly occluders: Occluders;
}

/** Low things by `GRID` m cell (#770): each rect, and its top. */
export interface Lows {
	readonly rects: readonly { x0: number; x1: number; z0: number; z1: number; top: number }[];
	readonly grid: ReadonlyMap<number, readonly number[]>;
}

/** The tallest a thing standing on the street may be and still count as low, metres (#770). */
export const LOW_TOP = 16;

const GRID = 64;
const GRID_PAD = 30;
const cell = (x: number, z: number) =>
	(Math.floor(x / GRID) + 1024) * 4096 + (Math.floor(z / GRID) + 1024);

/** The low things among `boxes` (#770): standing on the street, no taller than `LOW_TOP`. */
export function lowsOf(boxes: readonly Box[]): Lows {
	const rects: { x0: number; x1: number; z0: number; z1: number; top: number }[] = [];
	const grid = new Map<number, number[]>();
	for (const b of boxes) {
		let ex = 0;
		let ey = 0;
		let ez = 0;
		for (const axis of [
			{ x: b.half.x, y: 0, z: 0 },
			{ x: 0, y: b.half.y, z: 0 },
			{ x: 0, y: 0, z: b.half.z }
		]) {
			const v = rotateVector(b.orientation, axis);
			ex += Math.abs(v.x);
			ey += Math.abs(v.y);
			ez += Math.abs(v.z);
		}
		const y0 = b.center.y - ey;
		const top = b.center.y + ey;
		if (y0 > 1 || top > LOW_TOP || top < 0.5) continue;
		const r = {
			x0: b.center.x - ex,
			x1: b.center.x + ex,
			z0: b.center.z - ez,
			z1: b.center.z + ez,
			top
		};
		const k = rects.push(r) - 1;
		for (let x = Math.floor(r.x0 / GRID); x <= Math.floor(r.x1 / GRID); x++)
			for (let z = Math.floor(r.z0 / GRID); z <= Math.floor(r.z1 / GRID); z++) {
				const key = (x + 1024) * 4096 + (z + 1024);
				const list = grid.get(key);
				if (list) list.push(k);
				else grid.set(key, [k]);
			}
	}
	return { rects, grid };
}

/** The top of the tallest low thing within `radius` of (x, z) no taller than `low`, 0 for none (#770). */
export function lowAt(lows: Lows | undefined, low: number): LowAt {
	return (x, z, radius) => {
		if (!lows) return 0;
		let top = 0;
		for (let cx = Math.floor((x - radius) / GRID); cx <= Math.floor((x + radius) / GRID); cx++)
			for (let cz = Math.floor((z - radius) / GRID); cz <= Math.floor((z + radius) / GRID); cz++)
				for (const k of lows.grid.get((cx + 1024) * 4096 + (cz + 1024)) ?? []) {
					const r = lows.rects[k]!;
					if (r.top <= top || r.top > low) continue;
					const dx = Math.max(r.x0 - x, 0, x - r.x1);
					const dz = Math.max(r.z0 - z, 0, z - r.z1);
					if (dx * dx + dz * dz < radius * radius) top = r.top;
				}
		return top;
	};
}

/** The buildings near (x, z): every one whose lot is within `GRID_PAD` of it, and maybe a few more. */
export function buildingsNear(w: RoamWorld, x: number, z: number): readonly number[] {
	return w.grid.get(cell(x, z)) ?? [];
}

/**
 * `from` is the city's one box set (core/world/city cityWorld, #971 S1), or,
 * for a layout made by hand in a test, its solid boxes (core/city/biome
 * `cityProxies(layout)`): the buildings' parts first, building by building,
 * part by part, then the rest, read as structure, with the layout's decks.
 * `legacy` is `?occlusion=off` (#971 S2).
 */
export function roamWorld(
	layout: CityLayout,
	from: World | readonly Box[],
	windows = true,
	{ legacy = false }: { legacy?: boolean } = {}
): RoamWorld {
	const world = 'boxes' in from ? from : handWorld(layout, from);
	const proxies = view(world, SOLID);
	const along = (axis: 'x' | 'z') =>
		layout.streets.filter((s) => s.axis === axis).sort((a, b) => a.at - b.at);
	const zRunning = along('z');
	const xRunning = along('x');
	const glazing = glazingOf(layout);
	const bunkerRooms = new Map<number, ShelterRoom>();
	let n = 0;
	const buildings = layout.buildings.map((b, i) => {
		const boxes = proxies.slice(n, n + b.parts.length);
		n += b.parts.length;
		if (b.bunker)
			bunkerRooms.set(i, { ...roomAir(b.bunker), y0: b.bunker.deep, y1: b.bunker.ground });
		return {
			lot: b.lot,
			top: Math.max(...b.parts.map((p) => p.y1)),
			boxes,
			...(b.depot ? { bunker: true as const } : {})
		};
	});
	const grid = new Map<number, number[]>();
	buildings.forEach(({ lot }, k) => {
		for (
			let x = Math.floor((lot.x0 - GRID_PAD) / GRID);
			x <= Math.floor((lot.x1 + GRID_PAD) / GRID);
			x++
		)
			for (
				let z = Math.floor((lot.z0 - GRID_PAD) / GRID);
				z <= Math.floor((lot.z1 + GRID_PAD) / GRID);
				z++
			) {
				const key = (x + 1024) * 4096 + (z + 1024);
				const list = grid.get(key);
				if (list) list.push(k);
				else grid.set(key, [k]);
			}
	});
	const { ground, windowDepth } = localeOf(layout);
	const xs = zRunning.map((s) => s.at);
	const zs = xRunning.map((s) => s.at);
	return {
		grid,
		closed: closedEdges(layout, xs, zs),
		xs,
		xw: zRunning.map((s) => s.width),
		zs,
		zw: xRunning.map((s) => s.width),
		buildings,
		seed: layout.seed,
		edges: { ...ground, x1: ground.x1 - windowDepth },
		lows: lowsOf(proxies.slice(n)),
		// The world's own decks (#1016): the same as the layout's, unless it was built otherwise.
		decks: 'boxes' in from ? decksOf(view(world, LAYER.DECK)) : cityDecks(layout),
		cars: standingCars(layout).map((c) => ({ x: c.x, y: c.y, z: c.z })),
		shelterParts: glazing,
		...(bunkerRooms.size ? { bunkerRooms } : {}),
		...(windows ? { glazing, panes: new Panes(layout) } : {}),
		occluders: occludersOf(world, { legacy })
	};
}

/** A world for a layout's hand-made solids: its buildings' parts, the rest as structure, its decks. */
function handWorld(layout: CityLayout, proxies: readonly Box[]): World {
	const owners: { building: number; part: number }[] = [];
	layout.buildings.forEach((b, building) =>
		b.parts.forEach((_, part) => owners.push({ building, part }))
	);
	const boxes: WorldBox[] = proxies.map((box, k) => {
		const owner = owners[k];
		return owner
			? { box, layers: LAYER.BUILDING | LAYER.GLASS, ...owner }
			: { box, layers: LAYER.STRUCTURE };
	});
	for (const box of deckBoxes(layout)) boxes.push({ box, layers: LAYER.DECK });
	return { biome: 'city', boxes, bounds: OPEN_BOUNDS };
}

/** Diagnostic output only. Never persisted in simulation state. */
export interface RoamTrace {
	action: CityAction;
	source: string;
	proposal: Decision | null;
	policyScores: readonly number[] | null;
	waypoint: { x: number; z: number };
	interruptedBurst: boolean;
	backing: boolean;
	jumped: boolean;
	changed: boolean;
	tell: number;
	shots: number;
	gun: string;
	/** Regult Gen 3's say in its feet (#2672); absent while it has none. */
	duel?: DuelTrace;
}
/** What Gen 3 chose, and what the body did about it. */
export interface DuelTrace {
	readonly selected: Move;
	/** What the mover did: the same, unless something overrode it. */
	readonly executed: Move | 'retreat';
	readonly override: null | 'retreating' | 'keeps its shot' | 'steps to clear its guns';
	/** Set on the step it decided. */
	readonly decided: Gen3Choice | null;
}
/** What it roams with: where, by what rules, how. */
export interface RoamRules {
	readonly observe?: (id: number | undefined, trace: RoamTrace) => void;
	readonly lab?: Experiment | null;
	readonly world: RoamWorld;
	readonly behaviour: Behaviour<CityAction>;
	readonly tuning: RoamTuning;
	readonly brain: BrainTuning;
	/** Its mood pinned (`?roam=hunt`, capture and debug only: 1, always in the mood); null to drift. */
	readonly whim?: number | null;
	/**
	 * It hears and spots you (#449, guide/alert): the tuning, or absent or
	 * null for #411's intruder, who always knows where you are.
	 */
	readonly alert?: AlertTuning | null;
	/**
	 * Learned enemies (#627, Options > Experimental, core/mind/learned): asked
	 * first each step; a foe it answers null for (anything but a Regult on its
	 * legs, or the mind not loaded yet) roams by these rules. Absent or null: off.
	 */
	readonly learned?: LearnedRules | null;
	/**
	 * Instinct skill levels (#909, guide/skill): how well each unit type uses
	 * this mind, by wave role. Absent or null (`?skill=off`): every unit the
	 * officer's full kit.
	 */
	readonly skill?: Skills | null;
	/**
	 * The endless climb's speed step (#1953, guide/skill `CLIMB`): false with
	 * `?climb=off`, a foe's edge sharpens it but never quickens it. Absent: on.
	 */
	readonly climb?: false;
	/**
	 * Officer and boss tactics (#910, guide/tactics): the ambush, the callout,
	 * the siege, the cars, the sweep. Absent or null (`?tactics=off`): none.
	 */
	readonly tactics?: TacticsTuning | null;
	/**
	 * Street routes (#1150, guide/wayfind): it ranks its next intersection by
	 * the metres of street on to its goal. Absent or false (`?foepath=off`): as
	 * the crow flies.
	 */
	readonly routes?: boolean;
	/**
	 * High ground (#1150, guide/highground): its line of fire blocked on a hunt,
	 * the boss climbs for one and the Glaug pops up on its boosters. Absent or
	 * null (`?highground=off`): no foe takes height for a shot.
	 */
	readonly highground?: Highs | null;
	/**
	 * The battle pods (#448, core/foes/pods pickPods), the run's own: which
	 * model each foe wears (`foeModel`), so its rounds leave that model's guns
	 * (core/foes/muzzles, #1466). Absent or null (`?pods=off`): the power armour.
	 */
	readonly pods?: PodTuning | null;
	/**
	 * Footwork (#1150, guide/footwork): backing up and side-stepping at its
	 * stand-off, by unit type. Absent or null (`?footwork=off`): it stands to shoot.
	 */
	readonly footwork?: Footworks | null;
	/**
	 * Falling back on low shields (#1150, guide/fallback), by unit type. Absent
	 * or null (`?fallback=off`): shield gone, or badly hurt mid-fight (#2940), it
	 * fights on where it stands.
	 */
	readonly fallback?: Fallbacks | null;
	/**
	 * World noise (#1150, guide/worldNoise): the foes' guns and deaths, shells
	 * and the Destroid's rounds are heard too, each unit type heeding its own.
	 * Absent or null (`?worldnoise=off`): it hears only the player.
	 */
	readonly worldNoise?: WorldNoiseTuning | null;
	/**
	 * The flank (#1150, guide/flank): behind another foe on its street, a unit
	 * type that flanks goes round by the parallel one. Absent or null
	 * (`?flank=off`): they come down the one street in a column.
	 */
	readonly flank?: Flanks | null;
	/**
	 * The corner (#1150, guide/corner): at its stand-off with a cross street at
	 * hand, a unit type that does it fires from the corner and steps behind it
	 * between bursts. Absent or null (`?corners=off`): it stands in its street.
	 */
	readonly corners?: Corners | null;
	/**
	 * The second look (#1150, guide/retell): a hunt begun soon after it last
	 * fired on one stands a share of its telegraph, by unit type. Absent or
	 * null (`?retell=off`): every hunt stands the whole of it.
	 */
	readonly retell?: Retells | null;
	/**
	 * Spacing (#1150, guide/spacing): two foes coming down one street at a
	 * machine take opposite sides of it, by unit type. Absent or null
	 * (`?spacing=off`): they walk its centre line in a column.
	 */
	readonly spacing?: Spacings | null;
	/**
	 * The search (#1150, guide/search): a foe that has lost you looks round the
	 * next corners past where it had you, by unit type. Absent or null
	 * (`?search=off`): it stands where it had you.
	 */
	readonly search?: Searches | null;
	/**
	 * The mid-street turn (#1150, guide/midturn): a foe deciding to turn round
	 * mid-street counts the street left to each end, by unit type. Absent or
	 * null: it turns by the ends' ranks alone.
	 */
	readonly midturn?: MidTurns | null;
	/**
	 * Fire only when faced (#1241, David: "Before an enemy can shoot in a
	 * direction, require the torso to be fully facing that direction already"):
	 * a round, or a cannon pair, leaves only when the way the foe faces is
	 * within this many radians of its line, on plan; while it turns the round
	 * waits. Absent or null (`?facefire=off`): it fires wherever it faces.
	 */
	readonly faceFire?: number | null;
	/**
	 * Hops only for a reason (#1394, David: "reduce the hopping unless it's for
	 * a reason. Right now it seems random"), with body language on
	 * (core/foes/mien): a walker no longer hops on a timer as it simply walks.
	 * A Regult hops only to clear a low obstacle (#2112). The Glaug keeps
	 * its urgent hops and boost-hover (#770). Absent or false: timed hops.
	 */
	readonly reasonedHops?: boolean;
	/**
	 * The other foes' bodies this step (#971 S2, core/foes/bodies), set by the
	 * run for the one stepping: its rounds and shells stop on them. Absent: none.
	 */
	readonly bodies?: readonly Box[];
	/**
	 * Whose each of `bodies` is, by id (#2742, core/foes/crossfire): a pulse
	 * round says which foe it struck. Absent (crossfire off): it does not.
	 */
	readonly bodyIds?: ReadonlyMap<Box, number>;
	/**
	 * Foes and glass (#1391, David 2026-12-14): an officer that sees the pilot
	 * through a window fires on them; a round flies in through broken glass and
	 * stops on intact glass, breaking it; only the boss brings a building down,
	 * so no other foe shoots up a street (havoc). Absent or false
	 * (`?foeglass=off`): every foe as before.
	 */
	readonly foeGlass?: boolean;
	/**
	 * The run's broken panes this step (#1391, core/run `Run.broken`), set by
	 * the run: its rounds fly in through them. Absent: none broken.
	 */
	readonly broken?: ReadonlySet<string>;
}

/** The windows its rounds meet (#1391): the city's panes and the run's broken ones; null with `foeGlass` off. */
export function windowsOf(rules: RoamRules): Windows | null {
	const panes = rules.world.panes;
	return rules.foeGlass && panes ? { panes, broken: rules.broken ?? NO_PANES } : null;
}

const NO_PANES: ReadonlySet<string> = new Set();

/** `?foeglass=off` (#1391, sim): the kill switch; foes and glass as before. On otherwise. */
export function foeGlassEnabled(search: string): boolean {
	const raw = new URLSearchParams(search).get('foeglass')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * Whether it fires on a pilot it sees in through a window (#1391): the officer,
 * with `foeGlass`, a pilot on foot under a roof it has spotted and sees now
 * (its eyes count glass as see-through, city/windowSight). David: "When the
 * officer can see you through the glass it tries to shoot at you."
 */
export function firesThroughGlass(
	rules: Pick<RoamRules, 'foeGlass' | 'world'>,
	role: Role | undefined,
	alert: Alert | undefined,
	quarry: Quarry
): boolean {
	return (
		!!rules.foeGlass &&
		role === 'officer' &&
		quarry.afoot &&
		!quarry.wreck &&
		!!alert?.sees &&
		alert.state === 'spotted' &&
		sheltered(rules.world, quarry.position)
	);
}

/**
 * Whether it may fire on what it sees now (#2353): yes, unless its look finds
 * you only through glass (guide/alert `glimpse`) and it lacks the skill to
 * shoot through it (`Skill.glassAim`) or its rounds cannot break glass
 * (`foeGlass` off). A grunt sees you past a glass building and comes round;
 * the officer and the boss open up on the panes and then on you. Out of sight,
 * it is as before: this asks only of a sighting.
 */
export function aimsAcrossGlass(
	rules: Pick<RoamRules, 'foeGlass'>,
	skill: { readonly glassAim: boolean },
	alert: Alert | undefined
): boolean {
	if (!alert?.sees || !alert.glass) return true;
	return !!rules.foeGlass && skill.glassAim;
}

/**
 * Whether a foe of this role may shoot up a building (#1391): with `foeGlass`,
 * only the boss, and the lone intruder of a run without waves (no role: #411's,
 * the boss's own Queadluun-Rau, with no boss beside it); any, without.
 */
export function demolishes(rules: Pick<RoamRules, 'foeGlass'>, role: Role | undefined): boolean {
	return !rules.foeGlass || role === 'boss' || role === undefined;
}

/** A learned mind for the foes it drives (#627, core/mind/learned createLearned). */
export interface LearnedRules {
	step(lead: Lead, rules: RoamRules, quarry: Quarry, dtMs: number): RoamStep | null;
}

/** `?roam=off` keeps the city intruder on its route (a debug kill switch); else it roams. */
export function roamEnabled(search: string): boolean {
	return roamWord(search) !== 'off';
}

/** `?roam=hunt` pins its mood to the hunt, so a capture or a check finds it stalking. */
export function roamWhim(search: string): number | null {
	return roamWord(search) === 'hunt' ? 1 : null;
}

const roamWord = (search: string) => new URLSearchParams(search).get('roam')?.trim().toLowerCase();

export function roamRules(
	world: RoamWorld,
	behaviour: Behaviour<CityAction> = CITY_BEHAVIOUR,
	whim: number | null = null,
	alert: AlertTuning | null = null
): RoamRules {
	return {
		world,
		behaviour,
		tuning: ROAM,
		brain: defaultBrainTuning,
		whim,
		alert,
		skill: SKILLS,
		tactics: TACTICS,
		highground: HIGHGROUND,
		footwork: FOOTWORK,
		fallback: FALLBACK,
		routes: true,
		worldNoise: WORLD_NOISE,
		flank: FLANK,
		corners: CORNERS,
		retell: RETELL,
		spacing: SPACING,
		search: SEARCH,
		midturn: MIDTURN,
		faceFire: FACE_FIRE,
		foeGlass: true
	};
}

/**
 * How far off its line a foe's torso may face and still fire (#1241), radians:
 * 6 degrees, on plan. A taste guess (pacing), not yet seen by David. Its turn
 * (`turnTau`) closes the last of it, so a burst opens a few frames later than
 * it picked its line.
 */
export const FACE_FIRE = (6 * Math.PI) / 180;

/** `?facefire=off` (#1241): the kill switch; a foe fires wherever it faces, as before. On otherwise. */
export function faceFireEnabled(search: string): boolean {
	const raw = new URLSearchParams(search).get('facefire')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * Whether a foe at `position`, turned to `orientation`, faces `aim` within
 * `tol` radians on plan (#1241). A walker never pitches, and its guns take the
 * height, so only the turn about the vertical counts. Right over it: faced.
 */
export function faces(position: Vec3, orientation: Quat, aim: Vec3, tol: number): boolean {
	const f = rotateVector(orientation, { x: 0, y: 0, z: 1 });
	const dx = aim.x - position.x;
	const dz = aim.z - position.z;
	if (Math.hypot(dx, dz) < 1e-6 || Math.hypot(f.x, f.z) < 1e-6) return true;
	return Math.abs(Math.atan2(f.x * dz - f.z * dx, f.x * dx + f.z * dz)) <= tol;
}

/**
 * The point the next round of a burst under way is aimed along (before a
 * grunt's scatter). On a hunt, inside the cone about its quarry from `eye`
 * (#3018, guide/aimCone), itself led by `aheadMs` as the line is.
 */
function burstPoint(
	roam: Roam,
	t: RoamTuning,
	eye: Vec3,
	quarry?: Quarry,
	track = 0,
	nowMs = 0,
	aheadMs = 0
): Vec3 | null {
	if (roam.left <= 0 || !roam.aimFrom || !roam.aimTo) return null;
	const k = 1 - (roam.left - 1) / Math.max(1, t.burstRounds - 1);
	const line = lerp3(roam.aimFrom, roam.aimTo, k);
	if (!quarry) return line;
	return inCone(
		tracked(line, roam.aimAt, quarry, track, nowMs, aheadMs),
		led(quarry.position, roam.aimAt, nowMs, aheadMs),
		eye,
		t.nearest
	);
}

/** Nothing it hunts goes faster than this, m/s. */
const LED_TOP = 400;

/** Where a quarry at `q` will be in `aheadMs`, at its pace since the burst opened (`aimAt`, at `nowMs` of `actionMs`). */
function led(q: Vec3, aimAt: Roam['aimAt'], nowMs: number, aheadMs: number): Vec3 {
	const sinceMs = aimAt ? nowMs - aimAt.ms : 0;
	if (!aimAt || !(sinceMs > 0)) return q;
	// Another quarry than the burst was laid on: it did not fly there, so there is no pace to lead by.
	if (flat(q, aimAt.at) > (LED_TOP * sinceMs) / 1000) return q;
	const k = aheadMs / sinceMs;
	return {
		x: q.x + (q.x - aimAt.at.x) * k,
		y: q.y,
		z: q.z + (q.z - aimAt.at.z) * k
	};
}

/**
 * A tracking burst's `line` (#1390, `Skill.track`): moved on by `track` of
 * how far the quarry has gone since the burst opened, so its rounds keep
 * their place about the quarry as it moves; and, `aheadMs` given, on by the
 * quarry's pace since then (at `nowMs` of `actionMs`) over that long more:
 * where its torso turns to, a turn's lag ahead, so it faces the line it will
 * fire along. A round itself is never led: it hits or misses the machine
 * where it is the step it leaves (death/fireOnMachine), so a lead would
 * throw it ahead. Untouched with no `aimAt`.
 */
export function tracked(
	line: Vec3,
	aimAt: Roam['aimAt'],
	quarry: Pick<Quarry, 'position'>,
	track: number,
	nowMs = 0,
	aheadMs = 0
): Vec3 {
	if (!aimAt || !(track > 0)) return line;
	const q = quarry.position;
	const sinceMs = nowMs - aimAt.ms;
	const k = track * (aheadMs > 0 && sinceMs > 0 ? 1 + aheadMs / sinceMs : 1);
	return {
		x: line.x + (q.x - aimAt.at.x) * k,
		y: line.y + (q.y - aimAt.at.y) * k,
		z: line.z + (q.z - aimAt.at.z) * k
	};
}

/** An intersection: `i` into `xs`, `j` into `zs`. */
export interface Node2 {
	readonly i: number;
	readonly j: number;
}

export interface Roam {
	readonly trial?: Decision;
	/** Its engagement and encounter memory (#2672, guide/regultGen3); absent without Gen 3. */
	readonly duel?: Engagement & { readonly overridden: boolean };
	readonly brain: Brain<CityAction>;
	/** The intersection it makes for, and the one before it: the street it is on. */
	readonly node: Node2;
	readonly from: Node2;
	/** It has reached the grid: until then it makes straight for its first intersection. */
	readonly joined: boolean;
	/** m/s. */
	readonly velocity: Vec3;
	/** The generator's state. */
	readonly seed: number;
	readonly whim: number;
	readonly whimTarget: number;
	readonly whimMs: number;
	/** Its guns' readiness, 0 hot to 1 cool: havoc spends it, time gives it back. */
	readonly ammo: number;
	/**
	 * Its guns are spent: a spell of havoc has run them hot (or found nothing to
	 * shoot), and they cool all the way before the next. It senses `ammo` 0 till then.
	 */
	readonly spent: boolean;
	/** Ms to the next round (inside a burst) or the next burst. */
	readonly waitMs: number;
	/** Rounds left in this burst; 0 between bursts. */
	readonly left: number;
	/** Bursts fired since the action began. */
	readonly bursts: number;
	/** The burst's line: where it starts and where it walks to. */
	readonly aimFrom: Vec3 | null;
	readonly aimTo: Vec3 | null;
	/**
	 * A hunt burst: where the quarry was when it opened, and `actionMs` then.
	 * A tracking one moves its line on from there (#1390, `Skill.track`), and
	 * its torso leads the quarry by it (#3018). Absent: no hunt burst under way.
	 */
	readonly aimAt?: { readonly at: Vec3; readonly ms: number };
	/** The building it shoots at, or -1. */
	readonly target: number;
	/** Ms in the current action. */
	readonly actionMs: number;
	/** Shells in flight: where each lands and when. */
	readonly shells: readonly Shell[];
	/**
	 * This burst's cannon pair waits on its first round (#1241, `faceFire`):
	 * the shells leave with it, once the torso faces the line. Absent: none due.
	 */
	readonly cannonDue?: boolean;
	/** Its joints (#482, guide/creak): mid-turn or not, and how long since its actuator sounded. */
	readonly creak?: Creak;
	/** What it knows of you (#449); absent while its rules have no `alert`. */
	readonly alert?: Alert;
	/** Its eyes on your parked Veritech (#451); absent while there is none to see. */
	readonly parked?: Sighting;
	/** Its learned mind's body and memory (#627); absent while the rules drive it. */
	readonly mind?: MindState;
	/** Its tactics (#910, guide/tactics): an officer's or the boss's, or an order it was given. */
	readonly tactic?: Tactic;
	/** Its footing (#1150, guide/footwork): backing up, or where across its street it steps to. */
	readonly footing?: Footing;
	/** Its retreat (#1150, guide/fallback): shield beaten down, getting away or waiting for it. */
	readonly retreat?: Retreat;
	/** Its perch (#1150, guide/highground): risen, or rising, for a line of fire. */
	readonly perch?: Perch;
	/** Its flank (#1150, guide/flank): the way round it was given, or its rest after one. */
	readonly flank?: Flank;
	/** Its corner (#1150, guide/corner): the one it fires from and steps behind, or none. */
	readonly peek?: Peek;
	/**
	 * Its second look (#1150, guide/retell): sim ms since it last fired on a
	 * hunt (absent: never), and how long this hunt stands before its first
	 * burst (absent: its whole telegraph).
	 */
	readonly firedMs?: number;
	readonly tell?: number;
	/** Its side of the street in a column (#1150, guide/spacing), given by `spacingOrders`; absent, none. */
	readonly file?: File;
	/** Its search (#1150, guide/search): the corners it looks round after losing you; absent, none. */
	readonly search?: Search;
	/** Its witnessed building search (#2115, guide/buildingSearch): absent when none. */
	readonly buildingSearch?: BuildingSearch;
	/** The action it acted on last step, when a retreat may have overridden its brain's. */
	readonly acted?: CityAction;
	/** Coming round a glass building it cannot shoot through (#3635), held across solid corners until open sight. */
	readonly veiled?: true;
}

/**
 * The parked Veritech, as its eyes have it (#451). It makes no noise
 * (David), so only seeing it counts: the same eyes and the same `spotMs` as
 * spotting you (#449). Once spotted it stays spotted: it does not move.
 */
export interface Sighting {
	/** Where the machine it looks at stands. */
	readonly at: Vec3;
	/** Ms it has seen it without a break. */
	readonly seeMs: number;
	/** Ms to its next look. */
	readonly lookMs: number;
	readonly spotted: boolean;
}

/** Where the player is, as it reads them. */
export interface Quarry {
	/** The pilot's soles on foot; else the machine. */
	readonly position: Vec3;
	/** Out of the machine, on foot. */
	readonly afoot: boolean;
	/** The machine's nose, to read its aim; null on foot. */
	readonly forward: Vec3 | null;
	/** What the player made heard last step (#449, guide/alert noises); absent for none. */
	readonly noise?: readonly Noise[];
	/**
	 * The parked Veritech while the pilot is out (#451): where to aim at it,
	 * low on its legs. Absent or null: none it may find (Spare Veritech off, or
	 * the pilot in it).
	 */
	readonly parked?: Vec3 | null;
	/** This quarry is the parked machine itself, spotted (#451): it charges it, whatever its mood. */
	readonly wreck?: boolean;
	/**
	 * There is nobody to go for (#3031): every player is arriving, missing or
	 * gone. Its eyes find no one; its prowl drifts where one will be.
	 */
	readonly nobody?: true;
}

/**
 * A walker's guns (#1836): its model's measured muzzles if it is a walking
 * model that has them (the Torrak's eye); else none, and it fires from its old
 * point (the pods, and a walker drawn as the power armour with `?pods=off`).
 */
function walkerGuns(model: FoeModelId): readonly Vec3[] | null {
	return FOE_LOOKS[model].stand === null ? null : (FOE_MUZZLES[model] ?? null);
}

/** A round or a shell it fired this step: from its guns to where it lands, for the tracers and the street. */
/** A shell in flight: where it lands and when. */
export interface Shell {
	readonly leftMs: number;
	readonly at: Vec3;
	/** It is one of the boss's missiles (#1395), which the player's can meet on its way (#4532): where it left from, and how long it flies. Absent: a shell. */
	readonly missile?: { readonly from: Vec3; readonly travelMs: number };
}

export interface RoamShot {
	readonly from: Vec3;
	readonly to: Vec3;
	readonly travelMs: number;
	readonly lands: 'world' | 'none';
	readonly kind: 'pulse' | 'cannon';
	/** The first round of its burst (#482): where the burst's sound starts. */
	readonly opens?: boolean;
	/** The intact pane it stopped on, broken by it (#1391, guide/glassRounds). Absent: none. */
	readonly pane?: string;
	/** The broken panes it flew in through (#1391). Absent: none. */
	readonly through?: readonly string[];
	/** What it drains from the machine's shield, as a share of a round's (#1390, `Skill.roundWeight`). Absent: 1. */
	readonly weight?: number;
	/** The other foe it stopped on, by id (#2742, `RoamRules.bodyIds`). Absent: none, or crossfire off. */
	readonly foe?: number;
}

export interface RoamStep {
	readonly lead: Lead;
	readonly shots: readonly RoamShot[];
	/** Impact-cannon shells that landed this step. */
	readonly blasts: readonly Vec3[];
	/** It went up an alert state this step (#449): heard you (the ?) or spotted you (the ! and the sting). */
	readonly raised?: 'heard' | 'spotted' | null;
	/** A sharp turn started this step (#482, guide/creak): its actuator sounds. */
	readonly creaked?: boolean;
	/** It fired on the parked Veritech this step (#451): the alert. */
	readonly onParked?: boolean;
	/** A walker pushed off its feet into a jump this step (#728): its thrusters' sound. */
	readonly jumped?: boolean;
}

/** A seeded generator over a state number, mulberry32. */
function generator(seed: number) {
	let s = seed >>> 0;
	return {
		next(): number {
			s = (s + 0x6d2b79f5) >>> 0;
			let t = s;
			t = Math.imul(t ^ (t >>> 15), t | 1);
			t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
			return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
		},
		get state() {
			return s;
		}
	};
}

const at = (w: RoamWorld, n: Node2) => ({ x: w.xs[n.i]!, z: w.zs[n.j]! });
const flat = (a: { x: number; z: number }, b: { x: number; z: number }) =>
	Math.hypot(a.x - b.x, a.z - b.z);

/**
 * The intersection nearest `p` with a street out of it: never one inside the
 * hull (#672), whose every run is closed.
 */
export function nearestNode(w: RoamWorld, p: { x: number; z: number }): Node2 {
	const near = (list: readonly number[], v: number) => {
		let best = 0;
		for (let k = 1; k < list.length; k++)
			if (Math.abs(list[k]! - v) < Math.abs(list[best]! - v)) best = k;
		return best;
	};
	const n = { i: near(w.xs, p.x), j: near(w.zs, p.z) };
	if (openNode(w.closed, w.xs, w.zs, n.i, n.j)) return n;
	let best = n,
		bestD = Infinity;
	for (let i = 0; i < w.xs.length; i++)
		for (let j = 0; j < w.zs.length; j++) {
			const d = Math.hypot(w.xs[i]! - p.x, w.zs[j]! - p.z);
			if (d < bestD && openNode(w.closed, w.xs, w.zs, i, j)) {
				bestD = d;
				best = { i, j };
			}
		}
	return best;
}

function neighbours(w: RoamWorld, n: Node2): Node2[] {
	const out: Node2[] = [];
	if (n.i > 0) out.push({ i: n.i - 1, j: n.j });
	if (n.i < w.xs.length - 1) out.push({ i: n.i + 1, j: n.j });
	if (n.j > 0) out.push({ i: n.i, j: n.j - 1 });
	if (n.j < w.zs.length - 1) out.push({ i: n.i, j: n.j + 1 });
	const closed = w.closed;
	return closed?.size ? out.filter((m) => !closed.has(edgeKey(n.i, n.j, m.i, m.j))) : out;
}

const same = (a: Node2 | null, b: Node2 | null) => !!a && !!b && a.i === b.i && a.j === b.j;

/** A search's corner is reached inside this of its intersection, metres. */
const SEARCH_THERE = 12;

/**
 * The next corner a search looks round (#1150, guide/search): an intersection
 * by an open street from `here`, not back the way it came (`from`), straight
 * on if `straight` and it can, else one of the others by the roll.
 */
function nextCorner(
	w: RoamWorld,
	here: Node2,
	from: Node2,
	straight: boolean,
	r: () => number
): Vec3 | null {
	const all = neighbours(w, here);
	const on = all.filter((n) => !same(n, from) && openNode(w.closed, w.xs, w.zs, n.i, n.j));
	if (!on.length) return null;
	const ahead = { i: here.i + (here.i - from.i), j: here.j + (here.j - from.j) };
	const pick =
		straight && !same(here, from) && on.some((n) => same(n, ahead))
			? ahead
			: on[Math.floor(r() * on.length)]!;
	return { x: w.xs[pick.i]!, y: 0, z: w.zs[pick.j]! };
}

/**
 * Starts it roaming from where its route left it. `salt` sets one roamer's
 * mood and choices apart from another's (#447: a wave has several).
 */
export function startRoam(lead: Lead, rules: RoamRules, salt = 0): Lead {
	const rnd = generator(rules.world.seed ^ 0x411 ^ Math.imul(salt, 0x9e3779b1));
	const whim = rnd.next();
	const w = rules.world;
	const node = nearestNode(w, lead.position);
	// The street it is on: toward the neighbour on its side of the intersection.
	let from = neighbours(w, node)[0]!;
	for (const n of neighbours(w, node)) {
		const d = (m: Node2) => {
			const p = at(w, m);
			const q = at(w, node);
			return (p.x - q.x) * (lead.position.x - q.x) + (p.z - q.z) * (lead.position.z - q.z);
		};
		if (d(n) > d(from)) from = n;
	}
	return {
		...lead,
		roam: {
			brain: createBrain<CityAction>(0, skilled(rules, lead.role, lead.edge, lead.ace).rules.brain),
			node,
			from,
			joined: false,
			velocity: { x: 0, y: 0, z: 0 },
			whim,
			whimTarget: whim,
			whimMs: rules.tuning.whimMs[0],
			// It roams a while before its first spell.
			ammo: 0.5,
			spent: true,
			waitMs: 0,
			left: 0,
			bursts: 0,
			aimFrom: null,
			aimTo: null,
			target: -1,
			actionMs: 0,
			shells: [],
			seed: rnd.state
		}
	};
}

/** Whether building `k` has come down in this run (#3634). */
export function isFallen(w: RoamWorld, k: number): boolean {
	return !!w.occluders?.world.fallen?.has(k);
}

/** Whether a pilot at `p` is inside a building (`parts` or underground bunker `room`). */
export function sheltered(w: RoamWorld, p: Vec3): boolean {
	return shelterOf(w, p) >= 0;
}

/** The building a pilot at `p` is inside (`shelterParts` or underground `bunkerRooms`), or -1. */
export function shelterOf(w: RoamWorld, p: Vec3): number {
	for (const k of buildingsNear(w, p.x, p.z)) {
		if (isFallen(w, k)) continue;
		const b = w.buildings[k]!;
		const parts = w.shelterParts?.[k];
		if (parts) {
			if (parts.some((g) => holds(g, p.x, p.y + 1e-3, p.z))) return k;
			const r = w.bunkerRooms?.get(k);
			if (
				r &&
				p.x > r.x0 &&
				p.x < r.x1 &&
				p.z > r.z0 &&
				p.z < r.z1 &&
				p.y >= r.y0 - 1e-3 &&
				p.y < r.y1 - 1e-3
			)
				return k;
			continue;
		}
		if (b.boxes.length) {
			for (const bx of b.boxes) {
				const lx = p.x - bx.center.x;
				const ly = p.y - bx.center.y;
				const lz = p.z - bx.center.z;
				if (
					Math.abs(lx) < bx.half.x &&
					Math.abs(lz) < bx.half.z &&
					ly >= -bx.half.y &&
					ly + 1e-3 < localTop(bx, lx, lz)
				)
					return k;
			}
			continue;
		}
		const { lot } = b;
		if (p.x > lot.x0 + 0.5 && p.x < lot.x1 - 0.5 && p.z > lot.z0 + 0.5 && p.z < lot.z1 - 0.5)
			if (p.y < b.top - 1) return k;
	}
	return -1;
}

/**
 * Whether nothing its rounds stop on stands between `from` and the quarry
 * (#971 S2, core/world/occlusion): a building, a deck (#934), the highway's
 * barriers and pylons, a car. For a pilot, their middle or their head: one
 * crouched behind a car's bonnet still shows it their head. The fire gate
 * and the hunt read this, so it never stops to fire at what its rounds can't reach.
 */
export function inLine(w: RoamWorld, from: Vec3, quarry: Quarry): boolean {
	const p = quarry.position;
	const marks = quarry.afoot
		? [
				{ x: p.x, y: p.y + 0.9, z: p.z },
				{ x: p.x, y: p.y + 1.6, z: p.z }
			]
		: [p];
	return marks.some(
		(at) => !ray(w.occluders, from, overFloor(w.occluders, at), 'enemyRound', { short: 0.5 })
	);
}

/**
 * Whether its rounds could reach the quarry from `from` through glass (#2353):
 * `inLine`, but a building's pane on the way, intact or broken, is a way
 * through (guide/glassRounds `roundEnd`, every pane taken as broken). Its real
 * rounds meet the real panes: an intact one stops the round and breaks. A wall,
 * a frame, a roof, a pillar still stops it. Weapon feasibility only: whether it
 * sees the quarry is its eyes' (guide/alert `glimpse`). Without the city's panes, never.
 */
export function glassLine(w: RoamWorld, from: Vec3, quarry: Quarry): boolean {
	const panes = w.panes;
	if (!panes) return false;
	const p = quarry.position;
	const marks = quarry.afoot
		? [
				{ x: p.x, y: p.y + 0.9, z: p.z },
				{ x: p.x, y: p.y + 1.6, z: p.z }
			]
		: [p];
	const windows: Windows = { panes, broken: EVERY_PANE };
	return marks.some(
		(at) => roundEnd(w.occluders, from, overFloor(w.occluders, at), 'enemyRound', windows).reached
	);
}

/** Every pane, as `glassLine` takes them: each one a way through. */
const EVERY_PANE: ReadonlySet<string> = {
	has: () => true
} as unknown as ReadonlySet<string>;

/** Whether a deck, or anything else its rounds stop on, stands between `from` and the quarry (#934, #971 S2). */
export function deckBetween(w: RoamWorld, from: Vec3, quarry: Quarry): boolean {
	return !inLine(w, from, quarry);
}

/** How squarely, 0-1, a Veritech's nose is on it: inside 30 degrees, and closer is more. */
const AIM = {
	kind: 'ramp',
	from: Math.cos((30 * Math.PI) / 180),
	to: Math.cos((6 * Math.PI) / 180)
} as const;
const RANGE = { kind: 'ramp', from: 700, to: 150 } as const;

/** What it senses, once a decision. */
export function senseRoam(
	lead: Lead,
	roam: Roam,
	quarry: Quarry,
	w: RoamWorld,
	glass: SenseGlass = {}
): Situation {
	const toward = sub(lead.position, quarry.position);
	const distance = length(toward);
	const aim = quarry.forward && distance > 1e-6 ? dot(quarry.forward, toward) / distance : -1;
	const alert = roam.alert;
	// Hearing you (#449), it knows only what it has seen: no hunt till it has
	// spotted you, and no stopping to shoot up a street while it looks for you.
	// The officer that sees you in through a window (#1391) has you as in the open.
	const exposed =
		(((!!quarry.wreck ||
			(quarry.afoot && (!alert || alert.state === 'spotted') && !sheltered(w, quarry.position))) &&
			(!deckBetween(w, lead.position, quarry) ||
				(!!glass.across && glassLine(w, lead.position, quarry)))) ||
			!!glass.through) &&
		!glass.veiled;
	const looking = !!alert && alert.state !== 'unaware';
	// It has you (#585): spotted, or #411's, who always knows; or the parked machine, found.
	const spotted = !!quarry.wreck || !alert || alert.state === 'spotted';
	return {
		distance,
		threat: quarry.afoot ? 0 : curve(AIM, aim) * curve(RANGE, distance),
		health: healthFraction(lead.health),
		// Only the boss shoots up a street (#1391): to any other foe its guns are never ready for it.
		ammo: roam.spent || looking || glass.havoc === false ? 0 : roam.ammo,
		allies: 0,
		cover: 0,
		foe: 1,
		armed: quarry.afoot ? 0 : 1,
		exposed: exposed ? 1 : 0,
		spotted: spotted ? 1 : 0,
		// Spotted on foot, it charges, whatever its mood.
		// So does the parked Veritech, once it has seen it (#451).
		whim: quarry.wreck || (alert?.state === 'spotted' && quarry.afoot) ? 1 : roam.whim,
		// The Female Power Armor flies on thrusters (Canon.md); it is not a boss.
		can: { thrusters: true, flying: true, boss: false }
	};
}

/** What its senses know of glass (#1391). */
export interface SenseGlass {
	/** It sees a pilot in through a window and fires on them there (`firesThroughGlass`). */
	readonly through?: boolean;
	/** False: it may not shoot up a building (`demolishes`), so havoc never scores. Absent: it may. */
	readonly havoc?: boolean;
	/** It sees you only through glass and cannot shoot through it (`aimsAcrossGlass`): you are not exposed to it. */
	readonly veiled?: boolean;
	/** It sees you only through glass and can shoot through it: a line through panes is a line (`glassLine`). */
	readonly across?: boolean;
}

/** How squarely, 0-1, the machine's nose is on something at `p`, and how near (`threat`, as `senseRoam` has it). */
function aimedAt(p: Vec3, quarry: Quarry): number {
	const toward = sub(p, quarry.position);
	const distance = length(toward);
	if (!quarry.forward || distance < 1e-6) return 0;
	return curve(AIM, dot(quarry.forward, toward) / distance) * curve(RANGE, distance);
}

/**
 * How well going from `p` to `to` leads away from `threat`, on plan: 1 dead
 * away, -1 straight at it; of two ways as good, the one that ends further off.
 */
function awayFrom(p: Vec3, threat: Vec3, to: { x: number; z: number }): number {
	const tx = threat.x - p.x;
	const tz = threat.z - p.z;
	const gx = to.x - p.x;
	const gz = to.z - p.z;
	const l = Math.hypot(tx, tz) * Math.hypot(gx, gz);
	const far = Math.hypot(to.x - threat.x, to.z - threat.z) * 1e-4;
	return (l > 1e-6 ? -(tx * gx + tz * gz) / l : 0) + far;
}

/** Whether a footing asks for anything: backing up, or a place across its street. */
const footed = (f: Footing): boolean => f.backing || f.lat !== 0;

const TREES = new WeakMap<Behaviour<CityAction>, Node<CityAction>>();
const STANDING_TREES = new WeakMap<Behaviour<CityAction>, Node<CityAction>>();
/** What a foe that never runs (guide/fallback `neverRuns`) chooses among. */
const STANDING_ACTIONS = CITY_ACTIONS.filter((a) => a !== 'wary');
/**
 * The city's tree: one utility leaf over its four actions, so the brain's
 * commitment holds. A foe that `stands` has no `wary` to choose (#2988).
 */
export function roamTree(behaviour: Behaviour<CityAction>, stands = false): Node<CityAction> {
	const trees = stands ? STANDING_TREES : TREES;
	let tree = trees.get(behaviour);
	if (!tree) {
		tree = {
			kind: 'utility',
			mode: 'engage',
			scorer: (s) => scoreTable(behaviour, CITY_ACTIONS, s),
			actions: stands ? STANDING_ACTIONS : CITY_ACTIONS
		};
		trees.set(behaviour, tree);
	}
	return tree;
}

/**
 * The next intersection from `node`, never straight back to `from` unless it
 * must: `score` ranks them, higher first; ties and wander are the generator's.
 */
function choose(
	w: RoamWorld,
	node: Node2,
	from: Node2,
	score: Ranker | null,
	rnd: () => number
): Node2 {
	const all = neighbours(w, node);
	const onward = all.filter((n) => !same(n, from));
	const pool = onward.length ? onward : all;
	if (!score) return pool[Math.floor(rnd() * pool.length)]!;
	let best = pool[0]!;
	let top = -Infinity;
	for (const n of pool) {
		const s = score(n, node) + rnd() * 1e-3;
		if (s > top) {
			top = s;
			best = n;
		}
	}
	// No street on leads to its goal (#1150, street routes): this once, it must turn back.
	if (top <= NO_WAY && all.some((n) => same(n, from))) return from;
	return best;
}

/** How each action ranks an intersection, or null to wander. */
function ranker(
	action: CityAction,
	w: RoamWorld,
	quarry: Quarry,
	gap: number,
	t: RoamTuning,
	/** Where its prowl drifts back to (#691): the player, when far enough off. */
	drift: Vec3 | null,
	alert: Alert | undefined,
	routes = false
): Ranker | null {
	const q = quarry.position;
	const to = routes
		? (p: Vec3) => byStreet(w, p)
		: (p: Vec3): Ranker =>
				(n) =>
					-flat(at(w, n), p);
	// It heard you, or had you and lost you (#449): it makes for where.
	const lead = alert?.at;
	if (lead && action === 'wander') return to(lead);
	if (action === 'hunt') return to(q);
	if (action === 'wary' && gap < t.standoff * 1.3) return (n) => flat(at(w, n), q);
	if (action === 'wander' && drift) return to(drift);
	return null;
}

/**
 * How near an intersection is to `p` by the streets (#1150, guide/wayfind):
 * the metres of street on to the intersection nearest `p`, then straight to
 * `p`. Higher is nearer. Asked from an intersection it stands at (`here`,
 * `choose`), by the way that does not come back through it, the street there
 * counted. An intersection no street leads on from ranks under `NO_WAY`, by
 * the crow. The fields are found on the first asking: a foe ranks only when
 * it decides or arrives.
 */
function byStreet(w: RoamWorld, p: Vec3): Ranker {
	let goal: Node2 | null = null;
	let last = 0;
	return (n, here) => {
		if (!goal) {
			goal = nearestNode(w, p);
			last = flat(at(w, goal), p);
		}
		// At its goal's own intersection every street leads away: the one nearest `p`, as before.
		if (here && same(here, goal)) return -flat(at(w, n), p);
		const field = streetField(w, goal.i, goal.j, here);
		const d = streetsTo(w, field, n.i, n.j) + (here ? flat(at(w, here), at(w, n)) : 0);
		// Of two as near by street, the one nearer as the crow flies: the last steps to `p`.
		const crow = flat(at(w, n), p);
		return d === Infinity ? NO_WAY - crow : -(d + last) - crow * 1e-3;
	};
}

/** A rank at or under this: no street leads on to the goal (#1150). */
const NO_WAY = -1e9;

/** `awayFrom` under this, the way on leads nearly straight at the machine: a wary foe turns round (#2947). */
const HEAD_ON = -0.8;

/** How an action ranks an intersection, higher first; from `here`, when it stands at one. */
type Ranker = (n: Node2, here?: Node2) => number;

/** The street it is on: the line from `from` to `node`; its axis, where it is, how wide. */
function street(
	w: RoamWorld,
	roam: Pick<Roam, 'from' | 'node'>
): { axis: 'x' | 'z'; at: number; width: number } {
	const { from, node } = roam;
	if (from.i === node.i) return { axis: 'z', at: w.xs[node.i]!, width: w.xw[node.i]! };
	return { axis: 'x', at: w.zs[node.j]!, width: w.zw[node.j]! };
}

const unit = (v: Vec3): Vec3 => {
	const l = length(v);
	return l > 1e-9 ? { x: v.x / l, y: v.y / l, z: v.z / l } : { x: 0, y: 0, z: 1 };
};
const lerp3 = (a: Vec3, b: Vec3, k: number): Vec3 => ({
	x: a.x + (b.x - a.x) * k,
	y: a.y + (b.y - a.y) * k,
	z: a.z + (b.z - a.z) * k
});

/**
 * A building fronting its street, within reach, and the line a burst walks
 * along its wall: from a point on the facade to another. Null if none is at hand.
 */
export function pickWall(
	w: RoamWorld,
	roam: Roam,
	muzzle: Vec3,
	t: RoamTuning,
	rnd: () => number
): { target: number; from: Vec3; to: Vec3 } | null {
	const s = street(w, roam);
	const near: number[] = [];
	w.buildings.forEach((b, k) => {
		if (isFallen(w, k)) return;
		const { lot } = b;
		const cx = (lot.x0 + lot.x1) / 2;
		const cz = (lot.z0 + lot.z1) / 2;
		const d = Math.hypot(cx - muzzle.x, cz - muzzle.z);
		if (d < t.reach[0] || d > t.reach[1]) return;
		const [lo, hi] = s.axis === 'x' ? [lot.z0, lot.z1] : [lot.x0, lot.x1];
		const edge = lo > s.at ? lo - s.at : s.at - hi;
		if (edge < 0 || edge > s.width / 2 + t.front) return;
		near.push(k);
	});
	for (let tries = 0; tries < 4 && near.length; tries++) {
		const k = near.splice(Math.floor(rnd() * near.length), 1)[0]!;
		const b = w.buildings[k]!;
		const { lot } = b;
		const ceiling = Math.min(b.top - 3, muzzle.y + 30);
		if (ceiling < 6) continue;
		const y = 6 + rnd() * (ceiling - 6);
		// The facade toward the street, at a point along it near the intruder.
		const point =
			s.axis === 'x'
				? {
						x: clamp(muzzle.x + (rnd() - 0.5) * 120, lot.x0 + 3, lot.x1 - 3),
						y,
						z: lot.z0 > s.at ? lot.z0 : lot.z1
					}
				: {
						x: lot.x0 > s.at ? lot.x0 : lot.x1,
						y,
						z: clamp(muzzle.z + (rnd() - 0.5) * 120, lot.z0 + 3, lot.z1 - 3)
					};
		// Where it aims on the wall; its rounds stop on whatever is in the way (`landing`, #971 S2).
		const hit = (p: Vec3) => {
			const to = sub(p, muzzle);
			const dir = unit(to);
			const d = raycast(b.boxes, muzzle, dir, length(to) + 40);
			return d === null
				? null
				: { x: muzzle.x + dir.x * d, y: muzzle.y + dir.y * d, z: muzzle.z + dir.z * d };
		};
		const start = hit(point);
		if (!start) continue;
		// The burst walks along the wall, and a little up or down.
		const sweep = (rnd() - 0.5) * 2 * t.sweep;
		const rise = (rnd() - 0.5) * 2 * t.rise;
		const end =
			hit(
				s.axis === 'x'
					? { x: point.x + sweep, y: clamp(y + rise, 4, ceiling), z: point.z }
					: { x: point.x, y: clamp(y + rise, 4, ceiling), z: point.z + sweep }
			) ?? start;
		return { target: k, from: start, to: end };
	}
	return null;
}

/**
 * Where a round aimed at `aim` lands (#971 S2): on the first thing in its way
 * its rounds stop on (core/world/occlusion MASKS.enemyRound: a building
 * anywhere on the line, a deck, a car, a barrier, another foe's body in
 * `bodies`), else there.
 */
export function landing(w: RoamWorld, muzzle: Vec3, aim: Vec3, bodies: readonly Box[] = []): Vec3 {
	return ray(w.occluders, muzzle, aim, 'enemyRound', { bodies })?.point ?? aim;
}

/**
 * Where a round aimed at `aim`, at a quarry that may be elevated or in the air
 * (#585, #3637), stops: it flies `past` metres beyond, and lands on the first
 * thing in its way (as `landing`), or the street, or flies on out of sight.
 */
export function through(
	w: RoamWorld,
	muzzle: Vec3,
	aim: Vec3,
	past: number,
	bodies: readonly Box[] = []
): Vec3 {
	return throughEnd(w, muzzle, aim, past, bodies, null).point;
}

/** `through`, through the run's windows (#1391, guide/glassRounds), with whether it hit a surface (`lands`). */
export function throughEnd(
	w: RoamWorld,
	muzzle: Vec3,
	aim: Vec3,
	past: number,
	bodies: readonly Box[] = [],
	windows: Windows | null = null
): RoundEnd & { readonly lands: 'world' | 'none' } {
	const span = sub(aim, muzzle);
	const dist = length(span);
	if (dist <= 1e-9) return { point: aim, reached: true, lands: 'none' };
	const dir = { x: span.x / dist, y: span.y / dist, z: span.z / dist };
	let reach = dist + past;
	let onFloor = false;
	const floorY = Math.min(0, aim.y);
	// The street, where the hold's slab is not in the world (a layout made by hand).
	if (dir.y < -1e-6 && muzzle.y > floorY) {
		const toFloor = (muzzle.y - floorY) / -dir.y;
		if (toFloor <= reach) {
			reach = toFloor;
			onFloor = true;
		}
	}
	const end = {
		x: muzzle.x + dir.x * reach,
		y: muzzle.y + dir.y * reach,
		z: muzzle.z + dir.z * reach
	};
	const hit = roundEnd(w.occluders, muzzle, end, 'enemyRound', windows, bodies);
	return { ...hit, lands: !hit.reached || onFloor ? 'world' : 'none' };
}

/** What it knows of you (#449) this step, by `t`; null or absent without the alert model. */
function heeded(lead: Lead, rules: RoamRules, quarry: Quarry, dtMs: number, t: RoamRules['alert']) {
	return (
		t &&
		stepAlert(
			lead.roam!.alert ?? createAlert(),
			rules.world,
			lead.position,
			lead.orientation,
			quarry,
			dtMs,
			t,
			rules.worldNoise ? heedOf(rules.worldNoise, lead.role) : null
		)
	);
}

/**
 * The senses alone of a foe that holds still (#2582, core/foes/dollStare): what
 * `stepRoam` would have it know of you, with its type's skill, `as` changed.
 */
export function awareOf(
	lead: Lead,
	given: RoamRules,
	quarry: Quarry,
	dtMs: number,
	as: (t: AlertTuning) => AlertTuning
) {
	const { rules } = skilled(given, lead.role, lead.edge, lead.ace);
	return heeded(lead, rules, quarry, dtMs, rules.alert && as(rules.alert));
}

/** One fixed step of the intruder at large. `lead.roam` must be set (startRoam). */
export function stepRoam(lead: Lead, given: RoamRules, quarry: Quarry, dtMs: number): RoamStep {
	const roam0 = lead.roam!;
	if (isDown(lead.health))
		return { lead: { ...lead, before: lead.position, moving: false }, shots: [], blasts: [] };
	// Learned enemies (#627): its mind first, if it drives this one.
	const learned = given.learned?.step(lead, given, quarry, dtMs);
	if (learned) return learned;
	// Its unit type's skill (#909, guide/skill): the one mind, used as well as it can.
	const skill = skilled(given, lead.role, lead.edge, lead.ace);
	// The boss flies higher (#1331): her own heights over the same rules.
	const rules = lead.role === 'boss' ? aloft(skill.rules) : skill.rules;
	// Where its rounds leave (#1331, core/foes/muzzles): a flyer wears the
	// power armour and fires from its forearms; a pod from its old point.
	// The boss fires from the model the game draws her as (#1466, `foeModel`):
	// Miriya's tri-barrels (#1289), or with `?pods=off` the armour's forearms.
	// A walker with measured guns fires from them (#1836: the Torrak's eye).
	// The green Rau's (#2045): from its forearms as its attitude has them drawn.
	const flyerGuns =
		FOE_MUZZLES[lead.role === 'boss' ? foeModel('boss', given.pods) : 'queadluun'] ?? null;
	const guns = lead.walker
		? walkerGuns(foeModel(lead, given.pods))
		: lead.rau && flyerGuns === FOE_MUZZLES.queadluun
			? rauMuzzles(rauAttitude(lead.rau))
			: flyerGuns;
	const { world: w, tuning: t } = rules;
	const rnd = generator(roam0.seed);
	const r = () => rnd.next();
	const dt = dtMs / 1000;

	// Its mood drifts.
	let { whim, whimTarget, whimMs } = roam0;
	whimMs -= dtMs;
	if (whimMs <= 0) {
		whimTarget = r();
		whimMs = t.whimMs[0] + r() * (t.whimMs[1] - t.whimMs[0]);
	}
	whim = rules.whim ?? whimTarget + (whim - whimTarget) * decay(dtMs, t.whimTau);

	// What it knows of you (#449): from where it is and faces, before it decides.
	const aware = heeded(lead, rules, quarry, dtMs, rules.alert);
	// ...and of your parked Veritech (#451), which only its eyes can find.
	const parked = quarry.parked
		? sightParked(
				roam0.parked,
				w,
				lead.position,
				lead.orientation,
				quarry.parked,
				dtMs,
				rules.alert ?? ALERT
			)
		: undefined;
	let roamNow: Roam = {
		...roam0,
		whim,
		whimTarget,
		whimMs,
		...(aware ? { alert: aware.alert } : {})
	};
	// A sighting holds only while there is a parked machine to see.
	if (parked) roamNow = { ...roamNow, parked };
	else if (roamNow.parked) roamNow = withoutSighting(roamNow);
	// Its search (#1150, guide/search): lost you, it looks round the next corners.
	const searcher = rules.search && aware ? searcherOf(rules.search, lead.role) : null;
	const looking = searchGoal(roam0.search);
	const search = searcher
		? stepSearch(roam0.search, {
				searcher,
				was: roam0.alert?.state,
				now: aware!.alert.state,
				at: aware!.alert.at,
				world: !!aware!.alert.world,
				there: !!looking && flat(lead.position, at(w, nearestNode(w, looking))) < SEARCH_THERE,
				next: (straight) => nextCorner(w, nearestNode(w, lead.position), roam0.from, straight, r),
				dtMs,
				r
			})
		: undefined;
	const searchGoalAt = searchGoal(search);
	// A search over is gone from its record, not left as it was.
	if (!search && roamNow.search) roamNow = withoutSearch(roamNow);
	// The officer sees you in through a window (#1391): it fires, not waits at the door.
	const seesInside = firesThroughGlass(rules, lead.role, roamNow.alert, quarry);
	// Its tactics (#910, guide/tactics): an officer's or the boss's, or an order it was given.
	const tacticked =
		rules.tactics && (tactical(lead.role) || roam0.tactic)
			? stepTactic(
					roam0.tactic ?? createTactic(),
					{
						role: lead.role,
						world: w,
						eye: lead.position,
						quarry,
						alert: roamNow.alert,
						raised: aware?.raised ?? null,
						ear: rules.alert?.ear ?? 1,
						dtMs,
						...(seesInside ? { inView: true } : {})
					},
					rules.tactics
				)
			: null;
	// Its flank (#1150, guide/flank): the way round it was given, walked as a plan.
	const flanker = rules.flank ? flankOf(rules.flank, lead.role) : null;
	const flank =
		flanker && roam0.flank
			? stepFlank(roam0.flank, {
					flanker,
					eye: lead.position,
					at: quarry.afoot ? null : roamNow.alert ? roamNow.alert.at : quarry.position,
					dtMs
				})
			: undefined;
	const round = tacticked?.plan ? undefined : flank?.goals[0];
	const plan: Plan | null =
		tacticked?.plan ?? (round ? { goal: round, stand: 0, face: round, mark: null } : null);
	// What it goes for: the pilot, unless it has found the parked machine and
	// not the pilot in the open, and then the machine.
	const known = !roamNow.alert || roamNow.alert.state === 'spotted';
	// Smart, not psychic (#2687): out of its sight it knows where it last saw or
	// heard you (#585, #2147), not where you have gone nor which way you face.
	// With no lead at all it has nothing to go for: only its prowl (#691, `drift`
	// below) knows roughly where you are, on purpose.
	const unseen: Quarry | null =
		aware && !aware.alert.sees
			? { ...quarry, position: aware.alert.at ?? lead.position, forward: null }
			: null;
	const had = unseen ?? quarry;
	const pilotOpen = quarry.afoot && known && !sheltered(w, had.position);
	// Witnessed building search (#2115): a walking Regult that saw the pilot cross
	// into a building retains the entrance and checks reachable viewpoints.
	const wasSeeing = !!roam0.alert?.sees;
	const nowSees = !!aware?.alert.sees;
	const buildingSearch =
		aware && lead.walker && (lead.role ?? 'tactical') === 'tactical'
			? stepBuildingSearch(roam0.buildingSearch, {
					world: w,
					eye: lead.position,
					wasSeeing,
					sees: nowSees,
					wasAt: roam0.alert?.at ?? null,
					now: aware.alert.state,
					at: aware.alert.at,
					worldSound: !!aware.alert.world,
					shot: !!aware.alert.shot,
					crossedBuilding:
						!roam0.buildingSearch && wasSeeing && !nowSees && quarry.afoot
							? shelterOf(w, quarry.position)
							: null,
					interrupted:
						!!plan || !!parked?.spotted || (!!roam0.retreat && roam0.retreat.phase !== 'none'),
					dtMs
				})
			: undefined;
	if (!buildingSearch && roamNow.buildingSearch) roamNow = withoutBuildingSearch(roamNow);
	const critical = lead.health.left <= lead.health.max * 0.4;
	const was = roam0.retreat;
	const shieldAge = was && was.hitAt === lead.shield?.hitAt ? was.sinceMs : 0;
	const trial =
		given.lab &&
		lead.walker?.grounded &&
		(lead.role ?? 'tactical') === 'tactical' &&
		// The Male Power Armor shares the role and is not a Regult (#3290).
		!lead.look &&
		// Badly hurt and breaking off (#2940): when to run, and till when, is the rules', never learned.
		roam0.brain.action !== 'wary' &&
		!plan &&
		aware &&
		!parked?.spotted
			? decide(
					given.lab,
					lead.position,
					aware.alert,
					critical || shieldNow(lead.shield, shieldAge, FOE_SHIELDS.shield) < 0.3,
					roam0.trial,
					dtMs,
					buildingEvidenceOf(buildingSearch),
					given.lab.gen2
						? {
								shot: !!aware.alert.shot,
								retreating: !!roam0.retreat && roam0.retreat.phase !== 'none'
							}
						: undefined,
					aimsAcrossGlass(rules, skill, aware.alert)
				)
			: null;
	// Regult Gen 2 (#2133): giving up a lost search forgets the lead, its
	// corner search and its witnessed building, and it goes back to its rounds.
	const gaveUp = !!trial?.gaveUp;
	if (gaveUp) {
		roamNow = { ...withoutSearch(withoutBuildingSearch(roamNow)), alert: createAlert() };
	}
	const searchKept = gaveUp ? undefined : search;
	const buildingKept = gaveUp ? undefined : buildingSearch;
	const searching = gaveUp ? null : (buildingSearchGoal(buildingSearch) ?? searchGoalAt);
	// While contact is lost, even prowl and aiming read only a remembered point.
	// Do not switch quarry or read a hidden player's heading when the pod turns away.
	const committed = !!was && was.phase !== 'none' && !plan && !parked?.spotted;
	const blind = committed && !!aware && !nowSees;
	const remembered = blind && aware.alert.state === 'spotted' ? aware.alert.at : null;
	const prey: Quarry = blind
		? { position: remembered ?? lead.position, afoot: !remembered, forward: null }
		: trial &&
			  trial.choice !== 'attack' &&
			  trial.choice !== 'withdraw' &&
			  !(trial.choice === 'search' && nowSees)
			? { position: trial.target ?? lead.position, afoot: true, forward: null }
			: parked?.spotted && quarry.parked && !pilotOpen
				? { position: quarry.parked, afoot: true, forward: null, wreck: true }
				: had;
	// Its prowl back toward the player (#691): the one thing that reads where a
	// hidden player is, and only once it has given them up (no lead).
	// On its learned patrol too (#3290): a wave that had all given up would never come back.
	const adrift = prey === unseen || (!!trial && trial.choice === 'patrol');
	const drift: Quarry = adrift && !aware?.alert.at ? quarry : prey;
	const drifts = flat(lead.position, drift.position) > (drift.afoot ? t.prowl : t.prowlArmed);
	// A charge at the machine, not a hunt for a pilot (#585).
	const charging = !prey.afoot;
	// Foes and glass (#1391): the officer fires on a pilot it sees in through a
	// window; only the boss shoots up a building.
	const glassShot = prey === quarry && seesInside;
	const demolish = demolishes(rules, lead.role);
	// Seen only through glass (#2353): a foe that cannot shoot through it watches, and holds its fire.
	const glassOnly = !glassShot && !prey.wreck && !!roamNow.alert?.sees && !!roamNow.alert.glass;
	const veiled = glassOnly && !aimsAcrossGlass(rules, skill, roamNow.alert);
	const glassFire = glassOnly && !veiled;
	// Hold coming-round across solid piers/corners while spotted until it gains open sight (#3635).
	const comingRound =
		veiled || (!!roam0.veiled && !!aware && !nowSees && roamNow.alert?.state === 'spotted');
	if (!comingRound && roamNow.veiled) roamNow = withoutVeiled(roamNow);
	const brain = stepBrain(
		roamNow.brain,
		dtMs,
		() =>
			senseRoam(lead, roamNow, prey, w, {
				through: glassShot,
				havoc: demolish,
				veiled,
				across: glassFire
			}),
		roamTree(rules.behaviour, neverRuns(lead.role)),
		rules.brain,
		undefined,
		// Badly hurt mid-fight, a kind that falls back breaks off (#2940).
		breaksOff(rules.fallback, lead.role) ? 'wary' : undefined
	);
	// A plan (#910) says what it does: makes its way, holds, or shoots its mark.
	const toPlan = plan
		? plan.lot
			? toRect(plan.lot, lead.position)
			: flat(lead.position, plan.goal)
		: 0;
	const holding = !!plan && toPlan <= plan.stand && !(plan.mark && roam0.tactic?.blocked);
	// Its retreat (#1150, guide/fallback): shield beaten down in a fight with a
	// machine, it may break off till it has it back.
	const fall = rules.fallback && !plan ? fallOf(rules.fallback, lead.role) : null;
	// The policy proposes. The shared controller owns recovery and cooldown;
	// a declined withdrawal against a visible target continues the engagement.
	const request = trial?.choice === 'withdraw' ? (critical ? 'escape' : 'reset') : undefined;
	const retreat = fall
		? stepRetreat(was ?? createRetreat(), {
				fall,
				shield: lead.shield,
				tuning: FOE_SHIELDS.shield,
				request,
				fighting:
					!!request ||
					!!remembered ||
					(committed && !!was?.intent && nowSees) ||
					(charging &&
						roamNow.joined &&
						(brain.action === 'hunt' ||
							(!!was && was.phase !== 'none' && brain.action !== 'havoc'))),
				inLine: () =>
					inLine(w, prey.position, { position: lead.position, afoot: false, forward: null }),
				dtMs,
				r
			})
		: undefined;
	const fled = running(fall, retreat);
	const withdrawn = withdrawing(fall, retreat);
	const hidden = hiding(fall, retreat);
	const prevAction =
		(roam0.tactic?.last as CityAction | undefined) ?? roam0.acted ?? roam0.brain.action ?? 'wander';
	const action: CityAction = plan
		? plan.mark && toPlan <= plan.stand + MARK_REACH
			? 'havoc'
			: 'wander'
		: fled
			? // The grunt's: it turns and runs.
				'wary'
			: withdrawn || hidden
				? // The officer's: its guns stay on the machine.
					'hunt'
				: trial
					? // The step it breaks off (above).
						brain.action === 'wary'
						? 'wary'
						: trial.choice === 'attack' || trial.choice === 'withdraw'
							? 'hunt'
							: 'wander'
					: brain.action === 'hunt' && comingRound
						? // Seen only through glass it cannot shoot through (#2353, #3635), or passing behind a
							// corner on its way round: keep walking until it has an open line of sight.
							'wander'
						: (brain.action ?? 'wander');
	const changed = action !== prevAction;
	const decided = brain.decisions !== roam0.brain.decisions;
	const gap = flat(lead.position, prey.position);
	// Its second look (#1150, guide/retell): a hunt begun soon after it last
	// fired on one stands a share of its telegraph; set as the hunt begins.
	const retell = rules.retell ? retellOf(rules.retell, lead.role) : null;
	const tell = !retell
		? t.telegraphMs
		: changed && action === 'hunt'
			? tellOf(t.telegraphMs, retell, roam0.firedMs)
			: (roam0.tell ?? t.telegraphMs);
	// The street it is on, and how far across it something is from its centre line.
	const lane = street(w, roamNow);
	const across = (p: { x: number; z: number }) => (lane.axis === 'x' ? p.z : p.x) - lane.at;
	// Its corner (#1150, guide/corner): at its stand-off from a machine it has
	// spotted, a cross street at hand, it fires from the corner and steps behind
	// it between bursts.
	const cornering = rules.corners ? cornerOf(rules.corners, lead.role) : null;
	const peekWas = roam0.peek;
	const spots = peekWas?.at ? cornerSpots(w, lane, peekWas.at, lead.position) : null;
	const peek = cornering
		? stepPeek(peekWas ?? createPeek(), {
				corner: cornering,
				engaged:
					action === 'hunt' &&
					charging &&
					!plan &&
					roamNow.joined &&
					(!roamNow.alert || roamNow.alert.state === 'spotted') &&
					!fled &&
					!withdrawn &&
					!hidden &&
					!(roam0.perch && roam0.perch.lift > 0),
				held:
					!!spots &&
					flat(spots.centre, prey.position) >= cornering.near * t.charge.stalk - 6 &&
					flat(spots.centre, prey.position) <= t.charge.stalk + cornering.slack + 15,
				there:
					!!spots &&
					flat(lead.position, peekWas?.phase === 'in' ? spots.in : spots.out) < CORNER_THERE,
				inStreet: Math.abs(across(lead.position)) <= freeHalf(lane.width) + 1,
				bursts: roam0.bursts,
				left: roam0.left,
				find: () => findCorner(w, roamNow, lane, lead.position, prey, cornering, t.charge.stalk),
				hidden: () => !!spots && !inLine(w, spots.in, prey),
				dtMs,
				r
			})
		: undefined;
	// The corner it has this step, and its places there.
	const corner = peeking(peek) ? peek.at : null;
	const places = corner ? cornerSpots(w, lane, corner, lead.position) : null;
	// Where a flyer flies on this action, before any climb for a line.
	const cruise =
		action === 'hunt' && charging
			? clamp(prey.position.y, t.height.hunt, t.charge.ceiling)
			: t.height[action];
	// High ground (#1150, guide/highground): its line blocked on a hunt, the
	// body that can goes up for one. A flyer climbs; a walker with a
	// boost-hover pops up; a walker without keeps the street.
	const body = lead.walker;
	const highs = rules.highground && !plan ? highOf(rules.highground, lead.role) : null;
	const high = highs && (highs.style === 'climb' ? !body : !!body?.boosters?.hover) ? highs : null;
	const perchBase = body ? body.stand + (body.ground ?? 0) : cruise;
	const perch = high
		? stepPerch(roam0.perch ?? createPerch(), {
				high,
				active:
					action === 'hunt' &&
					roamNow.joined &&
					!fled &&
					!withdrawn &&
					!hidden &&
					// Behind a corner by its own choice (#1150, guide/corner): no line is the point.
					!corner &&
					(!roamNow.alert || roamNow.alert.state === 'spotted' || !!prey.wreck) &&
					!(prey.afoot && !prey.wreck && sheltered(w, prey.position)),
				clear: (lift) =>
					inLine(
						w,
						muzzleOf(
							{ x: lead.position.x, y: perchBase + lift, z: lead.position.z },
							lead.orientation,
							guns
						),
						prey
					),
				dtMs
			})
		: undefined;
	const lift = perch?.lift ?? 0;

	// Where it goes: along the streets, intersection to intersection.
	let { node, from, joined } = roamNow;
	// Its footwork (#1150, guide/footwork): at its stand-off from a machine it
	// has charged, it backs up and side-steps rather than stand to be shot.
	const foot = rules.footwork ? footOf(rules.footwork, lead.role) : null;
	const mark = markOf(lead.health.left, lead.shield?.hitAt);
	// Its guns' line from `p` to the machine, as they will be once it has turned to face it.
	const clearShot = (p: { x: number; z: number }) => {
		const eye = { x: p.x, y: lead.position.y, z: p.z };
		const to = sub(prey.position, eye);
		const faced = lookRotation(unit({ x: to.x, y: 0, z: to.z }));
		const gun = muzzleOf(eye, faced, guns);
		const seen = sightLine(w, eye, prey.position);
		return (
			(seen === 'clear' || (glassFire && seen !== 'blocked')) &&
			(inLine(w, gun, prey) || (glassFire && glassLine(w, gun, prey)))
		);
	};
	// Regult Gen 3 (#2672, guide/regultGen3): in a fight with a machine it has
	// spotted, a learned choice moves its feet. It knows it fights a machine only
	// from having seen one: out of sight, nothing here reads what the player is.
	const gen3 = given.lab?.gen3;
	const fights = !!gen3 && !!trial && !gaveUp && !buildingKept && joined && !corner && !comingRound;
	const met = nowSees ? !quarry.afoot : !!roam0.duel;
	const spottedAt = roamNow.alert?.state === 'spotted' ? roamNow.alert.at : null;
	const engaged = fights && met && !!spottedAt;
	const breaks = fled || withdrawn || hidden;
	let duel: Engagement | null = null;
	let decidedDuel: Gen3Choice | null = null;
	if (gen3 && (roam0.duel ? !nowSees || met : engaged)) {
		const had = roam0.duel ?? createEngagement(spottedAt!, mark);
		const seenNow = {
			eye: lead.position,
			speed: Math.hypot(roam0.velocity.x, roam0.velocity.z),
			at: spottedAt ?? had.at,
			sees: nowSees,
			standoff: t.charge.stalk,
			weak: critical || shieldNow(lead.shield, shieldAge, FOE_SHIELDS.shield) < 0.3,
			fired: roam0.firedMs === 0,
			mark,
			overridden: !!roam0.duel?.overridden,
			dtMs
		};
		if (engaged && !breaks) {
			const next = stepEngagement(
				had,
				{
					...seenNow,
					line: () => clearShot(lead.position),
					angle: (avoid) => newAngle(w, roamNow, lead.position, prey, avoid, t.charge.stalk)
				},
				gen3
			);
			duel = next?.engagement ?? null;
			decidedDuel = next?.decided ?? null;
		} else duel = rememberGen3(had, seenNow);
	}
	/** The move it makes this step; null, its feet are the rules'. */
	const move: Move | null = duel && engaged && !breaks ? duel.move : null;
	const stood =
		foot &&
		stepFooting(roam0.footing ?? createFooting(mark), {
			// Backing up is Gen 3's to choose; it keeps its side-steps while it holds.
			foot: move ? { ...foot, back: 0 } : foot,
			holding:
				action === 'hunt' &&
				charging &&
				!plan &&
				joined &&
				(move ? move === 'hold' : gap < t.charge.stalk) &&
				!withdrawn &&
				!hidden &&
				!corner,
			gap,
			standoff: t.charge.stalk,
			half: freeHalf(lane.width),
			off: across(lead.position),
			threat: prey.forward ? aimedAt(lead.position, prey) : 0,
			mark,
			dtMs,
			r
		});
	const footing = stood && move === 'backpedal' ? { ...stood, backing: true } : stood;
	const backing = !!footing?.backing || withdrawn;
	const duelGoal = move === 'reposition' ? duel!.goal : null;
	const goalOf = plan?.goal;
	// The way that leads away from the machine, not the far end past it.
	const away = (n: Node2) => awayFrom(lead.position, prey.position, at(w, n));
	const rank: Ranker | null =
		trial?.choice === 'investigate' && trial.target
			? byStreet(w, trial.target)
			: duelGoal
				? byStreet(w, { x: duelGoal.x, y: 0, z: duelGoal.z })
				: goalOf
					? // A plan's post, lane or mark (#910): by the streets too (#1150).
						rules.routes
						? byStreet(w, goalOf)
						: (n: Node2) => -flat(at(w, n), goalOf)
					: backing
						? away
						: ranker(
								action,
								w,
								prey,
								gap,
								t,
								drifts ? drift.position : null,
								prey.wreck
									? undefined
									: searching
										? { ...(roamNow.alert ?? createAlert()), at: searching }
										: roamNow.alert,
								rules.routes
							);
	// It turns its path the step it starts to back up or stops (its body stays
	// on the machine), and the step it breaks and runs (#1150).
	const pivots =
		backing !== (!!roam0.footing?.backing || withdrawing(fall, was)) ||
		(fled && !running(fall, was)) ||
		(!!move && move !== 'hold' && (!!decidedDuel || move !== roam0.duel?.move));
	const by = fled ? away : rank;
	// At a corner (#1150, guide/corner) it makes for that intersection, and stays by it.
	if (corner && same(from, corner)) [node, from] = [from, node];
	if (joined && by && pivots && !corner && by(from) > by(node)) [node, from] = [from, node];
	// On a decision, a hunt, a back-off or a sound to look into may turn it
	// round mid-street. Its prowl back toward the player never does (#691):
	// at the edge of the prowl, the intersection it was made to go on to from
	// the nearest ranked worse, so it turned back, and back, and sat there.
	const turns = action !== 'wander' || !!roamNow.alert?.at || !!plan || !!searching;
	// Its ranks are metres to a goal, except backing up's and running's, which are only a way (#1150, guide/midturn).
	const midturn = rules.midturn && !backing && !fled ? turnerOf(rules.midturn, lead.role) : null;
	// A grunt (#909) is less tactical: often it plods on to the next intersection first.
	if (
		decided &&
		joined &&
		turns &&
		!corner &&
		rank &&
		(action === 'wary'
			? // Its ranks are metres off the machine, not to a goal: counted as below, the
				// nearer end always won, and at the edge of the grid it turned every decision
				// (#2947). It turns only from a way that runs at the machine. At a corner of
				// the grid every way on is a little nearer, so it holds the one it chose.
				away(node) < HEAD_ON && away(from) > away(node)
			: // ...counting how far along the street it already is (#1150, guide/midturn).
				turnsBack(
					rank(from),
					rank(node),
					flat(lead.position, at(w, from)),
					flat(lead.position, at(w, node)),
					midturn
				)) &&
		(skill.tactics >= 1 || r() < skill.tactics)
	)
		[node, from] = [from, node];
	const goal = at(w, node);
	const joining = !joined;
	// Backing up off its centre line (#1150), it has reached the intersection abreast of it.
	const abreast =
		backing &&
		Math.abs(lane.axis === 'x' ? lead.position.x - goal.x : lead.position.z - goal.z) < t.arrive &&
		Math.abs(across(lead.position)) <= lane.width / 2;
	// Making for a sound it heard, or a corner it searches (#2085): at the
	// intersection nearest it, it stays. Sent on, the next decision turned it
	// back to the goal it had just reached, and it flipped there every decision.
	const listening =
		action === 'wander' && !plan && !backing && !fled && !move
			? (searching ?? roamNow.alert?.at)
			: null;
	const stays = !!listening && !!rank && same(node, nearestNode(w, listening));
	// A witnessed building's viewpoint (#2473) stands off the building's face,
	// off the street grid: from the intersection nearest it, along its street,
	// or off the grid, it walks straight there when nothing stands between, so
	// it can dwell, look at the face and go on to the next one.
	const viewpoint = buildingKept && listening ? buildingSearchGoal(buildingKept) : null;
	const toViewpoint =
		!!viewpoint &&
		!corner &&
		(stays || !joined || onStreet(w, from, node, viewpoint)) &&
		clearLine(
			w,
			{ x: lead.position.x, y: lead.position.y, z: lead.position.z },
			{ x: viewpoint.x, y: lead.position.y, z: viewpoint.z }
		);
	// Open paved esplanade east of the last city street (#2114): once a foe reaches
	// the easternmost street while pursuing/investigating a target on the esplanade,
	// let it walk across the open paving (clamped clear of its place's edges: in the hold
	// the space window glass and the walls) instead of stopping at the street grid's eastern edge.
	const eastStreet = w.xs.at(-1)!;
	const esplanadeGoal =
		!plan && !corner && !backing && !fled && (!move || move === 'advance')
			? action === 'hunt'
				? prey.position
				: (searching ??
					(action === 'wander' ? (roamNow.alert?.at ?? (drifts ? drift.position : null)) : null))
			: null;
	const onEsplanade = lead.position.x > eastStreet + t.arrive;
	const atEastEdge = lead.position.x >= eastStreet - t.arrive;
	const esplanadePursuit = !!esplanadeGoal && esplanadeGoal.x > eastStreet + 1 && atEastEdge;
	if (esplanadePursuit) {
		joined = true;
	} else if (
		!corner &&
		!stays &&
		!toViewpoint &&
		(flat(lead.position, goal) < t.arrive || abreast)
	) {
		const next = choose(w, node, from, rank, r);
		from = node;
		node = next;
		joined = true;
	}
	// A plan's goal on the street it walks (#910): straight to it, off the line if need be.
	const target = esplanadePursuit
		? {
				x: clamp(esplanadeGoal.x, eastStreet, w.edges.x1 - 12),
				z: clamp(esplanadeGoal.z, w.edges.z0 + 16, w.edges.z1 - 16)
			}
		: toViewpoint
			? viewpoint!
			: plan && !plan.lot && onStreet(w, from, node, plan.goal)
				? plan.goal
				: at(w, node);
	// Joining the grid from below the roofs and off the street to it: up first.
	// Not on its way to a viewpoint (#2473): that is a walk with nothing in the way.
	const onLine =
		toViewpoint ||
		Math.abs(lead.position.x - target.x) < w.xw[node.i]! / 2 ||
		Math.abs(lead.position.z - target.z) < w.zw[node.j]! / 2;
	const climbFirst = joining && lead.position.y < t.clear && !onLine;
	const pace = lead.walker ? t.legs.speed : t.speed;
	let speed = pace[action];
	if (action === 'hunt' && charging)
		speed = gap < t.charge.stalk ? 0 : lead.walker ? t.legs.charge : t.charge.speed;
	else if (action === 'hunt' && (gap < t.stalk || roam0.actionMs < tell)) speed = 0;
	if (action === 'wary' && gap > t.standoff * 1.3) speed = pace.wander;
	// Going round (#1150, guide/flank): at its charge, not its prowl.
	if (round) speed = lead.walker ? t.legs.charge : t.charge.speed;
	if (holding) speed = 0;
	if (climbFirst) speed = 0;
	// At its stand-off (#1150): backwards down its street, or not along it at all.
	const stepping = !!foot && !!footing && speed === 0 && !climbFirst && !holding && footed(footing);
	if (stepping && backing) speed = foot.backSpeed;
	if (move && !climbFirst)
		speed = move === 'hold' ? 0 : move === 'backpedal' ? (foot?.backSpeed ?? 0) : t.legs.charge;
	// Falling back (#1150): away at its own pace, then still, out of the machine's line.
	// A role with no dedicated withdrawal speed keeps its own pursuit pace.
	if (fall && withdrawn && !climbFirst) speed = fall.speed || pace.hunt;
	if (hidden) speed = 0;
	// Its own pace on its legs (#1836: the Torrak plods).
	if (lead.walker?.pace !== undefined) speed *= lead.walker.pace;
	const toward = { x: target.x - lead.position.x, y: 0, z: target.z - lead.position.z };
	const dist = Math.hypot(toward.x, toward.z);
	// Ease into the intersection rather than overshoot it.
	const cap = Math.min(speed, Math.sqrt(2 * t.accel * dist));
	let want =
		dist > 1e-6
			? { x: (toward.x / dist) * cap, y: 0, z: (toward.z / dist) * cap }
			: { x: 0, y: 0, z: 0 };
	const now = street(w, { node, from });
	// Owed a burst at a machine it sees (its telegraph under way, or rounds left),
	// a walker keeps its line of fire (#2671). A flyer climbs for one instead.
	const owed = roam0.left > 0 || changed || roam0.waitMs <= 0;
	const keeps = !!lead.walker && owed && nowSees && !veiled;
	let override: DuelTrace['override'] = breaks ? 'retreating' : null;
	if (stepping && now.axis === lane.axis && now.at === lane.at) {
		// Its footwork (#1150): along its street only as it backs up, and across
		// it to where it steps, easing in.
		const err = footing.lat - across(lead.position);
		const side =
			Math.abs(err) > 0.2
				? Math.sign(err) * Math.min(foot.sideSpeed, Math.sqrt(2 * t.accel * Math.abs(err)))
				: 0;
		want = lane.axis === 'x' ? { x: want.x, y: 0, z: side } : { x: side, y: 0, z: want.z };
		if (keeps) {
			const kept = keepShot(lead.position, want, t.accel, clearShot);
			if (move && move !== 'hold') override = keptOver(want, kept);
			want = { x: kept.x, y: 0, z: kept.z };
		}
	} else if (move && move !== 'hold' && keeps) {
		// Gen 3's move waits on the shot the same way (#2672).
		const kept = keepShot(lead.position, want, t.accel, clearShot);
		override = keptOver(want, kept);
		want = { x: kept.x, y: 0, z: kept.z };
	}
	// Spacing (#1150, guide/spacing): in a column down its street, it walks
	// its side of it, easing back to the centre line to turn at the next
	// intersection. Not while it side-steps, peeks, goes round or holds a plan.
	const spacer = rules.spacing ? spacerOf(rules.spacing, lead.role) : null;
	const file = spacer ? stepFile(roam0.file, dtMs) : undefined;
	if (
		file &&
		joined &&
		!onEsplanade &&
		!esplanadePursuit &&
		!stepping &&
		!move &&
		!corner &&
		!round &&
		!plan &&
		!climbFirst &&
		now.axis === lane.axis &&
		now.at === lane.at
	) {
		const toNode = Math.abs(
			lane.axis === 'x' ? target.x - lead.position.x : target.z - lead.position.z
		);
		const ease = clamp((toNode - t.arrive) / TURN_IN, 0, 1);
		const lat = fileLat(file, spacer, lane.width) * ease;
		if (ease > 0 && (lat !== 0 || Math.abs(across(lead.position)) > 0.2)) {
			const err = lat - across(lead.position);
			const side =
				Math.abs(err) > 0.2
					? Math.sign(err) * Math.min(spacer!.sideSpeed, Math.sqrt(2 * t.accel * Math.abs(err)))
					: 0;
			want = lane.axis === 'x' ? { x: want.x, y: 0, z: side } : { x: side, y: 0, z: want.z };
		}
	}
	if (cornering && peek && places) {
		// Its corner (#1150, guide/corner): to the mouth of the cross street, into
		// it behind the corner, or back into its own street; past its kerb only
		// abreast of the cross street, never through the corner building.
		const free = freeHalf(lane.width);
		const s = lane.axis === 'x' ? lead.position.x : lead.position.z;
		const off = across(lead.position);
		const leaving = peek.phase === 'leave';
		const abreastOf = Math.abs(places.along - s) < places.mouth;
		const to =
			peek.phase === 'in' && abreastOf
				? places.inAcross
				: clamp(leaving ? off : places.outAcross, -free, free);
		const ea = leaving ? 0 : places.along - s;
		const ec = to - off;
		const d = Math.hypot(ea, ec);
		const v = d > 0.2 ? Math.min(cornering.speed, Math.sqrt(2 * t.accel * d)) / d : 0;
		want = lane.axis === 'x' ? { x: ea * v, y: 0, z: ec * v } : { x: ec * v, y: 0, z: ea * v };
	}
	const dv = { x: want.x - roam0.velocity.x, z: want.z - roam0.velocity.z };
	const dl = Math.hypot(dv.x, dv.z);
	const step = Math.min(dl, t.accel * dt);
	const vx = roam0.velocity.x + (dl > 1e-9 ? (dv.x / dl) * step : 0);
	const vz = roam0.velocity.z + (dl > 1e-9 ? (dv.z / dl) * step : 0);
	const walker = lead.walker;
	let vy: number;
	let legs: Walk | null = null;
	if (walker && !(joining && !onLine)) {
		legs = stride(
			// At a corner (#1150, guide/corner) it keeps its feet on the street: a hop would show it over the roofs.
			corner ? { ...walker, hopMs: Math.max(walker.hopMs, 500) } : walker,
			roam0.velocity.y,
			lead.position.y,
			Math.hypot(vx, vz),
			action,
			charging,
			t,
			dt,
			r,
			walker.boosters
				? popUp(ahead(w, lead.position, vx, vz, walker.boosters), lift)
				: rules.reasonedHops && walker.grounded && !walker.earthbound && walker.hopMs <= dtMs
					? traversal(w, from, node, lead.position, vx, vz, t.legs)
					: null,
			!!rules.reasonedHops
		);
		vy = legs.vy;
	} else {
		const height = climbFirst
			? t.clear + 10
			: walker
				? Math.max(lead.position.y, t.clear + 10)
				: lift > 0
					? Math.min(Math.max(t.clear, t.charge.ceiling), cruise + lift)
					: action === 'hunt' && charging
						? cruise
						: plan?.height !== undefined
							? clamp(plan.height, t.height[action], t.clear)
							: t.height[action];
		vy = clamp((height - lead.position.y) / 0.8, -t.climb, t.climb);
	}
	// In the air on its own boosters it goes faster over the ground (#770).
	const surge = legs && !legs.walker.grounded && walker?.boosters ? walker.boosters.surge : 1;
	// Backing up (#1150), against where it faces: its legs run in reverse.
	if (legs && walker) {
		const f = rotateVector(lead.orientation, { x: 0, y: 0, z: 1 });
		const going = Math.hypot(vx, vz);
		const reverse = (backing || !!corner) && going > 1 && (vx * f.x + vz * f.z) / going < -0.5;
		const walked = legs.walker.stride - walker.stride;
		if (reverse)
			legs = { ...legs, walker: { ...legs.walker, stride: walker.stride - walked, reverse } };
		else if (legs.walker.reverse) legs = { ...legs, walker: { ...legs.walker, reverse: false } };
	}
	const position = {
		x: lead.position.x + vx * surge * dt,
		y: legs ? legs.y : lead.position.y + vy * dt,
		z: lead.position.z + vz * surge * dt
	};
	const velocity = { x: vx, y: vy, z: vz };

	// What it faces: its quarry on a hunt, its wall in a spell of havoc, else where it goes.
	const actionMs = changed ? 0 : roam0.actionMs + dtMs;
	const ground = Math.hypot(vx, vz);
	let look: Vec3 | null = null;
	// A burst under way, firing only when faced (#1241): its torso turns onto the next round's line.
	const next =
		rules.faceFire != null && !changed && (action === 'hunt' || action === 'havoc')
			? burstPoint(
					roam0,
					t,
					position,
					action === 'hunt' ? prey : undefined,
					skill.track,
					actionMs,
					t.turnTau * 1000
				)
			: null;
	// Ahead by its own drift over one turn's lag (`turnTau`), so a pod firing as it
	// goes keeps up with the line sliding past it, rather than trailing it.
	if (next)
		look = {
			x: next.x - position.x - vx * surge * t.turnTau,
			y: next.y - position.y,
			z: next.z - position.z - vz * surge * t.turnTau
		};
	else if (action === 'hunt') look = sub(prey.position, position);
	else if (action === 'havoc' && roam0.aimFrom) look = sub(roam0.aimFrom, position);
	// Holding to a plan (#910): its door, its building, its car.
	else if (plan && (holding || action === 'havoc')) look = sub(plan.face, position);
	// It turns to the sound, or to where it had you (#449).
	// ...but going round (#1150, guide/flank) it faces the way it goes.
	// ...and searching (#1150, guide/search), the way it goes, round the next corner.
	else if (trial?.choice === 'investigate' && trial.target) look = sub(trial.target, position);
	else if (
		buildingKept?.active &&
		buildingKept.viewpoints[buildingKept.index] &&
		flat(position, buildingKept.viewpoints[buildingKept.index]!.at) <=
			BUILDING_SEARCH.viewpointThere
	)
		look = sub(buildingKept.viewpoints[buildingKept.index]!.look, position);
	else if (action === 'wander' && roamNow.alert?.at && !round && !searching)
		look = sub(roamNow.alert.at, position);
	else if (ground > 3) look = { x: vx, y: 0, z: vz };
	// A walker stays upright on its legs: it turns, it never pitches (#448).
	const tilt = walker ? 0 : 0.3;
	const facing =
		look && (!walker || Math.hypot(look.x, look.z) > 1e-6)
			? lookRotation(unit({ x: look.x, y: look.y * tilt, z: look.z }))
			: lead.orientation;
	const orientation: Quat = slerp(lead.orientation, facing, 1 - decay(dtMs, t.turnTau));

	// Its guns.
	const fired = fire(
		{ ...withoutDuel(roamNow), node, from, joined, brain, actionMs },
		action,
		changed,
		position,
		orientation,
		prey,
		rules,
		dtMs,
		r,
		skill.spread,
		plan?.mark ?? null,
		tell,
		guns,
		skill.roundWeight,
		skill.track,
		{
			hold: blind || veiled,
			shot: glassShot,
			across: glassFire,
			windows: windowsOf(rules),
			demolish
		}
	);
	// Ms since it last fired on a hunt (#1150, guide/retell).
	const firedMs =
		action === 'hunt' && fired.shots.length
			? 0
			: roam0.firedMs === undefined
				? undefined
				: roam0.firedMs + dtMs;
	// Its joints (#482): a sharp turn, a pivot or an aim swung starts the actuator.
	const creak = stepCreak(
		roam0.creak ?? CREAK_IDLE,
		turnRate(lead.orientation, orientation, dtMs),
		dtMs
	);
	const tactic = tacticked && {
		...tacticked.tactic,
		last: action,
		blocked: fired.blocked
			? true
			: fired.marked
				? false
				: tacticked.tactic.blocked && action === 'havoc',
		// A burst on a car run out (#910): that car is done with.
		smashed:
			plan?.mark?.kind === 'car' &&
			action === 'havoc' &&
			!changed &&
			roam0.left > 0 &&
			fired.roam.left === 0
				? [...tacticked.tactic.smashed, plan.mark.car]
				: tacticked.tactic.smashed
	};
	const roam: Roam = {
		...fired.roam,
		...(trial ? { trial, acted: action } : {}),
		velocity,
		seed: rnd.state,
		creak: creak.creak,
		...(tactic ? { tactic } : {}),
		...(footing ? { footing } : {}),
		...(duel ? { duel: { ...duel, overridden: override !== null } } : {}),
		...(retreat ? { retreat, acted: action } : {}),
		...(roam0.acted !== undefined || action !== (brain.action ?? 'wander')
			? { acted: action }
			: {}),
		...(comingRound ? { veiled: true as const } : {}),
		...(perch ? { perch } : {}),
		...(flank ? { flank } : {}),
		...(peek ? { peek } : {}),
		...(retell && firedMs !== undefined ? { firedMs, tell } : {}),
		...(file ? { file } : {}),
		...(searchKept ? { search: searchKept } : {}),
		...(buildingKept ? { buildingSearch: buildingKept } : {})
	};
	given.observe?.(lead.id, {
		action,
		source: plan
			? 'orders'
			: fled || withdrawn || hidden
				? 'retreat'
				: request
					? 'stand ground'
					: trial
						? 'policy'
						: 'rules',
		proposal: trial,
		policyScores: trial ? (given.lab?.policy[trial.mask] ?? null) : null,
		waypoint: target,
		interruptedBurst: changed && roam0.left > 0,
		backing,
		jumped: !!legs?.jumped,
		changed,
		tell,
		shots: fired.shots.length,
		gun: fired.gun,
		...(duel && (move || breaks)
			? {
					duel: {
						selected: duel.move,
						executed: breaks ? 'retreat' : override === 'keeps its shot' ? 'hold' : duel.move,
						override,
						decided: decidedDuel
					}
				}
			: {})
	});
	const onParked = !!prey.wreck && fired.shots.length > 0;
	return {
		lead: {
			...lead,
			before: lead.position,
			position,
			orientation,
			moving: legs ? !legs.walker.grounded : Math.hypot(vx, vy, vz) > 3,
			roam,
			// Off its line joining the grid, its legs are not stepped: it flies (#1475, the wake).
			...(walker
				? {
						walker: legs
							? legs.walker.aloft
								? { ...legs.walker, aloft: false }
								: legs.walker
							: { ...walker, grounded: false, aloft: true }
					}
				: {})
		},
		shots: fired.shots,
		blasts: fired.blasts,
		...(aware?.raised ? { raised: aware.raised } : {}),
		...(creak.sounds ? { creaked: true } : {}),
		...(onParked ? { onParked } : {}),
		...(legs?.jumped ? { jumped: true } : {})
	};
}

/**
 * Another angle on a machine (#2672, Gen 3's reposition): an intersection a
 * street or two off with a line to where the pod has it, from the pod's map of
 * the streets and nothing it could not know. Of those, the one that comes at it
 * from the most different side for the least walking. Not where it stands, nor
 * near a place in `avoid`. Null for none.
 */
function newAngle(
	w: RoamWorld,
	roam: Pick<Roam, 'node' | 'from'>,
	p: Vec3,
	prey: Quarry,
	avoid: readonly { x: number; z: number }[],
	standoff: number
): { x: number; z: number } | null {
	const q = prey.position;
	const machine: Quarry = { position: q, afoot: false, forward: null };
	const bearing = Math.atan2(p.x - q.x, p.z - q.z);
	const ends = [roam.node, roam.from];
	const nodes = new Map<number, Node2>();
	for (const n of [...ends, ...ends.flatMap((e) => neighbours(w, e))])
		nodes.set(n.i * 1024 + n.j, n);
	const ranked = [...nodes.values()]
		.map((n) => {
			const c = at(w, n);
			const turn = Math.abs(Math.atan2(c.x - q.x, c.z - q.z) - bearing);
			const side = Math.min(Math.PI / 2, turn > Math.PI ? 2 * Math.PI - turn : turn);
			return { c, far: flat(c, q), score: side - flat(c, p) / 200 };
		})
		.filter(
			({ c, far }) =>
				far > ANGLE_NEAR &&
				far < standoff * 1.3 &&
				flat(c, p) > ANGLE_NEAR / 2 &&
				!avoid.some((s) => flat(s, c) < ANGLE_NEAR / 2)
		)
		.sort((a, b) => b.score - a.score);
	// Best first, so most looks at the map are one line.
	return ranked.find(({ c }) => inLine(w, { x: c.x, y: p.y - 1, z: c.z }, machine))?.c ?? null;
}

/** What keeping its shot did to a move it wanted (#2672, footwork `keepShot`); null, nothing. */
function keptOver(
	want: { x: number; z: number },
	kept: { x: number; z: number }
): DuelTrace['override'] {
	if (kept.x === want.x && kept.z === want.z) return null;
	return kept.x === 0 && kept.z === 0 ? 'keeps its shot' : 'steps to clear its guns';
}

/** `roam` with its engagement off the record (#2672): each step puts back the one it has. */
function withoutDuel(roam: Roam): Roam {
	if (!roam.duel) return roam;
	const out: { -readonly [K in keyof Roam]?: Roam[K] } = { ...roam };
	delete out.duel;
	return out as Roam;
}

/** A new angle is no nearer the machine than this, metres, and half of it from where it has been. */
const ANGLE_NEAR = 40;

/** Half a pod's hull across, metres: it keeps this off a corner building's walls. */
const CORNER_BODY = 5;

/**
 * A corner's places on the street `lane` (#1150, guide/corner): the
 * intersection's centre; where along the street it is, and how near that a
 * foe is abreast of the cross street's mouth; where it fires from (`out`,
 * inside its own street, toward the corner) and where it hides (`in`, in the
 * cross street, the corner's `depth` past its own street's edge), as points
 * at `p`'s height and as metres across the street.
 */
function cornerSpots(
	w: RoamWorld,
	lane: { axis: 'x' | 'z'; at: number; width: number },
	c: CornerAt,
	p: Vec3
) {
	const x = lane.axis === 'x';
	const along = x ? w.xs[c.i]! : w.zs[c.j]!;
	const mouth = Math.max(2, (x ? w.xw[c.i]! : w.zw[c.j]!) / 2 - CORNER_BODY);
	const outAcross = c.side * freeHalf(lane.width);
	const inAcross = c.side * (lane.width / 2 + c.depth);
	const point = (off: number): Vec3 =>
		x ? { x: along, y: p.y, z: lane.at + off } : { x: lane.at + off, y: p.y, z: along };
	return {
		centre: point(0),
		along,
		mouth,
		outAcross,
		inAcross,
		out: point(outAcross),
		in: point(inAcross)
	};
}

/**
 * A corner at hand (#1150, guide/corner): an end of its run of street within
 * `reach`, the nearer first, the machine neither too near it nor too far,
 * with a cross street open to one side, a place behind the corner there the
 * machine has no line to (the shallowest, with `margin` to spare), and a line
 * to the machine from its mouth. The side
 * it stands nearer first. Null for none.
 */
function findCorner(
	w: RoamWorld,
	roam: Pick<Roam, 'node' | 'from'>,
	lane: { axis: 'x' | 'z'; at: number; width: number },
	p: Vec3,
	prey: Quarry,
	corner: Corner,
	standoff: number
): CornerAt | null {
	const x = lane.axis === 'x';
	const s = x ? p.x : p.z;
	const alongOf = (n: Node2) => (x ? w.xs[n.i]! : w.zs[n.j]!);
	const ends = [roam.node, roam.from]
		.filter((n) => Math.abs(alongOf(n) - s) <= corner.reach)
		.sort((a, b) => Math.abs(alongOf(a) - s) - Math.abs(alongOf(b) - s));
	const first = (x ? p.z : p.x) - lane.at < 0 ? -1 : 1;
	// From where its guns are, a little under its middle.
	const eye = { x: p.x, y: p.y - 1, z: p.z };
	for (const n of ends) {
		const far = flat(at(w, n), prey.position);
		if (far < corner.near * standoff || far > standoff + corner.slack) continue;
		for (const side of [first, -first]) {
			const m = x ? { i: n.i, j: n.j + side } : { i: n.i + side, j: n.j };
			if (m.i < 0 || m.j < 0 || m.i >= w.xs.length || m.j >= w.zs.length) continue;
			if (w.closed?.has(edgeKey(n.i, n.j, m.i, m.j))) continue;
			// The nearest place behind the corner that is out of the machine's line, with room to spare.
			for (let depth = corner.depth; depth <= corner.deepest; depth += CORNER_DEPTH_STEP) {
				const c = { i: n.i, j: n.j, side, depth };
				const spots = cornerSpots(w, lane, c, eye);
				if (!inLine(w, spots.out, prey)) break;
				const shy = cornerSpots(w, lane, { ...c, depth: depth - corner.margin }, eye);
				if (!inLine(w, spots.in, prey) && !inLine(w, shy.in, prey)) return c;
			}
		}
	}
	return null;
}

/**
 * What a walker with a hover sees low on its way (#770): the top of anything
 * low under it now (`under`) and along its line out to its hover's `look`
 * (`ahead`), 0 for nothing.
 */
interface Ahead {
	readonly under: number;
	readonly ahead: number;
	/** A pop-up for a line of fire (#1150, guide/highground): it takes off from a stand. */
	readonly pop?: true;
}

/**
 * `low` with a pop-up to `lift` metres (#1150, guide/highground): its hover
 * holds its soles there as it would over something that tall, while its
 * hover time lasts. No lift, or no hover: `low` as it was.
 */
function popUp(low: Ahead | null, lift: number): Ahead | null {
	if (!low || lift <= 0) return low;
	return { under: Math.max(low.under, lift), ahead: Math.max(low.ahead, lift), pop: true };
}

/**
 * Regult (#2112): only leave the ground for a low obstacle ahead, with
 * room to land on this street. Project the hop at its current velocity.
 * Something already underfoot is too late to jump and cannot start a loop.
 */
function traversal(
	w: RoamWorld,
	from: Node2,
	node: Node2,
	at: Vec3,
	vx: number,
	vz: number,
	legs: RoamTuning['legs']
): Ahead | null {
	const speed = Math.hypot(vx, vz);
	if (!w.lows || speed <= 2) return null;
	const low = lowAt(w.lows, LOW_TOP);
	if (low(at.x, at.z, LEG_REACH)) return null;
	const flight = (2 * legs.hop) / legs.gravity;
	const dx = vx / speed,
		dz = vz / speed;
	const reach = speed * flight;
	const top = lowAhead(low, at.x, at.z, dx, dz, Math.min(14, reach), LEG_REACH);
	if (!top) return null;
	const end = { x: at.x + vx * flight, z: at.z + vz * flight };
	if (!onStreet(w, from, node, end) || low(end.x, end.z, LEG_REACH)) return null;
	// Reject tall or broad obstacles the arc would pass through on either side.
	for (let d = LEG_REACH; d < reach; d += LEG_REACH) {
		const t = d / speed;
		const height = t * (legs.hop - (legs.gravity * t) / 2);
		if (low(at.x + d * dx, at.z + d * dz, LEG_REACH) > height) return null;
	}
	return { under: 0, ahead: top };
}

/** Where its legs reach round its line: a Glaug's hull is about this wide each side, metres. */
const LEG_REACH = 4;

function ahead(w: RoamWorld, at: Vec3, vx: number, vz: number, b: Boosters): Ahead | null {
	const h = b.hover;
	const ground = Math.hypot(vx, vz);
	if (!h) return null;
	const low = lowAt(w.lows, h.low);
	const under = low(at.x, at.z, LEG_REACH);
	if (ground < 1) return { under, ahead: under };
	return {
		under,
		ahead: lowAhead(low, at.x, at.z, vx / ground, vz / ground, h.look, LEG_REACH)
	};
}

/** A walker's step on its legs (#448): its height, its rise or fall, its stride. */
interface Walk {
	readonly y: number;
	readonly vy: number;
	readonly walker: Walker;
	/** It pushed off into a jump this step (#728). */
	readonly jumped?: boolean;
}

/**
 * One step of a walker's legs: on the street it walks, counting its stride
 * and now and then jumping; in the air (a jump, or a drop off the roofs) it
 * falls, its thrusters braking it, till its soles meet the street.
 */
function stride(
	was: Walker,
	vy0: number,
	y0: number,
	ground: number,
	action: CityAction,
	charging: boolean,
	t: RoamTuning,
	dt: number,
	r: () => number,
	low: Ahead | null = null,
	reasoned = false
): Walk {
	if (was.boosters)
		return boosted(was, was.boosters, vy0, y0, ground, action, charging, t, dt, r, low, reasoned);
	const w = t.legs;
	const floor = was.stand + (was.ground ?? 0);
	const urgent = action === 'wary' || (action === 'hunt' && charging);
	const gap = urgent ? w.urgentHopMs : w.hopMs;
	// Urgency shortens recovery but never triggers a Regult hop (#2112).
	const cause = !reasoned || low !== null;
	if (was.grounded) {
		const walked = was.stride + ground * dt;
		let hopMs = Math.min(was.hopMs, gap[1]) - dt * 1000;
		if (hopMs <= 0 && ground > 2 && cause && !was.earthbound) {
			hopMs = gap[0] + r() * (gap[1] - gap[0]);
			return {
				y: y0 + w.hop * dt,
				vy: w.hop,
				walker: { ...was, grounded: false, stride: walked, hopMs },
				jumped: true
			};
		}
		if (hopMs < 0) hopMs = 0;
		return {
			y: floor,
			vy: 0,
			walker: { ...was, grounded: true, stride: walked, hopMs }
		};
	}
	const vy = Math.max(-w.fall, vy0 - w.gravity * dt);
	const y = y0 + vy * dt;
	if (y <= floor) {
		const hopMs = gap[0] + r() * (gap[1] - gap[0]);
		return {
			y: floor,
			vy: 0,
			walker: { ...was, grounded: true, hopMs }
		};
	}
	return { y, vy, walker: { ...was, grounded: false } };
}

/**
 * A walker on its own boosters (#770, core/mind/boosters): the Glaug. It
 * walks and hops as the Regult does, its hops higher and its flight faster;
 * and with something low on its way, a parked car or a low wall, it takes
 * off and boost-hovers over it, legs tucked, while its hover time lasts.
 */
function boosted(
	was: Walker,
	b: Boosters,
	vy0: number,
	y0: number,
	ground: number,
	action: CityAction,
	charging: boolean,
	t: RoamTuning,
	dt: number,
	r: () => number,
	low: Ahead | null,
	reasoned = false
): Walk {
	const floor = was.stand + (was.ground ?? 0);
	const urgent = action === 'wary' || (action === 'hunt' && charging);
	const gap = urgent ? t.legs.urgentHopMs : t.legs.hopMs;
	const hover = was.hover ?? 1;
	const h = b.hover;
	if (was.grounded) {
		const walked = was.stride + ground * dt;
		let hopMs = Math.min(was.hopMs, gap[1]) - dt * 1000;
		const filled = refill(hover, b, dt);
		// Something low on its way, and hover time for it: up on its boosters.
		if (h && low && low.ahead > 0 && (ground > 2 || low.pop) && filled >= h.ready) {
			const lift = airStep({ feet: 0, vy: 0, hover: filled }, low.ahead, b, dt);
			return {
				y: floor + lift.feet,
				vy: lift.vy,
				walker: {
					...was,
					grounded: false,
					stride: walked,
					hopMs,
					hover: lift.hover,
					hovering: true
				},
				jumped: true
			};
		}
		// Hops only for a reason (#1394): in a hurry; something low it boosts over, above.
		if (hopMs <= 0 && ground > 2 && (!reasoned || urgent)) {
			hopMs = gap[0] + r() * (gap[1] - gap[0]);
			return {
				y: y0 + b.hop * dt,
				vy: b.hop,
				walker: { ...was, grounded: false, stride: walked, hopMs, hover: filled, hovering: false },
				jumped: true
			};
		}
		if (hopMs < 0) hopMs = 0;
		return {
			y: floor,
			vy: 0,
			walker: { ...was, grounded: true, stride: walked, hopMs, hover: filled, hovering: false }
		};
	}
	// In the air: a hover holds over what is low under it or just ahead; else it falls.
	const over = was.hovering && low ? Math.max(low.under, low.ahead) : null;
	const lift = airStep({ feet: y0 - floor, vy: vy0, hover }, over, b, dt);
	const hovering = over !== null && over > 0 && hover > 0;
	if (lift.feet <= 0 && lift.vy <= 0) {
		const hopMs = gap[0] + r() * (gap[1] - gap[0]);
		return {
			y: floor,
			vy: 0,
			walker: { ...was, grounded: true, hopMs, hover: lift.hover, hovering: false }
		};
	}
	return {
		y: floor + lift.feet,
		vy: lift.vy,
		walker: { ...was, grounded: false, hover: lift.hover, hovering }
	};
}

/** The roam with no sighting of a parked machine. */
function withoutSearch(roam: Roam): Roam {
	const out: { -readonly [K in keyof Roam]?: Roam[K] } = { ...roam };
	delete out.search;
	return out as Roam;
}

function withoutBuildingSearch(roam: Roam): Roam {
	const out: { -readonly [K in keyof Roam]?: Roam[K] } = { ...roam };
	delete out.buildingSearch;
	return out as Roam;
}

function withoutSighting(roam: Roam): Roam {
	const out: { -readonly [K in keyof Roam]?: Roam[K] } = { ...roam };
	delete out.parked;
	return out as Roam;
}

function withoutVeiled(roam: Roam): Roam {
	const out: { -readonly [K in keyof Roam]?: Roam[K] } = { ...roam };
	delete out.veiled;
	return out as Roam;
}

/**
 * One step of its eyes on the parked Veritech (#451): a look every `lookMs`,
 * spotted after `spotMs` of seeing it, as it spots you (#449). A machine
 * parked somewhere new is a new sighting.
 */
export function sightParked(
	was: Sighting | undefined,
	w: RoamWorld,
	eye: Vec3,
	orientation: Quat,
	at: Vec3,
	dtMs: number,
	t: AlertTuning = ALERT
): Sighting {
	const fresh = !was || length(sub(was.at, at)) > 2;
	const prev: Sighting = fresh ? { at, seeMs: 0, lookMs: 0, spotted: false } : was;
	if (prev.spotted) return prev;
	let lookMs = prev.lookMs - dtMs;
	let seeMs = prev.seeMs;
	if (lookMs <= 0) {
		const seen = sees(w, eye, orientation, { position: at, afoot: false }, t);
		seeMs = seen ? seeMs + t.lookMs : 0;
		lookMs += t.lookMs;
		if (lookMs <= 0) lookMs = t.lookMs;
	}
	return { at, seeMs, lookMs, spotted: seeMs >= t.spotMs };
}

/**
 * A round's aim `line` thrown up to `spread` metres off level, at random
 * (#909, a grunt's aim); pushed back out to `nearest` of `q` if it falls inside.
 */
function scatter(line: Vec3, q: Vec3, spread: number, t: RoamTuning, r: () => number): Vec3 {
	const a = r() * Math.PI * 2;
	const d = Math.sqrt(r()) * spread;
	const p = { x: line.x + Math.cos(a) * d, y: line.y, z: line.z + Math.sin(a) * d };
	const off = Math.hypot(p.x - q.x, p.z - q.z);
	if (off >= t.nearest) return p;
	if (off < 1e-6) return line;
	const k = t.nearest / off;
	return { x: q.x + (p.x - q.x) * k, y: p.y, z: q.z + (p.z - q.z) * k };
}

/** `aim` carried `past` metres on from `muzzle`: a round aimed at a wall's face reaches it. */
function onward(muzzle: Vec3, aim: Vec3, past: number): Vec3 {
	const dir = unit(sub(aim, muzzle));
	return { x: aim.x + dir.x * past, y: aim.y + dir.y * past, z: aim.z + dir.z * past };
}

/**
 * Where its rounds leave (#1331): its `k`th gun of `guns` (core/foes/muzzles),
 * or with no `k` the middle of them, which its line of sight is judged from.
 * Without guns (a pod), a point forward of its centre, where its arms are.
 */
export function muzzleOf(
	position: Vec3,
	orientation: Quat,
	guns: readonly Vec3[] | null = null,
	k?: number
): Vec3 {
	if (guns?.length) {
		if (k !== undefined) return muzzleAt(position, orientation, guns, k);
		return add(position, rotateVector(orientation, mean3(guns)));
	}
	const f = rotateVector(orientation, { x: 0, y: 0, z: 1 });
	return { x: position.x + f.x * 5, y: position.y - 1, z: position.z + f.z * 5 };
}

const mean3 = (ps: readonly Vec3[]): Vec3 => ({
	x: ps.reduce((n, p) => n + p.x, 0) / ps.length,
	y: ps.reduce((n, p) => n + p.y, 0) / ps.length,
	z: ps.reduce((n, p) => n + p.z, 0) / ps.length
});

const ALOFT = new WeakMap<RoamRules, RoamRules>();
/** `rules` with the boss's heights (#1331, ROAM `boss`) in place of a flyer's; made once per rules. */
export function aloft(rules: RoamRules): RoamRules {
	let out = ALOFT.get(rules);
	if (!out) {
		const t = rules.tuning;
		const b = t.boss;
		out = b
			? {
					...rules,
					tuning: {
						...t,
						height: b.height,
						clear: b.clear,
						charge: { ...t.charge, ceiling: b.ceiling }
					}
				}
			: rules;
		ALOFT.set(rules, out);
	}
	return out;
}

function fire(
	roam: Roam,
	action: CityAction,
	changed: boolean,
	position: Vec3,
	orientation: Quat,
	quarry: Quarry,
	rules: RoamRules,
	dtMs: number,
	r: () => number,
	spread = 0,
	mark: Mark | null = null,
	tell: number = rules.tuning.telegraphMs,
	guns: readonly Vec3[] | null = null,
	weight = 1,
	track = 0,
	glass: FireGlass = {}
): {
	roam: Roam;
	shots: RoamShot[];
	blasts: Vec3[];
	marked?: boolean;
	blocked?: boolean;
	gun: string;
} {
	const { world: w, tuning: t } = rules;
	const bodies = rules.bodies ?? [];
	const shots: RoamShot[] = [];
	const blasts: Vec3[] = [];
	let marked = false;
	let blocked = false;
	// Shells land.
	const shells: { leftMs: number; at: Vec3 }[] = [];
	for (const s of roam.shells) {
		const leftMs = s.leftMs - dtMs;
		if (leftMs > 0) shells.push({ leftMs, at: s.at });
		else blasts.push(s.at);
	}
	let { ammo, spent, waitMs, left, bursts, aimFrom, aimTo, target } = roam;
	let aimAt = roam.aimAt;
	// Fire only when faced (#1241): null, wherever it faces.
	const faceTol = rules.faceFire ?? null;
	let cannonDue = !!roam.cannonDue;
	if (changed) {
		left = 0;
		bursts = 0;
		aimFrom = aimTo = null;
		aimAt = undefined;
		target = -1;
		waitMs = action === 'havoc' ? 300 : 0;
	}
	const firing = action === 'havoc' || action === 'hunt';
	// Its guns cool while they rest.
	if (!(action === 'havoc' && left > 0)) ammo = Math.min(1, ammo + (t.cool * dtMs) / 1000);
	if (spent && ammo >= 1) spent = false;
	waitMs -= dtMs;
	// What it sees its marks from: the middle of its guns.
	const muzzle = muzzleOf(position, orientation, guns);
	// The impact cannon's pair, either side of `about`: one shell from each gun.
	const pair = (about: Vec3) => {
		for (const [k, side] of [-1, 1].entries()) {
			const gun = muzzleOf(position, orientation, guns, k);
			const at = landing(
				w,
				gun,
				{ x: about.x + side * 1.5, y: about.y + (r() - 0.5) * 2, z: about.z + side * 1.5 },
				bodies
			);
			const travelMs = (length(sub(at, gun)) / t.shellSpeed) * 1000;
			shots.push({ from: gun, to: at, travelMs, lands: 'world', kind: 'cannon' });
			shells.push({ leftMs: travelMs, at });
		}
	};
	// Only a hunt asks whether the pilot is in the open, or the machine spotted (#585).
	const machine = !quarry.afoot;
	// The pilot it has only heard (the ?) it never fires on (#2147), as its senses hold (`senseRoam`).
	const known = !roam.alert || roam.alert.state === 'spotted';
	// A deck between its guns and you (#934) hides you as a roof does.
	const exposed =
		!glass.hold &&
		action === 'hunt' &&
		(((!!quarry.wreck || (known && (machine || !sheltered(w, quarry.position)))) &&
			(!deckBetween(w, muzzle, quarry) || (!!glass.across && glassLine(w, muzzle, quarry)))) ||
			// The officer sees the pilot in through a window (#1391): it fires on them there.
			!!glass.shot);
	const windows = glass.windows ?? null;

	if (firing && waitMs <= 0 && left === 0) {
		// A new burst: where it walks.
		aimAt = undefined;
		if (action === 'havoc' && mark) {
			// Its mark (#910): a building it brings down, a car it smashes. Its
			// guns never rest for it, and its cannon fire every burst.
			const wall = markLine(w, mark, muzzle, r);
			if (wall) {
				({ target, from: aimFrom, to: aimTo } = wall);
				left = t.burstRounds;
				bursts++;
				marked = true;
				if (faceTol == null) pair(aimFrom);
				else cannonDue = true;
			} else {
				blocked = true;
				waitMs = 400;
			}
		} else if (action === 'havoc') {
			// Only the boss shoots up a building (#1391): any other foe has nothing here to shoot.
			const wall = glass.demolish === false ? null : pickWall(w, roam, muzzle, t, r);
			if (wall && !spent) {
				({ target, from: aimFrom, to: aimTo } = wall);
				left = t.burstRounds;
				ammo = Math.max(0, ammo - t.burstHeat);
				if (ammo < t.burstHeat) spent = true;
				bursts++;
				if (bursts === t.cannonBurst) {
					if (faceTol == null) pair(aimFrom);
					else cannonDue = true;
				}
			} else {
				// Nothing here to shoot: it moves on, and its next spell is a full cooling away.
				spent = true;
				waitMs = 400;
			}
		} else if (exposed && roam.actionMs >= tell) {
			// The hunt: walk in from wide of the pilot, a little closer every burst.
			// Up close the whole pattern shrinks with the range (#3018).
			const q = quarry.position;
			const range = length(sub(q, position));
			const near = missScale(range);
			const wide = Math.max(0, t.firstMiss - t.missStep * bursts);
			const miss = Math.max(t.nearest, wide * near);
			const walk = t.walk * near;
			const away = unit({ x: q.x - muzzle.x, y: 0, z: q.z - muzzle.z });
			const side = { x: -away.z, y: 0, z: away.x };
			const swing = (r() - 0.5) * 2;
			// Short of them and to one side, so the pilot sees it coming in.
			const off = unit({
				x: side.x * swing - away.x * 0.6,
				y: 0,
				z: side.z * swing - away.z * 0.6
			});
			// In through a window (#1391) it fires at their chest, level with the glass, not their feet under the sill.
			const end = {
				x: q.x + off.x * miss,
				y: q.y + (glass.shot ? WINDOW_AIM : 0),
				z: q.z + off.z * miss
			};
			const start = { x: end.x - away.x * walk, y: end.y, z: end.z - away.z * walk };
			// Too near to miss it to the side: over the top, across the line of fire (#3062).
			const by = machine ? overTop(wide, flat(position, q), range) : 0;
			if (by > 0)
				for (const p of [start, end])
					p.y = aimedOver(muzzle, q, flat(muzzle, inCone(p, q, position, t.nearest)), by);
			aimTo = end;
			aimFrom = start;
			target = -1;
			left = t.burstRounds;
			bursts++;
			// Waiting out the telegraph or cover banks no rounds (#2104).
			waitMs = 0;
			// A tracking burst (#1390) keeps its place about the quarry from here; its torso leads by it (#3018).
			aimAt = { at: { x: q.x, y: q.y, z: q.z }, ms: roam.actionMs };
		}
	}
	const laid =
		left > 0 && aimFrom && aimTo
			? lerp3(aimFrom, aimTo, 1 - (left - 1) / Math.max(1, t.burstRounds - 1))
			: null;
	// A tracking hunt burst (#1390): its next round's line moved on with the quarry.
	// Every hunt round stays in the cone about the quarry (#3018), as its torso does.
	const cone = (p: Vec3) => inCone(p, quarry.position, position, t.nearest);
	const line = laid && action === 'hunt' ? cone(tracked(laid, aimAt, quarry, track)) : laid;
	// Still turning onto the round's line (#1241): it waits, and banks no rounds while it does.
	const turning = !!line && faceTol != null && !faces(position, orientation, line, faceTol);
	const gate = !firing
		? 'action holds fire'
		: action === 'hunt' && !exposed
			? 'target not exposed'
			: waitMs > 0
				? 'cooldown'
				: turning
					? 'turning to aim'
					: !line && action === 'hunt' && roam.actionMs < tell
						? 'winding up'
						: blocked
							? 'blocked'
							: 'no firing solution';
	if (turning && waitMs <= 0 && (action === 'havoc' || exposed)) waitMs = 0;
	else if (line && waitMs <= 0 && (action === 'havoc' || exposed)) {
		// Its cannon pair leaves with the burst's first round, now it faces the line.
		if (cannonDue && left === t.burstRounds && aimFrom) pair(aimFrom);
		cannonDue = false;
		// A grunt's rounds scatter off their line (#909), never inside `nearest` of you.
		const aim =
			action === 'hunt' && spread > 0 ? cone(scatter(line, quarry.position, spread, t, r)) : line;
		// Its guns take turns, round by round (#1331).
		const gun = muzzleOf(position, orientation, guns, left);
		// Every round stops on the first thing in its way (#971 S2): up a wall,
		// on its mark, or continuing past the aim to the surface behind (#3637).
		// A havoc round that meets nothing on its way lands on the wall it was
		// aimed at, seen from the middle of its guns (#1331): from a forearm
		// at its side, a point at a facade's edge can lie just past the corner.
		// Through the run's windows (#1391): in through broken glass, stopped by intact, which it breaks.
		let end: RoundEnd;
		let lands: RoamShot['lands'] = 'world';
		if (action === 'havoc') {
			const onTo = roundEnd(w.occluders, gun, onward(gun, aim, 1), 'enemyRound', windows, bodies);
			end = onTo.reached ? { ...onTo, point: aim } : onTo;
		} else {
			let hit = throughEnd(w, gun, aim, t.charge.past, bodies, windows);
			// Laid short of an elevated pilot, a wide burst flies on at them (#3637):
			// one that would pass too near goes over them, across the line of fire.
			const q = quarry.position;
			if (quarry.afoot && q.y > 0) {
				const by = overPilot(t.firstMiss - t.missStep * (bursts - 1), length(sub(q, position)));
				const middle = { x: q.x, y: q.y + PILOT_MIDDLE, z: q.z };
				if (by > 0 && segmentDistance(gun, hit.point, middle) < by) {
					const over = { ...aim, y: aimedOver(gun, middle, flat(gun, aim), by) };
					hit = throughEnd(w, gun, over, t.charge.past, bodies, windows);
				}
			}
			end = hit;
			lands = hit.lands;
		}
		const to = end.point;
		const foe = end.body && rules.bodyIds?.get(end.body);
		const travelMs = (length(sub(to, gun)) / t.roundSpeed) * 1000;
		shots.push({
			from: gun,
			to,
			travelMs,
			lands,
			kind: 'pulse',
			...(left === t.burstRounds ? { opens: true } : {}),
			...(end.hit ? { pane: end.hit } : {}),
			...(end.through ? { through: end.through } : {}),
			...(weight !== 1 ? { weight } : {}),
			...(foe !== undefined ? { foe } : {})
		});
		left--;
		waitMs += t.roundMs;
		if (left === 0) {
			waitMs = action === 'havoc' ? t.gapMs[0] + r() * (t.gapMs[1] - t.gapMs[0]) : t.huntGapMs;
		}
	} else if (left > 0 && action === 'hunt' && !exposed) {
		// Under a roof: the burst stops at once.
		left = 0;
	}
	if (!firing) left = 0;
	if (left === 0) cannonDue = false;
	if (left === 0) aimAt = undefined;
	if (left === 0 && waitMs < 0) waitMs = 0;
	return {
		roam: {
			...roam,
			ammo,
			spent,
			waitMs,
			left,
			bursts,
			aimFrom,
			aimTo,
			target,
			shells,
			...(aimAt || roam.aimAt !== undefined ? { aimAt } : {}),
			...(cannonDue || roam.cannonDue !== undefined ? { cannonDue } : {})
		},
		shots,
		blasts,
		gun: shots.length ? 'fired' : gate,
		...(marked ? { marked } : {}),
		...(blocked ? { blocked } : {})
	};
}

/** How far over a pilot's soles (m) it aims in through a window (#1391): their chest. */
const WINDOW_AIM = 1.3;

/** A pilot's middle over their soles (m), as core/death `pilotKiller` measures a round's pass. */
const PILOT_MIDDLE = 0.9;

/** What a step's fire knows of glass (#1391): see `RoamRules.foeGlass`. */
interface FireGlass {
	readonly hold?: boolean;
	/** It fires on a pilot it sees in through a window (`firesThroughGlass`). */
	readonly shot?: boolean;
	/** It sees the quarry only across glass and can shoot through it (#2353): a line through panes is a line (`glassLine`). */
	readonly across?: boolean;
	/** The windows its rounds meet (`windowsOf`); none, they stop on any glass. */
	readonly windows?: Windows | null;
	/** False: it may not shoot up a building (`demolishes`). Absent: it may. */
	readonly demolish?: boolean;
}

/** How far past a plan's `stand` it opens fire on its mark (#910), metres. */
const MARK_REACH = 60;

/** Whether `p` lies on the street from `from` to `node`, between its ends (#910). */
function onStreet(w: RoamWorld, from: Node2, node: Node2, p: { x: number; z: number }): boolean {
	const a = at(w, from);
	const b = at(w, node);
	if (from.i === node.i) {
		const half = w.xw[node.i]! / 2 + 1;
		return (
			Math.abs(p.x - a.x) <= half &&
			p.z >= Math.min(a.z, b.z) - half &&
			p.z <= Math.max(a.z, b.z) + half
		);
	}
	const half = w.zw[node.j]! / 2 + 1;
	return (
		Math.abs(p.z - a.z) <= half &&
		p.x >= Math.min(a.x, b.x) - half &&
		p.x <= Math.max(a.x, b.x) + half
	);
}

/**
 * The line a burst walks over its mark (#910), seen clear from `muzzle`: up a
 * wall or across the roof of the building it brings down, or across the car it
 * smashes. Null when nothing else stands in the way of none of its tries.
 */
export function markLine(
	w: RoamWorld,
	mark: Mark,
	muzzle: Vec3,
	rnd: () => number
): { target: number; from: Vec3; to: Vec3 } | null {
	if (mark.kind === 'car') {
		const c = w.cars?.[mark.car];
		if (!c) return null;
		const aim = { x: c.x, y: c.y + 0.8, z: c.z };
		const hit = landing(w, muzzle, aim);
		if (length(sub(hit, aim)) > 2.5) return null;
		const side = unit({ x: -(aim.z - muzzle.z), y: 0, z: aim.x - muzzle.x });
		return {
			target: -1,
			from: { x: aim.x - side.x * 1.5, y: aim.y, z: aim.z - side.z * 1.5 },
			to: { x: aim.x + side.x * 1.5, y: aim.y, z: aim.z + side.z * 1.5 }
		};
	}
	const b = w.buildings[mark.building];
	if (!b?.boxes.length || isFallen(w, mark.building)) return null;
	const onIt = (p: Vec3 | null) => {
		if (!p) return null;
		const got = landing(w, muzzle, p);
		return length(sub(got, p)) < 1.5 ? got : null;
	};
	const strike = (p: Vec3) => {
		const to = sub(p, muzzle);
		const d = raycast(b.boxes, muzzle, unit(to), length(to) + 60);
		if (d === null) return null;
		const dir = unit(to);
		return { x: muzzle.x + dir.x * d, y: muzzle.y + dir.y * d, z: muzzle.z + dir.z * d };
	};
	for (let tries = 0; tries < 4; tries++) {
		const box = b.boxes[Math.floor(rnd() * b.boxes.length)]!;
		const { center: c, half: h } = box;
		// Its upper half: the roof and the floors under it, where the blows tell.
		const point = {
			x: c.x + (rnd() - 0.5) * h.x * 1.6,
			y: c.y + rnd() * h.y * 0.9,
			z: c.z + (rnd() - 0.5) * h.z * 1.6
		};
		const start = onIt(strike(point));
		if (!start) continue;
		const end =
			onIt(
				strike({ x: point.x + (rnd() - 0.5) * 12, y: point.y - 3, z: point.z + (rnd() - 0.5) * 12 })
			) ?? start;
		return { target: mark.building, from: start, to: end };
	}
	return null;
}
