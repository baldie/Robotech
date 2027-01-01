/**
 * The Flowers of Life (#3227; the design is #2746): three patches of the Invid's
 * own plant, grown up in the Earth town. Each holds a pod of raw Protoculture
 * worth nearly a full tank, and every Invid in town feels it when one is pulled
 * off, and comes to the plant.
 *
 * David, on the idea: "patches the Invid tend. Picking one is a big refill, but
 * it brings the hive."
 *
 * A canister (./cells) is quiet and hunted for; these are easy to find and loud
 * to take. They are extra: nothing about a canister changes.
 *
 * Here is where they grow and how one stands now. They are laid last, on a
 * random stream of their own, so nothing else in the town moves. What a run
 * does with them is ./flowerStep's.
 *
 * Engine-free. Every number is Scout's pick or the builder's guess
 * (taste:pacing), to change by playing it.
 */
import { seeded } from '../breach/random';
import type { CityLayout, Rect } from '../city/layout';
import type { Vec3 } from '../math';
import { atGarage, moundRect, toRect } from './garage';
import { outwards, RINGS } from './land';
import { atMesa } from './mesa';
import { atTruck } from './trucks';

export const FLOWERS = {
	/** What a pod fills, in ticks of the tank's bar: a canister fills 3, and a first tank holds 10. */
	pod: 8,
	/** How far off a plant is felt tearing (m): from any patch, the whole expanded town and the ruins round it (#3815). */
	reach: 900,
	/** ...and for how long (ms): a decoy's time. */
	callMs: 10_000,
	/** A pod thrown calls for this many times as long as a canister. */
	thrown: 2,
	/** From torn to ripe again (ms). */
	growMs: 300_000,
	/** The pilot pulls from this near its middle (m), and no further than `level` over or under its foot. */
	near: 2.3,
	level: 1.5,
	/** Torn, it hides nobody from the Invid (#3586, #3733) till it is grown back this far (0 to 1), when its flowers start to open. */
	shelters: 0.15,
	/** How far from a plant's middle it shelters somebody from Invid attacks (#3733): twice `PATCH.spread`, which stays for drawing, wading and placement. */
	shelterRadius: 3.2,
	/** Pushing through one (#3371): this share of their pace on their feet, in the Cyclone's armour too... */
	wade: 0.45,
	/** ...and whatever carries a pilot in faster than this (m/s), on foot or on its wheels, is dragged down toward it... */
	wadeFoot: 3.8,
	wadeWheels: 7,
	/** ...by this much of the difference a second. */
	drag: 8,
	/** Touched once, it rustles no more until they are this far clear of its vines (m). */
	clear: 0.4
} as const;

export type FlowerTuning = { readonly [K in keyof typeof FLOWERS]: number };

export const PATCH = {
	/** Its vines run this far over the ground from its middle (m). */
	spread: 1.6,
	/** Its stalks: how many, how far from the middle, how tall (canon's 2 to 3 m), and half of one's width (m). */
	stalks: 5,
	ring: [0.62, 0.8],
	tall: [2.1, 2.9],
	half: 0.17,
	/** The pod sits this high, on a stem of its own in the middle (m). */
	heart: 1.15,
	/** Clear of a house's wall by this (m), so of its doors and of where it comes down. */
	houses: 7,
	/** ...of a car, of a truck or a garage and what is kept clear before it, and of all else that stands. */
	cars: 7,
	shops: 14,
	things: 3.5,
	/** ...of where the pilot starts, and of another patch where the town has room. */
	start: 60,
	apart: 90
} as const;

/** Where each is looked for (m). */
const SITES = {
	/** Spots tried for each. */
	tries: 900,
	/** The street's: this far in from the main road's edge, about `first` from the start, and off every crossing. */
	kerb: 1.3,
	first: 115,
	crossing: 14,
	/** The yard's: this near a house. It and the ruins' are this far off any road or pavement. */
	yard: 16,
	off: 6,
	/** The ruins': past the green and short of the bare sand (land `outwards`), and off the open way in. */
	out: [RINGS.green[1] - 15, RINGS.sand[0] - 10],
	way: 22
} as const;

/** Where a patch grew: up through the main street, in a yard, out among the ruins, or round the hive (#4365), which has no pod. */
export type PatchKind = 'street' | 'yard' | 'ruins' | 'hive';

type Spot = { readonly x: number; readonly z: number };

/** One upright stalk of vines: its foot, off the patch's middle, and how tall it is (m). */
export interface Stalk extends Spot {
	readonly tall: number;
}

/** One patch: its middle, on flat ground. */
export interface Patch extends Spot {
	readonly kind: PatchKind;
	/** 0 to 1, its own. */
	readonly seed: number;
	readonly stalks: readonly Stalk[];
}

/** The patches this run: the run's clock (ms) as each was last torn, null for one never torn. */
export interface Flowers {
	readonly torn: readonly (number | null)[];
}

/** `n` patches, all ripe. The hive's (#4365) come after the town's and are never torn: a run keeps nothing of them. */
export const ripeFlowers = (n: number): Flowers => ({ torn: Array<null>(n).fill(null) });
/** How many of `patches` can be torn: the hive's cannot. */
export const podsIn = (patches: readonly Patch[]): number =>
	patches.filter((p) => p.kind !== 'hive').length;

/** How long ago patch `k` was torn (ms); null for one that never was. */
export function tornFor(f: Flowers | undefined, k: number, clock: number): number | null {
	const at = f?.torn[k] ?? null;
	return at === null ? null : clock - at;
}

/** How far patch `k` has grown back at `clock`: 0 just torn, 1 ripe. */
export function grown(
	f: Flowers | undefined,
	k: number,
	clock: number,
	t: FlowerTuning = FLOWERS
): number {
	const ms = tornFor(f, k, clock);
	return ms === null ? 1 : Math.min(1, Math.max(0, ms / t.growMs));
}

/** Whether patch `k`, torn, still calls at `clock`. */
export function crying(
	f: Flowers | undefined,
	k: number,
	clock: number,
	t: FlowerTuning = FLOWERS
): boolean {
	const ms = tornFor(f, k, clock);
	return ms !== null && ms < t.callMs;
}

const gap = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);

/** Whether (x, z) is among a patch's vines, or within `by` m of them. */
export const atFlowers = (
	patches: readonly Patch[] | undefined,
	x: number,
	z: number,
	by = 0
): boolean => !!patches?.some((p) => gap(p, { x, z }) < PATCH.spread + by);

/**
 * Whether an Invid at `from` that would attack somebody at `at` has one of its own plants
 * in the way (#3586, #3733), and so does not. Absent: nothing keeps it from attacking.
 */
export type Shelter = (from: Spot, at: Vec3) => boolean;

/**
 * What `patches` hide from the Invid at `clock`: whoever is within `t.shelterRadius` of
 * one that is not bare, or has that circle between them and the Invid. That is by the plan
 * alone, so one that looks down over a plant spares whoever is behind it too; somebody up
 * over the top of it is not hiding. Undefined where every one is bare.
 */
export function shelterOf(
	patches: readonly Patch[],
	f: Flowers | undefined,
	clock: number,
	t: FlowerTuning = FLOWERS,
	/** The hive is calm (#4365): alarmed, its own flowers hide nobody. */
	calm = true
): Shelter | undefined {
	const up = patches.filter(
		(p, k) => (calm || p.kind !== 'hive') && grown(f, k, clock, t) >= t.shelters
	);
	if (!up.length) return undefined;
	return (from, at) => {
		if (at.y >= PATCH.tall[1]) return false;
		const [dx, dz] = [at.x - from.x, at.z - from.z];
		const long = dx * dx + dz * dz;
		return up.some((p) => {
			const along = long && ((p.x - from.x) * dx + (p.z - from.z) * dz) / long;
			const k = Math.min(1, Math.max(0, along));
			return gap(p, { x: from.x + dx * k, z: from.z + dz * k }) < t.shelterRadius;
		});
	};
}

/**
 * Whether `at` is inside the shelter zone of any untorn Flower of Life at `clock`
 * (#3586, #3713, #3733): delegates directly to `shelterOf` so any enlargement of
 * the shelter zone is covered automatically with no ring safe from both.
 */
export function inFlowerShelter(
	patches: readonly Patch[] | undefined,
	f: Flowers | undefined,
	clock: number,
	at: Vec3,
	t: FlowerTuning = FLOWERS
): boolean {
	return !!patches?.length && !!shelterOf(patches, f, clock, t)?.(at, at);
}

/**
 * Metres from `at` to the nearest untorn Flower of Life's shelter boundary
 * (0 when inside `inFlowerShelter`, Infinity when no patch is active).
 */
export function flowerShelterDistance(
	patches: readonly Patch[] | undefined,
	f: Flowers | undefined,
	clock: number,
	at: Vec3,
	t: FlowerTuning = FLOWERS
): number {
	if (!patches?.length) return Infinity;
	if (inFlowerShelter(patches, f, clock, at, t)) return 0;
	let best = Infinity;
	for (let k = 0; k < patches.length; k++) {
		if (grown(f, k, clock, t) < t.shelters) continue;
		const d = Math.max(0, gap(patches[k]!, at) - t.shelterRadius);
		if (d < best) best = d;
	}
	return best;
}

/** The active sheltering patch whose zone covers `at`; null if none (#3733). */
export function shelteredIn(
	patches: readonly Patch[] | undefined,
	shelter: Shelter | undefined,
	at: Vec3 | null,
	radius: number = FLOWERS.shelterRadius
): Patch | null {
	if (!patches?.length || !shelter || !at || !shelter(at, at)) return null;
	return patches.find((p) => gap(p, at) < radius && shelter(p, { x: p.x, y: 0, z: p.z })) ?? null;
}

/** The active sheltering patch whose zone crosses the plan segment `from -> to`; null if none (#3733). */
export function shelterBetween(
	patches: readonly Patch[] | undefined,
	shelter: Shelter | undefined,
	from: Spot,
	to: Vec3 | null,
	radius: number = FLOWERS.shelterRadius
): Patch | null {
	if (!patches?.length || !shelter || !to || !shelter(from, to)) return null;
	const [dx, dz] = [to.x - from.x, to.z - from.z];
	const long = dx * dx + dz * dz;
	return (
		patches.find((p) => {
			if (!shelter(p, { x: p.x, y: 0, z: p.z })) return false;
			const along = long && ((p.x - from.x) * dx + (p.z - from.z) * dz) / long;
			const k = Math.min(1, Math.max(0, along));
			return gap(p, { x: from.x + dx * k, z: from.z + dz * k }) < radius;
		}) ?? null
	);
}

/** Whether `shelter` keeps an Invid at `from` from attacking any of `at`: where it has its quarry, and what it is already on. */
export const holdsFire = (
	shelter: Shelter | undefined,
	from: readonly Spot[],
	at: readonly (Vec3 | null | undefined)[]
): boolean => !!shelter && at.some((p) => !!p && from.some((g) => shelter(g, p)));

/** `?flowershelter=off` (#3733, standard on Earth): the plants do not hide anybody from the Invid. A `sim` switch: it changes who is attacked. */
export const pickFlowerShelter = (search: string): boolean =>
	new URLSearchParams(search).get('flowershelter')?.trim().toLowerCase() !== 'off';

/** What the patches are laid clear of: the town as it stands, all else in it. */
export interface FlowerTown extends Pick<
	CityLayout,
	'seed' | 'streets' | 'props' | 'land' | 'garages' | 'trucks'
> {
	/** Each street's road and pavements. */
	readonly roads: readonly Rect[];
	readonly houses: readonly Rect[];
	readonly start: Spot;
}

const CARS: ReadonlySet<string> = new Set(['car', 'sedan', 'van']);

/** Whether a patch at a spot of `town` is clear of all that stands there, and in nobody's way. */
function clearIn(town: FlowerTown): (at: Spot) => boolean {
	// A dune is only ground. Nothing else that rises is grown on.
	const mounds = (town.land ?? []).filter((m) => m.kind !== 'dune').map(moundRect);
	const props = town.props.filter((p) => p.y <= 0);
	const off = (rects: readonly Rect[], { x, z }: Spot, by: number) =>
		rects.every((r) => toRect(r, x, z) >= by);
	return (at) =>
		gap(town.start, at) >= PATCH.start &&
		off(town.houses, at, PATCH.houses) &&
		off(mounds, at, PATCH.spread + 0.4) &&
		props.every((p) => gap(p, at) >= (CARS.has(p.kind) ? PATCH.cars : PATCH.things)) &&
		!atTruck(town.trucks, at.x, at.z, PATCH.shops) &&
		!atGarage(town.garages, at.x, at.z, PATCH.shops) &&
		!atMesa(at.x, at.z, PATCH.things);
}

/**
 * The town's patches: one down the main street, met early; one in a yard; and
 * one out in the ruins, as far from both as it can be. A town with no room for
 * one goes without it.
 */
export function layFlowers(town: FlowerTown): Patch[] {
	const rnd = seeded((town.seed ^ 0x3227_0f1) >>> 0);
	const range = (from: number, to: number) => from + (to - from) * rnd();
	const clear = clearIn(town);
	const [main, ...rest] = town.streets;
	if (!main) return [];
	const sides = rest.filter((s) => s.axis !== main.axis);
	const nearest = (rects: readonly Rect[], { x, z }: Spot) =>
		Math.min(...rects.map((r) => toRect(r, x, z)));

	const wide = RINGS.spine + RINGS.sand[0];
	const lane = main.width / 2 - SITES.kerb;
	/** Each kind's spots: where one is tried, and whether it is such a place. */
	const sites: Record<
		Exclude<PatchKind, 'hive'>,
		{ try: () => Spot; is: (at: Spot) => boolean }
	> = {
		street: {
			try: () => ({
				x: range(main.from, main.to),
				z: main.at + (rnd() < 0.5 ? -lane : lane)
			}),
			is: (at) => sides.every((s) => Math.abs(at.x - s.at) >= s.width / 2 + SITES.crossing)
		},
		yard: {
			try: () => ({ x: range(-wide, wide), z: range(-RINGS.green[1], RINGS.green[1]) }),
			is: (at) => nearest(town.roads, at) >= SITES.off && nearest(town.houses, at) <= SITES.yard
		},
		ruins: {
			try: () => ({ x: range(-wide, wide), z: range(-RINGS.sand[0], RINGS.sand[0]) }),
			is: (at) => {
				const out = outwards(at.x, at.z);
				const [from, to] = SITES.out;
				return (
					out >= from &&
					out <= to &&
					Math.abs(at.z) >= SITES.way &&
					nearest(town.roads, at) >= SITES.off
				);
			}
		}
	};
	const laid: Patch[] = [];
	/** The spot of `kind` that `score` likes best, the first of those it likes the same. */
	const lay = (kind: Exclude<PatchKind, 'hive'>, score: (at: Spot) => number) => {
		const { try: spot, is } = sites[kind];
		const spots = Array.from({ length: SITES.tries }, spot).filter((at) => is(at) && clear(at));
		if (!spots.length) return;
		const best = spots.reduce((a, b) => (score(b) > score(a) ? b : a));
		laid.push({ kind, ...best, seed: rnd(), stalks: stalksOf(range) });
	};
	const fromRest = (at: Spot) => Math.min(...laid.map((p) => gap(p, at)));
	lay('street', (at) => -Math.abs(gap(at, town.start) - SITES.first));
	// Far enough off is enough: any yard that is will do.
	lay('yard', (at) => Math.min(PATCH.apart, fromRest(at)));
	lay('ruins', fromRest);
	return laid;
}

/** A patch's stalks, in a ring round its pod, none quite where it should be. */
export function stalksOf(range: (from: number, to: number) => number): Stalk[] {
	const turn = range(0, 2 * Math.PI);
	return Array.from({ length: PATCH.stalks }, (_, k) => {
		const a = turn + ((k + range(-0.15, 0.15)) / PATCH.stalks) * 2 * Math.PI;
		const r = range(...PATCH.ring);
		return { x: Math.sin(a) * r, z: Math.cos(a) * r, tall: range(...PATCH.tall) };
	});
}

/** `?flowers=off`: none grow in the town. A `sim` switch: it changes what there is to take. */
export const pickFlowers = (search: string): boolean =>
	new URLSearchParams(search).get('flowers')?.trim().toLowerCase() !== 'off';

/** How long ago (ms) each word of `?shotflower=` has a patch torn; null for a ripe one. */
const SHOWN: Readonly<Record<string, number | null>> = {
	ripe: null,
	torn: 0,
	bare: 20_000,
	growing: 210_000
};

/** `?shotflower=N:ripe|torn|bare|growing` (capture only; `sim`): a run that starts before patch N, as it stands then. */
export function pickShotFlower(
	search: string
): { readonly kind: 'flower'; readonly patch: number; readonly tornMs: number | null } | null {
	const [, n, word] = /^(\d+)(?::(\w+))?$/.exec(
		new URLSearchParams(search).get('shotflower') ?? ''
	) ?? [null, null];
	return n ? { kind: 'flower', patch: Number(n), tornMs: SHOWN[word ?? 'ripe'] ?? null } : null;
}
