import { bunkersOf } from '../city/bunker';
import { box, type Box } from '../collision/proxy';
import { decksOf, FOOTBRIDGE_DECK, highwaySlab, type Decks } from '../city/decks';
import { GANTRY_POST, type CityLayout, type Part } from '../city/layout';
import {
	levelsOf,
	OVERPASS,
	PLATFORM_EDGE,
	PYLON_HEAD,
	stairOf,
	TRACKS,
	trackZ,
	TRAM,
	TRAM_STAIR,
	tramPylons,
	type Ramp,
	type StairSlab
} from '../city/levels';
import { rampSteps } from '../city/tunnel';
import { flightIn, type Flight } from './flight';
import { LAYER } from './layers';
import type { WorldBox } from './world';

/**
 * The city's built boxes (#971 S1), moved here from core/city/biome: the
 * buildings' parts and everything built over the street, each tagged by
 * layer. core/world/city puts them in the city's one box set; the decks are
 * read from here alone, so the roam brain and the minds need none of the
 * rest (and none of its imports: the hold's dressing reaches back to them).
 */

export const span = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Box =>
	box(
		{ x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2 },
		{ x: (x1 - x0) / 2, y: (y1 - y0) / 2, z: (z1 - z0) / 2 }
	);

/**
 * A building part's collision box: its rect from y0 to y1, a cylinder or a
 * chamfer by its bounding box. A wedge's box keeps its slant (#793), so the
 * air over a slanted roof is air to rounds, marks, landings and the sweep,
 * not the top storey of a flat-roofed box.
 */
export function partBox(p: Part): Box {
	const b = span(p.x0, p.x1, p.y0, p.y1, p.z0, p.z1);
	if (p.shape === 'wedge' && p.slope && p.slope.drop > 0)
		b.slope = {
			axis: p.slope.side[0] === 'x' ? 'x' : 'z',
			sign: p.slope.side[1] === '0' ? -1 : 1,
			drop: Math.min(p.slope.drop, p.y1 - p.y0)
		};
	if (p.shape === 'chamfer') b.chamfer = p.chamfer ?? 4;
	return b;
}

/** A footbridge's rails (render/city/build bridge()): along each edge of the deck. */
export const FOOTBRIDGE_RAIL = {
	height: 1.2,
	thickness: 0.3,
	/** How far the pilot's deck runs on into each wall (#996): the walls' skin, under the floor's slab. */
	into: 0.35
} as const;

/**
 * Each footbridge: the craft's box from its deck's underside as drawn
 * (render/city/build bridge(), #721) up over its rails, and its deck alone,
 * which fire and sight stop on (#934), then what the pilot walks (#996): the
 * deck run on into the walls at its ends and the rails along its edges. Every
 * craft box first, then every deck, then the pilot's. Each says which bridge it
 * is of, so it goes when a building at either end does (#4221, core/city/ruinSim).
 */
export function bridgeBoxes(layout: CityLayout): WorldBox[] {
	const out: WorldBox[] = [];
	layout.bridges.forEach((b, bridge) =>
		out.push({
			box: span(b.x0, b.x1, b.y - FOOTBRIDGE_DECK, b.y + 1.5, b.z0, b.z1),
			layers: LAYER.STRUCTURE | LAYER.RAILS,
			bridge
		})
	);
	layout.bridges.forEach((b, bridge) =>
		out.push({
			box: span(b.x0, b.x1, b.y - FOOTBRIDGE_DECK, b.y, b.z0, b.z1),
			layers: LAYER.DECK,
			bridge
		})
	);
	// The pilot walks the deck between its rails (#996): each rail as render/city/build draws it,
	// and the deck run on into each wall under the floor it meets (no seam at the doorway's sill).
	layout.bridges.forEach((b, bridge) => {
		const into = FOOTBRIDGE_RAIL.into;
		out.push({
			box:
				b.axis === 'x'
					? span(b.x0 - into, b.x1 + into, b.y - FOOTBRIDGE_DECK, b.y, b.z0, b.z1)
					: span(b.x0, b.x1, b.y - FOOTBRIDGE_DECK, b.y, b.z0 - into, b.z1 + into),
			layers: LAYER.FOOTWAY,
			bridge
		});
		const rail = (x0: number, x1: number, z0: number, z1: number) =>
			out.push({
				box: span(x0, x1, b.y, b.y + FOOTBRIDGE_RAIL.height, z0, z1),
				layers: LAYER.FOOTWAY,
				bridge
			});
		const t = FOOTBRIDGE_RAIL.thickness;
		if (b.axis === 'x') {
			rail(b.x0, b.x1, b.z0, b.z0 + t);
			rail(b.x0, b.x1, b.z1 - t, b.z1);
		} else {
			rail(b.x0, b.x0 + t, b.z0, b.z1);
			rail(b.x1 - t, b.x1, b.z0, b.z1);
		}
	});
	return out;
}

/** How high the highway's barriers stand over its deck (render/city/build draws them). */
export const BARRIER = 1.2;
/** A highway pylon's half-width. */
export const PYLON = 1.5;

/** A highway barrier's width (render/city/build draws them 0.5 m at each edge of the deck). */
const BARRIER_WIDTH = 0.5;

/**
 * The highway (#243): each deck span a road slab (deck underside to road
 * surface) turned to its heading, with a barrier box along each edge standing
 * BARRIER above it, and each pylon a column from the street to the deck. The
 * Guardian stands on the road, not the barrier tops, and walks into the
 * barriers and the columns like any wall.
 */
export function highwayBoxes(layout: CityLayout): WorldBox[] {
	const hw = layout.highway;
	if (!hw) return [];
	const y0 = hw.y - hw.depth;
	const out: WorldBox[] = [];
	for (const s of hw.spans) {
		const yaw = { x: 0, y: Math.sin(s.yaw / 2), z: 0, w: Math.cos(s.yaw / 2) };
		const at = (across: number) => ({
			x: s.x + across * Math.cos(s.yaw),
			z: s.z - across * Math.sin(s.yaw)
		});
		out.push({ box: highwaySlab(hw, s), layers: LAYER.STRUCTURE | LAYER.DECK });
		for (const side of [-1, 1]) {
			const c = at(side * (hw.width / 2 - BARRIER_WIDTH / 2));
			out.push({
				box: box(
					{ x: c.x, y: hw.y + BARRIER / 2, z: c.z },
					{ x: BARRIER_WIDTH / 2, y: BARRIER / 2, z: s.length / 2 },
					yaw
				),
				layers: LAYER.STRUCTURE
			});
		}
	}
	for (const p of hw.pylons)
		out.push({
			box: span(p.x - PYLON, p.x + PYLON, 0, y0, p.z - PYLON, p.z + PYLON),
			layers: LAYER.STRUCTURE
		});
	return out;
}

/** Each signal gantry's beam, and its posts from the street up to it. */
export function gantryBoxes(layout: CityLayout): WorldBox[] {
	const out: WorldBox[] = [];
	const put = (b: Box) => out.push({ box: b, layers: LAYER.STRUCTURE });
	for (const g of layout.gantries) {
		put(span(g.x0, g.x1, g.y0, g.y1, g.z0, g.z1));
		const x = (g.x0 + g.x1) / 2;
		for (const z of g.posts)
			put(span(x - GANTRY_POST, x + GANTRY_POST, 0, g.y0, z - GANTRY_POST, z + GANTRY_POST));
	}
	return out;
}

/**
 * The levels (#297): each terrace and deck solid from the street up, each road
 * bridge's slab, each ramp and flight of stairs as a staircase of boxes one
 * riser apart (a Guardian climbs a riser, and a whole flight's rise within its
 * legs' reach stays under its step), and the tram's two beams, pylons and island
 * stations (#1016), each station with its stair (#932). The trains are no static
 * boxes: they are moving solids (core/city/trams tramSolids, core/world/movers). A road bridge's slab,
 * the tram's beam and its stations' platforms and canopies are decks too.
 */
export function levelBoxes(
	layout: CityLayout,
	{ tramStairs = true, twinTracks = true } = {}
): WorldBox[] {
	const lv = levelsOf(layout);
	const out: WorldBox[] = [];
	const solid = (b: Box) => out.push({ box: b, layers: LAYER.STRUCTURE });
	const deck = (b: Box) => out.push({ box: b, layers: LAYER.STRUCTURE | LAYER.DECK });
	for (const t of lv.terraces) solid(span(t.x0, t.x1, 0, t.y, t.z0, t.z1));
	for (const o of lv.overpasses) deck(span(o.x0, o.x1, o.y - OVERPASS.depth, o.y, o.z0, o.z1));
	for (const r of lv.ramps) for (const b of steps(r)) solid(b);
	const tram = lv.tram;
	if (tram) {
		const { y, z } = tram;
		const half = TRAM.beam / 2;
		const under = y - TRAM.depth;
		if (!twinTracks) {
			// The line before #1016, only to compare with the world as it was: one beam, side platforms.
			deck(span(tram.x0, tram.x1, under, y, z - half, z + half));
			for (const x of tram.pylons) {
				solid(span(x - TRAM.pylon, x + TRAM.pylon, 0, under, z - TRAM.pylon, z + TRAM.pylon));
				solid(span(x - 1, x + 1, under - 1.4, under, z - 3, z + 3));
			}
			const edge = half + 0.3;
			for (const s of tram.stations) {
				deck(span(s.x0, s.x1, y - 1, y + TRAM.floor, z + edge, z + edge + TRAM.platform));
				deck(span(s.x0, s.x1, y - 1, y + TRAM.floor, z - edge - TRAM.platform, z - edge));
				const roof = y + TRAM.canopy;
				const across = edge + TRAM.platform;
				deck(span(s.x0 + 2, s.x1 - 2, roof, roof + 0.6, z - across, z + across));
			}
			return out;
		}
		// Two beams (#1016), one under each track, each on its own pylons.
		for (const k of TRACKS) {
			const c = trackZ(tram, k);
			deck(span(tram.x0, tram.x1, under, y, c - half, c + half));
		}
		for (const p of tramPylons(tram)) {
			solid(span(p.x - TRAM.pylon, p.x + TRAM.pylon, 0, under, p.z - TRAM.pylon, p.z + TRAM.pylon));
			solid(span(p.x - 1, p.x + 1, under - 1.4, under, p.z - PYLON_HEAD, p.z + PYLON_HEAD));
		}
		const across = TRAM.track + TRAM.car.width / 2 + 0.6;
		for (const s of tram.stations) {
			// The island platform between the tracks (#1016).
			deck(span(s.x0, s.x1, y - 1, y + TRAM.floor, z - PLATFORM_EDGE, z + PLATFORM_EDGE));
			const roof = y + TRAM.canopy;
			deck(span(s.x0 + 2, s.x1 - 2, roof, roof + 0.6, z - across, z + across));
			// Its stair from the street (#932): each step and landing a slab, the posts under them.
			if (!tramStairs) continue;
			const stair = stairOf(tram, s);
			for (const p of [...stair.steps, ...stair.landings]) solid(slabBox(p));
			for (const p of stair.posts) solid(span(p.x0, p.x1, 0, p.y, p.z0, p.z1));
		}
	}
	return out;
}

/** A tram stair's step or landing (#932): its slab, TRAM_STAIR.slab under its top, never under the street. */
const slabBox = (p: StairSlab): Box =>
	span(p.x0, p.x1, Math.max(0, p.y - TRAM_STAIR.slab), p.y, p.z0, p.z1);

/**
 * A ramp's or a flight's staircase: one box per riser, from the street up to
 * that step's top, each covering its own run along the climb. Stairs are drawn
 * as exactly these steps; a road ramp is drawn smooth over them.
 */
export function steps(r: Ramp): Box[] {
	const n = Math.max(1, Math.ceil((r.y1 - r.y0) / r.riser - 1e-9));
	const alongX = r.high[0] === 'x';
	const up = r.high[1] === '1';
	const a = alongX ? r.x0 : r.z0;
	const b = alongX ? r.x1 : r.z1;
	const run = (b - a) / n;
	const out: Box[] = [];
	for (let k = 0; k < n; k++) {
		const top = r.y0 + ((k + 1) * (r.y1 - r.y0)) / n;
		const s0 = up ? a + k * run : b - (k + 1) * run;
		const s1 = s0 + run;
		out.push(alongX ? span(s0, s1, 0, top, r.z0, r.z1) : span(r.x0, r.x1, 0, top, s0, s1));
	}
	return out;
}

/**
 * A flight out in the city (#992): its steps, the boxes every body but the
 * pilot collides with, and the one walk surface every flight shares
 * (core/world/flight), which the pilot on foot stands on in their place.
 */
export interface CityFlight {
	readonly flight: Flight;
	/** The boxes `steps` (or the tunnel's `rampSteps`) gives it, in the city's box set. */
	readonly steps: readonly Box[];
}

/**
 * Every flight out of doors in `layout`: the levels' stairs and road ramps
 * (#297), the tunnel's mouths (#671), both flights of every tram
 * station's stair (#932) and each depot bunker's stair down (#1074, its steps
 * drawn with its inside and boxed by nothing else: none to leave out). A
 * placer that adds a staircase adds it here, so the pilot climbs it smoothly (#992).
 */
export function cityFlights(layout: CityLayout): CityFlight[] {
	const out: CityFlight[] = [];
	for (const r of levelsOf(layout).ramps) {
		const s = steps(r);
		out.push({ flight: flightIn(r, r.high, r.y0, r.y1, s.length, r.kind === 'road'), steps: s });
	}
	const tram = levelsOf(layout).tram;
	for (const s of tram?.stations ?? []) {
		const st = stairOf(tram!, s);
		const n = st.steps.length / 2;
		// The first flight, by the beam, rises away from the station; the second back toward it.
		const lanes = [st.steps.slice(0, n), st.steps.slice(n)];
		for (const lane of lanes) {
			const lo = lane[0]!,
				hi = lane.at(-1)!;
			const rect = {
				x0: Math.min(...lane.map((p) => p.x0)),
				x1: Math.max(...lane.map((p) => p.x1)),
				z0: lo.z0,
				z1: lo.z1
			};
			const high = hi.x0 > lo.x0 ? 'x1' : 'x0';
			const y0 = lo.y - (lane[1]!.y - lo.y);
			const flight = flightIn(rect, high, y0, hi.y, n);
			out.push({ flight: { ...flight, slab: TRAM_STAIR.slab }, steps: lane.map(slabBox) });
		}
	}
	const t = layout.tunnel;
	if (t)
		for (const m of t.mouths) {
			const s = rampSteps(t, m);
			const plan = { x0: m.x0, x1: m.x1, z0: t.z0, z1: t.z1 };
			out.push({ flight: flightIn(plan, m.high, t.road, 0, s.length, true), steps: s });
		}
	for (const { bunker } of bunkersOf(layout)) out.push({ flight: bunker.flight, steps: [] });
	// Each passage's well down to its hangar (#1773): drawn with the passage, boxed by nothing else.
	for (const h of layout.spacyHangars ?? [])
		for (const f of h.passage?.flights ?? []) out.push({ flight: f, steps: [] });
	return out;
}

/**
 * Every deck in `layout` (#934): the footbridges', the road bridges' (#297),
 * the highway's road, the tram's beam, its stations' platforms and their
 * canopies. Read from the same builders as the world's DECK layer, without
 * the cars, posts and ground the decks never need.
 */
export function deckBoxes(layout: CityLayout, { twinTracks = true } = {}): Box[] {
	const out: Box[] = [];
	for (const list of [
		bridgeBoxes(layout),
		highwayBoxes(layout),
		levelBoxes(layout, { twinTracks })
	])
		for (const e of list) if (e.layers & LAYER.DECK) out.push(e.box);
	return out;
}

/** The decks of `layout`, indexed. */
export function cityDecks(layout: CityLayout, options: { twinTracks?: boolean } = {}): Decks {
	return decksOf(deckBoxes(layout, options));
}
