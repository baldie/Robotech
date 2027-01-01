/**
 * The pilot's hand (#918, David: "they can only hold 1 item at a time and
 * need to drop to pick up"; "there is no 'stowing'. its in your inventory.
 * and if its in your inventory, its in your hand").
 *
 * - **One hand, one item:** the repair kit (#446) or Minmei's tape (#450),
 *   shown in the pilot's right fist (core/depot/carry). What is held is read
 *   off the run's own records (`heldOf`): the kit's `Repair.toolkit`, the
 *   tape's `'carried'` phase. The hand adds no second copy of either.
 * - **Drop:** the drop control puts it down at the pilot's feet as a pickup
 *   in the world (`Hand.dropped`), settled on the face below (`dropSpot`),
 *   keeping its own state (a kit keeps its repair progress).
 * - **Swap to pick up (#1254):** with a hand full, the context press near
 *   another item drops what is held (where the drop control would put it)
 *   and takes the new one, in one press. No "drop first" prompt.
 * - **On Earth, canisters of Protoculture are the exception** (#3436, David):
 *   they fly to the pilot and clip on their belt (core/earth/pickups).
 * - **The item is the pilot's,** so it survives the Veritech's destruction
 *   (core/run raiseSpare no longer wipes the kit).
 *
 * In the core run state so a second player could pick up what one drops
 * (#813, #835). Standard; `?hand=off` brings back how it was before.
 * Engine-free.
 */
import { floorBelow } from '../collision/floor';
import { raycast, type Box } from '../collision/proxy';
import { reachOf } from '../collision/reach';
import { heightAbove } from '../gear/gear';
import type { Vec3 } from '../math';
import type { FootSurroundings } from '../onfoot/exit';

export const HAND = {
	/** On foot within this on plan (m) of a dropped item, the press picks it up (the tape's reach). */
	reach: 2.2,
	/** ...and this far over or under the pilot's feet (m): not from the floor above. */
	sameFloor: 1.5,
	/** It lands this far ahead of the pilot's soles (m): at their feet, not under them. */
	ahead: 0.45,
	/** Nothing may stand between the pilot and that spot this high over their soles (m): a wall. */
	clear: 0.25,
	/** The face it settles on is found from this far over the soles (m): a kerb's step up. */
	stepUp: 0.45,
	/** ...down as far as this under them (m): dropped from a jump, it falls to the street. */
	fall: 200,
	/**
	 * A solid that comes to stand over a lying item (a car shoved or parked onto
	 * it, #1681 review) lifts it onto its top when that is at most this far up
	 * (m): a car's roof. Anything taller pushes it out past its side (#1700).
	 */
	lift: 3.5,
	/**
	 * An item left lying this long (ms) goes home (#924, #925: 90 s): the kit
	 * to its rack, which offers it again, Minmei's tape to its record-store
	 * shelf. Not while its home is down: then it lies there for good.
	 */
	homeMs: 90_000,
	/** ...and blinks for this long before it goes (ms, #924: "the last 10 seconds"). */
	blinkMs: 10_000,
	/** The blink's rate (per s) as it starts, rising evenly to `blinkLastHz` as it goes (#924's guess). */
	blinkFirstHz: 1,
	blinkLastHz: 5
} as const;

export type HandTuning = { readonly [K in keyof typeof HAND]: number };

/** Something the pilot can hold, with its own state. */
export type Item =
	| {
			readonly kind: 'kit';
			/** Ms of repair held on it so far (core/depot/repair). */ readonly heldMs: number;
			/** The building of the rack it came from (#925): empty while the kit is out. */
			readonly rack?: number | null;
	  }
	| { readonly kind: 'tape' }
	/** The targeting beacon (#927): carried to a rooftop and planted there. */
	| { readonly kind: 'beacon' }
	/**
	 * A cell of Protoculture (#2897, core/earth/cells), on Earth. `spot`: where the
	 * town laid it, by its place in the rules' spots. Lying, it flies to the pilot
	 * (#3436); only a pod is ever in the hand.
	 */
	| {
			readonly kind: 'cell';
			readonly spot?: number;
			/** One of the Invid hive's own (#4366), by its place there (core/earth/hive `cansOf`). */
			readonly hive?: number;
			/** Off a Flower of Life (#3227): a pod, and the ticks left in it. */
			readonly pod?: number;
	  }
	/** A proximity mine (#2901, core/earth/mines), on Earth, not planted. */
	| { readonly kind: 'mine' };

/** Anything a hand may hold. */
export type HeldKind = Item['kind'];
/** ...and what is in the city, which every pilot of a shared world may (#3037): not Earth's cells and mines. */
export type ItemKind = Exclude<HeldKind, 'cell' | 'mine'>;

/** An item lying in the world: where it settled, which way it lies. */
export interface Dropped {
	readonly id: number;
	readonly item: Item;
	readonly at: Vec3;
	readonly yaw: number;
	/** The run's clock (ms) when it was put down: it goes home `homeMs` later (#924, #925). */
	readonly downAt?: number;
}

export interface Hand {
	/** Every item put down this run and not picked up again. */
	readonly dropped: readonly Dropped[];
	/** The next drop's id. */
	readonly next: number;
	/**
	 * Buildings fallen this run that were an item's home (#924): Minmei's
	 * record store. A tape whose shop is down stays where it lies.
	 */
	readonly homesDown?: readonly number[];
}

export function createHand(): Hand {
	return { dropped: [], next: 0 };
}

/** The hand is in the game (#918, standard); false with `?hand=off`, `0` or `false`. */
export function handEnabled(search: string): boolean {
	const word = new URLSearchParams(search).get('hand')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(word === 'off' || word === '0' || word === 'false');
}

/** Something the world has one of (#2427) that this pilot carries: not on its shelf, nor in another's hand. */
export function carriedHere(
	thing: { readonly phase: string; readonly heldBy?: string } | null | undefined
): boolean {
	return thing?.phase === 'carried' && thing.heldBy === undefined;
}

/** What the pilot holds, read off the kit's, the tape's and the beacon's own records; null for an empty hand. */
export function heldOf(
	repair:
		| { readonly toolkit: boolean; readonly heldMs: number; readonly rack?: number | null }
		| null
		| undefined,
	cassette: Parameters<typeof carriedHere>[0],
	beacon?: Parameters<typeof carriedHere>[0]
): Exclude<Item, { kind: 'cell' | 'mine' }> | null {
	if (repair?.toolkit) return { kind: 'kit', heldMs: repair.heldMs, rack: repair.rack ?? null };
	if (carriedHere(cassette)) return { kind: 'tape' };
	if (carriedHere(beacon)) return { kind: 'beacon' };
	return null;
}

/** The pilot as a drop reads them: soles, heading (0 faces +z), on the ground or not. */
export interface Dropper {
	readonly position: Vec3;
	readonly facing: number;
	readonly grounded: boolean;
}

/**
 * Where a dropped item comes to rest: `ahead` in front of the pilot's soles,
 * on the highest face under it within a step up (`heightAbove` over the
 * world's boxes, as the pilot's own feet find the ground). Ahead is a wall,
 * or nothing is under it: at the pilot's own feet instead. In the air, it
 * falls to what is under them. Never over the face (floating) nor in it.
 */
export function dropSpot(p: Dropper, world: FootSurroundings, t: HandTuning = HAND): Vec3 {
	const ground = (x: number, z: number): number | null => {
		const top = p.position.y + t.stepUp;
		const boxes = world.near(x, z, 1, p.position.y - t.fall, top + 1);
		const y = top - heightAbove(boxes, { x, y: top, z });
		return Number.isFinite(y) ? y : null;
	};
	const dir = { x: Math.sin(p.facing), y: 0, z: Math.cos(p.facing) };
	const x = p.position.x + dir.x * t.ahead;
	const z = p.position.z + dir.z * t.ahead;
	const there = ground(x, z);
	// Nothing in the way at the item's height: a wall ahead keeps it at the pilot's feet.
	const from = { x: p.position.x, y: p.position.y + t.clear, z: p.position.z };
	const blocked =
		raycast(world.near(x, z, 1 + t.ahead, from.y - 1, from.y + 1), from, dir, t.ahead + 0.2) !==
		null;
	// Ahead only on the pilot's own level: not up a wall, not over a ledge they stand at.
	if (!blocked && there !== null && Math.abs(there - p.position.y) <= t.stepUp)
		return { x, y: there, z };
	const here = ground(p.position.x, p.position.z);
	if (here !== null && (!p.grounded || Math.abs(here - p.position.y) <= t.stepUp))
		return { x: p.position.x, y: here, z: p.position.z };
	return { ...p.position };
}

/** How far over its face (m) a lying item is left be: no settling by a hair. */
const RESTING = 0.02;

/**
 * Where an item lying at `at` comes to rest once what held it up has gone
 * (#1681: the car it lay on driven off): straight down onto the highest face
 * under it, as far as `fall`. A solid in `still` now standing round it (a
 * car shoved or parked onto it) lifts it onto its top, at most `lift` up; a
 * taller one (a Battloid's leg, #1700) pushes it out past its side
 * (`pushedOut`). One only passing over it (the car being driven, a tram, the machine
 * walking or mid transform)
 * does neither, so it never rides a roof sliding under it. Still held up, or
 * nothing under it at all: `at` itself (the same record).
 */
export function settled(
	at: Vec3,
	world: FootSurroundings,
	t: HandTuning = HAND,
	still: FootSurroundings = world
): Vec3 {
	const top = at.y + RESTING;
	const near = world.near(at.x, at.z, 1, at.y - t.fall, top + 1);
	// Inside a solid that stands still: the boxes spanning it, their highest face over it within `lift`.
	const round = still
		.near(at.x, at.z, 1, at.y - 1, at.y + t.lift + 1)
		.filter((b) => b.center.y - b.half.y < top && b.center.y + b.half.y > top);
	const roof = round.length ? floorBelow(round, at.x, at.y + t.lift, at.z) : -Infinity;
	if (roof > top) return { ...at, y: roof };
	// Taller than that (#1700: a Battloid's leg stood up over it): out past its nearest side.
	const out = round.some((b) => holds(b, at.x, top, at.z)) ? pushedOut(at, still, world, t) : null;
	if (out) return out;
	const y = top - heightAbove(near, { ...at, y: top });
	return Number.isFinite(y) && y < at.y - RESTING ? { ...at, y } : at;
}

/** How far past a solid's side (m) an item it came to stand round is put: clear of it, at its foot. */
const PUSHED_CLEAR = 0.15;

/** A box's own frame on plan (#795, collision/reach): turned about +y, else its world reach, generous. */
function planFrame(b: Box) {
	const r = reachOf(b);
	const { cos, sin } = r.yaw ?? { cos: 1, sin: 0 };
	const hx = r.yaw ? b.half.x : r.x,
		hz = r.yaw ? b.half.z : r.z;
	return {
		hx,
		hz,
		local: (x: number, z: number) => {
			const dx = x - b.center.x,
				dz = z - b.center.z;
			return { lx: dx * cos - dz * sin, lz: dx * sin + dz * cos };
		},
		world: (lx: number, lz: number) => ({
			x: b.center.x + lx * cos + lz * sin,
			z: b.center.z - lx * sin + lz * cos
		})
	};
}

/** How far round an item (m) the solids that might shove it are gathered. */
const PUSH_REACH = 6;

/**
 * An item lying at `at` that a solid too tall to lift it onto (`lift`) has come
 * to stand round, in `still` (#1700: the Veritech's leg landed or stood up on it): pushed
 * out past the nearest side, of it or of the tall solids standing against it,
 * that leaves it in none of them, and dropped onto the face there, a step up
 * at most. Null when nothing too tall holds it, or no free side has a face under it.
 */
function pushedOut(
	at: Vec3,
	still: FootSurroundings,
	world: FootSurroundings,
	t: HandTuning
): Vec3 | null {
	const top = at.y + RESTING;
	const tall = still
		.near(at.x, at.z, PUSH_REACH, top, top)
		.filter((b) => b.center.y + b.half.y > at.y + t.lift && holds(b, b.center.x, top, b.center.z));
	if (!tall.some((b) => holds(b, at.x, top, at.z))) return null;
	// Each tall solid's four sides, just past them, square out from the item.
	const spots = tall.flatMap((b) => {
		const f = planFrame(b);
		const { lx, lz } = f.local(at.x, at.z);
		const ex = f.hx + PUSHED_CLEAR,
			ez = f.hz + PUSHED_CLEAR;
		return [f.world(ex, lz), f.world(-ex, lz), f.world(lx, ez), f.world(lx, -ez)];
	});
	spots.sort((a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z));
	// The nearest free one with a face under it: a side over a drop is passed by.
	const from = at.y + t.stepUp;
	for (const p of spots) {
		if (tall.some((b) => holds(b, p.x, top, p.z))) continue;
		const y =
			from - heightAbove(world.near(p.x, p.z, 1, at.y - t.fall, from + 1), { ...p, y: from });
		if (Number.isFinite(y)) return { x: p.x, y, z: p.z };
	}
	return null;
}

/** Whether box `b` holds the point (x, y, z): over its footprint on plan and between its sole and top. */
function holds(b: Box, x: number, y: number, z: number): boolean {
	if (b.center.y - b.half.y >= y || b.center.y + b.half.y <= y) return false;
	const f = planFrame(b);
	const { lx, lz } = f.local(x, z);
	return Math.abs(lx) < f.hx && Math.abs(lz) < f.hz;
}

/**
 * `item` put down at `at`, lying along `yaw`, at the run's `clock` (ms). The
 * rest of the hand (the fallen homes) is kept: a drop never revives a shop (#1691).
 */
export function drop(hand: Hand, item: Item, at: Vec3, yaw: number, clock = 0): Hand {
	return {
		...hand,
		dropped: [...hand.dropped, { id: hand.next, item, at: { ...at }, yaw, downAt: clock }],
		next: hand.next + 1
	};
}

/** The dropped item nearest the pilot's feet within reach (and `usable`: faced, #1175), or null: never a canister, which flies to them (#3436). */
export function nearestDropped(
	hand: Hand | null | undefined,
	pilot: Vec3 | null,
	t: HandTuning = HAND,
	usable: (at: Vec3) => boolean = () => true
): Dropped | null {
	if (!hand || !pilot) return null;
	let best: Dropped | null = null;
	let bestD = Infinity;
	for (const d of hand.dropped) {
		if (d.item.kind === 'cell' && !d.item.pod) continue;
		const plan = Math.hypot(pilot.x - d.at.x, pilot.z - d.at.z);
		if (plan > t.reach || Math.abs(pilot.y - d.at.y) > t.sameFloor || plan >= bestD) continue;
		if (!usable(d.at)) continue;
		best = d;
		bestD = plan;
	}
	return best;
}

/** The item `id` taken up off the ground. */
export function pickUp(hand: Hand, id: number): Hand {
	return { ...hand, dropped: hand.dropped.filter((d) => d.id !== id) };
}

/** Every dropped item of `kind` gone (the tape, once the song can no longer be played, #531). */
export function forget(hand: Hand, kind: HeldKind): Hand {
	return hand.dropped.some((d) => d.item.kind === kind)
		? { ...hand, dropped: hand.dropped.filter((d) => d.item.kind !== kind) }
		: hand;
}

/** The racks (by building) of the kits lying dropped (#925): each stands empty. */
export function droppedKitRacks(hand: Hand | null | undefined): number[] {
	const out: number[] = [];
	for (const d of hand?.dropped ?? [])
		if (d.item.kind === 'kit' && d.item.rack != null) out.push(d.item.rack);
	return out;
}

/**
 * Whether `d` may go home (#924): its home is still standing. `standing`
 * says so for the item; with it false the item lies there for good.
 */
export type HomeStanding = (item: Item) => boolean;

/**
 * Every item left lying `homeMs` or longer by `clock` whose home stands gone
 * home (#924, #925): `home` lists their kinds, for the run to put each back.
 * The same hand when none has.
 */
export function itemsHome(
	hand: Hand,
	clock: number,
	standing: HomeStanding,
	t: HandTuning = HAND
): { hand: Hand; home: HeldKind[] } {
	const due = (d: Dropped) => clock - (d.downAt ?? 0) >= t.homeMs && standing(d.item);
	if (!hand.dropped.some(due)) return { hand, home: [] };
	return {
		hand: { ...hand, dropped: hand.dropped.filter((d) => !due(d)) },
		home: hand.dropped.filter(due).map((d) => d.item.kind)
	};
}

/**
 * Whether `d` is drawn at `clock` (#924): always, but for its last `blinkMs`
 * before it goes home, when it blinks, slowly at first and faster toward the
 * end (`blinkFirstHz` rising to `blinkLastHz`). `goes` false (its home is
 * down, so it never goes): never blinks.
 */
export function shownAt(
	d: Pick<Dropped, 'downAt'>,
	clock: number,
	goes: boolean,
	t: HandTuning = HAND
): boolean {
	if (!goes) return true;
	const into = (clock - (d.downAt ?? 0) - (t.homeMs - t.blinkMs)) / 1000;
	if (into < 0) return true;
	const span = t.blinkMs / 1000;
	const s = Math.min(into, span);
	// Cycles so far: the rate's integral, rising evenly over the span.
	const cycles = t.blinkFirstHz * s + ((t.blinkLastHz - t.blinkFirstHz) * s * s) / (2 * span);
	return cycles - Math.floor(cycles) < 0.5;
}

/**
 * What the context press does about the hand now: pick up the item at the
 * pilot's feet; with the hand already full, the same press swaps (#1254).
 */
export type HandOffer = 'pick' | null;
