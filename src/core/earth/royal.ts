/**
 * The Royal Command Battloid (#3432): the last thing Earth sends, and the only Invid
 * that hunts you. David: "The pink one can find you easier, but will hesitate and not
 * shoot if you don't shoot. The green one will not hesitate but cannot find you as easy.
 * Both fly. Both are cunning and will direct others to your position. They do not take
 * orders from soldiers." This is the pink one; the green is a second row of `HUES`.
 *
 * By Decision 0021 it is given senses, things it can do and things it cares about:
 *
 * - **What it senses.** The best eyes of any Invid (guide/skill `INVID_ROYAL_PINK`), and
 *   protoculture at work, and shots, from right across town (`HUES`).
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
 * **It waits.** It fires at nobody who has not fired. A shot it sees or hears, at anybody,
 * and after a moment's doubt it fights; ten seconds with none, and it is as it was.
 *
 * It is one of `Run.scouts`, by `kind`, its own state on its record (`Scout.royal`). Its
 * quarry is handed to `stepRoyal`. Engine-free, on the fixed tick, nothing random.
 *
 * Taste call (taste:pacing): every number is a guess, not yet seen by David.
 */
import { TIERS } from '../combat/damage';
import type { Senses } from '../guide/skill';
import { INVID_ROYAL_PINK } from '../guide/skill';
import type { Vec3 } from '../math';
import type { Pulse } from './feel';
import type { Rumble } from './houseHarm';
import type { Order } from './invidOrders';
import type { Spot } from './openGround';
import {
	ROYAL_SIZE,
	scoutAt,
	type Scout,
	type ScoutQuarry,
	type ScoutStep,
	type ScoutWorld
} from './scout';

export const ROYAL = {
	size: ROYAL_SIZE,
	/** It keeps its middle this far off anything it flies between (m). */
	reach: 3.7,
	/** Its eye over its feet (m). */
	eye: 7.4,
	/** What it takes to put down: the most of any Invid. Five missiles, or a mine as it lands and two more. */
	health: 5 * TIERS.grunt,
	/** Its big gun's mouth held level, and its two pods: to its right, up from its feet and ahead (m). */
	muzzle: { side: 1.77, up: 5.9, ahead: 4.97 },
	pods: { side: 1, up: 6.8, ahead: -1.5 },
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
	high: { rounds: 14, watches: 4, fights: 5.5 },
	/** How far off it hangs (m): watching, in a fight, and with its quarry's missiles spent. */
	off: { watches: 20, fights: 27, bold: 15 },
	/** It works out where to go this often (ms), and hangs in one place in a fight this long. */
	thinkMs: 500,
	shiftMs: 4500,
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
	/** The big gun: inside this (m), a ball that grows `warnMs`, following them for all but the last `lockMs`; then a rest. */
	gun: { reach: 48, warnMs: 1100, lockMs: 250, afterMs: 350, restMs: 1500 },
	/** The pods: open `openMs`, `count` missiles `everyMs` apart, shut in `shutMs`, and `restMs` to load. */
	missiles: { near: 14, far: 75, openMs: 950, count: 10, everyMs: 70, shutMs: 550, restMs: 9000 },
	/** Both shields: missiles nearer than `sees` (m) in front of it, `reactMs` to put them up, down again `keepMs` after the last. They cover this far either side (radians). */
	guard: { sees: 60, reactMs: 220, keepMs: 450, arc: 1.2 },
	/** A blow's worth: with its pods open, from behind, as it lands or takes off, and on the plate. The best of these counts. */
	soft: { pods: 2, behind: 1.5, lands: 1.5, plate: 4 },
	/** Seen firing its missiles, its quarry is loading this long (ms). */
	loadingMs: 5000,
	/** Down to each of these shares of its health it breaks off, for this long (ms), this far (m). */
	breaks: { at: [0.6, 0.3], ms: 6000, far: 65 },
	/** On the ground: this long since the last time (ms), for this long, this far from its quarry (m); its knees take `kneesMs`, and it comes down at `speed` (m/s). */
	land: { everyMs: 21_000, ms: 4200, near: 14, far: 34, kneesMs: 900, speed: 7 },
	/** What a blow on a house takes off its 80: the big gun's disc, and each missile. */
	harm: { disc: 8, missile: 4 },
	/** Its engine is heard every so often (ms). */
	humMs: 420
} as const;

/** What sets the two of them apart. */
export interface Hue {
	readonly eyes: Senses;
	/** It feels a running engine this many times as far off as a Scout does (./feel). */
	readonly feels: number;
	/** It notices a shot from this far (m). */
	readonly hears: number;
	/** It fires at nobody who has not fired. */
	readonly waits: boolean;
}
export const HUES = {
	pink: { eyes: INVID_ROYAL_PINK, feels: 2, hears: 320, waits: true }
} as const satisfies Record<string, Hue>;
export type RoyalHue = keyof typeof HUES;

/** What it is at, one at a time. */
export type RoyalAct =
	| {
			readonly kind: 'gun';
			readonly ms: number;
			readonly at: Vec3;
			readonly fired?: true;
	  }
	| { readonly kind: 'pods'; readonly ms: number; readonly gone: number }
	/** `idleMs`: since it last saw a missile coming. */
	| { readonly kind: 'guard'; readonly ms: number; readonly idleMs: number };

/** What is a Royal Command Battloid's own. */
export interface RoyalMind {
	readonly hue: RoyalHue;
	/** In the air; coming down to land; on the ground; its knees bent to leave it. */
	readonly phase: 'air' | 'lands' | 'ground' | 'lifts';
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
	} | null;
	readonly act: RoyalAct | null;
	/** Ms until it can: point, fire its gun, open its pods. */
	readonly rest: { readonly point: number; readonly gun: number; readonly pods: number };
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
}

/** What one did this step, besides what any of them does. */
export interface RoyalStep extends ScoutStep {
	/** Its arm has just gone up, and it calls. */
	readonly calls?: true;
	/** It says where they are. */
	readonly order?: Order;
	/** It has lost interest: nobody need watch a house's doors for it. */
	readonly over?: true;
	/** Its big gun fires: from here, at that. */
	readonly fires?: {
		readonly shot: string;
		readonly barrels: readonly Vec3[];
		readonly at: Vec3;
		readonly who: 'royalCommand';
	};
	/** The `nth` missile of a swarm leaves a pod. */
	readonly launches?: {
		readonly id: string;
		readonly nth: number;
		readonly from: Vec3;
		readonly at: Vec3;
		readonly heading: number;
	};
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
	hue: RoyalHue = 'pink'
): Scout {
	const s = scoutAt(w, spot, heading, id);
	const position = { x: spot.x, y: s.position.y + up, z: spot.z };
	return {
		...s,
		kind: 'royalCommand',
		position,
		before: { position, heading },
		health: { max: ROYAL.health, left: ROYAL.health },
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

/** One fixed step of `was` in `w`, after `quarry` (null: nobody it could see). */
export function stepRoyal(
	was: Scout,
	_quarry: ScoutQuarry | null,
	_w: ScoutWorld,
	_dtMs: number,
	_senses: RoyalSenses = {}
): RoyalStep {
	return { scout: was };
}
