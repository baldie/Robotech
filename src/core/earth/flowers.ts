/**
 * The Flowers of Life (#3227; the design is #2746): a few patches of the
 * Invid's own plant grown up in the Earth town, each with a pod of raw
 * Protoculture at its heart, worth nearly a full tank. Pull it off and the
 * plant tears, and every Invid in town feels that, and comes to the plant.
 *
 * David: "patches the Invid tend. Picking one is a big refill, but it brings
 * the hive."
 *
 * The town's canisters (./cells) are quiet and hunted for. These are easy to
 * find and loud to take. They are extra: nothing about a canister changes.
 *
 * Laid after everything else in the town, on a random stream of their own, so
 * nothing else moves. What a run does with them is ./flowerStep's.
 *
 * Engine-free. Every number is Scout's pick or the builder's guess
 * (taste:pacing), to change by playing it.
 */
import { seeded } from '../breach/random';
import type { CityLayout, Rect, Street } from '../city/layout';
import { box, type Box } from '../collision/proxy';
import { atGarage, moundRect, toRect } from './garage';
import { outwards, RINGS } from './land';
import { atMesa } from './mesa';
import { atTruck } from './trucks';

export const FLOWERS = {
	/** What a pod fills, in ticks of the tank's bar: a canister's is 3, and a first tank holds 10. */
	pod: 8,
	/** How far a torn plant is felt (m): from any patch, all of the town and the ruins round it. */
	reach: 640,
	/** ...and for how long (ms), a decoy's time. */
	callMs: 10_000,
	/** A pod thrown calls for this many times as long as a canister. */
	thrown: 2,
	/** From torn to ripe again (ms). */
	growMs: 300_000,
	/** The pilot pulls from this near its middle (m), and no further over or under its foot. */
	near: 2.3,
	level: 1.5
} as const;

export type FlowerTuning = { readonly [K in keyof typeof FLOWERS]: number };

/** Where a patch grew: behind a house, up through the main street, or out among the ruins. */
export type PatchKind = 'street' | 'yard' | 'ruins';

/** One upright stalk of vines: its foot, off the patch's middle (m), and how tall. */
export interface Stalk {
	readonly x: number;
	readonly z: number;
	readonly tall: number;
}

/** One patch: its middle, on flat ground. */
export interface Patch {
	readonly kind: PatchKind;
	readonly x: number;
	readonly z: number;
	/** 0 to 1, its own. */
	readonly seed: number;
	readonly stalks: readonly Stalk[];
}

/** The patches this run: the run's clock (ms) as each was last torn, null for one that is ripe. */
export interface Flowers {
	readonly torn: readonly (number | null)[];
}

export const ripeFlowers = (n: number): Flowers => ({
	torn: Array.from({ length: n }, () => null)
});

/** How far grown back patch `k` is at `clock`: 0 just torn, 1 ripe. */
export function grown(
	f: Flowers | undefined,
	k: number,
	clock: number,
	t: FlowerTuning = FLOWERS
): number {
	const at = f?.torn[k] ?? null;
	return at === null ? 1 : Math.min(1, Math.max(0, (clock - at) / t.growMs));
}

/** How strongly patch `k`, torn, still calls at `clock`: whether the Invid can feel it. */
export function crying(
	f: Flowers | undefined,
	k: number,
	clock: number,
	t: FlowerTuning = FLOWERS
): boolean {
	const at = f?.torn[k] ?? null;
	return at !== null && clock - at < t.callMs;
}

export const PATCH = {
	/** Its vines spread this far over the ground from its middle, and its stalks stand no further than this (m). */
	spread: 1.6,
	stalks: 5,
	ring: [0.62, 0.8],
	/** How tall a stalk is (m): canon's 2 to 3. */
	tall: [2.1, 2.9],
	/** Half a stalk's width, and the pod's own stem and height at the middle (m). */
	half: 0.17,
	heart: 1.15,
	/** Kept from a house's wall (m): clear of its doors, and of where it comes down. */
	houses: 7,
	/** ...from a tree, a street light or a heap, a car, a truck or a garage and what is kept clear before it. */
	things: 3.5,
	cars: 7,
	shops: 14,
	/** ...from where the pilot starts, and from another patch where there is room. */
	start: 60,
	apart: 90,
	/** The one in the street stands this far in from the road's edge (m), so the rest of the road is open. */
	kerb: 1.3,
	/** ...about this far down the main street from the start (m), and this far off any crossing. */
	first: 115,
	crossing: 14,
	/** One in a yard is within this of a house (m), and off the roads and pavements by `off`. */
	yard: 16,
	off: 6,
	/** One in the ruins is this far out (m, land `outwards`), off the open way in. */
	out: [RINGS.green[1] - 15, RINGS.sand[0] - 10],
	way: 22,
	/** Spots tried for each. */
	tries: 900
} as const;

/** The solid stalks of `p`, and the pod's stem: what stands there, for whoever walks, rides, looks or shoots. */
export function patchBoxes(p: Patch): Box[] {
	const post = (x: number, z: number, tall: number) =>
		box({ x: p.x + x, y: tall / 2, z: p.z + z }, { x: PATCH.half, y: tall / 2, z: PATCH.half });
	return [...p.stalks.map((s) => post(s.x, s.z, s.tall)), post(0, 0, PATCH.heart)];
}

/** Whether (x, z) is among a patch's vines, or within `by` m of them. */
export const atFlowers = (
	patches: readonly Patch[] | undefined,
	x: number,
	z: number,
	by = 0
): boolean => !!patches?.some((p) => Math.hypot(p.x - x, p.z - z) < PATCH.spread + by);

/** What the patches are laid clear of: the whole town as it stands. */
export interface FlowerTown extends Pick<
	CityLayout,
	'seed' | 'streets' | 'props' | 'land' | 'garages' | 'trucks'
> {
	/** Each street's road and pavements. */
	readonly roads: readonly Rect[];
	readonly houses: readonly Rect[];
	readonly start: { readonly x: number; readonly z: number };
}

type Spot = { readonly x: number; readonly z: number };
const gap = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
const CARS = new Set(['car', 'sedan', 'van']);

/** The town's patches: one in the main street, met early, then a yard and the ruins, each as far from the rest as it can be. */
export function layFlowers(town: FlowerTown): Patch[] {
	const rnd = seeded((town.seed ^ 0x3227_f1) >>> 0);
	const between = ([a, b]: readonly [number, number]) => a + (b - a) * rnd();
	const [main, ...sides] = town.streets as readonly [Street, ...Street[]];
	// What is flat or low is no trouble but to stand in: the vines keep off all of it.
	const mounds = (town.land ?? []).filter((m) => m.kind !== 'dune').map(moundRect);
	const free = ({ x, z }: Spot) =>
		gap(town.start, { x, z }) >= PATCH.start &&
		town.houses.every((r) => toRect(r, x, z) >= PATCH.houses) &&
		mounds.every((r) => toRect(r, x, z) >= PATCH.spread + 0.4) &&
		!atTruck(town.trucks, x, z, PATCH.shops) &&
		!atGarage(town.garages, x, z, PATCH.shops) &&
		!atMesa(x, z, PATCH.things) &&
		town.props.every(
			(p) => p.y > 0 || gap(p, { x, z }) >= (CARS.has(p.kind) ? PATCH.cars : PATCH.things)
		);
	const tried = (spot: () => Spot, good: (p: Spot) => boolean) =>
		Array.from({ length: PATCH.tries }, spot).filter((p) => good(p) && free(p));
	const offRoads = (p: Spot) => town.roads.every((r) => toRect(r, p.x, p.z) >= PATCH.off);

	const across = main.width / 2 - PATCH.kerb;
	const street = tried(
		() => ({ x: between([main.from, main.to]), z: main.at + (rnd() < 0.5 ? -across : across) }),
		(p) => sides.every((s) => Math.abs(p.x - s.at) >= s.width / 2 + PATCH.crossing)
	);
	const wide = RINGS.spine + RINGS.sand[0];
	const yard = tried(
		() => ({ x: between([-wide, wide]), z: between([-RINGS.green[1], RINGS.green[1]]) }),
		(p) => offRoads(p) && town.houses.some((r) => toRect(r, p.x, p.z) <= PATCH.yard)
	);
	const ruins = tried(
		() => ({ x: between([-wide, wide]), z: between([-RINGS.sand[0], RINGS.sand[0]]) }),
		(p) => {
			const out = outwards(p.x, p.z);
			return (
				out >= PATCH.out[0] && out <= PATCH.out[1] && Math.abs(p.z) >= PATCH.way && offRoads(p)
			);
		}
	);

	const kept: { kind: PatchKind; at: Spot }[] = [];
	const keep = (kind: PatchKind, of: readonly Spot[], score: (p: Spot) => number) => {
		if (of.length) kept.push({ kind, at: of.reduce((a, b) => (score(b) > score(a) ? b : a)) });
	};
	/** Far enough from the rest is enough: past `apart`, none is better than another but the first tried. */
	const clear = (most: number) => (p: Spot) => Math.min(most, ...kept.map((k) => gap(k.at, p)));
	keep('street', street, (p) => -Math.abs(gap(p, town.start) - PATCH.first));
	keep('yard', yard, clear(PATCH.apart));
	keep('ruins', ruins, clear(Infinity));
	return kept.map(({ kind, at }) => {
		const turn = rnd() * 2 * Math.PI;
		const stalks = Array.from({ length: PATCH.stalks }, (_, k): Stalk => {
			const a = turn + ((k + 0.3 * (rnd() - 0.5)) / PATCH.stalks) * 2 * Math.PI;
			const r = between(PATCH.ring);
			return { x: Math.sin(a) * r, z: Math.cos(a) * r, tall: between(PATCH.tall) };
		});
		return { kind, ...at, seed: rnd(), stalks };
	});
}

/** `?flowers=off`: none grow in the town. A `sim` switch: it changes what there is to take. */
export const pickFlowers = (search: string): boolean =>
	new URLSearchParams(search).get('flowers')?.trim().toLowerCase() !== 'off';

/** How long ago (ms) each word of `?shotflower=` has it torn; null: ripe. */
const SHOT = { ripe: null, torn: 0, bare: 20_000, growing: 210_000 } as const;

/** `?shotflower=N:ripe|torn|bare|growing` (capture only; `sim`): a run that starts beside patch N, as it stands then. */
export function pickShotFlower(search: string) {
	const [n, word] = (new URLSearchParams(search).get('shotflower') ?? '').split(':');
	if (!n || !(Number(n) >= 0)) return null;
	const tornMs = SHOT[(word ?? 'ripe') as keyof typeof SHOT] ?? null;
	return { kind: 'flower', patch: Math.floor(Number(n)), tornMs } as const;
}
