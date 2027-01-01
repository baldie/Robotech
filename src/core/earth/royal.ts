/**
 * The Royal Command Battloid (#3432): the last thing Earth sends, and the only Invid
 * that hunts you. David: "The pink one can find you easier, but will hesitate and not
 * shoot if you don't shoot. The green one will not hesitate but cannot find you as easy.
 * Both fly. Both are cunning and will direct others to your position. They do not take
 * orders from soldiers." What sets them apart is `HUES`; all the rest is the same.
 *
 * By Decision 0021 it is given senses, things it can do and things it cares about:
 *
 * - **What it senses.** Its eyes, and protoculture at work, and shots: the pink one better
 *   than any Invid and from right across town, the green one poorly and from near by (`HUES`).
 * - **What it knows.** Where it last saw or felt its quarry itself, which way that was
 *   going and facing as it saw it, that it has just seen it fire its missiles, and that
 *   a cracked cell has fooled it before. Never where a quarry it cannot see is.
 * - **What it can do.** Fly, over whatever stands there (./royalFly). Land for a while.
 *   Point, and keep the others on what it sees (./invidOrders `keepOn`). Put both shields
 *   up. Open the pods on its back and let a swarm go (./royalSwarm), or fire its big gun
 *   after a pink ball. One of those at a time, each with its warning first.
 * - **What it cares about** is where to hang (`worth`): what it can see from there, how
 *   far off its quarry is, being behind it in a fight and before it out of one, what
 *   hides it on the way, and having its crowd on the other side.
 *
 * **The pink one waits.** It fires at nobody who has not fired. A shot it sees or hears, at anybody,
 * and after a moment's doubt it fights; ten seconds with none, and it is as it was.
 *
 * **The green one does not,** and makes up for its eyes: it stays high, sends the others to
 * look (`sends`), goes where any of them has somebody, and brings down a house it saw them go
 * into or its crowd is round (`razes`), by damage, as anything that can does (./houseHarm).
 *
 * **The black one** (#4359) is nobody's in particular: the green one's brain with a worse pilot
 * in it, and it brings no house down. David: "it'll be more like Korg, but just not as strong."
 * There may be several, and they take the other two's orders (./invidOrders `BLACK_RANK`).
 *
 * It is one of `Run.scouts`, by `kind`, its own state on its record (`Scout.royal`). Its
 * quarry is handed to `stepRoyal`. Engine-free, on the fixed tick, nothing random.
 *
 * Taste call (taste:pacing): every number is a guess, not yet seen by David.
 */
import { TIERS } from '../combat/damage';
import {
	ALERT,
	clearLine,
	createAlert,
	stepAlert,
	type AlertTuning,
	type Noise
} from '../guide/alert';
import { INVID_ROYAL_GREEN, INVID_ROYAL_PINK, type Senses } from '../guide/skill';
import { clamp, type Quat, type Vec3 } from '../math';
import { ahead, skyward, type Course } from './airTuning';
import type { Pulse } from './feel';
import { holdsFire, type Shelter } from './flowers';
import { beside, shakenBy, type Rumble } from './houseHarm';
import { housePosts, rankOf, type Order } from './invidOrders';
import { outwards, RINGS } from './land';
import type { Spot } from './openGround';
import { flyStep } from './royalFly';
import { SWARM } from './royalSwarm';
import {
	bleeding,
	ROYAL_SIZE,
	scoutAt,
	scoutUp,
	type Scout,
	type ScoutMind,
	type ScoutQuarry,
	type ScoutStep,
	type ScoutWorld
} from './scout';
import { placed as onGround, skyOf, type Sky } from './scoutFly';

export const ROYAL = {
	size: ROYAL_SIZE,
	/** It keeps its middle this far off anything it flies between (m). */
	reach: 3.7,
	/** Its eye over its feet (m). */
	eye: 7.4,
	/** What it takes to put down (#3432, #3439): as much as TIERS.leader (60), more than any but the Enforcer (#4163), so it stays a real fight even against maxed truck upgrades. */
	health: 10 * TIERS.grunt,
	/** Its big gun's mouth held level, and its two pods as it bows to open them: to its right, up from its feet and ahead (m). */
	muzzle: { side: 1.77, up: 5.9, ahead: 4.97 },
	pods: { side: 1, up: 7.2, ahead: 0 },
	/** The plate over its chest: this far either side of its middle, from and to this high (m). */
	plate: { side: 1.1, from: 4.9, to: 7.2 },
	/** m/s along: looking for somebody, in a fight, hanging about whoever it watches. */
	speed: { hunts: 22, fights: 17, watches: 7 },
	accel: 12,
	climb: 12,
	sink: 9,
	/** m/s² it falls by, killed in the air. */
	fall: 20,
	/** Radians a second it turns. */
	turn: 2,
	/** It clears what it flies over by this (m), and hangs this high over the ground: on its rounds, watching, and in a fight. */
	clear: 1.2,
	high: { rounds: 14, watches: 1.6, fights: 2.2 },
	/** How far off it hangs (m), all of it in the player's view when it is in front of them: watching, in a fight, and with its quarry's missiles spent. */
	off: { watches: 28, fights: 30, bold: 17 },
	/** It works out where to go this often (ms), and hangs in one place in a fight this long. */
	thinkMs: 500,
	shiftMs: 4500,
	/** It goes round them this far off (m), and never over their head. */
	skirts: 15,
	/** Its quarry this far from where it was when it chose (m), it chooses again. */
	anew: 9,
	/** At a place it looks about for this long (ms), and at this many before it gives up. */
	dwellMs: 1700,
	places: 6,
	/** After the first shot it notices it does nothing this long (ms): and with a warning on top, never fires inside a second. With none for `calmMs`, it is calm. */
	doubtMs: 500,
	calmMs: 10_000,
	/** Its arm comes up and it calls (ms), then it points for as long as it sees them, saying so this often. Lost, it is this long till it points again. */
	point: { raiseMs: 900, againMs: 500, restMs: 2500 },
	/** The big gun: inside this (m), a ball that grows `warnMs` (but for `Hue.warnMs`), following them for all but the last `lockMs`; then a rest. */
	gun: { reach: 48, warnMs: 1100, lockMs: 250, afterMs: 350, restMs: 1500 },
	/** The pods: open `openMs`, a missile every `everyMs` (`Hue.missiles` of them), shut in `shutMs`, and `restMs` to load (but for `Hue.loadMs`). */
	missiles: { near: 21, far: 75, openMs: 950, everyMs: 70, shutMs: 550, restMs: 9000 },
	/** Both shields: missiles nearer than `sees` (m) in front of it, `reactMs` to put them up, down again `keepMs` after the last. They cover this far either side (radians). */
	guard: { sees: 60, reactMs: 220, keepMs: 450, arc: 1.2 },
	/** A blow's worth: with its pods open, from behind, as it lands or takes off, and on the plate. The best of these counts. */
	soft: { pods: 2, behind: 1.5, lands: 1.5, plate: 4 },
	/** Seen firing its missiles, its quarry is loading this long (ms). */
	loadingMs: 5000,
	/** Down to each of these shares of its health it breaks off, for this long (ms), this far (m). */
	breaks: { at: [0.6, 0.3], ms: 6000, far: 65 },
	/** On the ground: this long since the last time (ms), for this long, this far from its quarry (m); its knees take `kneesMs`, and it lets itself down from this high (`from`, m) at `speed` (m/s), giving up on a spot after `mostMs` if it has not begun to drop. */
	land: {
		everyMs: 21_000,
		ms: 4200,
		near: 14,
		far: 34,
		kneesMs: 900,
		from: 5,
		speed: 7,
		mostMs: 12_000
	},
	/** Sending the others to look (`Hue.drives`): not again for this long (ms). */
	sends: { restMs: 11_000 },
	/**
	 * Bringing a house down (`Hue.razes`): it saw somebody at its walls, no further off than
	 * `by` (m), and has lost them; or this many of its own are after somebody that near it. It
	 * gives up on one after `lastsMs`, fires at this high on its wall and from this far off (m),
	 * with nothing in the way till this near it (`short`, m). One of its own that feels an engine
	 * has it for `feltMs` after.
	 */
	razes: { by: 4, crowd: 3, feltMs: 3000, lastsMs: 60_000, up: 2, off: 26, short: 0.6 },
	/** What a blow on a house takes off its 80: the big gun's disc, and each missile. */
	harm: { disc: 8, missile: 4 },
	/**
	 * After a jet in the air (#4364): it chases, its place this far behind it (m), as fast as
	 * this (m/s, and the wings for it), and lets its missiles go from between these (m). One it has
	 * lost it looks for where that was, for `lostMs`; then, or with the jet down, it sinks to
	 * the roofs again. Its big gun it leaves alone up there.
	 */
	sky: {
		behind: 95,
		speed: 128,
		wings: { accel: 46, climb: 44, sink: 44, clear: 4 },
		missiles: { near: 45, far: 330 },
		lostMs: 2500
	},
	/** Its engine is heard every so often (ms). */
	humMs: 420
} as const;

/** What sets them apart. */
export interface Hue {
	readonly eyes: Senses;
	/** It feels a running engine this many times as far off as a Scout does (./feel). */
	readonly feels: number;
	/** It notices a shot from this far (m). */
	readonly hears: number;
	/** It fires at nobody who has not fired. */
	readonly waits: boolean;
	/** How high it goes on its rounds (m), and how fast it goes against `ROYAL.speed`. */
	readonly high: number;
	readonly quick: number;
	/** It sends the others to look at the places on its rounds. */
	readonly drives: boolean;
	/** It brings down a house it has reason to think somebody is in. */
	readonly razes: boolean;
	/** It will not fire at somebody in or behind one of its own plants (#3586). David: "except for the green royal commander". */
	readonly spares: boolean;
	/** What it takes to put down. */
	readonly health: number;
	/** How many missiles it lets go at a time, and how long it is loading the next (ms). */
	readonly missiles: number;
	readonly loadMs: number;
	/** The ball at its big gun grows this long before it fires (ms). */
	readonly warnMs: number;
}
const CORGS = {
	eyes: INVID_ROYAL_GREEN,
	feels: 0.35,
	hears: 60,
	waits: false,
	high: 22,
	quick: 1.15,
	drives: true,
	razes: true,
	spares: false,
	health: ROYAL.health,
	missiles: SWARM.count,
	loadMs: ROYAL.missiles.restMs,
	warnMs: ROYAL.gun.warnMs
} as const satisfies Hue;
export const HUES = {
	pink: {
		eyes: INVID_ROYAL_PINK,
		feels: 2,
		hears: 320,
		waits: true,
		high: ROYAL.high.rounds,
		quick: 1,
		drives: false,
		razes: false,
		spares: true,
		health: ROYAL.health,
		missiles: SWARM.count,
		loadMs: ROYAL.missiles.restMs,
		warnMs: ROYAL.gun.warnMs
	},
	green: CORGS,
	/** Corg's brain with a worse pilot in it (#4359). Scout's picks; that it spares its plants is David's, who let the green one alone fire there. */
	black: {
		...CORGS,
		quick: 1,
		razes: false,
		spares: true,
		health: 40,
		missiles: 5,
		loadMs: 11_000,
		warnMs: 1400
	}
} as const satisfies Record<string, Hue>;
export type RoyalHue = keyof typeof HUES;

/**
 * Endless Battloid climb from wave 17 (#4360): every wave past 16 adds `hullStep` (10%)
 * of base health with no ceiling and cuts waits between attacks (`gun.restMs`, `hue.loadMs`)
 * by `waitStep` (5%) down to `waitMin` (60%). Warnings (`warnMs`, `openMs`) never shrink.
 * Taste call (taste:pacing): Scout's picks, not yet seen by David.
 */
export const ROYAL_EDGE = { hullStep: 0.1, waitStep: 0.05, waitMin: 0.6 } as const;

/** Health of a Royal Command Battloid of `hue` at endless Battloid `edge` (0 for waves 1..16, 1 at wave 17, ...). */
export function royalHull(hue: RoyalHue, edge = 0): number {
	const e = Math.max(0, Math.floor(edge));
	const base = HUES[hue].health;
	return e > 0 ? Math.round(base * (1 + ROYAL_EDGE.hullStep * e)) : base;
}

/** Multiplier on waits between attacks (`gun.restMs`, `hue.loadMs`) at endless Battloid `edge`. */
export function royalWaitScale(edge = 0): number {
	const e = Math.max(0, Math.floor(edge));
	return Math.max(ROYAL_EDGE.waitMin, 1 - ROYAL_EDGE.waitStep * e);
}

/** Applies endless Battloid `edge` (#4360) to a newly spawned Royal Command Battloid. */
export function withRoyalEdge(s: Scout, edge: number): Scout {
	const e = Math.max(0, Math.floor(edge));
	if (e === 0 || !s.royal) return s;
	const max = royalHull(s.royal.hue, e);
	return { ...s, edge: e, health: { max, left: max } };
}

/** What it is at, one at a time. */
export type RoyalAct =
	| {
			readonly kind: 'gun';
			readonly ms: number;
			readonly at: Vec3;
			/** It is a wall it is for. */
			readonly wall?: true;
			readonly fired?: true;
	  }
	/** `at`: the wall it is for, if not whoever it last saw. */
	| { readonly kind: 'pods'; readonly ms: number; readonly gone: number; readonly at?: Vec3 }
	/** `idleMs`: since it last saw a missile coming. */
	| { readonly kind: 'guard'; readonly ms: number; readonly idleMs: number };

/** What is a Royal Command Battloid's own. */
export interface RoyalMind {
	readonly hue: RoyalHue;
	/** In the air; coming down to land; on the ground; its knees bent to leave it. */
	readonly phase: 'air' | 'lands' | 'ground' | 'lifts';
	/** Over its landing spot and already letting itself down (#3772). */
	readonly drops?: true;
	/** Ms into the phase, and since it was last on the ground. */
	readonly ms: number;
	readonly upMs: number;
	/** m/s, and how far over it leans into its flight (0 to 1). */
	readonly v: Vec3;
	readonly lean: number;
	/** Where it means to hang, how high its feet are there, and where its quarry was as it chose. */
	readonly goal: (Spot & { readonly up: number }) | null;
	readonly chose: { readonly by: Spot; readonly ms: number } | null;
	/** Somebody has fired: ms since the first shot, and since the last. Null: it is calm. */
	readonly roused: { readonly ms: number; readonly quietMs: number } | null;
	/** Its arm: coming up, or pointing. */
	readonly point: {
		readonly phase: 'raise' | 'hold';
		readonly ms: number;
		readonly at: Vec3;
		/** At a place to go and look, having seen nobody. */
		readonly sends?: true;
	} | null;
	readonly act: RoyalAct | null;
	/** Ms until it can: point, fire its gun, open its pods. */
	readonly rest: { readonly point: number; readonly gun: number; readonly pods: number };
	/** Where it last saw its quarry itself: all it ever aims at. What it hears or feels of them only tells it where to look. */
	readonly saw: Vec3 | null;
	/** Ms since it saw its quarry's missiles leave; null: they are loaded, for all it knows. */
	readonly spentMs: number | null;
	/** A cracked cell has fooled it once. */
	readonly wise: boolean;
	/** The places it has looked in since it lost its quarry (`ScoutPlaces.hiding`), and the one it is at. */
	readonly looked: readonly number[];
	readonly place: number | null;
	/** Breaking off, ms left; and how many times it has. */
	readonly breaksMs: number;
	readonly broke: number;
	/** The house it has had watched. */
	readonly posted?: number;
	/** The house it is bringing down, and for how long it has been at it (ms). */
	readonly razes?: { readonly house: number; readonly ms: number };
	/** Up after a jet (#4364), or on its way down from that. Absent: neither. */
	readonly soars?: 'after' | 'sinks';
	/** How many times it has fired. */
	readonly shots: number;
}

/** What it has to go on besides its quarry in its eyes. */
export interface RoyalSenses {
	/** Protoculture at work (./feel). */
	readonly pulses?: readonly Pulse[];
	/** Where the player's guns were fired this step, and whether missiles were. */
	readonly shots?: readonly Vec3[];
	readonly salvo?: boolean;
	/** The player's missiles in the air. */
	readonly inbound?: readonly Vec3[];
	readonly others?: readonly Scout[];
	/** Cars and the like it must not come down on. */
	readonly parked?: readonly Spot[];
	readonly fallen?: (building: number) => boolean;
	readonly rumbles?: readonly Rumble[];
	/** Its own plants that it will not fire through (#3586, ./flowers). Absent: none. */
	readonly shelter?: Shelter;
}

/** What one did this step, besides what any of them does. */
export interface RoyalStep extends ScoutStep {
	/** Its arm has just gone up, and it calls. */
	readonly calls?: true;
	/** ...only to those with nothing to do: it has seen nobody, and sends them to look. */
	readonly looks?: true;
	/** It says where they are. */
	readonly order?: Order;
	/** It has lost interest: nobody need watch a house's doors for it. */
	readonly over?: true;
	/** The `nth` missile of a swarm leaves a pod. */
	readonly launches?: {
		readonly id: string;
		readonly nth: number;
		readonly from: Vec3;
		readonly at: Vec3;
		readonly heading: number;
		/** How many there are in the swarm. */
		readonly of: number;
		/** At a wall, and not at somebody. */
		readonly close?: true;
		/** At a jet in the air (#4364, ./royalSwarm). */
		readonly fast?: true;
	};
	/** It has begun to: its pods opening, or the ball at its gun. Heard from here. */
	readonly warns?: Vec3;
	/** Its feet came down here. */
	readonly touched?: Vec3;
	/** Its engine, heard from here. */
	readonly hums?: Vec3;
}

const FRESH: Omit<RoyalMind, 'hue'> = {
	phase: 'air',
	ms: 0,
	upMs: 0,
	v: { x: 0, y: 0, z: 0 },
	lean: 0,
	goal: null,
	chose: null,
	roused: null,
	point: null,
	act: null,
	rest: { point: 0, gun: 0, pods: 0 },
	saw: null,
	spentMs: null,
	wise: false,
	looked: [],
	place: null,
	breaksMs: 0,
	broke: 0,
	shots: 0
};

/** One in the air with its feet `up` m over the ground at `spot`, on its rounds, knowing nothing. */
export function royalAt(
	w: ScoutWorld,
	spot: Spot,
	heading: number,
	id = 1,
	up: number = ROYAL.high.rounds,
	hue: RoyalHue = 'pink',
	fallen?: (building: number) => boolean
): Scout {
	const s = scoutAt(w, spot, heading, id, fallen);
	const position = { x: spot.x, y: s.position.y + up, z: spot.z };
	return {
		...s,
		kind: 'royalCommand',
		position,
		before: { position, heading },
		health: { max: HUES[hue].health, left: HUES[hue].health },
		flight: { phase: 'air', ms: 0, to: spot, vy: 0, legs: 0 },
		royal: { ...FRESH, hue }
	};
}

/** Its gun's mouth, held level. */
export const muzzleAt = (s: Scout): Vec3 => placed(s, ROYAL.muzzle);
/** One of its two pods, the left (-1) or the right (1). */
export const podAt = (s: Scout, side: -1 | 1): Vec3 =>
	placed(s, { ...ROYAL.pods, side: side * ROYAL.pods.side });
function placed(
	{ position: p, heading }: Scout,
	{ side, up, ahead }: { readonly side: number; readonly up: number; readonly ahead: number }
): Vec3 {
	const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
	return { x: p.x + sin * ahead + cos * side, y: p.y + up, z: p.z + cos * ahead - sin * side };
}

const NOBODY: ScoutQuarry = { position: { x: 1e9, y: 0, z: 0 }, afoot: true };
const eyesOf = new Map<Hue, AlertTuning>();
/** Its senses in guide/alert's words. */
function eyesFor(hue: Hue): AlertTuning {
	let eyes = eyesOf.get(hue);
	if (!eyes) eyesOf.set(hue, (eyes = { ...ALERT, ...hue.eyes, lookMs: 0 }));
	return eyes;
}
const eyesUp = new Map<Hue, AlertTuning>();
/** ...on a jet in the sky (#4364): all of them see that far enough off. */
function skyEyes(hue: Hue): AlertTuning {
	let eyes = eyesUp.get(hue);
	if (!eyes) eyesUp.set(hue, (eyes = skyward(eyesFor(hue))));
	return eyes;
}

const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
const wrap = (a: number) => a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));
const toward = (a: Spot, b: Spot) => Math.atan2(b.x - a.x, b.z - a.z);
const upright = (yaw: number): Quat => ({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
const eased = (v: number, to: number, most: number) => v + clamp(to - v, -most, most);
const over = (p: Vec3, by: number): Vec3 => ({ x: p.x, y: p.y + by, z: p.z });
const round = (p: Spot, a: number, by: number): Spot => ({
	x: p.x + Math.sin(a) * by,
	z: p.z + Math.cos(a) * by
});
/** Down for a while: on the ground, or its knees bent to leave it. */
const grounded = (phase: RoyalMind['phase']) => phase === 'ground' || phase === 'lifts';

const streets = new WeakMap<ScoutWorld['places'], readonly number[]>();
/** Which of the Scouts' places it goes round: those among the houses, and no Flower of Life. */
function roundsOf({ places }: ScoutWorld): readonly number[] {
	let mine = streets.get(places);
	if (!mine) {
		mine = places.rounds.flatMap((p, k) =>
			p.plant === undefined && outwards(p.x, p.z) < RINGS.green[1] ? [k] : []
		);
		streets.set(places, mine);
	}
	return mine;
}

/** The place on its rounds most worth going to: left long, and not far. */
function nextRound(w: ScoutWorld, { been, ms, next }: ScoutMind, here: Spot): number {
	let best = next;
	let most = -Infinity;
	for (const k of roundsOf(w)) {
		if (k === next) continue;
		const left = Math.min((ms - been[k]!) / 1000, 600);
		const worth = left - apart(w.places.rounds[k]!, here) / 2;
		if (worth <= most) continue;
		most = worth;
		best = k;
	}
	return best;
}

/** What it goes by in choosing where to hang. */
interface Choosing {
	readonly here: Vec3;
	/** Where it has whoever it is after, or whatever it goes to look at, and which way they face. */
	readonly lead: Vec3;
	readonly facing?: number | undefined;
	readonly off: number;
	readonly up: number;
	readonly fights: boolean;
	/** The middle of the crowd it leads, if there is one near them. */
	readonly crowd: Spot | null;
	/** Where it is hanging now, in a fight: long enough. */
	readonly stale: Spot | null;
	/** It is this house it wants a clear shot at, and not somebody at `lead`. */
	readonly wall?: number;
	/** Its own plants, that it means to fire past. */
	readonly shelter?: Shelter | undefined;
}

/** How much each thing matters to it, out of a fight and in one. */
const CARES = {
	calm: { behind: -0.8, crowd: 0.2, hidden: 0 },
	fight: { behind: 1.2, crowd: 0.7, hidden: 0.4 },
	/** The same in both: a clear line to them, each metre from here, each over the height it likes, and somewhere it has just been. */
	clear: 2.5,
	metre: 1 / 40,
	higher: 1 / 8,
	stale: 1.6
} as const;
const WAYS = 14;
/** As many of the best of them it looks into closely. */
const CLOSELY = 6;

/** Where round `lead` it would rather hang. */
function hangs(
	w: ScoutWorld,
	sky: Sky,
	{ here, lead, facing, off, up, fights, crowd, stale, wall, shelter }: Choosing
): NonNullable<RoyalMind['goal']> {
	const cares = fights ? CARES.fight : CARES.calm;
	const from = toward(lead, here);
	const crowded = crowd && apart(crowd, lead) > 3 ? toward(lead, crowd) : null;
	const spots: { readonly p: Spot & { readonly up: number }; readonly worth: number }[] = [];
	for (const share of [0.75, 1, 1.3])
		for (let k = 0; k < WAYS; k++) {
			const a = from + (k / WAYS) * 2 * Math.PI;
			const p = round(lead, a, off * share);
			const floor = sky.ground.height(p.x, p.z);
			const high = Math.max(floor + up, sky.over(p, p) + ROYAL.clear);
			spots.push({
				p: { ...p, up: high },
				worth:
					(facing === undefined ? 0 : -cares.behind * Math.cos(a - facing)) -
					(crowded === null ? 0 : cares.crowd * Math.cos(a - crowded)) -
					apart(here, p) * CARES.metre -
					(high - floor - up) * CARES.higher -
					Math.abs(share - 1) -
					(stale && apart(stale, p) < 12 ? CARES.stale : 0)
			});
		}
	spots.sort((a, b) => b.worth - a.worth);
	const theirs = over(lead, 1.4);
	const seen = (p: Vec3) =>
		!shelter?.(p, lead) &&
		clearLine(w.sight, p, wall === undefined ? theirs : short(wallOf(w, sky, wall, p), p));
	let best = spots[0]!.p;
	let most = -Infinity;
	for (const { p, worth } of spots.slice(0, CLOSELY)) {
		let sum = worth + (seen({ x: p.x, y: p.up + ROYAL.eye, z: p.z }) ? CARES.clear : 0);
		if (cares.hidden)
			for (const k of [0.35, 0.7]) {
				const on = { x: here.x + (p.x - here.x) * k, z: here.z + (p.z - here.z) * k };
				if (!seen({ ...on, y: p.up + ROYAL.eye })) sum += cares.hidden;
			}
		if (sum > most) [best, most] = [p, sum];
	}
	return best;
}

/** On its way from `here` to `goal` it goes round whoever is at `lead`, and never over their head: where to make for now. */
function skirts(here: Spot, goal: Spot, lead: Spot): Spot {
	const long = apart(here, goal);
	if (long < 1) return goal;
	const [ux, uz] = [(goal.x - here.x) / long, (goal.z - here.z) / long];
	const along = (lead.x - here.x) * ux + (lead.z - here.z) * uz;
	/** How far to its right they are as it goes by. */
	const across = (lead.x - here.x) * uz - (lead.z - here.z) * ux;
	const { skirts: by } = ROYAL;
	if (along <= 0 || along >= long || Math.abs(across) >= by) return goal;
	const side = across > 0 ? -1 : 1;
	return { x: lead.x + uz * side * by * 1.3, z: lead.z - ux * side * by * 1.3 };
}

/** Somewhere near `lead` it can come down: open all round, on the level, and on nobody. */
function lands(
	sky: Sky,
	here: Spot,
	lead: Spot | null,
	taken: readonly Spot[]
): NonNullable<RoyalMind['goal']> | null {
	const { near, far } = ROYAL.land;
	let best: NonNullable<RoyalMind['goal']> | null = null;
	for (const off of lead ? [near + 2, (near + far) / 2, far - 2] : [0, 8, 16, 24])
		for (let k = 0; k < WAYS; k++) {
			const p = round(lead ?? here, (k / WAYS) * 2 * Math.PI, off);
			const up = stood(sky, p);
			if (up === null || taken.some((q) => apart(p, q) < 7)) continue;
			if (!best || apart(p, here) < apart(best, here)) best = { ...p, up };
		}
	return best;
}
/** How high its feet are, stood at `p`; null where it cannot. */
function stood(sky: Sky, p: Spot): number | null {
	const up = sky.over(p, p);
	return up - sky.ground.height(p.x, p.z) < 0.3 ? up : null;
}

/** Out of reach of whoever is at `lead`: past its own crowd, or straight off, and over no sand. */
function away(here: Spot, lead: Spot, crowd: Spot | null): Spot {
	const { far } = ROYAL.breaks;
	const from = crowd && apart(crowd, lead) > 8 ? toward(lead, crowd) : toward(lead, here);
	const tries = [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8].map((a) => round(lead, from + a, far));
	return tries.find((p) => outwards(p.x, p.z) < RINGS.sand[0]) ?? tries[0]!;
}

/** Where it looks next for somebody it lost at `lead`, going `fled`'s way. */
function nextPlace(
	w: ScoutWorld,
	lead: Spot,
	here: Spot,
	fled: Spot | null,
	looked: readonly number[]
): number | null {
	let best: number | null = null;
	let least = Infinity;
	w.places.hiding.forEach((p, k) => {
		const off = apart(p, lead);
		if (off > 50 || looked.some((i) => apart(w.places.hiding[i]!, p) < 12)) return;
		const ahead = fled && off > 1 ? ((p.x - lead.x) * fled.x + (p.z - lead.z) * fled.z) / off : 0;
		const cost = off + apart(p, here) / 2 - 22 * ahead;
		if (cost < least) [best, least] = [k, cost];
	});
	return best;
}

/** Killed: down it comes, onto whatever is under it, and lies there (and falls again if that house goes, #3548). */
function dead(was: Scout, w: ScoutWorld, sky: Sky, dtMs: number): RoyalStep {
	const { position: here, flight, ...rest } = was;
	const before = { position: here, heading: was.heading };
	const floor = sky.over(here, here);
	const falls = !!flight || here.y > floor + 1e-3;
	if (was.fell && !falls) {
		if (before.position.y === was.before.position.y) return { scout: was };
		return { scout: { ...was, before } };
	}
	const down = was.fell ? {} : { down: here };
	const own = was.royal!;
	const lies: Scout = {
		...rest,
		position: here,
		before,
		speed: 0,
		fell: true,
		royal: { ...own, act: null, point: null, goal: null, v: { x: 0, y: 0, z: 0 } }
	};
	if (!falls) return { ...bleeding(was, lies, w, dtMs), ...down };
	const dt = dtMs / 1000;
	const vy = Math.min(own.v.y, 0) - ROYAL.fall * dt;
	const y = Math.max(floor, here.y + vy * dt);
	const hit = y <= floor;
	const position = { ...here, y };
	const now: Scout = {
		...lies,
		position,
		...(hit || !flight ? {} : { flight: { ...flight, vy } }),
		royal: { ...lies.royal!, v: { x: 0, y: hit ? 0 : vy, z: 0 } }
	};
	return {
		...bleeding(was, now, w, dtMs, { ...here, y: floor }),
		...down,
		...(hit ? { landed: { at: position, speed: -vy } } : {})
	};
}

/** One fixed step of `was` in `w`, after `quarry` (null: nobody it could see). */
export function stepRoyal(
	was: Scout,
	quarry: ScoutQuarry | null,
	w: ScoutWorld,
	dtMs: number,
	{
		pulses = [],
		shots = [],
		salvo = false,
		inbound = [],
		others = [],
		parked = [],
		fallen,
		rumbles = [],
		shelter: plants
	}: RoyalSenses = {}
): RoyalStep {
	// What it comes down on is under its middle, not its elbows.
	if (!scoutUp(was)) return dead(was, w, skyOf(w.layout, w.world, fallen, 0.5), dtMs);
	const t = ROYAL;
	const own = was.royal!;
	const hue: Hue = HUES[own.hue];
	const waitScale = royalWaitScale(was.edge ?? 0);
	const gunRestMs = Math.round(t.gun.restMs * waitScale);
	const loadMs = Math.round(hue.loadMs * waitScale);
	const shelter = hue.spares ? plants : undefined;
	const { position: here } = was;
	const dt = dtMs / 1000;
	const sky = skyOf(w.layout, w.world, fallen, t.reach);
	const eye = over(here, t.eye);
	/** As low as it hangs here in a fight. */
	const hung = Math.max(
		sky.ground.height(here.x, here.z) + t.high.fights,
		sky.over(here, here) + t.clear
	);

	// What it sees, and what it feels and hears.
	const lures = pulses.filter((p) => p.loose);
	const noise: Noise[] = [
		...pulses
			.filter((p) => p.runs && !(own.wise && p.loose))
			.map((p) => ({ at: p.at, reach: p.reach * hue.feels })),
		...shots.map((at) => ({ at, reach: hue.hears }))
	];
	const looked = stepAlert(
		was.alert,
		w.sight,
		eye,
		upright(was.heading),
		{ ...(quarry ?? NOBODY), ...(noise.length ? { noise } : {}) },
		dtMs,
		quarry?.flying ? skyEyes(hue) : eyesFor(hue)
	);
	let alert = onGround(looked.alert, quarry, sky);
	const sees = alert.state === 'spotted' && alert.sees && !!quarry;
	const saw = sees ? quarry.position : own.saw;
	let { wise } = own;
	// It has come to look, and there is only a cracked cell there.
	const fooledBy = (p: Pulse) =>
		apart(p.at, alert.at!) < 1 &&
		apart(p.at, here) < 30 &&
		clearLine(w.sight, eye, over(p.at, 0.6));
	if (!wise && !sees && alert.at && lures.some(fooledBy)) {
		wise = true;
		alert = createAlert();
	}
	let known = alert.state === 'unaware' ? null : alert.at;
	const off = known ? apart(known, here) : Infinity;
	/** Up after a jet (#4364): one it sees, or has only just lost. */
	const lostMs = own.soars === 'after' && !sees ? was.mind.dwellMs + dtMs : 0;
	const soars =
		!!known && (sees ? !!quarry.flying : own.soars === 'after' && lostMs < t.sky.lostMs);
	const sinks = !soars && !!own.soars && here.y > hung + 25;

	// Somebody has fired, as far as it can tell.
	const heard = shots.some((at) => sees || apart(at, here) <= hue.hears);
	const quietMs = heard ? 0 : (own.roused?.quietMs ?? 0) + dtMs;
	const roused =
		(own.roused || heard) && quietMs < t.calmMs
			? { ms: own.roused ? own.roused.ms + dtMs : 0, quietMs }
			: null;
	const fights = !!roused || !hue.waits;
	const mates = others.filter((s) => !s.royal && !s.flight?.sky);
	const spentMs =
		salvo && sees
			? 0
			: own.spentMs !== null && own.spentMs + dtMs < t.loadingMs
				? own.spentMs + dtMs
				: null;

	// Badly hurt, it breaks off: once for each share of its health.
	const share = was.health.left / was.health.max;
	const broke = Math.max(own.broke, t.breaks.at.filter((k) => share <= k).length);
	const breaksMs = broke > own.broke ? t.breaks.ms : Math.max(0, own.breaksMs - dtMs);
	const breaks = breaksMs > 0;

	let { phase, ms, upMs, goal, chose, place, looked: seen, shots: fired, posted } = own;
	let drops = phase === 'lands' && !!own.drops;
	ms += dtMs;
	upMs = grounded(phase) ? 0 : upMs + dtMs;
	const rest = {
		point: Math.max(0, own.rest.point - dtMs),
		gun: Math.max(0, own.rest.gun - dtMs),
		pods: Math.max(0, own.rest.pods - dtMs)
	};
	let more: Partial<RoyalStep> = {};
	const faces = (p: Spot) => Math.abs(wrap(toward(here, p) - was.heading));

	// What it does with its arms and its back: one thing at a time.
	/** A house to bring down: till it falls, or it sees whoever it is after somewhere else. */
	let razes = own.razes && { ...own.razes, ms: own.razes.ms + dtMs };
	const felled = !!razes && !!fallen?.(razes.house);
	const lot = razes && w.layout.buildings[razes.house]!.lot;
	// It sees them out of it, or hears them somewhere else.
	const elsewhere =
		!!lot &&
		(sees ? !beside(lot, quarry.position, 0) : !!known && !beside(lot, known, 2 * t.razes.by));
	if (razes && (felled || elsewhere || razes.ms > t.razes.lastsMs)) razes = undefined;
	// Whoever was in it is under it now, for all it knows.
	if (felled && !sees) {
		alert = createAlert();
		known = null;
	}
	if (hue.razes && !razes && !soars && !sees && !breaks && was.mind.thinkMs <= 0) {
		const house = besieged(w, known && saw ? { saw, known } : null, known ? [] : mates, fallen);
		if (house !== null) razes = { house, ms: 0 };
	}
	/** Where on its wall it fires, if there is nothing else in the way. */
	const face = razes && !sees ? wallOf(w, sky, razes.house, here) : null;
	const wall =
		face &&
		clearLine(w.sight, muzzleAt(was), short(face, muzzleAt(was))) &&
		clearLine(w.sight, podAt(was, 1), short(face, podAt(was, 1))) &&
		clearLine(w.sight, podAt(was, -1), short(face, podAt(was, -1)))
			? face
			: null;
	let act = own.act && { ...own.act, ms: own.act.ms + dtMs };
	if (act && act.kind !== 'guard' && (!fights || breaks)) act = null;
	// Never through its own plant: the ball goes out, or its pods shut on what is left in them.
	const barred = holdsFire(
		shelter,
		[here, muzzleAt(was), podAt(was, 1), podAt(was, -1)],
		[saw, act?.kind === 'gun' ? act.at : null]
	);
	if (barred && act?.kind === 'gun' && !act.fired) {
		act = null;
		rest.gun = gunRestMs;
	} else if (barred && act?.kind === 'pods' && act.gone < hue.missiles) act = null;
	// Something has come between it and the wall it was about to fire at, or it is down.
	if ((act?.kind === 'gun' && act.wall && !act.fired) || (act?.kind === 'pods' && act.at))
		if (!wall) act = null;
	const coming = inbound.some((p) => apart(p, here) < t.guard.sees && faces(p) < t.guard.arc);
	if (act?.kind === 'guard') {
		act = { ...act, idleMs: coming ? 0 : act.idleMs + dtMs };
		if (act.idleMs > t.guard.keepMs) act = null;
	} else if (act?.kind === 'gun') {
		if (sees && act.ms < hue.warnMs - t.gun.lockMs)
			act = { ...act, at: over(quarry.position, 1.1) };
		if (!act.fired && act.ms >= hue.warnMs) {
			fired++;
			more = {
				fires: {
					shot: `r${was.id}.${fired}`,
					barrels: [muzzleAt(was)],
					at: act.at,
					who: 'royalCommand'
				}
			};
			act = { ...act, fired: true };
		} else if (act.ms >= hue.warnMs + t.gun.afterMs) {
			act = null;
			rest.gun = gunRestMs;
		}
	} else if (act?.kind === 'pods') {
		const { openMs, everyMs, shutMs } = t.missiles;
		if (act.gone < hue.missiles && act.ms >= openMs + act.gone * everyMs) {
			const from = podAt(was, act.gone % 2 ? 1 : -1);
			const nth = act.gone;
			more = {
				launches: {
					id: `s${was.id}.${fired}`,
					nth,
					from,
					at: act.at ?? over(saw ?? round3(here, was.heading), 1),
					heading: was.heading,
					of: hue.missiles,
					...(act.at ? { close: true as const } : {}),
					...(soars ? { fast: true as const } : {})
				}
			};
			act = { ...act, gone: nth + 1 };
			if (act.gone === hue.missiles) fired++;
		} else if (act.ms >= openMs + hue.missiles * everyMs + shutMs) act = null;
	} else if (coming && phase !== 'lifts') act = { kind: 'guard', ms: 0, idleMs: 0 };
	else if (
		fights &&
		!breaks &&
		!barred &&
		(sees || wall) &&
		(!hue.waits || (roused?.ms ?? Infinity) >= t.doubtMs)
	) {
		const chest = sees ? over(quarry.position, 1.1) : wall!;
		const off = apart(chest, here);
		const muzzle = muzzleAt(was);
		// Down where they can see it, over whatever is under it.
		const low = here.y < hung + 1.5;
		const range = soars ? t.sky.missiles : t.missiles;
		const pods =
			phase === 'air' &&
			(low || soars) &&
			!rest.pods &&
			off > range.near &&
			off < range.far &&
			faces(chest) < 0.6;
		const gun =
			!soars &&
			((phase === 'air' && low) || phase === 'ground') &&
			!rest.gun &&
			off < t.gun.reach &&
			off > t.muzzle.ahead + 2 &&
			faces(chest) < 0.25 &&
			(!sees || clearLine(w.sight, muzzle, chest, 'enemyRound'));
		// With them loading it comes in with the gun; else its missiles first.
		if (gun && (spentMs !== null || !pods)) {
			act = { kind: 'gun', ms: 0, at: chest, ...(sees ? {} : { wall: true as const }) };
			more = { ...more, warns: over(here, t.eye) };
		} else if (pods) {
			act = { kind: 'pods', ms: 0, gone: 0, ...(sees ? {} : { at: chest }) };
			more = { ...more, warns: over(here, t.eye) };
			const { openMs, everyMs, shutMs } = t.missiles;
			rest.pods = openMs + hue.missiles * everyMs + shutMs + loadMs;
		}
	}

	// Its other arm: at them, for as long as it sees them.
	const house =
		sees && known && !soars
			? w.layout.buildings.findIndex((b, id) => !fallen?.(id) && beside(b.lot, known!, 0))
			: -1;
	let point = own.point && { ...own.point, ms: own.point.ms + dtMs };
	if (point?.sends && !sees && !breaks) {
		// Its arm comes up at a place, and they go and look there.
		if (point.ms >= t.point.raiseMs) {
			more = {
				...more,
				order: { by: was.id, rank: rankOf(was), at: point.at, leave: [] },
				looks: true
			};
			rest.point = t.sends.restMs;
			point = null;
		}
	} else if (point?.sends) point = null;
	else if (!sees || breaks || act?.kind === 'guard') {
		if (point) rest.point = t.point.restMs;
		point = null;
	} else if (!point) {
		if (!rest.point) {
			point = { phase: 'raise', ms: 0, at: known! };
			more = { ...more, calls: true };
		}
	} else {
		point = { ...point, at: known! };
		if (point.ms >= (point.phase === 'raise' ? t.point.raiseMs : t.point.againMs)) {
			point = { phase: 'hold', ms: 0, at: known! };
			const want = Math.max(4, others.filter((s) => !s.kind && scoutUp(s)).length);
			const posts = house < 0 ? null : housePosts(w, house, [], 4, want, fallen);
			more = {
				...more,
				order: {
					by: was.id,
					rank: rankOf(was),
					at: known!,
					leave: wise ? lures.map((p) => p.at) : [],
					...(posts ? { posts } : {})
				}
			};
			if (posts) posted = house;
			else if (posted !== undefined) {
				more = { ...more, over: true };
				posted = undefined;
			}
		}
	}

	// Where it goes.
	let mind: ScoutMind = { ...was.mind, ms: was.mind.ms + dtMs, thinkMs: was.mind.thinkMs - dtMs };
	if (sees) {
		const { at } = was.alert;
		const [dx, dz] = at ? [quarry.position.x - at.x, quarry.position.z - at.z] : [0, 0];
		const gone = Math.hypot(dx, dz);
		const goes = was.alert.sees && gone > 0.02 && gone < (soars ? 8 : 2);
		mind = { ...mind, fled: goes ? { x: dx / gone, z: dz / gone } : null, dwellMs: 0 };
		place = null;
		seen = [];
	}
	const crowdBy = (p: Spot): Spot | null => {
		const near = mates.filter((s) => apart(s.position, p) < 80);
		if (!near.length) return null;
		const mean = (a: 'x' | 'z') => near.reduce((d, s) => d + s.position[a], 0) / near.length;
		return { x: mean('x'), z: mean('z') };
	};
	let top: number = t.speed.hunts;
	let gaze: Spot | null = known;
	let scans = !sees;
	if (phase === 'ground') {
		if (ms >= t.land.ms && act?.kind !== 'gun') [phase, ms] = ['lifts', 0];
		if (breaks || shakenBy(rumbles, here, false)) [phase, ms] = ['lifts', 0];
	} else if (phase === 'lifts') {
		if (ms >= t.land.kneesMs) [phase, ms, goal, chose] = ['air', 0, null, null];
	} else if (phase === 'lands') {
		const spoiled =
			!goal ||
			breaks ||
			stood(sky, goal) === null ||
			(sees && apart(known!, goal) < t.land.near - 4) ||
			(!drops && ms > t.land.mostMs);
		if (spoiled)
			[phase, ms, upMs, goal, chose, drops] = ['air', 0, t.land.everyMs / 2, null, null, false];
		top = t.speed.fights;
	}
	if (phase === 'air') {
		if (soars && !breaks) {
			// Where it goes is its body's to say, as the jet goes (below).
			[goal, chose] = [null, null];
			mind = { ...mind, dwellMs: lostMs };
			scans = false;
		} else if (breaks) {
			if (broke > own.broke || !goal) {
				const p = away(here, known ?? round3(here, was.heading), known && crowdBy(known));
				goal = { ...p, up: sky.over(p, p) + t.high.rounds };
				chose = null;
			}
			gaze = goal;
			scans = false;
		} else if (sees) {
			// Roused where it hangs, or making them out, it comes down and begins from there, in plain view: it moves about after.
			const begins = fights && (roused?.ms === 0 || !chose) && here.y < hung + 6;
			if (begins && off > t.missiles.near && off < t.gun.reach) {
				goal = { x: here.x, z: here.z, up: hung };
				chose = { by: known!, ms: mind.ms };
			}
			const stale = fights && !!chose && mind.ms - chose.ms > t.shiftMs && !act;
			const moved = !chose || apart(chose.by, known!) > t.anew;
			if (mind.thinkMs <= 0 && (moved || stale || !goal)) {
				goal = hangs(w, sky, {
					here,
					lead: known!,
					facing: quarry.facing,
					off: !fights ? t.off.watches : spentMs !== null ? t.off.bold : t.off.fights,
					up: fights ? t.high.fights : t.high.watches,
					fights,
					crowd: crowdBy(known!),
					stale: stale ? goal : null,
					shelter: fights ? shelter : undefined
				});
				chose = { by: known!, ms: mind.ms };
				mind = { ...mind, thinkMs: t.thinkMs };
			}
			// It drifts and stops, while it waits.
			top = fights || off > 45 ? t.speed.fights : t.speed.watches;
		} else {
			// Where it lost them, then the places near there; or where its own have somebody; or its rounds.
			const chaser = known
				? undefined
				: others.find(
						(s) =>
							s.alert.sees &&
							s.alert.state === 'spotted' &&
							apart(s.position, here) < 200 &&
							clearLine(w.sight, eye, over(s.position, 1.5))
					);
			// Felt again, somewhere else: it starts from there.
			if (!razes && known && chose && place === null && apart(chose.by, known) > t.anew)
				goal = null;
			if (!razes && known && place !== null && noise.length > 0 && alert.ms === 0) {
				place = null;
				seen = [];
				goal = null;
			}
			// Sent somewhere else (#4359): what it was looking through is no use to it there.
			if (was.told && known && place !== null && apart(w.places.hiding[place]!, known) > 50) {
				place = null;
				seen = [];
				goal = null;
			}
			const there = !!goal && apart(goal, here) < 1.5 && Math.abs(goal.up - here.y) < 1.5;
			mind = { ...mind, dwellMs: there ? mind.dwellMs + dtMs : 0 };
			const done = there && mind.dwellMs >= t.dwellMs;
			let look: Vec3 | null;
			if (razes) {
				// Before the house, till it is down.
				const { lot } = w.layout.buildings[razes.house]!;
				const middle = { x: (lot.x0 + lot.x1) / 2, z: (lot.z0 + lot.z1) / 2 };
				look = { ...middle, y: sky.ground.height(here.x, here.z) };
				// Something stands in its way from here: it tries another side.
				const blocked = !wall && !!chose && mind.ms - chose.ms > t.shiftMs && !act;
				if (mind.thinkMs <= 0 && (!goal || !chose || blocked || apart(chose.by, look) > 1)) {
					goal = hangs(w, sky, {
						here,
						lead: look,
						off: t.razes.off + Math.max(lot.x1 - lot.x0, lot.z1 - lot.z0) / 2,
						up: t.high.fights,
						fights: false,
						crowd: null,
						stale: blocked ? goal : null,
						wall: razes.house
					});
					chose = { by: look, ms: mind.ms };
					mind = { ...mind, thinkMs: t.thinkMs };
				}
			} else if (known) {
				if (done) {
					if (place !== null) seen = [...seen, place];
					place = seen.length < t.places ? nextPlace(w, known, here, mind.fled, seen) : null;
					if (place === null) {
						alert = createAlert();
						known = null;
						seen = [];
						goal = null;
					}
				}
				const at = place === null ? null : w.places.hiding[place]!;
				look = at ? { ...at, y: sky.ground.height(at.x, at.z) } : known;
				if (look && (!goal || done) && mind.thinkMs <= 0) {
					goal = hangs(w, sky, {
						here,
						lead: look,
						off: place === null ? t.off.watches : t.off.bold,
						up: t.high.fights,
						fights: false,
						crowd: null,
						stale: null
					});
					chose = { by: look, ms: mind.ms };
					mind = { ...mind, thinkMs: t.thinkMs, dwellMs: 0 };
				}
			} else if (chaser) {
				look = chaser.position;
				if (mind.thinkMs <= 0 && (!chose || !goal || apart(chose.by, look) > t.anew)) {
					goal = hangs(w, sky, {
						here,
						lead: look,
						off: t.off.watches,
						up: t.high.fights,
						fights: false,
						crowd: null,
						stale: null
					});
					chose = { by: look, ms: mind.ms };
					mind = { ...mind, thinkMs: t.thinkMs };
				}
			} else {
				if (done || !goal) {
					const been = mind.been.map((v, k) => (k === mind.next ? mind.ms : v));
					mind = { ...mind, been, dwellMs: 0 };
					mind = { ...mind, next: nextRound(w, mind, here) };
					const p = w.places.rounds[mind.next];
					if (p) goal = { x: p.x, z: p.z, up: sky.over(p, p) + hue.high };
					chose = null;
					// The others go and look there before it.
					if (hue.drives && p && !point && !rest.point) {
						const at = { x: p.x, y: sky.ground.height(p.x, p.z), z: p.z };
						point = { phase: 'raise', ms: 0, at, sends: true };
						more = { ...more, calls: true, looks: true };
					}
				}
				const p = w.places.rounds[mind.next];
				look = p ? { ...p.look, y: 0 } : null;
			}
			gaze = look;
		}
		// Down for a while, now and then.
		if (!soars && !sinks && upMs > t.land.everyMs && !act && !breaks && mind.thinkMs <= 0) {
			const taken = [...parked, ...others.map((s) => s.position), ...(known ? [known] : [])];
			const spot = lands(sky, here, sees ? known : null, taken);
			mind = { ...mind, thinkMs: t.thinkMs };
			if (spot) [phase, ms, goal, chose] = ['lands', 0, spot, null];
		}
	}

	// Its body.
	let position = here;
	let { v } = own;
	const spot = phase === 'lands' ? goal : null;
	// Letting anything go it hangs where it is: that is when to have at it.
	const commits = !!act && act.kind !== 'guard';
	if (
		spot &&
		!commits &&
		(drops || (apart(spot, here) < 0.06 && (v.y < -1 || here.y - spot.up > t.land.from - 0.5)))
	) {
		// Over its spot, it lets itself down hard, and stays committed once begun (#3772).
		drops = true;
		const vy = eased(v.y, -t.land.speed, t.accel * 2 * dt);
		const y = Math.max(spot.up, here.y + vy * dt);
		position = { x: spot.x, y, z: spot.z };
		v = { x: 0, y: vy, z: 0 };
		if (y <= spot.up + 1e-6) {
			more = { ...more, touched: position, landed: { at: position, speed: -vy } };
			[phase, ms, goal, chose, v, drops] = ['ground', 0, null, null, { x: 0, y: 0, z: 0 }, false];
		}
	} else if (soars && phase === 'air' && !breaks) {
		// On its tail, from where it will be; letting its missiles go it flies on.
		const { behind, speed, wings } = t.sky;
		const at = sees ? ahead(here, known!, v3(mind.fled, 60), speed) : known!;
		const from = mind.fled ? Math.atan2(-mind.fled.x, -mind.fled.z) : toward(at, here);
		const to = sees ? round(at, from, behind) : at;
		({ position, v } = flyStep(
			sky,
			here,
			v,
			{ x: to.x, z: to.z, up: at.y - t.size.y / 2 },
			speed * hue.quick,
			wings,
			dtMs
		));
	} else if (!grounded(phase)) {
		const to = commits || !goal ? here : known && !breaks ? skirts(here, goal, known) : goal;
		const up = commits ? hung : !goal ? here.y : spot ? goal.up + t.land.from : goal.up;
		const wings = sinks || (soars && breaks) ? t.sky.wings : t;
		if (wings !== t) top = Math.max(top, t.sky.speed / 2);
		({ position, v } = flyStep(
			sky,
			here,
			v,
			{ x: to.x, z: to.z, up },
			top * hue.quick,
			wings,
			dtMs
		));
	}
	const pace = Math.hypot(v.x, v.z);
	/** What it is letting go at: its body is on that, and not on where it hears them. */
	const aims = act?.kind === 'gun' ? act.at : act?.kind === 'pods' ? (act.at ?? saw) : null;
	const facing = aims
		? toward(here, aims)
		: (sees && !breaks) || act
			? toward(here, gaze && !breaks ? gaze : round3(here, was.heading))
			: pace > 4
				? Math.atan2(v.x, v.z)
				: gaze && apart(gaze, here) > 1
					? toward(here, gaze) + (scans ? 0.7 * Math.sin(mind.dwellMs / 270) : 0)
					: was.heading;
	const heading = wrap(was.heading + clamp(wrap(facing - was.heading), -t.turn * dt, t.turn * dt));
	const along = v.x * Math.sin(heading) + v.z * Math.cos(heading);
	const lean = eased(own.lean, clamp((along - 7) / 13, 0, 1), dt * 1.6);
	if (alert.state === 'unaware' && posted !== undefined) {
		more = { ...more, over: true };
		posted = undefined;
	}
	const hums =
		!grounded(phase) && Math.floor(mind.ms / t.humMs) > Math.floor(was.mind.ms / t.humMs);

	const { posted: _was, razes: _razed, drops: _dropped, soars: _soared, ...kept } = own;
	void _soared;
	void _was;
	void _razed;
	void _dropped;
	const { flight: _flight, ...body } = was;
	void _flight;
	const now: Scout = {
		...body,
		position,
		heading,
		before: { position: here, heading: was.heading },
		speed: pace,
		alert,
		mind,
		...(grounded(phase)
			? {}
			: { flight: { phase: 'air', ms: upMs, to: goal ?? position, vy: v.y, legs: 0 } }),
		royal: {
			...kept,
			phase,
			ms,
			upMs,
			v,
			lean,
			goal,
			chose,
			roused,
			point,
			act,
			rest,
			saw,
			spentMs,
			wise,
			looked: seen,
			place,
			breaksMs,
			broke,
			shots: fired,
			...(phase === 'lands' && drops ? { drops: true as const } : {}),
			...(posted === undefined ? {} : { posted }),
			...(razes ? { razes } : {}),
			...(soars ? { soars: 'after' as const } : sinks ? { soars: 'sinks' as const } : {})
		}
	};
	const floor = { ...position, y: sky.ground.height(position.x, position.z) };
	return {
		...bleeding(was, now, w, dtMs, floor),
		...(looked.raised ? { raised: looked.raised } : {}),
		...(hums ? { hums: over(position, 5) } : {}),
		...more
	};
}

/** `p` as seen from `from`, but for the last of the way to it: the wall it is on is in nobody's way. */
function short(p: Vec3, from: Vec3): Vec3 {
	const far = Math.hypot(p.x - from.x, p.y - from.y, p.z - from.z) || 1;
	const k = Math.max(0, 1 - ROYAL.razes.short / far);
	return {
		x: from.x + (p.x - from.x) * k,
		y: from.y + (p.y - from.y) * k,
		z: from.z + (p.z - from.z) * k
	};
}
/** The spot on `house`'s nearest wall it fires at from `here`. */
function wallOf(w: ScoutWorld, sky: Sky, house: number, here: Spot): Vec3 {
	const { x0, x1, z0, z1 } = w.layout.buildings[house]!.lot;
	const p = { x: clamp(here.x, x0, x1), z: clamp(here.z, z0, z1) };
	return { x: p.x, y: sky.ground.height(here.x, here.z) + ROYAL.razes.up, z: p.z };
}

/**
 * Whether what `s` is after is more than somebody's word (#3432): it has seen them itself a
 * moment ago, or feels their engine. One that was only sent somewhere has found nobody.
 */
const onto = ({ alert, mind: { felt } }: Scout): boolean =>
	alert.state === 'spotted' || (!!felt && !felt.rooted && felt.quietMs < ROYAL.razes.feltMs);

/** The house it has reason to think somebody is in, whom it does not see (`ROYAL.razes`): where it last saw them, if what it has heard or felt of them since is there too (`lost`), or with nothing of its own to go on, where its crowd has them. */
function besieged(
	w: ScoutWorld,
	lost: { readonly saw: Vec3; readonly known: Vec3 } | null,
	mates: readonly Scout[],
	fallen: ((building: number) => boolean) | undefined
): number | null {
	const { by, crowd } = ROYAL.razes;
	const after = mates.filter(onto);
	if (!lost && after.length < crowd) return null;
	const at = w.layout.buildings.findIndex(
		({ lot }, id) =>
			!fallen?.(id) &&
			(lost
				? beside(lot, lost.saw, by) && beside(lot, lost.known, by)
				: after.filter((s) => beside(lot, s.position, by)).length >= crowd)
	);
	return at < 0 ? null : at;
}

/** A way on plan (a unit) at `speed` (m/s). */
const v3 = (way: Spot | null, speed: number): Course | undefined =>
	way ? { v: { x: way.x * speed, y: 0, z: way.z * speed } } : undefined;

/** Well ahead of one at `p` that faces `yaw`. */
const round3 = (p: Vec3, yaw: number): Vec3 => ({ ...round(p, yaw, 20), y: p.y });
