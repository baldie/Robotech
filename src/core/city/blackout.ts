/**
 * Transformer pops (#1055): knock over a utility pole and the transformer at
 * its top bursts in a blue-white flash, then the street lamps along that block
 * flicker and die one by one, outward from the pole. They stay dark for the
 * run, so the player can look back down a street lit at one end and dead at
 * the other.
 *
 * Engine-free and deterministic. Which lamps a pole feeds is fixed by where
 * things stand (`feedsOf`); when the pole broke is the breakables' own clock
 * (core/city/breakables `BrokenState.at`), recorded here once (`trip`). A
 * lamp's light at any moment is then a function of the clock (`lampLight`),
 * as the hazard lights are (core/city/hazards): render/city/breakablesView
 * only reads it. Nothing here changes the game: it only looks.
 *
 * The numbers are colour-lighting and pacing guesses (#256), logged in Taste.md.
 */
import type { Vec3 } from '../math';
import type { Placement } from './dressing';
import { itemSize, type ItemRef } from './kits';
import { LAMP_ITEMS, UTILITY_POLE_ITEM } from './streetProps';

export const BLACKOUT = {
	/** A pole feeds the lamps of its own street within this many metres (the card: 60 m). */
	reach: 60,
	/**
	 * Metres across the street a lamp may stand from the pole's line and still
	 * be its street's: both kerbs of the widest side street, never the next
	 * street over a block away.
	 */
	across: 16,
	/** ...and no more than this far above or below it: a terrace's lamp is not the street's. */
	rise: 1,
	/** Each lamp out dies this long after the one before it (the card: 0.12 s). */
	stepMs: 120,
	/**
	 * A dying lamp's two-blink flicker: from the moment it starts to die, off,
	 * on, off, on, then off for good (ms from its start, each an edge). On low
	 * power it goes straight out.
	 */
	flickerMs: [0, 50, 110, 160, 230],
	/** Where the transformer sits on its pole: this share of the pole's height. */
	transformerAt: 0.82
} as const;

/**
 * The poles that carry a transformer. Today the Japanese Street kit's utility
 * pole (#1045), which every shotengai street has about one lamp in four of;
 * the kit's `utility_pole_transformer` joins it when a local builder bakes it
 * (the pack is David's, private), and this is the one place to name it.
 */
export const TRANSFORMER_POLES: readonly ItemRef[] = [UTILITY_POLE_ITEM];

const POLE_SET: ReadonlySet<string> = new Set(TRANSFORMER_POLES);
const LAMP_SET: ReadonlySet<string> = new Set(LAMP_ITEMS);

/** Whether an item is a pole with a transformer on it. */
export const isTransformerPole = (item: string): boolean => POLE_SET.has(item);

/** Whether an item carries a street lamp: the T-lamp, a pack's lamp, or a utility pole's. */
export const isStreetLamp = (item: string): boolean => LAMP_SET.has(item);

/** Kerb props are laid along their street (core/city/dressing): yaw 0 along x, pi/2 along z. */
const alongX = (yaw: number) => Math.abs(Math.sin(yaw)) < 0.5;

/** A lamp a pole feeds, and how long after the pole breaks it starts to die. */
export interface Feed {
	readonly lamp: Placement;
	readonly delayMs: number;
}

/**
 * The lamps `pole` feeds among `placements`, nearest first: its own lamp at
 * once, then every street lamp on its street (the same kerb line, either
 * side) within reach, one `stepMs` after another outward.
 */
export function feedsOf(pole: Placement, placements: readonly Placement[]): Feed[] {
	const x = alongX(pole.yaw);
	const near: { lamp: Placement; d: number }[] = [];
	for (const p of placements) {
		if (p === pole || !isStreetLamp(p.item)) continue;
		if (alongX(p.yaw) !== x || Math.abs(p.y - pole.y) > BLACKOUT.rise) continue;
		const dx = p.x - pole.x,
			dz = p.z - pole.z;
		const across = Math.abs(x ? dz : dx);
		const d = Math.hypot(dx, dz);
		if (across > BLACKOUT.across || d > BLACKOUT.reach) continue;
		near.push({ lamp: p, d });
	}
	near.sort((a, b) => a.d - b.d || a.lamp.x - b.lamp.x || a.lamp.z - b.lamp.z);
	return [
		{ lamp: pole, delayMs: 0 },
		...near.map(({ lamp }, i) => ({ lamp, delayMs: (i + 1) * BLACKOUT.stepMs }))
	];
}

/**
 * A dying lamp's light, `sinceMs` after it starts to die: 1 lit, 0 out.
 * Before it starts, lit; then the two-blink flicker (none on low power); then
 * out for good.
 */
export function lampLight(sinceMs: number, lowPower = false): 0 | 1 {
	if (sinceMs < 0) return 1;
	if (lowPower) return 0;
	const edges = BLACKOUT.flickerMs;
	let on = true;
	for (const e of edges) {
		if (sinceMs < e) return on ? 1 : 0;
		on = !on;
	}
	return 0;
}

/** Where a pole's transformer pops: high on the pole, as it starts to lean. */
export function transformerAt(pole: Placement): Vec3 {
	const h = itemSize(pole.item)[1] * pole.scale;
	return { x: pole.x, y: pole.y + h * BLACKOUT.transformerAt, z: pole.z };
}

/** The ms after which no lamp a trip set dying changes again. */
const settleMs = (feeds: readonly Feed[]) =>
	(feeds.at(-1)?.delayMs ?? 0) + (BLACKOUT.flickerMs.at(-1) ?? 0);

/**
 * The city's power cuts this run: which transformer poles have popped, when,
 * and so which lamps are dying or dead. Fed the poles as they break (`trip`,
 * on the fixed step); read for each lamp's light at any clock time.
 */
export class Blackout {
	private readonly feeds = new Map<Placement, Feed[]>();
	/** Each lamp's earliest start of dying, ms of the breakables' clock. */
	private readonly dyingAt = new Map<Placement, number>();
	/** Trips whose lamps may still change: the clock time they settle by, and the items they touch. */
	private live: { until: number; items: Set<ItemRef> }[] = [];
	/** The items to write once more, the frame after the last change (render reads from `changed`). */
	private settling = new Set<ItemRef>();
	/** Lamps set dying the ear has not been told of: the pole's own is its pop. */
	private unheard: { lamp: Placement; start: number }[] = [];
	/** The poles popped this run and when, for what else they power (`cutAt`). */
	private trips: { pole: Placement; at: number }[] = [];

	constructor(
		private readonly placements: readonly Placement[],
		private readonly lowPower = false
	) {}

	/** The lamps `pole` feeds, worked out once. */
	feedsOf(pole: Placement): readonly Feed[] {
		let f = this.feeds.get(pole);
		if (!f) this.feeds.set(pole, (f = feedsOf(pole, this.placements)));
		return f;
	}

	/**
	 * A transformer pole that began to break at `at` (ms): its lamps start to
	 * die. Its transformer's pop is the caller's event; a pole pops once a run,
	 * so a second trip of it is false and changes nothing. That its own lamp is
	 * already dying, fed by a pole felled before it, does not stop it (#2543).
	 */
	trip(pole: Placement, at: number): boolean {
		if (!isTransformerPole(pole.item) || this.trips.some((t) => t.pole === pole)) return false;
		const feeds = this.feedsOf(pole);
		const items = new Set<ItemRef>();
		// Its own lamp goes with its pop, so an earlier pole's fizz for it is dropped.
		this.unheard = this.unheard.filter((u) => u.lamp !== pole);
		for (const { lamp, delayMs } of feeds) {
			const start = at + delayMs;
			const was = this.dyingAt.get(lamp);
			if (was === undefined || start < was) {
				this.dyingAt.set(lamp, start);
				if (lamp !== pole) {
					this.unheard = this.unheard.filter((u) => u.lamp !== lamp);
					this.unheard.push({ lamp, start });
				}
			}
			items.add(lamp.item);
		}
		this.live.push({ until: at + settleMs(feeds), items });
		this.trips.push({ pole, at });
		return true;
	}

	/**
	 * When something on the street that is not a lamp, a traffic signal
	 * (#2406), loses its power: the earliest of the popped poles within
	 * `BLACKOUT.reach` of it (and `rise` above or below), one lamp's `stepMs`
	 * later for every `spacingM` metres from the pole, as its lamps die
	 * outward. Undefined while it has power.
	 */
	cutAt(p: Placement, spacingM: number): number | undefined {
		let out: number | undefined;
		for (const { pole, at } of this.trips) {
			if (Math.abs(p.y - pole.y) > BLACKOUT.rise) continue;
			const d = Math.hypot(p.x - pole.x, p.z - pole.z);
			if (d > BLACKOUT.reach) continue;
			const t = at + Math.ceil(d / spacingM) * BLACKOUT.stepMs;
			if (out === undefined || t < out) out = t;
		}
		return out;
	}

	/** A lamp's light at `now` (ms): 1 lit, 0 out. */
	light(lamp: Placement, now: number): 0 | 1 {
		const start = this.dyingAt.get(lamp);
		return start === undefined ? 1 : lampLight(now - start, this.lowPower);
	}

	/**
	 * The lamps that have started to die by `now` and the ear has not been
	 * told of, once each, in the order they started: each one's fizz (#1055).
	 */
	dying(now: number): Placement[] {
		if (!this.unheard.length) return [];
		const due = this.unheard.filter((u) => now >= u.start).sort((a, b) => a.start - b.start);
		if (due.length) this.unheard = this.unheard.filter((u) => now < u.start);
		return due.map((u) => u.lamp);
	}

	/** Whether any lamp has been set dying this run. */
	get any(): boolean {
		return this.dyingAt.size > 0;
	}

	/**
	 * The items whose lamps may have changed at `now`, to write again: every
	 * item a trip still flickering touches, and once more the call after it
	 * settles. Nothing once all are dark: a dead lamp costs nothing a frame.
	 */
	changed(now: number): Set<ItemRef> {
		const out = this.settling;
		this.settling = new Set();
		if (!this.live.length) return out;
		const keep: typeof this.live = [];
		for (const trip of this.live) {
			for (const item of trip.items) out.add(item);
			if (now < trip.until) keep.push(trip);
			else for (const item of trip.items) this.settling.add(item);
		}
		this.live = keep;
		return out;
	}

	/** A new run: every lamp lit again. The items to write again. */
	reset(): Set<ItemRef> {
		const items = new Set<ItemRef>([...this.dyingAt.keys()].map((p) => p.item));
		this.dyingAt.clear();
		this.live = [];
		this.settling = new Set();
		this.unheard = [];
		this.trips = [];
		return items;
	}
}
