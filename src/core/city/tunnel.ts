/**
 * The road tunnel under Macross City (#671). David, 2026-12-10: an
 * underground tunnel wide enough for a Veritech in Guardian mode to walk with
 * a good amount of headroom, a good number of lanes, from one side of town
 * to the other.
 *
 * It runs under the boulevard, the one street that crosses the whole hold
 * along x, and is open to the street only at its two mouths: each a road
 * ramp down at 1:6 (the city's ramps, #297) in one block of the boulevard,
 * the west one near the -x end with the way in (#594), the east one near the
 * esplanade. Between the portals it is covered by the street's own slab.
 * Everywhere else the hold's floor stays solid (#295).
 *
 * Seeded with the city on its own stream: the same seed, the same tunnel, and
 * switching it on moves nothing else in the city. Placed after the levels
 * (#297), so it keeps off the tram, the ramps and the highway's columns.
 *
 * Engine-free.
 */
import { box, type Box } from '../collision/proxy';
import { seeded } from '../breach/random';
import { CITY, type CityLayout, type Rect, type Street } from './layout';
import { onAnyWay, openRoad } from './ways';
import { minusRects } from './bunker';

/** The tunnel's sizes, metres (#671's defaults; taste guesses, Taste.md). */
export const TUNNEL = {
	/** Wall to wall: four lanes each way and a walkway each side. */
	width: 40,
	/** Road to ceiling: a 9 m Guardian has 7 m over its head (Canon.md). */
	clear: 16,
	/** The street's slab over it: its ceiling is this far under the street. */
	roof: 2,
	/** The mouths' ramps: the city's road ramps' grade and riser (core/city/levels ROAD_RAMP). */
	grade: 1 / 6,
	riser: 0.25,
	/** Each walkway: this wide along a wall, this high over the road. */
	walkway: 2,
	walkwayRise: 0.25,
	/** The parapet round each mouth's trench: its thickness and height over the street. */
	parapet: 1,
	parapetRise: 1.2,
	/** The portal's head over the street, across the mouth where the roof begins: depth along x, height. */
	header: 3,
	headerRise: 4,
	/** Kept between a mouth and the cross streets' kerbs either end of its block. */
	margin: 3,
	/** How far in from each end of the boulevard a mouth's street end may be: near the ends of town. */
	reach: 600,
	/** Stopped cars in the lanes (#331): about one this many metres of tunnel. */
	carEvery: 220
} as const;

/** The road inside, under the street: the slab and the clear height. */
export const TUNNEL_ROAD = -(TUNNEL.clear + TUNNEL.roof);
/** A ramp's length along x: the drop at the grade. */
export const RAMP_LENGTH = -TUNNEL_ROAD / TUNNEL.grade;

/** One mouth: its ramp from the street down to the portal, and which end is up. */
export interface Mouth {
	/** The ramp's run along x. */
	readonly x0: number;
	readonly x1: number;
	/** The street end: 'x0' for the west mouth (down eastward), 'x1' for the east. */
	readonly high: 'x0' | 'x1';
	/** x of the portal, where the roof starts: the ramp's low end. */
	readonly portal: number;
}

export interface Tunnel {
	/** Its centre line: z, under the boulevard's. */
	readonly z: number;
	/** Wall to wall across z. */
	readonly z0: number;
	readonly z1: number;
	/** West and east. */
	readonly mouths: readonly [Mouth, Mouth];
	/** The road's surface inside. */
	readonly road: number;
}

/** The whole trench and tunnel on plan: from the west ramp's top to the east's, wall to wall. */
export function tunnelPlan(t: Tunnel): Rect {
	return { x0: t.mouths[0].x0, x1: t.mouths[1].x1, z0: t.z0, z1: t.z1 };
}

/** The mouths' openings in the street: each ramp's rect, wall to wall. */
export function mouthRects(t: Tunnel): Rect[] {
	return t.mouths.map((m) => ({ x0: m.x0, x1: m.x1, z0: t.z0, z1: t.z1 }));
}

/** Each mouth with its parapets and portal head, on plan: what stands in the street there. */
export function mouthFootprints(t: Tunnel, pad = 0): Rect[] {
	const w = TUNNEL.parapet + pad;
	return t.mouths.map((m) => ({
		x0: m.x0 - (m.high === 'x0' ? pad : TUNNEL.header + pad),
		x1: m.x1 + (m.high === 'x1' ? pad : TUNNEL.header + pad),
		z0: t.z0 - w,
		z1: t.z1 + w
	}));
}

const inRect = (r: Rect, x: number, z: number, pad = 0) =>
	x > r.x0 - pad && x < r.x1 + pad && z > r.z0 - pad && z < r.z1 + pad;

/** Is (x, z) over a mouth's opening, or its parapets and head, `pad` more each way? */
export function inMouth(t: Tunnel | null | undefined, x: number, z: number, pad = 0): boolean {
	return !!t && mouthFootprints(t, pad).some((r) => inRect(r, x, z));
}

/** Is (x, z) over the tunnel or a mouth, wall to wall, `pad` more each way? */
export function overTunnel(t: Tunnel | null | undefined, x: number, z: number, pad = 0): boolean {
	return !!t && inRect(tunnelPlan(t), x, z, pad);
}

/** How far along a mouth's ramp from its street end (0) to its portal (1). */
function down(m: Mouth, x: number): number {
	const s = m.high === 'x0' ? (x - m.x0) / (m.x1 - m.x0) : (m.x1 - x) / (m.x1 - m.x0);
	return Math.min(1, Math.max(0, s));
}

/** The ramp's step under x: the top of the riser box there (`rampSteps`), never under the smooth line. */
export function rampTop(t: Tunnel, m: Mouth, x: number): number {
	const n = rampCount(t);
	const k = Math.min(n - 1, Math.floor(down(m, x) * n));
	return -((k * -t.road) / n);
}

const rampCount = (t: Tunnel) => Math.max(1, Math.round(-t.road / TUNNEL.riser));

/**
 * The floor under (x, z) for a thing at height y (#902's floor, made a
 * function of place): the street's 0 everywhere but over the tunnel. Over a
 * mouth, the ramp's step; over the covered tunnel, its road for a thing under
 * the street's slab and the street for one over it.
 */
export function tunnelFloor(t: Tunnel | null | undefined, x: number, z: number, y: number): number {
	if (!t || z <= t.z0 || z >= t.z1) return 0;
	const [w, e] = t.mouths;
	if (x <= w.x0 || x >= e.x1) return 0;
	if (x < w.portal) return rampTop(t, w, x);
	if (x > e.portal) return rampTop(t, e, x);
	return y < -TUNNEL.roof / 2 ? t.road : 0;
}

/**
 * The tunnel's air (#295's bounds, the camera's volume): the box from its
 * road up, wall to wall, the whole trench long. Up to `top`, so a sphere
 * through a mouth is never between the hold's box and this one; over the
 * covered stretch the street's slab is solid and grazed, not this.
 */
export function tunnelAir(t: Tunnel, top: number): { min: Box['center']; max: Box['center'] } {
	const p = tunnelPlan(t);
	return { min: { x: p.x0, y: t.road, z: p.z0 }, max: { x: p.x1, y: top, z: p.z1 } };
}

const span = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Box =>
	box(
		{ x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2 },
		{ x: (x1 - x0) / 2, y: (y1 - y0) / 2, z: (z1 - z0) / 2 }
	);

/** A ramp as risers: one box each, from the tunnel's road up to that step's top, as `rampTop` reads. */
export function rampSteps(t: Tunnel, m: Mouth): Box[] {
	const n = rampCount(t);
	const run = (m.x1 - m.x0) / n;
	const out: Box[] = [];
	for (let k = 0; k < n; k++) {
		const top = -((k * -t.road) / n);
		// Step 0 is at the street end.
		const s0 = m.high === 'x0' ? m.x0 + k * run : m.x1 - (k + 1) * run;
		if (top - t.road > 1e-6) out.push(span(s0, s0 + run, t.road, top, t.z0, t.z1));
	}
	return out;
}

/**
 * The street with the trench taken out: the floor slab from the tunnel's road
 * up to the street, in four pieces round the trench, and the covered
 * stretch's roof. These stand in for the top of the hold's floor slab, which
 * with a tunnel tops out at its road (core/world/city holdSlabs).
 */
export function streetPieces(t: Tunnel, slab: number): Box[] {
	const { x0, x1, z0, z1 } = CITY;
	const p = tunnelPlan(t);
	const y0 = t.road,
		y1 = 0;
	const [w, e] = t.mouths;
	return [
		span(x0 - slab, x1 + slab, y0, y1, z0 - slab, p.z0),
		span(x0 - slab, x1 + slab, y0, y1, p.z1, z1 + slab),
		span(x0 - slab, p.x0, y0, y1, p.z0, p.z1),
		span(p.x1, x1 + slab, y0, y1, p.z0, p.z1),
		span(w.portal, e.portal, -TUNNEL.roof, 0, p.z0, p.z1)
	];
}

/** The parapets along each trench and the portal's head over the street: solid like a highway barrier. */
export function mouthWalls(t: Tunnel): Box[] {
	const out: Box[] = [];
	const { parapet, parapetRise, header, headerRise } = TUNNEL;
	for (const m of t.mouths) {
		const hx0 = m.high === 'x0' ? m.x1 : m.x0 - header;
		const hx1 = m.high === 'x0' ? m.x1 + header : m.x0;
		out.push(span(m.x0, m.x1, 0, parapetRise, t.z0 - parapet, t.z0));
		out.push(span(m.x0, m.x1, 0, parapetRise, t.z1, t.z1 + parapet));
		out.push(span(hx0, hx1, 0, headerRise, t.z0 - parapet, t.z1 + parapet));
	}
	return out;
}

/** The walkways along both walls, the whole length inside and down the ramps: raised ground for the pilot. */
export function walkways(t: Tunnel): Box[] {
	const [w, e] = t.mouths;
	const top = t.road + TUNNEL.walkwayRise;
	const { walkway } = TUNNEL;
	return [
		span(w.portal, e.portal, t.road, top, t.z0, t.z0 + walkway),
		span(w.portal, e.portal, t.road, top, t.z1 - walkway, t.z1)
	];
}

/** Every box the tunnel adds to the city, solid: the street round it, its roof, the ramps, the parapets and heads. */
export function tunnelSolids(t: Tunnel, slab: number): Box[] {
	return [...streetPieces(t, slab), ...t.mouths.flatMap((m) => rampSteps(t, m)), ...mouthWalls(t)];
}

/**
 * The street's plate (render/city/build ground) as rects: the whole hold's
 * floor, or with a tunnel that floor open over its two mouths, and open over
 * each of `holes` (#1074: the depot bunkers' stair wells, core/city/bunker bunkerPits).
 */
export function streetPlate(t: Tunnel | null, holes: readonly Rect[] = []): Rect[] {
	return holes.length ? minusRects(plate(t), holes) : plate(t);
}

function plate(t: Tunnel | null): Rect[] {
	const { x0, x1, z0, z1 } = CITY;
	if (!t) return [{ x0, x1, z0, z1 }];
	const [w, e] = t.mouths;
	return [
		{ x0, x1, z0, z1: t.z0 },
		{ x0, x1: w.x0, z0: t.z0, z1: t.z1 },
		{ x0: w.x1, x1: e.x0, z0: t.z0, z1: t.z1 },
		{ x0: e.x1, x1, z0: t.z0, z1: t.z1 },
		{ x0, x1, z0: t.z1, z1 }
	];
}

/** The boulevard: the street with the planted median, the one that crosses the whole hold. */
export function boulevardOf(layout: CityLayout): Street | null {
	return layout.streets.find((s) => s.axis === 'x' && s.median > 0) ?? null;
}

/** A stretch of the boulevard between two cross streets' kerbs: where a mouth could go. */
interface Block {
	readonly x0: number;
	readonly x1: number;
}

/** Whether a mouth over `r` (its footprint) keeps off everything in the street. */
function clearFor(layout: CityLayout, r: Rect): boolean {
	const pad = 4;
	for (let x = r.x0 - pad; x <= r.x1 + pad; x += 4)
		for (let z = r.z0; z <= r.z1; z += 4) {
			if (onAnyWay(layout, x, z, 2) || !openRoad(layout, x, z, 2)) return false;
		}
	const grown = { x0: r.x0 - pad, x1: r.x1 + pad, z0: r.z0 - pad, z1: r.z1 + pad };
	const hits = (o: Rect) =>
		o.x0 < grown.x1 && o.x1 > grown.x0 && o.z0 < grown.z1 && o.z1 > grown.z0;
	const sq = layout.square;
	if (
		sq &&
		Math.hypot(Math.max(r.x0 - sq.x, 0, sq.x - r.x1), Math.max(r.z0 - sq.z, 0, sq.z - r.z1)) <
			sq.radius + pad
	)
		return false;
	if ((layout.superblocks ?? []).some(hits)) return false;
	if ((layout.highway?.pylons ?? []).some((p) => inRect(grown, p.x, p.z))) return false;
	// A footbridge high over the street passes over a mouth; one low enough to meet its head does not.
	if (layout.bridges.some((b) => hits(b) && b.y < TUNNEL.headerRise + 6)) return false;
	// The levels (#297), read off the layout: core/city/levels places the tunnel, so no import back.
	const lv = layout.levels;
	if (lv && (lv.ramps.some(hits) || lv.terraces.some(hits))) return false;
	const tram = lv?.tram;
	if (
		tram &&
		tram.z > grown.z0 - 8 &&
		tram.z < grown.z1 + 8 &&
		tram.x1 > grown.x0 &&
		tram.x0 < grown.x1
	)
		return false;
	return true;
}

/**
 * The city's tunnel, or null where no block of the boulevard near each end
 * has room for a mouth (few seeds, if any). Its own seeded stream: the city
 * is the same with it on or off.
 */
export function placeTunnel(layout: CityLayout): Tunnel | null {
	const blvd = boulevardOf(layout);
	if (!blvd) return null;
	const rnd = seeded((layout.seed * 41 + 671) >>> 0);
	const half = TUNNEL.width / 2;
	const z0 = blvd.at - half,
		z1 = blvd.at + half;
	// The tunnel and its parapets inside the boulevard's road.
	if (half + TUNNEL.parapet > blvd.width / 2) return null;
	const cross = layout.streets.filter((s) => s.axis === 'z').sort((a, b) => a.at - b.at);
	const blocks: Block[] = [];
	for (let i = 0; i + 1 < cross.length; i++) {
		const a = cross[i]!,
			b = cross[i + 1]!;
		const x0 = Math.max(blvd.from, a.at + a.width / 2 + TUNNEL.margin);
		const x1 = Math.min(blvd.to, b.at - b.width / 2 - TUNNEL.margin);
		if (x1 - x0 >= RAMP_LENGTH + TUNNEL.header) blocks.push({ x0, x1 });
	}
	const tunnelAt = (w: Mouth, e: Mouth): Tunnel => ({
		z: blvd.at,
		z0,
		z1,
		mouths: [w, e],
		road: TUNNEL_ROAD
	});
	const west = (b: Block): Mouth => {
		const x0 = b.x0 + (b.x1 - b.x0 - RAMP_LENGTH - TUNNEL.header) / 2;
		return { x0, x1: x0 + RAMP_LENGTH, high: 'x0', portal: x0 + RAMP_LENGTH };
	};
	const east = (b: Block): Mouth => {
		const x1 = b.x1 - (b.x1 - b.x0 - RAMP_LENGTH - TUNNEL.header) / 2;
		return { x0: x1 - RAMP_LENGTH, x1, high: 'x1', portal: x1 - RAMP_LENGTH };
	};
	const fits = (m: Mouth, other: Mouth) => {
		const probe = tunnelAt(m.high === 'x0' ? m : other, m.high === 'x0' ? other : m);
		return clearFor(layout, mouthFootprints(probe)[m.high === 'x0' ? 0 : 1]!);
	};
	// Near each end: the first few clear blocks from the -x end, and from the esplanade.
	const dummyE: Mouth = { x0: CITY.x1, x1: CITY.x1, high: 'x1', portal: CITY.x1 };
	const dummyW: Mouth = { x0: CITY.x0, x1: CITY.x0, high: 'x0', portal: CITY.x0 };
	const wests = blocks
		.map(west)
		.filter((m) => m.x0 < CITY.x0 + TUNNEL.reach && fits(m, dummyE))
		.slice(0, 2);
	const easts = blocks
		.map(east)
		.reverse()
		.filter((m) => m.x1 > blvd.to - TUNNEL.reach && fits(m, dummyW))
		.slice(0, 2);
	if (!wests.length || !easts.length) return null;
	const w = wests[Math.floor(rnd() * wests.length)]!;
	const e = easts[Math.floor(rnd() * easts.length)]!;
	return tunnelAt(w, e);
}

/** Lanes each way, between the walkways: four (#671). */
export const TUNNEL_LANES = 4;

/** Where the stopped cars stand (#331): a few, never two abreast, never at a portal. */
export function tunnelCarSpots(t: Tunnel): { x: number; z: number; yaw: number }[] {
	const rnd = seeded((Math.round(t.z * 1000) ^ 0x671c4a5) >>> 0);
	const [w, e] = t.mouths;
	const lane = (t.z1 - t.z0 - 2 * TUNNEL.walkway) / (2 * TUNNEL_LANES);
	const out: { x: number; z: number; yaw: number }[] = [];
	const n = Math.max(2, Math.floor((e.portal - w.portal) / TUNNEL.carEvery));
	for (let i = 0; i < n; i++) {
		const x = w.portal + ((i + 0.5 + (rnd() - 0.5) * 0.6) / n) * (e.portal - w.portal);
		if (x < w.portal + 40 || x > e.portal - 40) continue;
		// Eastbound on the south side (+x), westbound on the north: the yaw along the lane.
		const north = rnd() < 0.5;
		const k = Math.floor(rnd() * TUNNEL_LANES);
		const z = north ? t.z + (k + 0.5) * lane : t.z - (k + 0.5) * lane;
		const yaw = (north ? -Math.PI / 2 : Math.PI / 2) + (rnd() - 0.5) * 0.3;
		out.push({ x, z, yaw });
	}
	return out;
}

/** The city with its tunnel (#671): placed, and the street's clutter over its mouths cleared. */
export function withTunnel(layout: CityLayout): CityLayout {
	const tunnel = placeTunnel(layout);
	if (!tunnel) return { ...layout, tunnel: null };
	const props = layout.props.filter((p) => p.y > 1 || !inMouth(tunnel, p.x, p.z, 3));
	// A signal gantry over a mouth's end goes: its posts would stand in the trench or the head.
	const near = mouthFootprints(tunnel, 4);
	const gantries = layout.gantries.filter(
		(g) => !near.some((r) => g.x0 < r.x1 && g.x1 > r.x0 && g.z0 < r.z1 && g.z1 > r.z0)
	);
	return { ...layout, props, gantries, tunnel };
}

/** The city's tunnel, if it has one. */
export function tunnelOf(layout: CityLayout): Tunnel | null {
	return layout.tunnel ?? null;
}
