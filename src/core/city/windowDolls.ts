/**
 * Window dolls (#1483): one or two protoculture dolls a run stand just behind
 * a third-floor window, close enough to the glass for a Battloid's arm
 * (core/guardian/reach: the street to the third floor's sill), and glint
 * through it to anyone in the Veritech (`windowGlints`). David, 2026-12-14:
 * "it's a cool moment for the Veritech to punch a second floor window and grab
 * a protoculture. But we would have to intentionally put some of them there."
 * Then, after trying it (#2008): "turns out the 3rd floor is where the
 * protoculture dolls should be for the reach-in, not the 2nd."
 *
 * Every other doll stays where city/protoculture puts it, deep inside at
 * random, for the pilot on foot: these are extra, in buildings that hold none
 * of those, so no doll moves.
 *
 * Where they stand follows the city: seeded from the layout's seed, so a new
 * game (a new city) puts them somewhere new and a death (a retry in the same
 * city) keeps them where they were. Each stands on a spot the pilot could walk
 * to (city/protoculture `spotsOn`), about a metre in from one of the
 * building's own panes (city/glass), on a wall that faces open street a
 * Battloid can stand in.
 *
 * On for every player: David's verdict A on card #1778 (2026-12-17), so
 * there is no toggle and no kill switch (#1863). Engine-free.
 */
import { seeded } from '../breach/random';
import { raycast } from '../collision/proxy';
import type { Vec3 } from '../math';
import { furnishInteriorSteps } from './furnish';
import { Panes, type Pane } from './glass';
import { interiorFor, type Interior, type XZ } from './interior';
import { CITY, type CityLayout } from './layout';
import { groundAt } from './levels';
import { furnishOfficeFloor, planOfficeWithin } from './office';
import { protocultureCounts, spotsOn, type Pickup } from './protoculture';
import { deadEndLot, lotOnLegs, onLegs } from './reach';
import { shopFitOf } from './shopFit';
import { hasTallLobby } from './tallLobby';

/*
 * Taste calls (pacing, colour-lighting; #1483): guesses, not yet seen by David.
 */
export const WINDOW_DOLLS = {
	/** Chance a run has one window doll; else two (#1483: "one or two"). */
	one: 0.5,
	/** The doll stands about this far in from the glass (m): "just behind" it. */
	inset: 1.1,
	/** ...give or take this much (m), to land on a clear spot the pilot can walk to. */
	slack: 0.7,
	/** The storey: the third floor (index 2 of the building's floors; David, #2008). */
	floor: 2,
	/** Its floor no higher than this over the street (m): two 4 m storeys up, not a double-height lobby's fourth. */
	floorHigh: 10,
	/** The pane's foot no higher than this over the doll's floor (m): tall glass, the doll seen through it. */
	sill: 0.7,
	/** Open street out from the glass at each of these (m): where a Battloid stands to reach in. */
	street: [3, 6, 8, 10, 12],
	/** And this wide either side of that line (m). */
	streetSide: 2.5,
	/** No building lot nearer than this to those points (m). */
	lotClear: 0.5,
	/** The street there within this of the building's own ground (m): no raised block between. */
	level: 0.5,
	/** And this far inside the city's walls (m). */
	wallClear: 40,
	/** Two window dolls are at least this far apart (m): two streets, not one. */
	apart: 150,
	/** Buildings tried before giving up (each builds its inside, ~30 ms). */
	tries: 40,
	/** The cut's eye stands this far behind the doll (m), unless a wall is nearer... */
	behind: 2.2,
	/** ...and this high over the floor (m): over the doll, looking out and a little down. */
	eyeHeight: 1.7,
	/** It keeps this far off any wall behind it (m). */
	wallGap: 0.35,
	/** The glint sits this far out of the glass (m): clear of a curtain wall's fins, seen at a slant. */
	glintOut: 0.5,
	/** ...this high over the doll's floor (m), kept this far inside the pane's edges. */
	glintHeight: 0.95,
	glintEdge: 0.25
} as const;

/*
 * The glint's look (taste:ui, #1840; Tower's guess at David's "it needs to
 * flash. also glint larger to catch the player's eye", logged in Taste.md).
 * A flash, not a glow: a short burst in held cel steps, as the intruder's
 * star glint is drawn (#268, mission/glint), then dark until the next, about
 * once a second for as long as the doll is there. Round, in the doll's own
 * pale aqua with a warm core, with short rays at the peak step only. Never
 * more than 3 flashes a second (the WCAG three-flashes rule): the test holds
 * it. render/city/windowGlintView draws it; render only reads these.
 */
export const WINDOW_GLINT = {
	shape: 'round',
	/** The doll's facets' paler aqua (render/city/pickupView PICKUP_LOOK), and a warm core. */
	rim: [0.45, 1, 0.85],
	core: [1, 0.98, 0.92],
	/** One flash every this long (ms): about once a second. */
	periodMs: 1000,
	/** The burst at the start of each period, as held steps: [until ms, share of the peak size]. Dark after. */
	steps: [
		[70, 0.5],
		[150, 1],
		[210, 0.65],
		[250, 0.35]
	],
	/** Its peak size in the world (m across), and never less than this on screen at the peak (px). */
	size: 3.6,
	minPx: 60,
	/** At most this many flashes a second (WCAG 2.3.1): the period never goes under 1000 / this. */
	maxPerSecond: 3,
	/** Its size share `at` ms in (0 to 1 of the peak): a held cel step during the burst, else 0, dark. */
	flash(at: number): number {
		const t = ((at % this.periodMs) + this.periodMs) % this.periodMs;
		const step = this.steps.find(([until]) => t < until);
		return step ? step[1] : 0;
	}
} as const;

/**
 * Each frame's work placing the window dolls ahead of need (ms, #1619): the
 * interior stream's own frame budget (render/city/footStage FRAME_MS, #410).
 */
export const WINDOW_WARM_MS = { desktop: 3, lowPower: 2 } as const;

/** The pane a window doll stands behind: the glass the Battloid's fist goes through. */
export interface WindowSpot {
	/** The pane's id (city/glass `Pane.id`): what breaks. */
	readonly pane: string;
	/** Its centre, world metres. */
	readonly x: number;
	readonly y: number;
	readonly z: number;
	/** Out of the wall, on the ground plane. */
	readonly out: readonly [number, number];
	readonly width: number;
	readonly height: number;
}

/** A doll behind a window: a protoculture pickup (on foot, as any other) with its window and its cut's eye. */
export interface WindowDoll extends Pickup {
	readonly window: WindowSpot;
	/** Where the punch-in cut's eye stands: inside the room, behind the doll (core/guardian/windowCut). */
	readonly eye: Vec3;
}

/** Options as the protoculture's own (city/protoculture `PickupOptions`). */
export interface WindowDollOptions {
	/** Office interiors: avoid the office pack's furniture and the shop fit too. */
	readonly offices?: boolean;
}

/** A city's window dolls by options: placed, or part way (`steps`), worked out a slice at a time. */
type Placing =
	| { readonly done: readonly WindowDoll[] }
	| { readonly steps: Generator<void, WindowDoll[], void> };

const made = new WeakMap<CityLayout, Map<string, Placing>>();

function placing(layout: CityLayout): Map<string, Placing> {
	let byOptions = made.get(layout);
	if (!byOptions) made.set(layout, (byOptions = new Map()));
	return byOptions;
}

const keyOf = (options: WindowDollOptions) => (options.offices ? 'offices' : 'plain');

/**
 * The city's window dolls: one or two, the same for the same city (its seed)
 * and options, worked out once a layout. None in a city with nowhere fit.
 * Placed there and then if `warmWindowDolls` has not finished them (#1619):
 * the same dolls either way.
 */
export function windowDolls(
	layout: CityLayout,
	options: WindowDollOptions = {}
): readonly WindowDoll[] {
	const byOptions = placing(layout);
	const key = keyOf(options);
	const was = byOptions.get(key);
	if (was && 'done' in was) return was.done;
	const steps = was?.steps ?? placeSteps(layout, options);
	for (let r = steps.next(); ; r = steps.next())
		if (r.done) {
			byOptions.set(key, { done: r.value });
			return r.value;
		}
}

/** The city's window dolls if placed already, else null: never places them (#1619). */
export function windowDollsKnown(
	layout: CityLayout,
	options: WindowDollOptions = {}
): readonly WindowDoll[] | null {
	const was = made.get(layout)?.get(keyOf(options));
	return was && 'done' in was ? was.done : null;
}

/**
 * Places the city's window dolls ahead of need (#1619), a slice at a time
 * (a building's inside, its glass, a floor's furniture, an office wall), until `budgetMs` is spent
 * by `now`: at least one slice. True once they are placed. Placing them all
 * at once was one frame of 50 to 700 ms in Node; this spreads it over frames
 * in the interior stream's budget (#410). The same dolls as `windowDolls`.
 */
export function warmWindowDolls(
	layout: CityLayout,
	options: WindowDollOptions,
	budgetMs: number,
	// eslint-disable-next-line robotech/no-wall-clock -- a wall-clock work budget spread over frames, by design; the sim clock would change how much is placed per frame
	now: () => number = () => performance.now()
): boolean {
	const byOptions = placing(layout);
	const key = keyOf(options);
	const was = byOptions.get(key);
	if (was && 'done' in was) return true;
	const steps = was?.steps ?? placeSteps(layout, options);
	if (!was) byOptions.set(key, { steps });
	const t0 = now();
	do {
		const r = steps.next();
		if (r.done) {
			byOptions.set(key, { done: r.value });
			return true;
		}
	} while (now() - t0 < budgetMs);
	return false;
}

/** The point of a pane's face `by` metres in (negative: out) at height `y`. */
const into = (w: WindowSpot | Pane, by: number): XZ => [w.x - w.out[0] * by, w.z - w.out[1] * by];

/** Where they stand, a slice a step: the same as all at once, whenever it is stepped. */
function* placeSteps(
	layout: CityLayout,
	options: WindowDollOptions
): Generator<void, WindowDoll[], void> {
	const c = WINDOW_DOLLS;
	const rnd = seeded(((layout.seed * 31 + 1483) ^ 0x2c1b3c6d) >>> 0);
	const want = rnd() < c.one ? 1 : 2;
	const holders = protocultureCounts(layout);
	yield;
	const ids = layout.buildings.map((_, i) => i).filter((i) => fit(layout, i) && !holders.has(i));
	// A seeded shuffle: which buildings are tried, in what order.
	for (let i = ids.length - 1; i > 0; i--) {
		const j = Math.floor(rnd() * (i + 1));
		[ids[i], ids[j]] = [ids[j]!, ids[i]!];
	}
	yield;
	const panes = new Panes(layout);
	const out: WindowDoll[] = [];
	let tried = 0;
	for (const id of ids) {
		if (out.length >= want || tried >= c.tries) break;
		const b = layout.buildings[id]!;
		const cx = (b.lot.x0 + b.lot.x1) / 2,
			cz = (b.lot.z0 + b.lot.z1) / 2;
		if (out.some((d) => Math.hypot(d.x - cx, d.z - cz) < c.apart)) continue;
		tried++;
		yield;
		const doll = yield* dollIn(layout, id, panes, rnd, options);
		if (doll) out.push(doll);
	}
	return out;
}

/** A building that could hold one: generated (not a prefab, depot or bunker), reached on legs, not up a dead end. */
function fit(layout: CityLayout, id: number): boolean {
	const b = layout.buildings[id]!;
	if (b.prefab || b.depot || b.bunker || hasTallLobby(b)) return false;
	return lotOnLegs(layout, b.lot) && !deadEndLot(layout, b.lot);
}

/** Open street out from a pane, wide enough and level enough for a Battloid to stand in to reach. */
function streetOutside(layout: CityLayout, pane: Pane, ground: number): boolean {
	const c = WINDOW_DOLLS;
	const along: XZ = [-pane.out[1], pane.out[0]];
	for (const d of c.street)
		for (const s of [-c.streetSide, 0, c.streetSide]) {
			const x = pane.x + pane.out[0] * d + along[0] * s;
			const z = pane.z + pane.out[1] * d + along[1] * s;
			if (
				x < CITY.x0 + c.wallClear ||
				x > CITY.x1 - c.wallClear ||
				z < CITY.z0 + c.wallClear ||
				z > CITY.z1 - c.wallClear
			)
				return false;
			for (const o of layout.buildings) {
				const l = o.lot;
				if (
					x > l.x0 - c.lotClear &&
					x < l.x1 + c.lotClear &&
					z > l.z0 - c.lotClear &&
					z < l.z1 + c.lotClear
				)
					return false;
			}
			if (!onLegs(layout, x, z)) return false;
			if (Math.abs(groundAt(layout, x, z) - ground) > c.level) return false;
		}
	return true;
}

/** One building's window doll, or null where none fits: a slice a step (its inside, glass, a floor's furniture, an office wall). */
function* dollIn(
	layout: CityLayout,
	id: number,
	panes: Panes,
	rnd: () => number,
	options: WindowDollOptions
): Generator<void, WindowDoll | null, void> {
	const c = WINDOW_DOLLS;
	const b = layout.buildings[id]!;
	const ground = b.parts[0]?.y0 ?? 0;
	const inside = interiorFor(layout, id);
	const floor = inside.floors[c.floor];
	if (!floor || floor.y - ground > c.floorHigh) return null;
	yield;
	const glass = panes
		.ofBuilding(id)
		.filter(
			(p) =>
				!p.shop &&
				p.y > floor.y &&
				p.y < floor.ceiling &&
				p.y - p.height / 2 - floor.y < c.sill &&
				p.width >= 1
		)
		.filter((p) => streetOutside(layout, p, ground));
	if (!glass.length) return null;
	yield;
	// A floor's furniture a slice (#675), and the office floor a wall or cell a slice (#795): the same lists.
	const plain = yield* furnishInteriorSteps(inside);
	if (options.offices) while (!planOfficeWithin(inside, c.floor, -Infinity)) yield;
	const furniture = options.offices
		? [...plain, ...furnishOfficeFloor(inside, c.floor), ...shopFitOf(inside, c.floor)]
		: plain;
	yield;
	const spots = spotsOn(inside, c.floor, furniture);
	if (!spots.length) return null;
	// Panes in a seeded order: the first with a clear spot about `inset` behind it.
	const order = glass.map((p) => ({ p, k: rnd() })).sort((a, b) => a.k - b.k);
	for (const { p } of order) {
		const ideal = into(p, c.inset);
		let best: XZ | null = null;
		let bestD: number = c.slack;
		for (const s of spots) {
			const d = Math.hypot(s[0] - ideal[0], s[1] - ideal[1]);
			// In from the glass, not off to the side of it.
			const depth = (p.x - s[0]) * p.out[0] + (p.z - s[1]) * p.out[1];
			if (d < bestD && depth > 0.6) {
				best = s;
				bestD = d;
			}
		}
		if (!best) continue;
		const window: WindowSpot = {
			pane: p.id,
			x: p.x,
			y: p.y,
			z: p.z,
			out: p.out,
			width: p.width,
			height: p.height
		};
		return {
			id: `${id}.w`,
			kind: 'crystal',
			building: id,
			floor: c.floor,
			x: best[0],
			y: floor.y,
			z: best[1],
			window,
			eye: cutEye(inside, window, best, floor.y)
		};
	}
	return null;
}

/**
 * The punch-in cut's eye: behind the doll, away from the window, as far as
 * `behind` or a wall's `wallGap` short of it, `eyeHeight` over the floor.
 */
function cutEye(inside: Interior, w: WindowSpot, doll: XZ, floorY: number): Vec3 {
	const c = WINDOW_DOLLS;
	const y = floorY + c.eyeHeight;
	const from = { x: doll[0], y, z: doll[1] };
	const dir = { x: -w.out[0], y: 0, z: -w.out[1] };
	const boxes = inside.floors[c.floor]?.boxes ?? [];
	const hit = raycast(boxes, from, dir, c.behind + c.wallGap);
	const back = Math.max(0.4, Math.min(c.behind, (hit ?? Infinity) - c.wallGap));
	return { x: from.x + dir.x * back, y, z: from.z + dir.z * back };
}

/** Where a window doll's glint shows: on the glass's face, about the doll's height, inside the pane. */
export function glintAt(doll: WindowDoll): Vec3 {
	const c = WINDOW_DOLLS;
	const w = doll.window;
	const lo = w.y - w.height / 2 + c.glintEdge;
	const hi = w.y + w.height / 2 - c.glintEdge;
	const y = Math.min(Math.max(doll.y + c.glintHeight, lo), Math.max(lo, hi));
	// Along the pane, in front of the doll, kept off its ends.
	const along: XZ = [-w.out[1], w.out[0]];
	const half = Math.max(0, w.width / 2 - c.glintEdge);
	const u = Math.max(-half, Math.min(half, (doll.x - w.x) * along[0] + (doll.z - w.z) * along[1]));
	return {
		x: w.x + along[0] * u + w.out[0] * c.glintOut,
		y,
		z: w.z + along[1] * u + w.out[1] * c.glintOut
	};
}

/**
 * The window dolls that glint now (#1483), for the view to draw: those not
 * yet collected, to anyone in the Veritech, whatever its form (fighter,
 * Guardian, Battloid). Nothing on foot (`afoot`), where the dolls are walked to.
 */
export function windowGlints(
	dolls: readonly WindowDoll[],
	collected: ReadonlySet<string>,
	afoot: boolean
): Vec3[] {
	if (afoot) return [];
	return dolls.filter((d) => !collected.has(d.id)).map(glintAt);
}
