import { drawFrom } from '../breach/random';
import type { Box } from '../collision/proxy';
import type { Vec3 } from '../math';
import {
	isNatureTree,
	NATURE_COVER_IDS,
	NATURE_OPEN_IDS,
	NATURE_SOLID_DRESSING_IDS,
	NATURE_TRUNK_RADIUS,
	type NatureTreeId
} from '../earth/naturePlans';
import type { Placement } from './dressing';
import {
	BREAK_PROPS,
	brokenOf,
	isCar,
	isTreeItem,
	ITEM_POSTS,
	itemSize,
	postAt,
	type ItemRef
} from './kits';

/**
 * Breakable street props (#224): Macross City's cars are wrecked underfoot (a
 * crushed car keeps its shape, its glass broken, its wheels gone and its body
 * charcoal: David, #1335; `wreckOf`) and its poles and signs topple away from
 * the hit, leaning rather than flattened (David, #387); a tree comes all the way down and lies flat (David,
 * #485), and one shot down or caught in a missile's burst burns (#480). Each
 * stays that way for the run. #10's model A: a prop is swapped for a broken pose under an effect (a
 * squash, a fall with a bounce); nothing is simulated. Engine-free: which props
 * a hit breaks, in what order, and the matrix each broken prop is drawn with.
 * render/city/breakablesView.ts hands those matrices to the prop instances
 * (kitView.ts) and nothing else about how a prop is drawn changes.
 *
 * The game's props are placements (dressing.ts) with no collision of their
 * own; the broken pose is the same instance with another matrix, so it costs
 * no triangles and no draw call. Broken stays broken for the run: what broke
 * is the run's own plain record (`BreakState`, #2425), so a new run stands
 * them all up again.
 */

/** What broke it: the glass's causes (glass.ts GlassCause), the same triggers. */
export type BreakCause =
	| 'slam'
	| 'scrape'
	| 'burner'
	| 'stomp'
	| 'landing'
	| 'round'
	| 'missile'
	/** The dumbfire's blast (#445). */
	| 'dumbfire'
	/**
	 * A driven car running into it (#1343): far below a Veritech's slam. It
	 * breaks what stands light on the pavement (`ramBreaks`) and never a tree,
	 * a lamp post, a signal or another car (cars shove each other in core/drive).
	 */
	| 'ram'
	/** The pilot's hand blaster (#2896): the crate it lands on, and nothing else on the street. */
	| 'blaster'
	/** A round of the Cyclone's gun in armour (#4291). */
	| 'armour';

/**
 * How a prop breaks. A heap (#1210): a crate, carton, pallet or the concrete
 * barrier goes, all at once, for its `.broken` heap (kits.ts `brokenOf`): the
 * pack's own pieces laid on the ground at design time, swapped in where it
 * stood as a blown car's rubble is (#1044). It never topples: the barrier
 * stops, and is left in chunks. Its box goes with it (the world's `gone`).
 */
export type BreakKind = 'car' | 'pole' | 'tree' | 'heap';

const POLES: ReadonlySet<string> = new Set([
	'lights/signal',
	'lights/crossing',
	'street/lamp',
	'street/aboard',
	'street/postbox',
	'street/bin',
	'street/basket',
	'street/cone',
	'street/barrel',
	'street/sawhorse',
	'vending/vending',
	// The EH98 street props (#1045): lamps, the utility pole, signals, and what
	// stands light on the pavement topple as the old ones did.
	'megaprops/lamp',
	'megaprops/signal',
	'megaprops/crossing',
	'megaprops/bin',
	'jsprops/light',
	'jsprops/pole',
	'jsprops/vending',
	'jsprops/mailbox',
	'jsprops/phone',
	'jsprops/bicycle',
	'rcprops/lamp',
	// What the shops left in the evacuation (#1212): a cart or a hand truck goes
	// over as the bicycle does. One already on its side stays as it lies.
	'marketprops/cart',
	'marketprops/handtruck',
	// The Earth town's yards (#2912): a fence goes over a panel at a time.
	'yards/picket',
	'yards/picket-gap',
	'yards/privacy',
	'yards/mailbox',
	'yards/bike'
]);

/** Pole-kind items as wide as a wall (#2912): met and hit along all their width, and gone flat over their feet. */
const PANELS: ReadonlySet<string> = new Set(['yards/picket', 'yards/picket-gap', 'yards/privacy']);
export const isPanel = (item: ItemRef): boolean => PANELS.has(item);

/**
 * Street items that stand whatever hits them, on purpose, each with why
 * (#1045): `breakables.test` holds every street item to a break kind or a
 * line here. A breakable that is a wall to walk round, or a monument, is not
 * a prop the game knocks over (#387: poles and signs lean, cars dent, trees fall).
 */
export const UNBREAKABLE: Readonly<Partial<Record<ItemRef, string>>> = {
	'street/bench': 'bolted down, low: a Valkyrie steps over it',
	'street/shelter': 'a bus shelter: a roofed frame, dented in place, not felled',
	'street/jersey': 'a concrete barrier: it stops, it does not topple',
	'street/fence': 'a site fence panel, flat on the street plan',
	'street/cafe': 'tables and chairs, low: stepped over',
	'megaprops/bench': 'bolted down, low: a Valkyrie steps over it',
	'jsprops/bench': 'bolted down, low: a Valkyrie steps over it',
	'jsprops/lantern': 'hung under an awning, out of reach: it swings (#1056), it does not topple',
	'rcprops/bench': 'bolted down, low: a Valkyrie steps over it',
	'megaprops/shelter': 'a bus shelter: a roofed frame, dented in place, not felled',
	'jsprops/plants': 'a row of pots on the pavement, knee high',
	'rcprops/bandstand': 'a landmark: a building of its own, not a prop',
	'rcprops/rotunda': 'a landmark: a building of its own, not a prop',
	'rcprops/statue': 'a landmark on a stone plinth',
	'rcprops/ring': 'a landmark: a sculpture on its own footings',
	// The evacuation's shop things (#1212): litter at a Valkyrie's ankle, walked through.
	'marketprops/basket': 'a shopping basket on the pavement, knee high: kicked through',
	'marketprops/box': 'a cardboard box on the pavement, knee high: kicked through',
	'marketprops/boxopen': 'an open cardboard box on the pavement, knee high: kicked through',
	// A bakery's and a cafe's (#1280); the menu board (street/aboard) topples as the street's own.
	'boxes/tote': 'an empty tray on the pavement, knee high: kicked through',
	'furniture/stool': 'a cafe stool on the pavement, knee high: kicked through',
	// The Earth town's yards (#2912).
	'yards/picket-down': 'a panel of fence down already, flat on the grass',
	'yards/privacy-down': 'a panel of fence down already, flat on the grass',
	'yards/swings': 'a steel frame set in the ground: it stands',
	'yards/trampoline': 'a steel ring on legs, wider than it is high: it stands',
	// The Earth town's plants and rocks (#3407): rocks, boulders, cacti, logs, stumps and ground foliage.
	...Object.fromEntries(
		NATURE_COVER_IDS.map((id) => [`nature/${id}`, 'a rock formation in the Earth town: it stands'])
	),
	...Object.fromEntries(
		NATURE_SOLID_DRESSING_IDS.map((id) => [
			`nature/${id}`,
			'solid rock, stump, log or cactus in the Earth town: it stands'
		])
	),
	...Object.fromEntries(
		NATURE_OPEN_IDS.map((id) => [
			`nature/${id}`,
			'soft foliage, grass, flowers or hanging vines: walked and ridden through'
		])
	),
	// The heaps the breaking props leave (#1210): broken already, flat on the street.
	...Object.fromEntries(
		BREAK_PROPS.map((id) => [
			`breakprops/${id}.broken`,
			'already broken: the heap it left, flat on the street'
		])
	)
};

/**
 * The poles a driven car cannot fell (#1343, David): lamp posts, signals and
 * the utility pole stop it as a wall does. Only a Veritech or a blast topples them.
 */
export const CAR_PROOF: ReadonlySet<string> = new Set([
	'lights/signal',
	'lights/crossing',
	'street/lamp',
	'megaprops/lamp',
	'megaprops/signal',
	'megaprops/crossing',
	'jsprops/light',
	'jsprops/pole',
	'rcprops/lamp'
]);

/**
 * Whether a driven car breaks this item (#1343): a heap (a crate, a carton, the
 * barrier) or a light pole-kind prop (a bin, a sign, a cone, a vending
 * machine), not a lamp post or a signal (`CAR_PROOF`), a tree or a car.
 */
export function ramBreaks(item: ItemRef): boolean {
	const kind = breakKindOf(item);
	if (kind === 'heap') return true;
	return kind === 'pole' && !CAR_PROOF.has(item);
}

/**
 * What stands light by the road (#3821): a yard's fences and the mailboxes. The
 * Cyclone's armour walks them down at any speed, and its wheels ride through
 * them at speed with hardly a check (drive/armourStep, drive/drive).
 */
const TRAMPLED: ReadonlySet<string> = new Set([...PANELS, 'yards/mailbox', 'jsprops/mailbox']);
export const isTrampled = (item: ItemRef): boolean => TRAMPLED.has(item);

/** How an item breaks, or null if it stands whatever hits it. */
export function breakKindOf(item: ItemRef): BreakKind | null {
	const kit = item.split('/')[0]!;
	if (isCar(item)) return 'car';
	if (kit === 'trees' || kit === 'grove' || isTreeItem(item)) return 'tree';
	if (brokenOf(item)) return 'heap';
	return POLES.has(item) ? 'pole' : null;
}

/** The tuning, one place. Taste call (materials, David's category): every number is a guess. */
export const BREAKABLES = {
	/** Metres from the hit (at least, at full strength) a cause reaches each kind; 0 = it does not. */
	reach: {
		car: {
			slam: [3, 7],
			scrape: [1.5, 2.5],
			burner: [0, 0],
			stomp: [3.5, 5],
			landing: [5, 10],
			round: [0, 0],
			armour: [0, 0],
			missile: [6, 8],
			dumbfire: [22, 26],
			ram: [0, 0],
			blaster: [0, 0]
		},
		pole: {
			slam: [5, 10],
			scrape: [2, 3],
			burner: [4, 5],
			stomp: [4, 6],
			landing: [8, 14],
			round: [0.9, 0.9],
			armour: [0.9, 0.9],
			missile: [10, 12],
			dumbfire: [30, 36],
			ram: [0.6, 1.2],
			blaster: [0, 0]
		},
		tree: {
			slam: [4, 8],
			scrape: [0, 0],
			burner: [0, 0],
			stomp: [3, 5],
			landing: [6, 10],
			round: [0, 0],
			armour: [0, 0],
			missile: [8, 10],
			dumbfire: [26, 30],
			ram: [0, 0],
			blaster: [0, 0]
		},
		// A heap (#1210): crates and cartons go as easily as a cone; a round has to land on one.
		heap: {
			slam: [4, 8],
			scrape: [2, 3],
			burner: [3, 4],
			stomp: [3.5, 5],
			landing: [6, 12],
			round: [0.8, 0.8],
			armour: [0.8, 0.8],
			missile: [8, 10],
			dumbfire: [26, 32],
			ram: [0.6, 1.2],
			blaster: [0.1, 0.1]
		}
	} satisfies Record<BreakKind, Record<BreakCause, readonly [number, number]>>,
	/** The break runs outward from the hit at this speed, m/s. */
	rippleSpeed: 45,
	/** Up to this much (ms) on top of the ripple, per prop. */
	jitterMs: 90,
	/** Props one hit may break, nearest first; always at least the nearest. */
	perHit: { desktop: 24, lowPower: 10 },
	/** ...and one dumbfire's blast (#445): the street round it flattened. */
	blastPerHit: { desktop: 80, lowPower: 30 },
	car: {
		/**
		 * How far it settles (m, at scale 1): its wheels gone (#1335), it comes
		 * down onto its belly. The baked cars' lowest part off the wheels sits
		 * about 0.22 m up. Never flattened (David, #1335).
		 */
		sink: [0.18, 0.22],
		/** Roll and pitch it comes to rest at (rad, either sign): lopsided on its belly. */
		tilt: [0.02, 0.05],
		/** The settle, ms. */
		durMs: [220, 320]
	},
	pole: {
		/** How far it comes down (rad): about 45 degrees, leaning on the kerb (David, #387). */
		angle: [0.7, 0.85],
		/** A panel of fence (#2912) comes down nearly flat: it is light, and ridden over. */
		panel: 1.45,
		/** Which way it falls, off straight away from the hit (rad, either sign). */
		wander: 0.3,
		/** The fall, ms: 520 + 65 per metre, within these bounds. */
		durMs: [600, 1000]
	},
	tree: {
		/**
		 * How far it comes down (rad): all the way, flat on the street (David,
		 * #485), a hair short of square so its tip never digs in.
		 */
		angle: [1.5, 1.55],
		wander: 0.35,
		/** 110 ms per metre of tree, within these bounds. */
		durMs: [900, 1300],
		/**
		 * Lying down, its crown is crushed to this share of its width against the
		 * street, and the trunk rides this share of the crown's half-width up, so
		 * the boughs rest on the ground rather than holding it up at a slant.
		 */
		crush: 0.6,
		lift: 0.55
	}
} as const;

/**
 * Shot trees (#480): rounds that strike a standing tree wear it down; when it
 * runs out it falls away from the shot, burning. The tuning, one place; every
 * number is a guess (taste:pacing).
 */
export const TREE_HEALTH = {
	/** Rounds to fell a tree: this many a metre of its height, within these bounds. */
	perMetre: 1.1,
	min: 5,
	max: 12,
	/** A round strikes a tree within this share of its half-width of its trunk line. */
	girth: 0.6
} as const;

/** Rounds it takes to fell a tree this tall (m, scale included). */
export function treeHealth(heightM: number): number {
	return Math.round(
		Math.min(Math.max(heightM * TREE_HEALTH.perMetre, TREE_HEALTH.min), TREE_HEALTH.max)
	);
}

/**
 * A crushed car's settle (#224, BREAKABLES.car; a wreck since #1335): how long
 * it takes, how far it sinks with its wheels gone, and the roll and pitch it
 * rests at, drawn from `r`. The street's cars are wrecked this way, and so is
 * a driven car that dies (#810).
 */
export function crumple(r: () => number): Pick<BrokenState, 'durMs' | 'sink' | 'roll' | 'pitch'> {
	const c = BREAKABLES.car;
	const sign = () => (r() < 0.5 ? -1 : 1);
	const durMs = lerp(c.durMs, r());
	const sink = lerp(c.sink, r());
	const roll = lerp(c.tilt, r()) * sign();
	const pitch = lerp(c.tilt, r()) * sign();
	return { durMs, sink, roll, pitch };
}

/**
 * A crushed car's look (#1335, David): its glass broken, its wheels gone and
 * its body charcoal, its shape kept. The render reads `wreckOf` and these;
 * nothing here is drawn. Taste calls (materials): guesses.
 */
export const CAR_WRECK = {
	/** Past this share of the wreck, its wheels are gone and its glass broken. */
	brokenAt: 0.5,
	/** The share of its glass left in the frames, in shards. */
	glassLeft: 0.4,
	/** About how wide a shard is, m. */
	shardM: 0.16
} as const;

/**
 * How wrecked car `s` is at `now` (#1335), 0 to 1: 0 standing, rising over its
 * settle, 1 at rest and for the rest of the run. The render's char channel:
 * its body goes charcoal as this rises, and its wheels and glass go at
 * CAR_WRECK.brokenAt. Anything but a car, 0.
 */
export function wreckOf(s: BrokenState | null | undefined, now: number): number {
	if (!s || s.kind !== 'car') return 0;
	return clamp01(progress(s, now));
}

/** Radians of a prop's fall, then its bounce, as shares of the whole. */
const FALL = 0.8;

/** One prop's broken state. Everything it needs is here: its pose is a function of the clock. */
export interface BrokenState {
	readonly kind: BreakKind;
	/** Clock time (ms) it starts, and how long it takes. */
	readonly at: number;
	readonly durMs: number;
	/** Pole and tree: the unit direction on the ground it falls toward, and how far it comes down. */
	readonly dirX: number;
	readonly dirZ: number;
	readonly angle: number;
	/** Car: how far it sinks (m, wheels gone: #1335), and its roll and pitch at rest. */
	readonly sink: number;
	readonly roll: number;
	readonly pitch: number;
	/** A tree set on fire (#480): shot down, or caught in a missile's burst. */
	readonly burning: boolean;
}

/** Plain data by prop id (#2425): its index in the street's placements. */
export type ByProp<T> = Readonly<Record<number, T>>;

/**
 * Why a prop has left the street (#2425), its box with it: a car blown to
 * rubble (#1044), a heap broken (#1210), a prop taken away whole and silent
 * (#1129, #3077: the Destroid's hatch; #810: a car the player moved).
 */
export type GoneWhy = 'blown' | 'heap' | 'cleared';

/**
 * What the street's props have been through this run (#2425, `Run.street`), as
 * plain records by prop id: serialisable, replaced and never written in place.
 */
export interface BreakState {
	/** Props broken, or set going and about to be. */
	readonly down: ByProp<BrokenState>;
	/** Rounds each standing tree has taken (#480), and each barricade, on its first piece (#3270). */
	readonly wounds: ByProp<number>;
	/** Props that have left the street. */
	readonly gone: ByProp<GoneWhy>;
	/** Props set going whose break has not been said yet, in the order they were hit (#225). */
	readonly due: readonly number[];
	/** Heaps set going, not yet gone (#1210). */
	readonly heaps: readonly number[];
	/** Its place in the sequence each fall is drawn from (breach/random `drawFrom`). */
	readonly draws: number;
}

/** Every prop standing: a new run's. */
export const WHOLE_STREET: BreakState = {
	down: {},
	wounds: {},
	gone: {},
	due: [],
	heaps: [],
	draws: 224
};

export interface BreakablesOptions {
	readonly lowPower: boolean;
	/** Shot trees fall and burn, and a missile sets the trees it fells alight (#480); `?treefire=off` is false. */
	readonly treeFire?: boolean;
}

/** Where a round struck a tree, and which. */
export interface TreeStrike {
	readonly placement: Placement;
	/** Share of the way from the segment's start to its end. */
	readonly t: number;
	readonly at: Vec3;
	/** Whether this round felled it. */
	readonly felled: boolean;
}

/** Grid cell for the prop lookup, metres. */
const CELL = 32;

/** A tree's trunk radius at scale 1, metres: what a mover runs into (#413). */
export const TRUNK = 0.35;

/** How far from a tree's middle (m) its trunk's box reaches (world/city), at its corners. */
const trunkReach = ({ item, scale }: Placement): number =>
	(isNatureTree(item) ? NATURE_TRUNK_RADIUS[item.slice('nature/'.length) as NatureTreeId] : TRUNK) *
	scale *
	Math.SQRT2;

/** The space a mover sweeps (core/city/breakThrough Body). */
export interface ThroughBody {
	readonly reach: number;
	readonly below: number;
	readonly above: number;
}

const lerp = (range: readonly [number, number], k: number) => range[0] + (range[1] - range[0]) * k;
const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1);

/** How far a cause reaches a kind at `strength` (0..1). */
export function reachOf(kind: BreakKind, cause: BreakCause, strength = 1): number {
	const [lo, hi] = BREAKABLES.reach[kind][cause];
	return lo + (hi - lo) * clamp01(strength);
}

/** Where a prop stands and what it is: all that a hit or a mover asks of it. */
type Standing = Pick<Placement, 'item' | 'x' | 'y' | 'z' | 'yaw' | 'scale'>;

/** Metres from `at` to the edge of `p`'s footprint, its height counting (0 inside). */
export function distanceTo(p: Standing, at: Vec3): number {
	if (isPanel(p.item)) return offBox(p, at);
	const [w, h, d] = itemSize(p.item);
	const post = breakKindOf(p.item) === 'pole' ? postAt(p) : null;
	const cx = post ? post.x : p.x;
	const cz = post ? post.z : p.z;
	const edge = post ? Math.max(post.hx, post.hz) : Math.min(w, d) * 0.5 * p.scale;
	const flat = Math.max(Math.hypot(cx - at.x, cz - at.z) - edge, 0);
	const dy = Math.max(p.y - at.y, at.y - (p.y + h * p.scale), 0);
	return Math.hypot(flat, dy);
}

/** Metres from `at` to `p`'s box as it stands, turned to its heading (0 inside). */
export function offBox(p: Standing, at: Vec3): number {
	const [w, h, d] = itemSize(p.item);
	const c = Math.cos(p.yaw),
		s = Math.sin(p.yaw);
	const dx = at.x - p.x,
		dz = at.z - p.z;
	return Math.hypot(
		Math.max(Math.abs(dx * c - dz * s) - (w / 2) * p.scale, 0),
		Math.max(p.y - at.y, at.y - (p.y + h * p.scale), 0),
		Math.max(Math.abs(dx * s + dz * c) - (d / 2) * p.scale, 0)
	);
}

/**
 * How far along (0..1) a mover's `body` going from `from` to `to` runs into
 * `p` (#413), or null if it misses: a car by its footprint, turned to its
 * heading; a pole by its post; a tree by its trunk.
 */
export function crossing(p: Standing, from: Vec3, to: Vec3, body: ThroughBody): number | null {
	const kind = breakKindOf(p.item);
	const [w, h, d] = itemSize(p.item);
	const top = p.y + h * p.scale;
	const post = kind === 'pole' && !isPanel(p.item) ? postAt(p) : null;
	const px = post ? post.x : p.x;
	const pz = post ? post.z : p.z;
	const r =
		(kind === 'tree'
			? TRUNK * p.scale
			: post
				? Math.max(post.hx, post.hz)
				: Math.min(w, d) * 0.5 * p.scale) + body.reach;
	const c = Math.cos(p.yaw),
		s = Math.sin(p.yaw);
	const len = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
	const steps = Math.max(1, Math.ceil(len / 0.5));
	for (let i = 0; i <= steps; i++) {
		const t = i / steps;
		const y = from.y + (to.y - from.y) * t;
		if (y - body.below > top || y + body.above < p.y) continue;
		const dx = from.x + (to.x - from.x) * t - px,
			dz = from.z + (to.z - from.z) * t - pz;
		let inside: boolean;
		if (kind === 'car' || isPanel(p.item)) {
			// Into the car's own frame (Babylon's yaw: local x -> (cos, -sin), z -> (sin, cos)).
			const u = dx * c - dz * s,
				v = dx * s + dz * c;
			inside =
				Math.abs(u) < (w / 2) * p.scale + body.reach &&
				Math.abs(v) < (d / 2) * p.scale + body.reach;
		} else inside = dx * dx + dz * dz < r * r;
		if (inside) return t;
	}
	return null;
}

/** `o` without `ids`: `o` itself if it held none of them. */
function without<T>(o: ByProp<T>, ids: Iterable<number>): ByProp<T> {
	let out: Record<number, T> | null = null;
	for (const id of ids) {
		if (!(id in o)) continue;
		out ??= { ...o };
		delete out[id];
	}
	return out ?? o;
}

/**
 * The street's breakable props: where they stand (made once), and the rules
 * of what a hit breaks, over the run's plain record of them (`state`, #2425).
 * Whoever steps a run sets `state` to that run's first and keeps what it is
 * after; nothing of the run lives anywhere else in here.
 */
export class Breakables {
	/** The run's record these rules read and replace. */
	state: BreakState = WHOLE_STREET;
	private readonly ids = new Map<Placement, number>();
	private readonly grid = new Map<number, Placement[]>();
	/** Fallen trees' boxes (#485), worked out once for each fall. */
	private readonly lying = new WeakMap<BrokenState, Box>();
	/** The trees down in the record last asked about (#485): looked for again only when it changes. */
	private felled: { of: ByProp<BrokenState>; trees: [Placement, BrokenState][] } | null = null;
	/** The next draw of the run's own sequence. */
	private readonly random = (): number => {
		const { value, next } = drawFrom(this.state.draws);
		this.state = { ...this.state, draws: next };
		return value;
	};
	private readonly perHit: number;
	private readonly treeFire: boolean;
	private readonly blastPerHit: number;
	/** Breakable placements the city holds, by kind. */
	readonly total: Readonly<Record<BreakKind, number>>;
	/** The lowest a car stands and the highest one reaches, metres: what a round must pass between to hit one (#479). */
	private readonly cars: { bottom: number; top: number } | null;

	/** Each heap's stack (#1210): what stands on one spot, a carton on a crate, breaks as one. */
	private readonly stacks = new Map<Placement, Placement[]>();

	constructor(
		/** Every prop of the street, by id. */
		readonly placements: readonly Placement[],
		{ lowPower, treeFire = true }: BreakablesOptions
	) {
		this.treeFire = treeFire;
		placements.forEach((p, i) => this.ids.set(p, i));
		for (const stack of heapStacks(placements).values())
			if (stack.length > 1) for (const p of stack) this.stacks.set(p, stack);
		// A barricade (#3270) goes whole.
		for (const pieces of barricadesIn(placements).values())
			for (const p of pieces) this.stacks.set(p, pieces);
		this.perHit = lowPower ? BREAKABLES.perHit.lowPower : BREAKABLES.perHit.desktop;
		this.blastPerHit = lowPower ? BREAKABLES.blastPerHit.lowPower : BREAKABLES.blastPerHit.desktop;
		const total = { car: 0, pole: 0, tree: 0, heap: 0 };
		let bottom = Infinity,
			top = -Infinity;
		for (const p of placements) {
			const kind = breakKindOf(p.item);
			// Already knocked over (Placement.tip: #1212's cart on its side): nothing left to topple.
			// Or drawn only (Placement.still, #1280: an alley's garbage can).
			if (!kind || p.tip || p.still || p.solid) continue;
			total[kind]++;
			if (kind === 'car') {
				bottom = Math.min(bottom, p.y);
				top = Math.max(top, p.y + itemSize(p.item)[1] * p.scale);
			}
			const key = this.key(Math.floor(p.x / CELL), Math.floor(p.z / CELL));
			const list = this.grid.get(key);
			if (list) list.push(p);
			else this.grid.set(key, [p]);
		}
		this.total = total;
		this.cars = total.car ? { bottom, top } : null;
	}

	private key(cx: number, cz: number) {
		return (cx + 2048) * 4096 + (cz + 2048);
	}

	/** A prop's id: its place in `placements`; -1 for one of another street. */
	idOf(p: Placement): number {
		return this.ids.get(p) ?? -1;
	}

	/** Props broken, or about to break. */
	get count(): number {
		return Object.keys(this.state.down).length;
	}

	isBroken(p: Placement): boolean {
		return this.stateOf(p) !== undefined;
	}

	/** The state of a broken prop, or undefined if it still stands. */
	stateOf(p: Placement): BrokenState | undefined {
		return this.state.down[this.idOf(p)];
	}

	/** Why a prop has left the street, or undefined while it is there. */
	goneBy(p: Placement): GoneWhy | undefined {
		return this.state.gone[this.idOf(p)];
	}

	/**
	 * Every whole prop a hit at `at` reaches, nearest first. A prop's distance
	 * is to the edge of its footprint, and its height counts: a slam into a
	 * tower's side does not reach the cars at its foot.
	 */
	near(cause: BreakCause, at: Vec3, strength = 1): { placement: Placement; distance: number }[] {
		const out: { placement: Placement; distance: number }[] = [];
		const widest = Math.max(
			reachOf('car', cause, strength),
			reachOf('pole', cause, strength),
			reachOf('tree', cause, strength),
			reachOf('heap', cause, strength)
		);
		if (widest <= 0) return out;
		const reach = widest + 4;
		for (let cx = Math.floor((at.x - reach) / CELL); cx <= Math.floor((at.x + reach) / CELL); cx++)
			for (
				let cz = Math.floor((at.z - reach) / CELL);
				cz <= Math.floor((at.z + reach) / CELL);
				cz++
			)
				for (const p of this.grid.get(this.key(cx, cz)) ?? []) {
					if (this.isBroken(p) || this.goneBy(p)) continue;
					const kind = breakKindOf(p.item)!;
					const own = reachOf(kind, cause, strength);
					if (own <= 0) continue;
					if (cause === 'ram' && (!ramBreaks(p.item) || p.barricade)) continue;
					// A hand blaster's shot is on the crate it was aimed at, or it is on none (#2896).
					const distance = cause === 'blaster' ? offBox(p, at) : distanceTo(p, at);
					if (distance <= own) out.push({ placement: p, distance });
				}
		return out.sort(
			(a, b) =>
				a.distance - b.distance ||
				a.placement.x - b.placement.x ||
				a.placement.z - b.placement.z ||
				a.placement.y - b.placement.y
		);
	}

	/**
	 * Every whole prop a mover's `body` runs into going from `from` to `to`
	 * (#413), in the order it reaches them. A car by its footprint, turned to its
	 * heading; a pole by its post; a tree by its trunk: the canopy is brushed
	 * aside, never run into. Heights count: a fighter over the roofs of the cars
	 * touches none.
	 *
	 * With `dented` (#430), only the cars already broken, and only those the
	 * mover comes onto from off them: standing on one is not hitting it again.
	 */
	crossed(from: Vec3, to: Vec3, body: ThroughBody, dented = false): Placement[] {
		const pad = body.reach + 4;
		const found = new Map<Placement, number>();
		const x0 = Math.min(from.x, to.x) - pad,
			x1 = Math.max(from.x, to.x) + pad;
		const z0 = Math.min(from.z, to.z) - pad,
			z1 = Math.max(from.z, to.z) + pad;
		for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++)
			for (let cz = Math.floor(z0 / CELL); cz <= Math.floor(z1 / CELL); cz++)
				for (const p of this.grid.get(this.key(cx, cz)) ?? []) {
					if (
						this.isBroken(p) !== dented ||
						this.goneBy(p) ||
						p.x < x0 ||
						p.x > x1 ||
						p.z < z0 ||
						p.z > z1
					)
						continue;
					if (dented && breakKindOf(p.item) !== 'car') continue;
					const t = crossing(p, from, to, body);
					// Come onto from off it: standing on a dented car is not hitting it again.
					if (t !== null && !(dented && t === 0)) found.set(p, t);
				}
		return [...found].sort((a, b) => a[1] - b[1]).map(([p]) => p);
	}

	/**
	 * The cars already dented that a hit at `at` lands within `reach` metres of
	 * (to the edge of the footprint, height counting, as `near`): what a second
	 * hit finishes off (#430).
	 */
	brokenCarsNear(at: Vec3, reach: number): Placement[] {
		return this.carsNear(at, reach, true);
	}

	/**
	 * Every car, whole or dented (with `broken`, dented only), that a hit at
	 * `at` lands within `reach` metres of, as `brokenCarsNear` (#479: a missile
	 * on a car hurts it).
	 */
	carsNear(at: Vec3, reach: number, broken = false): Placement[] {
		const out: Placement[] = [];
		if (!(reach > 0)) return out;
		const pad = reach + 4;
		for (let cx = Math.floor((at.x - pad) / CELL); cx <= Math.floor((at.x + pad) / CELL); cx++)
			for (let cz = Math.floor((at.z - pad) / CELL); cz <= Math.floor((at.z + pad) / CELL); cz++)
				for (const p of this.grid.get(this.key(cx, cz)) ?? []) {
					if ((broken && !this.isBroken(p)) || breakKindOf(p.item) !== 'car' || this.goneBy(p))
						continue;
					if (distanceTo(p, at) <= reach) out.push(p);
				}
		return out;
	}

	/**
	 * The first car, whole or dented, a round going from `from` to `to` passes
	 * through (#479), and how far along (0..1) it enters; null for none. A car
	 * is its footprint turned to its heading, `pad` metres wider all round, as
	 * tall as it stands now (a wreck as tall, sunk onto its belly: #1335). Rounds
	 * do not stop at cars (core/gun), so the line runs on to where it landed.
	 */
	carOnLine(from: Vec3, to: Vec3, pad = 0): { placement: Placement; t: number } | null {
		if (!this.cars) return null;
		const { bottom, top } = this.cars;
		const dy = to.y - from.y;
		// Only the stretch of the line low enough to touch a car.
		let t0 = 0,
			t1 = 1;
		if (Math.abs(dy) < 1e-9) {
			if (from.y < bottom - pad || from.y > top + pad) return null;
		} else {
			const a = (bottom - pad - from.y) / dy,
				b = (top + pad - from.y) / dy;
			t0 = Math.max(t0, Math.min(a, b));
			t1 = Math.min(t1, Math.max(a, b));
			if (t0 > t1) return null;
		}
		const dx = to.x - from.x,
			dz = to.z - from.z;
		const len = Math.hypot(dx, dz) * (t1 - t0);
		const steps = Math.max(1, Math.ceil(len / (CELL / 2)));
		const seen = new Set<number>();
		let best: { placement: Placement; t: number } | null = null;
		for (let i = 0; i <= steps; i++) {
			const t = t0 + ((t1 - t0) * i) / steps;
			const cx0 = Math.floor((from.x + dx * t) / CELL),
				cz0 = Math.floor((from.z + dz * t) / CELL);
			for (let cx = cx0 - 1; cx <= cx0 + 1; cx++)
				for (let cz = cz0 - 1; cz <= cz0 + 1; cz++) {
					const key = this.key(cx, cz);
					if (seen.has(key)) continue;
					seen.add(key);
					for (const p of this.grid.get(key) ?? []) {
						if (breakKindOf(p.item) !== 'car' || this.goneBy(p)) continue;
						const enter = this.enters(p, from, to, pad);
						if (enter !== null && (!best || enter < best.t)) best = { placement: p, t: enter };
					}
				}
		}
		return best;
	}

	/** Where (0..1) the line from `from` to `to` enters car `p`'s box, or null if it misses. */
	private enters(p: Placement, from: Vec3, to: Vec3, pad: number): number | null {
		const [w, h, d] = itemSize(p.item);
		const c = Math.cos(p.yaw),
			s = Math.sin(p.yaw);
		// Into the car's own frame, as `crossed`.
		const ox = from.x - p.x,
			oz = from.z - p.z;
		const vx = to.x - from.x,
			vz = to.z - from.z;
		const o = [ox * c - oz * s, from.y - p.y, ox * s + oz * c];
		const v = [vx * c - vz * s, to.y - from.y, vx * s + vz * c];
		const lo = [-(w / 2) * p.scale - pad, -pad, -(d / 2) * p.scale - pad];
		// A wreck sits down on its belly (#1335): as tall, its sink lower.
		const sink = (this.stateOf(p)?.sink ?? 0) * p.scale;
		const hi = [(w / 2) * p.scale + pad, h * p.scale - sink + pad, (d / 2) * p.scale + pad];
		let near = 0,
			far = 1;
		for (let k = 0; k < 3; k++) {
			if (Math.abs(v[k]!) < 1e-12) {
				if (o[k]! < lo[k]! || o[k]! > hi[k]!) return null;
				continue;
			}
			const a = (lo[k]! - o[k]!) / v[k]!,
				b = (hi[k]! - o[k]!) / v[k]!;
			near = Math.max(near, Math.min(a, b));
			far = Math.min(far, Math.max(a, b));
			if (near > far) return null;
		}
		return near;
	}

	/**
	 * Breaks one prop now, knocked from `from` (#413): it falls or crumples away
	 * from it, as a hit there would break it. False if it was already broken.
	 */
	knock(p: Placement, from: Vec3, now: number, burning = false): boolean {
		if (this.isBroken(p) || !breakKindOf(p.item)) return false;
		this.set([[p, this.stateFor(p, from, now, burning)]]);
		return true;
	}

	/** Sets props going, in order: one new record for them all. */
	private set(hits: readonly (readonly [Placement, BrokenState])[]): void {
		const fresh = new Map<number, BrokenState>();
		const heaps: number[] = [];
		const add = (p: Placement, state: BrokenState) => {
			const id = this.idOf(p);
			const again = fresh.has(id);
			fresh.set(id, state);
			if (state.kind !== 'heap' || again) return;
			heaps.push(id);
			// What stands on it, or it on: one hit brings the stack down together.
			for (const q of this.stacks.get(p) ?? [])
				if (!this.isBroken(q) && !fresh.has(this.idOf(q)) && !this.goneBy(q)) add(q, { ...state });
		};
		for (const [p, state] of hits) add(p, state);
		if (!fresh.size) return;
		const s = this.state;
		this.state = {
			...s,
			down: { ...s.down, ...Object.fromEntries(fresh) },
			wounds: without(s.wounds, fresh.keys()),
			due: [...s.due, ...fresh.keys()],
			heaps: heaps.length ? [...s.heaps, ...heaps] : s.heaps
		};
	}

	/**
	 * A round from `from` that lands at `to` (#480): the first standing tree it
	 * strikes on the way, if any, takes it. Enough rounds and the tree falls
	 * away from the shooter, burning, as the round lands (`now + travelMs`).
	 * Null if it struck no tree, or tree fire is off. `close`: a gun that can
	 * stand among a tree's boughs (the Cyclone's armour, #3988) strikes that
	 * tree only at its trunk, not with every round fired from there.
	 */
	shoot(from: Vec3, to: Vec3, now: number, travelMs = 0, close = false): TreeStrike | null {
		if (!this.treeFire) return null;
		const dx = to.x - from.x,
			dy = to.y - from.y,
			dz = to.z - from.z;
		const flat = Math.hypot(dx, dz);
		if (flat < 1e-6) return null;
		// The cells along the line, and their neighbours: a crown may reach over a cell's edge.
		const cells = new Set<number>();
		const steps = Math.ceil(flat / (CELL / 2));
		for (let i = 0; i <= steps; i++) {
			const cx = Math.floor((from.x + (dx * i) / steps) / CELL);
			const cz = Math.floor((from.z + (dz * i) / steps) / CELL);
			for (let a = -1; a <= 1; a++)
				for (let b = -1; b <= 1; b++) cells.add(this.key(cx + a, cz + b));
		}
		let best: { placement: Placement; t: number } | null = null;
		for (const key of cells)
			for (const p of this.grid.get(key) ?? []) {
				if (this.isBroken(p) || this.goneBy(p) || breakKindOf(p.item) !== 'tree') continue;
				const [w, h, d] = itemSize(p.item);
				let r = Math.max(TRUNK, Math.min(w, d) * 0.5 * TREE_HEALTH.girth) * p.scale;
				// Where the line (in plan) first comes within r of the trunk's line.
				const fx = from.x - p.x,
					fz = from.z - p.z;
				if (close && fx * fx + fz * fz < r * r) r = trunkReach(p);
				const a = dx * dx + dz * dz;
				const b = 2 * (fx * dx + fz * dz);
				const c = fx * fx + fz * fz - r * r;
				const disc = b * b - 4 * a * c;
				if (disc < 0) continue;
				const sq = Math.sqrt(disc);
				const t0 = (-b - sq) / (2 * a),
					t1 = (-b + sq) / (2 * a);
				if (t1 < 0 || t0 > 1) continue;
				// Its height at the way in and the way out: it must pass between foot and top.
				const top = p.y + h * p.scale;
				const ta = Math.max(t0, 0),
					tb = Math.min(t1, 1);
				const ya = from.y + dy * ta,
					yb = from.y + dy * tb;
				if (Math.max(ya, yb) < p.y || Math.min(ya, yb) > top) continue;
				// Where it enters the tree's height, if not at the way in.
				let t = ta;
				if (ya > top || ya < p.y) {
					const edge = ya > top ? top : p.y;
					t = Math.abs(dy) > 1e-9 ? ta + ((edge - ya) / (yb - ya)) * (tb - ta) : ta;
				}
				if (!best || t < best.t) best = { placement: p, t };
			}
		if (!best) return null;
		const p = best.placement;
		const at = { x: from.x + dx * best.t, y: from.y + dy * best.t, z: from.z + dz * best.t };
		const taken = this.woundsOf(p) + 1;
		const felled = taken >= treeHealth(itemSize(p.item)[1] * p.scale);
		if (felled) this.set([[p, this.stateFor(p, from, now + Math.max(0, travelMs), true)]]);
		else
			this.state = {
				...this.state,
				wounds: { ...this.state.wounds, [this.idOf(p)]: taken }
			};
		return { placement: p, t: best.t, at, felled };
	}

	/**
	 * The fallen trees at rest by `now` whose trunks lie within `reach` of
	 * (x, z) (#485): each one's box (lyingBox), for the pilot on foot.
	 */
	lyingNear(x: number, z: number, reach: number, now: number): Box[] {
		const out: Box[] = [];
		if (this.felled?.of !== this.state.down)
			this.felled = {
				of: this.state.down,
				trees: [...this.broken()].filter(([, s]) => s.kind === 'tree')
			};
		for (const [p, s] of this.felled.trees) {
			if (now < s.at + s.durMs) continue;
			let b = this.lying.get(s);
			if (!b) this.lying.set(s, (b = lyingBox(p, s)));
			const span = Math.hypot(b.half.x, b.half.z) + reach;
			if (Math.abs(b.center.x - x) <= span && Math.abs(b.center.z - z) <= span) out.push(b);
		}
		return out;
	}

	/** Rounds a standing tree has taken (#480). */
	woundsOf(p: Placement): number {
		return this.state.wounds[this.idOf(p)] ?? 0;
	}

	/**
	 * A hit at `at`: breaks the props in reach, nearest first (at most `perHit`),
	 * rippling outward from `now + delayMs`. Returns how many it set going.
	 */
	hit(cause: BreakCause, at: Vec3, now: number, strength = 1, delayMs = 0): number {
		const broke: [Placement, BrokenState][] = [];
		let last = -Infinity;
		const most = cause === 'dumbfire' ? this.blastPerHit : this.perHit;
		const met = new Set<number>();
		for (const { placement, distance } of this.near(cause, at, strength)) {
			if (broke.length >= most) break;
			if (placement.barricade) {
				if (met.has(placement.barricade.id)) continue;
				met.add(placement.barricade.id);
				if (ROUNDS.has(cause) && !this.givesWay(placement, placement.barricade.shots)) continue;
			}
			const jitter = this.random() * BREAKABLES.jitterMs;
			// Never sooner than the one before it: nearest first, always.
			const start = Math.max(
				last,
				now + delayMs + (distance / BREAKABLES.rippleSpeed) * 1000 + jitter
			);
			last = start;
			// A missile's burst, or a dumbfire's blast, sets the trees it fells alight (#480).
			const burning =
				this.treeFire &&
				(cause === 'missile' || cause === 'dumbfire') &&
				breakKindOf(placement.item) === 'tree';
			broke.push([placement, this.stateFor(placement, at, start, burning)]);
		}
		this.set(broke);
		return broke.length;
	}

	/** A round on a barricade (#3270): counted on its first piece, and whether it is the one that brings it down. */
	private givesWay(p: Placement, shots: number): boolean {
		const first = this.stacks.get(p)![0]!;
		const taken = this.woundsOf(first) + 1;
		if (taken >= shots) return true;
		this.state = {
			...this.state,
			wounds: { ...this.state.wounds, [this.idOf(first)]: taken }
		};
		return false;
	}

	private stateFor(p: Placement, at: Vec3, start: number, burning = false): BrokenState {
		const r = this.random;
		const kind = breakKindOf(p.item)!;
		const height = itemSize(p.item)[1] * p.scale;
		// Away from the hit; a hit right on it, any way at all.
		const post = kind === 'pole' && !isPanel(p.item) ? postAt(p) : null;
		let dx = (post ? post.x : p.x) - at.x,
			dz = (post ? post.z : p.z) - at.z;
		const len = Math.hypot(dx, dz);
		if (len < 0.05) {
			const a = r() * Math.PI * 2;
			dx = Math.cos(a);
			dz = Math.sin(a);
		} else {
			dx /= len;
			dz /= len;
		}
		const base = {
			kind,
			at: start,
			durMs: 0,
			dirX: 0,
			dirZ: 0,
			angle: 0,
			sink: 0,
			roll: 0,
			pitch: 0,
			burning
		};
		if (kind === 'car') return { ...base, ...crumple(r) };
		// A heap (#1210) goes at once: no pose, its heap is swapped in where it stood.
		if (kind === 'heap') return { ...base, durMs: 1 };
		const f = BREAKABLES[kind];
		const swerve = (r() * 2 - 1) * f.wander;
		const cos = Math.cos(swerve),
			sin = Math.sin(swerve);
		const [lo, hi] = f.durMs;
		const per = kind === 'tree' ? 110 : 65;
		const dur = kind === 'tree' ? height * per : 520 + height * per;
		if (isPanel(p.item)) {
			// Over onto one face or the other, whichever is away from the hit, and flat.
			const [nx, nz] = [Math.sin(p.yaw), Math.cos(p.yaw)];
			const way = dx * nx + dz * nz < 0 ? -1 : 1;
			const angle = BREAKABLES.pole.panel;
			return { ...base, durMs: lo, dirX: nx * way, dirZ: nz * way, angle };
		}
		return {
			...base,
			durMs: Math.min(Math.max(dur, lo), hi),
			dirX: dx * cos - dz * sin,
			dirZ: dx * sin + dz * cos,
			angle: lerp(f.angle, r())
		};
	}

	/**
	 * The props that have started to break since the last call, once each, in
	 * the order they started: what the step says broke (#225).
	 */
	started(now: number): { placement: Placement; kind: BreakKind }[] {
		const { down, due } = this.state;
		if (!due.length) return [];
		const [went, keep] = split(due, (id) => now >= down[id]!.at);
		if (went.length) this.state = { ...this.state, due: keep };
		return went
			.sort((a, b) => down[a]!.at - down[b]!.at)
			.map((id) => ({ placement: this.placements[id]!, kind: down[id]!.kind }));
	}

	/** Every broken prop and its state. */
	*broken(): IterableIterator<[Placement, BrokenState]> {
		for (const [id, s] of Object.entries(this.state.down)) yield [this.placements[Number(id)]!, s];
	}

	/** Every prop set burning, and its state (#480): the charring is a function of the clock. */
	*burning(): IterableIterator<[Placement, BrokenState]> {
		for (const entry of this.broken()) if (entry[1].burning) yield entry;
	}

	/**
	 * Every fixed step (#1210): the heaps whose break starts by `now` leave
	 * the street for their heaps (`gone`), once each, in the order they were
	 * hit: what the props draw again.
	 */
	stepHeaps(now: number): Placement[] {
		const { down, heaps } = this.state;
		if (!heaps.length) return [];
		const [went, keep] = split(heaps, (id) => now >= down[id]!.at);
		if (!went.length) return [];
		this.state = { ...this.state, heaps: keep, gone: this.withGone(went, 'heap') };
		return went.map((id) => this.placements[id]!);
	}

	private withGone(ids: readonly number[], why: GoneWhy): ByProp<GoneWhy> {
		return { ...this.state.gone, ...Object.fromEntries(ids.map((id) => [id, why])) };
	}

	/** Car `p` blown to rubble (#1044): it leaves the street, box and all. */
	blow(p: Placement): void {
		this.state = { ...this.state, gone: this.withGone([this.idOf(p)], 'blown') };
	}

	/**
	 * Takes props off the street whole (#1129, #3077): nothing hits, runs into or
	 * finishes them off from now on, and whatever each was doing stops where it
	 * is. Not a break: nothing is heard or counted.
	 */
	clear(ps: readonly Placement[]): void {
		const ids = ps.map((p) => this.idOf(p));
		const s = this.state;
		this.state = {
			...s,
			gone: this.withGone(ids, 'cleared'),
			down: without(s.down, ids),
			wounds: without(s.wounds, ids),
			due: s.due.filter((id) => !ids.includes(id)),
			heaps: s.heaps.filter((id) => !ids.includes(id))
		};
	}

	/** Whether `p` was taken off the street (`clear`) this run. */
	isCleared(p: Placement): boolean {
		return this.goneBy(p) === 'cleared';
	}

	/** A new run: every prop standing again. */
	reset(): void {
		this.state = WHOLE_STREET;
	}
}

/** What a barricade (#3270) counts, where a blast brings it down at once. */
const ROUNDS: ReadonlySet<BreakCause> = new Set(['blaster', 'round']);

/** The barricades among `placements` (#3270), each its pieces, by its id. */
function barricadesIn(placements: readonly Placement[]): Map<number, Placement[]> {
	const out = new Map<number, Placement[]>();
	for (const p of placements) {
		if (!p.barricade) continue;
		const pieces = out.get(p.barricade.id);
		if (pieces) pieces.push(p);
		else out.set(p.barricade.id, [p]);
	}
	return out;
}

/** `ids` in two: those that `went`, and the rest, each in order. */
function split(ids: readonly number[], went: (id: number) => boolean): [number[], number[]] {
	const out: [number[], number[]] = [[], []];
	for (const id of ids) out[went(id) ? 0 : 1].push(id);
	return out;
}

/** A broken prop to draw: which, and its state. */
interface Moving {
	readonly id: number;
	readonly placement: Placement;
	readonly state: BrokenState;
}

/**
 * What of the broken street a view must draw again (#224), and the trees that
 * have caught fire since it last looked (#480): read off the run's record,
 * which it is shown (`see`) and never writes.
 */
export class BreakMotion {
	private live: Moving[] = [];
	private unlit: Moving[] = [];
	private seen: ByProp<BrokenState> = WHOLE_STREET.down;

	constructor(private readonly placements: readonly Placement[]) {}

	/** Shown the run's broken props: the ones new since the last look are to move, and burn. */
	see(down: ByProp<BrokenState>): void {
		if (down === this.seen) return;
		for (const [key, state] of Object.entries(down)) {
			const id = Number(key);
			if (this.seen[id]?.at === state.at) continue;
			const moving = { id, placement: this.placements[id]!, state };
			this.live.push(moving);
			if (state.burning) this.unlit.push(moving);
		}
		// A car taken away whole (#1129) stops where it is.
		this.live = this.live.filter((m) => down[m.id]?.at === m.state.at);
		this.seen = down;
	}

	/**
	 * The trees whose fire starts by `now` and the eye has not been told of,
	 * once each, in the order they caught (#480).
	 */
	ignited(now: number): Moving[] {
		if (!this.unlit.length) return [];
		const due = this.unlit.filter((p) => now >= p.state.at);
		if (due.length) this.unlit = this.unlit.filter((p) => now < p.state.at);
		return due.sort((a, b) => a.state.at - b.state.at);
	}

	/**
	 * Which items need their instances written again at `now`: any with a prop
	 * starting or still moving. An item comes up once more the frame its last
	 * prop comes to rest; after that, a broken prop costs nothing per frame.
	 */
	moving(now: number): Set<ItemRef> {
		const items = new Set<ItemRef>();
		if (!this.live.length) return items;
		const keep: Moving[] = [];
		for (const p of this.live) {
			if (now < p.state.at) {
				keep.push(p);
				continue;
			}
			items.add(p.placement.item);
			if (now < p.state.at + p.state.durMs) keep.push(p);
		}
		this.live = keep;
		return items;
	}

	/** A new run: nothing moves, nothing burns. */
	reset(): void {
		this.live = [];
		this.unlit = [];
		this.seen = WHOLE_STREET.down;
	}
}

/** Metres two placements may be apart and still stand on one spot: a stack. */
const STACKED = 0.01;

/**
 * The heaps among `placements` (#1210) by the spot they stand on: a carton on
 * a crate (dressing.ts's heaps) is one stack, lowest first.
 */
export function heapStacks(placements: readonly Placement[]): Map<string, Placement[]> {
	const out = new Map<string, Placement[]>();
	for (const p of placements) {
		if (breakKindOf(p.item) !== 'heap') continue;
		const key = `${Math.round(p.x / STACKED)},${Math.round(p.z / STACKED)}`;
		const stack = out.get(key);
		if (stack) stack.push(p);
		else out.set(key, [p]);
	}
	for (const stack of out.values()) stack.sort((a, b) => a.y - b.y);
	return out;
}

/**
 * Each heap's broken heap (#1210), keyed by the placement it is drawn as, to
 * the prop it stands for: where the stack stands, on its ground, the upper
 * ones turned a quarter, so a fallen stack is one pile. Drawn once the prop
 * is gone (render/city/props), as a blown car's rubble is.
 */
export function brokenHeaps(placements: readonly Placement[]): Map<Placement, Placement> {
	const out = new Map<Placement, Placement>();
	for (const stack of heapStacks(placements).values())
		stack.forEach((p, i) =>
			out.set(
				{ ...p, item: brokenOf(p.item)!, y: stack[0]!.y, yaw: p.yaw + (i * Math.PI) / 2, prop: -1 },
				p
			)
		);
	return out;
}

/** Progress 0..1 of a state at `now`; below 0 it has not started. */
export function progress(s: BrokenState, now: number): number {
	return (now - s.at) / s.durMs;
}

type V3 = [number, number, number];

/** Rodrigues: `v` turned by `a` about the unit axis `k`. */
function turn(v: V3, k: V3, a: number): V3 {
	const c = Math.cos(a),
		s = Math.sin(a);
	const dot = k[0] * v[0] + k[1] * v[1] + k[2] * v[2];
	const cross: V3 = [
		k[1] * v[2] - k[2] * v[1],
		k[2] * v[0] - k[0] * v[2],
		k[0] * v[1] - k[1] * v[0]
	];
	return [
		v[0] * c + cross[0] * s + k[0] * dot * (1 - c),
		v[1] * c + cross[1] * s + k[1] * dot * (1 - c),
		v[2] * c + cross[2] * s + k[2] * dot * (1 - c)
	];
}

/** A fall: from standing to `angle` by the end of FALL, speeding up as it goes, then a small bounce. */
export function fallAngle(angle: number, u: number): number {
	const x = clamp01(u);
	if (x < FALL) return angle * (x / FALL) ** 2;
	const w = (x - FALL) / (1 - FALL);
	return angle * (1 - 0.06 * Math.sin(Math.PI * w));
}

/** A squash: 0 to 1 with a small overshoot, then rest. */
export function squash(u: number): number {
	const x = clamp01(u);
	const c1 = 1.9;
	const c3 = c1 + 1;
	return 1 + c3 * (x - 1) ** 3 + c1 * (x - 1) ** 2;
}

/**
 * How far crushed car `s` has settled at `now` (#1335), at `scale`: a wreck
 * keeps its shape, and its wheels gone it sinks onto its belly, lopsided. The
 * roll and pitch are in the car's own frame, before its yaw.
 */
export function carSettle(
	s: Pick<BrokenState, 'at' | 'durMs' | 'sink' | 'roll' | 'pitch'>,
	now: number,
	scale = 1
): { roll: number; pitch: number; lift: number } {
	const k = clamp01(squash((now - s.at) / s.durMs));
	return { roll: s.roll * k, pitch: s.pitch * k, lift: -s.sink * scale * k };
}

/**
 * Writes the instance matrix of broken prop `p` at `now` into `out` slot `at`
 * (row-major, as kitView.instanceMatrix: a row is where a local axis goes), and
 * returns whether it did: false while the prop still stands.
 */
export function writeBroken(
	out: Float32Array,
	at: number,
	p: Placement,
	s: BrokenState,
	now: number
): boolean {
	const u = progress(s, now);
	// A heap (#1210) is never posed: it is gone, its heap drawn in its place (render/city/props).
	if (u < 0 || s.kind === 'heap') return false;
	const e: V3[] = [
		[p.scale, 0, 0],
		[0, p.scale, 0],
		[0, 0, p.scale]
	];
	let lift: number;
	if (s.kind === 'car') {
		const down = carSettle(s, now, p.scale);
		lift = down.lift;
		for (let i = 0; i < 3; i++) {
			let v = turn(e[i]!, [0, 0, 1], down.roll);
			v = turn(v, [1, 0, 0], down.pitch);
			e[i] = v;
		}
	} else {
		const theta = fallAngle(s.angle, u);
		const [w, , d] = itemSize(p.item);
		// A tree lies flat (#485): coming down, its crown crushes against the
		// street on the side it falls to, and the trunk rides up on the boughs.
		// A pole keeps its lean (#387); its width keeps it off the ground.
		const tree = s.kind === 'tree';
		const down = tree ? clamp01((theta / s.angle - 0.75) / 0.25) : 0;
		const crush = 1 - (1 - BREAKABLES.tree.crush) * down * down;
		// A post's own width, not its arm's or crossarm's (#4000).
		const post = tree ? undefined : ITEM_POSTS[p.item];
		const width = post ? Math.min(post.hx, post.hz) * 2 : Math.min(w, d);
		lift = tree
			? width * 0.5 * BREAKABLES.tree.lift * crush * p.scale * Math.sin(theta)
			: width * 0.3 * p.scale * Math.sin(theta);
		const lean = (p.roll ?? 0) * (1 - clamp01(theta / s.angle));
		// Axis up x direction: leans the top toward the direction.
		const axis: V3 = [s.dirZ, 0, -s.dirX];
		// Yaw first (the item's own facing), then the crush along the fall, then the fall about its foot.
		const c = Math.cos(p.yaw),
			sn = Math.sin(p.yaw);
		for (let i = 0; i < 3; i++) {
			// Leaning already (#2893): it comes off its lean as it falls.
			const v = lean ? turn(e[i]!, [0, 0, 1], lean) : e[i]!;
			// Babylon's yaw, as instanceMatrix: x goes to (cos, 0, -sin), z to (sin, 0, cos).
			const yawed: V3 = [v[0] * c + v[2] * sn, v[1], -v[0] * sn + v[2] * c];
			const along = (yawed[0] * s.dirX + yawed[2] * s.dirZ) * (crush - 1);
			e[i] = turn([yawed[0] + along * s.dirX, yawed[1], yawed[2] + along * s.dirZ], axis, theta);
		}
		let { x, z } = p;
		if (post) {
			// It turns about its shaft's foot, which a baked lamp has off its origin (#4000).
			const foot = postAt(p);
			x = foot.x - post.x * e[0]![0] - post.z * e[2]![0];
			z = foot.z - post.x * e[0]![2] - post.z * e[2]![2];
			lift -= post.x * e[0]![1] + post.z * e[2]![1];
		}
		out.set([...e[0]!, 0, ...e[1]!, 0, ...e[2]!, 0, x, p.y + lift, z, 1], at * 16);
		return true;
	}
	// A car: yaw after the settle.
	const c = Math.cos(p.yaw),
		sn = Math.sin(p.yaw);
	const rows = e.map((v): V3 => [v[0] * c + v[2] * sn, v[1], -v[0] * sn + v[2] * c]);
	out.set([...rows[0]!, 0, ...rows[1]!, 0, ...rows[2]!, 0, p.x, p.y + lift, p.z, 1], at * 16);
	return true;
}

/**
 * A fallen tree's trunk line at `now` (#480): its foot and its top, in the
 * world, as writeBroken poses it. Where its fire burns.
 */
export function trunkLine(p: Placement, s: BrokenState, now: number): { foot: Vec3; top: Vec3 } {
	const m = new Float32Array(16);
	if (!writeBroken(m, 0, p, s, now)) {
		const h = itemSize(p.item)[1] * p.scale;
		return { foot: { x: p.x, y: p.y, z: p.z }, top: { x: p.x, y: p.y + h, z: p.z } };
	}
	const h = itemSize(p.item)[1];
	const foot = { x: m[12]!, y: m[13]!, z: m[14]! };
	return { foot, top: { x: foot.x + m[4]! * h, y: foot.y + m[5]! * h, z: foot.z + m[6]! * h } };
}

/**
 * A fallen tree's box for the pilot on foot (#485): its trunk where it lies at
 * rest, from the street to the top of the trunk, as wide as the trunk and a
 * little more. A person climbs over a log, never through it; the crushed
 * boughs either side are walked through.
 */
export function lyingBox(p: Placement, s: BrokenState): Box {
	const { foot, top } = trunkLine(p, s, s.at + s.durMs * 2);
	const dx = top.x - foot.x,
		dz = top.z - foot.z;
	const len = Math.hypot(dx, dz) * 0.9;
	const r = TRUNK * p.scale;
	const hy = Math.max(foot.y - p.y + r, 0.3) / 2;
	const yaw = Math.atan2(dx, dz);
	const k = len / 2 / Math.max(Math.hypot(dx, dz), 1e-6);
	return {
		center: { x: foot.x + dx * k, y: p.y + hy, z: foot.z + dz * k },
		half: { x: r * 1.2, y: hy, z: len / 2 },
		orientation: { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }
	};
}
