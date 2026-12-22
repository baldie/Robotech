/**
 * The UN Spacy depots as underground bunkers (#1074). David, 2026-12-12: "the
 * UN Spacy Depots should be underground bunkers. Toolboxes will be moved
 * inside."
 *
 * On the lot the shed took (core/depot/depots withDepots) stands only a squat
 * concrete blockhouse against the street, a blast door in its front; the rest
 * of the lot is open apron. Inside the door a landing, then one straight
 * flight down the blockhouse's whole width, and under the apron the room,
 * the toolkit rack against its far wall. The room is the blockhouse's width,
 * its walls the blockhouse's carried on down, so the way from the street to
 * the rack is one straight walk, and nothing of it is wider than the door a
 * person comes in by: no machine fits.
 *
 * Nothing here is a parallel system. The blockhouse is the depot building's
 * one part, so #454's destruction, the radar and the shell's draw are the
 * city's. Its inside is an `Interior` (core/city/interior) the foot world
 * swaps in at the door, as for any building: the door is a street door (cut
 * in the facade, shuttered, #420), the landing and the room are its floors,
 * the stair its one flight, which the renderer draws. Underground it is the
 * tunnel's way (#671): the hold's floor slab is carved where the room's air
 * is (`carveBoxes`), so its walls, floor and ceiling are the slab itself, the
 * apron's lid stands over it for the machines, the flight is a city flight
 * (core/world/structure cityFlights), and the bounds, the camera's volume and
 * the floor under a body know the room's air (`bunkerAir`, `bunkerFloor`).
 *
 * Engine-free. Sizes are pacing and silhouette guesses (Taste.md).
 */
import { box, type Box } from '../collision/proxy';
import type { Vec3 } from '../math';
import type { Flight } from '../world/flight';
import type { Floor, Interior, PerimeterWall, Span, StreetDoor } from './interior';
import type { CityLayout, Part, Rect } from './layout';
import { facetsOf, interiorSeed, SKIN, type Facet, type XZ } from './stairFrame';
import { bunkerDress, bunkerDressSeed, type BunkerDress } from './bunkerDress';

/** The bunker's sizes, metres. Taste guesses (silhouettes, pacing), not yet seen by David. */
export const BUNKER = {
	/** The blockhouse: across the front, in from it, and over the street. */
	houseWidth: 9,
	houseDepth: 10.4,
	houseHeight: 4,
	/** The landing inside the door, from the front wall's inside face to the stair's head. */
	landing: 2,
	/** The room's floor under the street. */
	depth: 4.5,
	/** The room past the blockhouse's back wall: this long, and never shorter than `roomMin`. */
	room: 10,
	roomMin: 6,
	/** Kept between the room's walls and the lot's back (m). */
	margin: 1.5,
	/** The stair's risers, about. */
	riser: 0.18,
	/** The rack stands this far out of the room's back wall, its middle. */
	rackOff: 0.7,
	/** The blast door: a street door's size (core/city/interior STREET_DOOR). */
	door: { width: 2.4, height: 2.7 },
	/** The floor and every slab: core/city/interior GROUND and SLAB. */
	slab: 0.3,
	/** The apron's lid over the room, for the machines: up to the paving's top (core/city/ground KERB). */
	lid: 0.25
} as const;

export type BunkerTuning = typeof BUNKER;

/**
 * One bunker, laid out on its lot (`bunkerPlan`): the blockhouse, the room
 * under the apron, the stair's well between, the door, the flight, the rack.
 */
export interface Bunker {
	/** The footprint it was planned on: the shed's (the old building's walls), its apron now. */
	readonly foot: Rect;
	/** The blockhouse on plan: the depot building's one part. */
	readonly house: Rect;
	/** The room's outline on plan, its walls' outer line: the blockhouse's width, from the landing to the far wall. */
	readonly room: Rect;
	/** The stair's well: the hole in the blockhouse's floor, and so in the room's ceiling. */
	readonly pit: Rect;
	/** The street's level, which the room's ceiling is. */
	readonly ground: number;
	/** The blockhouse's floor top, at the door. */
	readonly floor: number;
	/** The room's floor top. */
	readonly deep: number;
	/** The blockhouse's roof. */
	readonly top: number;
	/** Unit out of the front, onto the street. */
	readonly out: XZ;
	/** The blast door's two sides on the front's plane. */
	readonly door: { readonly a: XZ; readonly b: XZ };
	/** The one flight, from its foot in the room up to the landing. */
	readonly flight: Flight;
	/** The toolkit rack, on the room's floor before its far wall. */
	readonly rack: Vec3;
	/** Its toughness (#454): the shed's it replaced, so it falls to as much as the shed did. */
	readonly hp: number;
}

/** The depots' look (#1074): today's bunkers, or `?depot=shed` the sheds they replaced (#446). */
export type DepotKind = 'bunker' | 'shed';

/** `?depot=shed` brings back #446's sheds; anything else, the bunkers (#1074). */
export function pickDepotKind(search: string): DepotKind {
	const word = new URLSearchParams(search).get('depot')?.trim().toLowerCase();
	return word === 'shed' ? 'shed' : 'bunker';
}

type Side = 'x0' | 'x1' | 'z0' | 'z1';
const OUT: Record<Side, XZ> = { x0: [-1, 0], x1: [1, 0], z0: [0, -1], z1: [0, 1] };

/** How deep the lot runs in from its front, and how long the front is. */
export function lotSpan(foot: Rect, front: Side): { depth: number; length: number } {
	const onZ = front === 'z0' || front === 'z1';
	return onZ
		? { depth: foot.z1 - foot.z0, length: foot.x1 - foot.x0 }
		: { depth: foot.x1 - foot.x0, length: foot.z1 - foot.z0 };
}

/** Whether a lot this deep and long takes a bunker: the blockhouse and the shortest room, kept off its back and sides. */
export function bunkerFits(foot: Rect, front: Side, t: BunkerTuning = BUNKER): boolean {
	const { depth, length } = lotSpan(foot, front);
	return depth >= t.houseDepth + t.roomMin + t.margin && length >= t.houseWidth + 2 * t.margin;
}

/**
 * The bunker on a lot whose front (`front`, on its widest street) is `foot`'s
 * side, the street at `ground`: the blockhouse in the front's middle, the
 * room straight in behind it, as long as the lot allows up to `room`.
 */
export function bunkerPlan(
	foot: Rect,
	front: Side,
	ground: number,
	hp: number,
	t: BunkerTuning = BUNKER
): Bunker {
	const o = OUT[front];
	// Along the front, and the front wall's middle.
	const s: XZ = [o[1], -o[0]];
	const onZ = front === 'z0' || front === 'z1';
	const mid: XZ = onZ
		? [(foot.x0 + foot.x1) / 2, front === 'z0' ? foot.z0 : foot.z1]
		: [front === 'x0' ? foot.x0 : foot.x1, (foot.z0 + foot.z1) / 2];
	const P = (u: number, v: number): XZ => [
		mid[0] + s[0] * u - o[0] * v,
		mid[1] + s[1] * u - o[1] * v
	];
	const rect = (u0: number, u1: number, v0: number, v1: number): Rect => {
		const a = P(u0, v0),
			b = P(u1, v1);
		return {
			x0: Math.min(a[0], b[0]),
			x1: Math.max(a[0], b[0]),
			z0: Math.min(a[1], b[1]),
			z1: Math.max(a[1], b[1])
		};
	};
	const hw = t.houseWidth / 2;
	const inner = hw - SKIN;
	const { depth } = lotSpan(foot, front);
	const far = Math.min(t.houseDepth + t.room, depth - t.margin);
	const floor = ground + t.slab;
	const deep = ground - t.depth;
	const head = SKIN + t.landing;
	const pitEnd = t.houseDepth - SKIN;
	// One flight down the well: risers about `riser`, the treads filling it, the
	// walk surface's lead before the foot (core/world/flight) still inside it.
	// Its head at the well's edge, where the landing begins (core/world/flight walkSurface).
	const steps = Math.max(2, Math.round((floor - deep) / t.riser));
	const tread = (pitEnd - head - 0.05) / (steps - 0.5);
	const vHead = head;
	const vFoot = vHead + (steps - 1) * tread;
	const flight: Flight = {
		from: P(0, vFoot),
		to: P(0, vHead),
		width: 2 * inner,
		y0: deep,
		y1: floor,
		steps
	};
	const rackAt = P(0, far - SKIN - t.rackOff);
	return {
		foot: { ...foot },
		house: rect(-hw, hw, 0, t.houseDepth),
		room: rect(-hw, hw, t.landing, far),
		pit: rect(-inner, inner, head, pitEnd),
		ground,
		floor,
		deep,
		top: ground + t.houseHeight,
		out: o,
		door: { a: P(-t.door.width / 2, 0), b: P(t.door.width / 2, 0) },
		flight,
		rack: { x: rackAt[0], y: deep, z: rackAt[1] },
		hp
	};
}

/** The roundel painted on a bunker's apron (#1074), as a share of the apron's shorter side past the blockhouse. */
export const APRON_MARK = 0.4;

/**
 * Where the roundel on a bunker's apron is painted (#1074, render/city/depotView):
 * its middle on plan, past the blockhouse halfway to the lot's back and across
 * from the blockhouse's middle, and its radius. What the depot's stores keep
 * clear of (#1213, core/city/depotStores).
 */
export function apronRoundel(b: Bunker): { x: number; z: number; r: number } {
	const f = b.foot,
		h = b.house;
	const onZ = b.out[0] === 0;
	const back = onZ ? (b.out[1] > 0 ? f.z0 : f.z1) : b.out[0] > 0 ? f.x0 : f.x1;
	const houseBack = onZ ? (b.out[1] > 0 ? h.z0 : h.z1) : b.out[0] > 0 ? h.x0 : h.x1;
	const deep = Math.abs(houseBack - back);
	const wide = onZ ? f.x1 - f.x0 : f.z1 - f.z0;
	const cu = (houseBack + back) / 2;
	const across = onZ ? (h.x0 + h.x1) / 2 : (h.z0 + h.z1) / 2;
	return {
		x: onZ ? across : cu,
		z: onZ ? cu : across,
		r: Math.min(deep, wide) * APRON_MARK * 0.5
	};
}

/** The bunkers of a city, by building. */
export function bunkersOf(layout: CityLayout): { building: number; bunker: Bunker }[] {
	const out: { building: number; bunker: Bunker }[] = [];
	layout.buildings.forEach((b, building) => {
		if (b.bunker) out.push({ building, bunker: b.bunker });
	});
	return out;
}

const inset = (r: Rect, d: number): Rect => ({
	x0: r.x0 + d,
	x1: r.x1 - d,
	z0: r.z0 + d,
	z1: r.z1 - d
});

/** The room's air on plan: inside its walls, from the landing's edge to the far wall. */
export function roomAir(b: Bunker): Rect {
	return inset(b.room, SKIN);
}

/** An upright box over a rect, y0 to y1. */
export function rectBox(r: Rect, y0: number, y1: number): Box {
	return box(
		{ x: (r.x0 + r.x1) / 2, y: (y0 + y1) / 2, z: (r.z0 + r.z1) / 2 },
		{ x: (r.x1 - r.x0) / 2, y: (y1 - y0) / 2, z: (r.z1 - r.z0) / 2 }
	);
}

/** An axis-aligned volume. */
export interface Volume extends Rect {
	readonly y0: number;
	readonly y1: number;
}

/**
 * What is dug out of the hold's floor for each bunker: the room's air, from
 * its floor up to the street. The slab left round it is the room's walls and
 * floor; the apron's lid (`bunkerSolids`) and the blockhouse close it over.
 */
export function bunkerHoles(layout: CityLayout): Volume[] {
	return bunkersOf(layout).map(({ bunker: b }) => ({ ...roomAir(b), y0: b.deep, y1: b.ground }));
}

/** The pits on plan: where the street's plate opens, inside each blockhouse. */
export function bunkerPits(layout: CityLayout): Rect[] {
	return bunkersOf(layout).map(({ bunker: b }) => b.pit);
}

/**
 * How far the street's paving stands back from a stair well's edge (#1306),
 * metres. The well's lip, the blockhouse floor's edge from the street up to
 * the landing (render/city/interior holeRim), is the inside's own face. The
 * paving cut flush with the well put its kerb in that face's plane, over its
 * lower 0.25 m, and the two fought down both long sides of every well. Cut
 * back this far, the paving's kerb stands inside the blockhouse's walls and
 * under its landing, behind the lip: one face owns the opening's edge. Under
 * SKIN, so the cut stays inside the walls' outer line.
 */
export const PIT_LIP = SKIN / 2;

/** Where the street's paving opens for each bunker (#1306): its well, `PIT_LIP` wider each way. */
export function bunkerPavingHoles(layout: CityLayout): Rect[] {
	return bunkersOf(layout).map(({ bunker: b }) => grow(b.pit, PIT_LIP));
}

const grow = (r: Rect, d: number): Rect => ({
	x0: r.x0 - d,
	x1: r.x1 + d,
	z0: r.z0 - d,
	z1: r.z1 + d
});

const EPS = 1e-6;
const upright = (b: Box) =>
	Math.abs(b.orientation.x) < EPS &&
	Math.abs(b.orientation.y) < EPS &&
	Math.abs(b.orientation.z) < EPS;

/**
 * Upright boxes with `holes` taken out (#1074, the tunnel's trench made
 * general): each box a hole cuts is split into the pieces round it, below,
 * above, then either side on x, then either side on z. Boxes no hole touches
 * come back as they were, the same objects, in their order; a turned box is
 * never cut.
 */
export function carveBoxes(boxes: readonly Box[], holes: readonly Volume[]): Box[] {
	if (!holes.length) return [...boxes];
	let list = [...boxes];
	for (const h of holes) {
		const next: Box[] = [];
		for (const b of list) {
			const x0 = b.center.x - b.half.x,
				x1 = b.center.x + b.half.x;
			const y0 = b.center.y - b.half.y,
				y1 = b.center.y + b.half.y;
			const z0 = b.center.z - b.half.z,
				z1 = b.center.z + b.half.z;
			const cut =
				upright(b) &&
				h.x0 < x1 - EPS &&
				h.x1 > x0 + EPS &&
				h.y0 < y1 - EPS &&
				h.y1 > y0 + EPS &&
				h.z0 < z1 - EPS &&
				h.z1 > z0 + EPS;
			if (!cut) {
				next.push(b);
				continue;
			}
			const cy0 = Math.max(y0, h.y0),
				cy1 = Math.min(y1, h.y1);
			const cx0 = Math.max(x0, h.x0),
				cx1 = Math.min(x1, h.x1);
			const piece = (
				px0: number,
				px1: number,
				py0: number,
				py1: number,
				pz0: number,
				pz1: number
			) => {
				if (px1 - px0 > EPS && py1 - py0 > EPS && pz1 - pz0 > EPS)
					next.push(rectBox({ x0: px0, x1: px1, z0: pz0, z1: pz1 }, py0, py1));
			};
			piece(x0, x1, y0, cy0, z0, z1);
			piece(x0, x1, cy1, y1, z0, z1);
			piece(x0, cx0, cy0, cy1, z0, z1);
			piece(cx1, x1, cy0, cy1, z0, z1);
			piece(cx0, cx1, cy0, cy1, z0, Math.max(z0, h.z0));
			piece(cx0, cx1, cy0, cy1, Math.min(z1, h.z1), z1);
		}
		list = next;
	}
	return list;
}

/**
 * What a bunker adds to the city's box set, solid: the apron's lid over the
 * room past the blockhouse, which the machines stand on (the pilot stands on
 * the paving over it, core/city/ground). The blockhouse is the building's
 * part; the walls and floor are the slab `carveBoxes` leaves.
 */
export function bunkerSolids(b: Bunker, t: BunkerTuning = BUNKER): Box[] {
	const lid = minusRect(b.room, b.house);
	return lid.map((r) => rectBox(r, b.ground, b.ground + t.lid));
}

/** `a` less `b`, as up to four rects. */
function minusRect(a: Rect, b: Rect): Rect[] {
	const ix0 = Math.max(a.x0, b.x0),
		ix1 = Math.min(a.x1, b.x1),
		iz0 = Math.max(a.z0, b.z0),
		iz1 = Math.min(a.z1, b.z1);
	if (ix1 - ix0 <= EPS || iz1 - iz0 <= EPS) return [a];
	const out: Rect[] = [];
	if (iz0 - a.z0 > EPS) out.push({ x0: a.x0, x1: a.x1, z0: a.z0, z1: iz0 });
	if (a.z1 - iz1 > EPS) out.push({ x0: a.x0, x1: a.x1, z0: iz1, z1: a.z1 });
	if (ix0 - a.x0 > EPS) out.push({ x0: a.x0, x1: ix0, z0: iz0, z1: iz1 });
	if (a.x1 - ix1 > EPS) out.push({ x0: ix1, x1: a.x1, z0: iz0, z1: iz1 });
	return out;
}

/** Rects less every one of `holes`. */
export function minusRects(list: readonly Rect[], holes: readonly Rect[]): Rect[] {
	let out = [...list];
	for (const h of holes) out = out.flatMap((r) => minusRect(r, h));
	return out;
}

const within = (r: Rect, x: number, z: number, pad = 0) =>
	x > r.x0 - pad && x < r.x1 + pad && z > r.z0 - pad && z < r.z1 + pad;

/**
 * The floor under (x, z) for a thing at height y, a bunker's part of it (as
 * core/city/tunnel tunnelFloor is the tunnel's): in a room's air and under
 * its ceiling, the room's floor; anywhere else `otherwise`.
 */
export function bunkerFloor(
	bunkers: readonly Bunker[],
	otherwise: (x: number, z: number, y: number) => number
): (x: number, z: number, y?: number) => number {
	if (!bunkers.length) return (x, z, y = -Infinity) => otherwise(x, z, y);
	return (x, z, y = -Infinity) => {
		for (const b of bunkers)
			if (y < b.ground - BUNKER.slab / 2 && within(roomAir(b), x, z)) return b.deep;
		return otherwise(x, z, y);
	};
}

/** Each room's air as a box (#295's bounds, the camera's volume): from its floor up past the street. */
export function bunkerAir(b: Bunker): { min: Vec3; max: Vec3 } {
	const r = roomAir(b);
	return { min: { x: r.x0, y: b.deep, z: r.z0 }, max: { x: r.x1, y: b.ground, z: r.z1 } };
}

/** Is (x, z) over a bunker's room or blockhouse, `pad` more each way? */
export function overBunker(layout: CityLayout, x: number, z: number, pad = 0): boolean {
	return bunkersOf(layout).some(
		({ bunker: b }) => within(b.room, x, z, pad) || within(b.house, x, z, pad)
	);
}

// ---------------------------------------------------------------- the inside

/** The facets of a box on `r`: the city's own (stairFrame facetsOf), the front onto the street. */
function facets(r: Rect, y0: number, y1: number, front: XZ | null): Facet[] {
	const part: Part = { ...r, shape: 'box', y0, y1, facade: 'plain', color: 0, shops: false };
	return facetsOf(part, (_a, _b, out) => !!front && out[0] === front[0] && out[1] === front[1]);
}

const dirOf = (f: Facet): XZ => {
	const dx = f.b[0] - f.a[0],
		dz = f.b[1] - f.a[1];
	const l = Math.hypot(dx, dz);
	return [dx / l, dz / l];
};
const lengthOf = (f: Facet) => Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]);

/** A wall's box: along the facet from m0 to m1, SKIN in from its plane, y0 to y1. */
function wallPiece(f: Facet, m0: number, m1: number, y0: number, y1: number): Box {
	const d = dirOf(f);
	const p = (m: number, k: number): XZ => [
		f.a[0] + d[0] * m - f.out[0] * k,
		f.a[1] + d[1] * m - f.out[1] * k
	];
	const a = p(m0, 0),
		b = p(m1, SKIN);
	return rectBox(
		{
			x0: Math.min(a[0], b[0]),
			x1: Math.max(a[0], b[0]),
			z0: Math.min(a[1], b[1]),
			z1: Math.max(a[1], b[1])
		},
		y0,
		y1
	);
}

/** A ceiling light panel (#626) over a point, its long side across the room. */
function panel(at: XZ, along: XZ): Rect {
	const hx = Math.abs(along[0]) > 0.5 ? 0.3 : 0.9;
	const hz = Math.abs(along[0]) > 0.5 ? 0.9 : 0.3;
	return { x0: at[0] - hx, x1: at[0] + hx, z0: at[1] - hz, z1: at[1] + hz };
}

/** The passage down to depot `id`'s hangar (#1773, core/city/spacyHangar), its door in the room's side wall; null with none. */
const passageOf = (layout: CityLayout, id: number) =>
	layout.spacyHangars?.find((h) => h.building === id)?.passage ?? null;

/** Bunker `id`'s room as this city dresses it (#1214): its own stream, clear of its passage's door. */
export function bunkerDressOf(layout: CityLayout, id: number): BunkerDress {
	return bunkerDress(
		layout.buildings[id]!.bunker!,
		bunkerDressSeed(layout.seed, id),
		passageOf(layout, id)?.door ?? null
	);
}

/**
 * A bunker's inside (#1074), as every building's inside is shaped
 * (core/city/interior): the blockhouse's floor (the landing, the well open in
 * it) and the room under the apron, the one flight between, the blast door a
 * street door. Floor 0 is the blockhouse (what the door shows the street);
 * floor 1 the room, a level down. The room's walls, floor and ceiling are the
 * hold's slab (`carveBoxes`) and its flight a city flight, so only the
 * blockhouse's own boxes are here: its landing, walls round the door, ceiling.
 */
export function bunkerInterior(layout: CityLayout, id: number): Interior {
	const b = layout.buildings[id]!.bunker!;
	const t = BUNKER;
	const ceiling = b.top - t.slab;
	const house = facets(b.house, b.ground, b.top, b.out);
	const front = house.findIndex((f) => f.out[0] === b.out[0] && f.out[1] === b.out[1]);
	const ff = house[front]!;
	// The door along the front facet, from its first corner.
	const fd = dirOf(ff);
	const along = (p: XZ) => (p[0] - ff.a[0]) * fd[0] + (p[1] - ff.a[1]) * fd[1];
	const m0 = Math.min(along(b.door.a), along(b.door.b)),
		m1 = Math.max(along(b.door.a), along(b.door.b));
	const doorSpan: Span = { u0: m0, u1: m1, y0: b.floor, y1: b.floor + t.door.height };
	const at = (m: number): XZ => [ff.a[0] + fd[0] * m, ff.a[1] + fd[1] * m];
	const door: StreetDoor = {
		a: at(m0),
		b: at(m1),
		out: ff.out,
		y0: doorSpan.y0,
		y1: doorSpan.y1,
		shop: false,
		street: true
	};
	const wall = (f: Facet, withDoor: boolean, y0: number, y1: number): PerimeterWall => ({
		...f,
		y0,
		y1,
		holes: withDoor ? [doorSpan] : [],
		glass: [],
		doors: withDoor ? [doorSpan] : []
	});
	const houseInner = inset(b.house, SKIN);
	const landing = minusRects([houseInner], [b.pit]);
	// The blockhouse: its landing's slab, its walls (the front's round the door), its ceiling.
	const houseBoxes: Box[] = [
		...landing.map((r) => rectBox(r, b.ground, b.floor)),
		rectBox(houseInner, ceiling, b.top),
		...house.flatMap((f, i) =>
			i === front
				? [
						wallPiece(f, 0, m0, b.ground, b.top),
						wallPiece(f, m1, lengthOf(f), b.ground, b.top),
						wallPiece(f, m0, m1, doorSpan.y1, b.top)
					]
				: [wallPiece(f, 0, lengthOf(f), b.ground, b.top)]
		)
	];
	const inward: XZ = [-b.out[0], -b.out[1]];
	const mid = (r: Rect): XZ => [(r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2];
	const headAt = b.flight.to;
	const landingMid: XZ = [
		headAt[0] + b.out[0] * (t.landing / 2),
		headAt[1] + b.out[1] * (t.landing / 2)
	];
	const air = roomAir(b);
	// The room past the blockhouse: three lights down its middle, a third of its length apart.
	const past = minusRects([air], [b.house])[0] ?? air;
	const roomMid = mid(past);
	const reach = Math.abs(inward[0]) > 0.5 ? past.x1 - past.x0 : past.z1 - past.z0;
	const gap = Math.min(3, reach / 3);
	// Its pipes, power gear, plating and rack (#1214), unless a test left it bare (`withPlainBunkers`).
	const passage = passageOf(layout, id);
	const dress = layout.plainBunkers ? null : bunkerDressOf(layout, id);
	const roomFacets = facets(b.room, b.deep, b.ground, null);
	const passageWall = (f: Facet): PerimeterWall => {
		const w = wall(f, false, b.deep, b.ground);
		const d = passage?.door;
		if (!d || f.out[0] !== d.out[0] || f.out[1] !== d.out[1]) return w;
		const fd = dirOf(f);
		const along = (p: XZ) => (p[0] - f.a[0]) * fd[0] + (p[1] - f.a[1]) * fd[1];
		const span: Span = {
			u0: Math.min(along(d.a), along(d.b)),
			u1: Math.max(along(d.a), along(d.b)),
			y0: d.y0,
			y1: d.y1
		};
		return { ...w, holes: [span], doors: [span] };
	};
	const roomFloor: Floor = {
		level: -1,
		part: 0,
		y: b.deep,
		ceiling: b.ground,
		plan: 'bunker',
		outline: outlineOf(facets(b.room, b.deep, b.ground, null)),
		floorHole: null,
		ceilingHole: b.pit,
		perimeter: roomFacets.map(passageWall),
		walls: [],
		columns: [],
		lights: [
			panel(roomMid, inward),
			panel([roomMid[0] + inward[0] * gap, roomMid[1] + inward[1] * gap], inward),
			panel([roomMid[0] - inward[0] * gap, roomMid[1] - inward[1] * gap], inward)
		],
		boxes: dress ? [...dress.solids] : [],
		...(dress ? { dress: dress.placements } : {})
	};
	const houseFloor: Floor = {
		level: 0,
		part: 0,
		y: b.floor,
		ceiling,
		plan: 'bunker',
		outline: outlineOf(house),
		floorHole: b.pit,
		ceilingHole: null,
		perimeter: house.map((f, i) => wall(f, i === front, b.floor, ceiling)),
		walls: [],
		columns: [],
		lights: [panel(landingMid, inward), panel(mid(b.pit), inward)],
		boxes: houseBoxes
	};
	return {
		id,
		seed: interiorSeed(layout.seed, id),
		floors: [houseFloor, roomFloor],
		stair: {
			core: { ...b.pit },
			door: landingMid,
			levels: [b.deep, b.floor],
			flights: [{ ...b.flight }],
			landings: [],
			rails: [],
			hole: b.pit,
			holes: [{ y: b.floor, rect: b.pit }],
			shaft: null,
			boxes: []
		},
		doors: [door],
		wells: [],
		roof: null
	};
}

const outlineOf = (fs: readonly Facet[]): XZ[] => fs.map((f) => f.a);
