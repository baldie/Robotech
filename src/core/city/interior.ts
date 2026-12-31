import { seeded } from '../breach/random';
import { isHome } from './homes';
import { box, type Box } from '../collision/proxy';
import type { Quat } from '../math';
import { localeOf } from '../world/locale';
import { walkSurface, type Flight as StairFlight } from '../world/flight';
import { housePiers, isHouse, SHOP_BAY, windowRects } from './facade';
import {
	CITY,
	SIDEWALK,
	WHITE_DRAGON,
	type Building,
	type CityLayout,
	type Part,
	type PrefabOpen
} from './layout';
import { edgeRails, PARAPET, RAIL_HEIGHT } from './roofs';
import { PROP_SOLIDS } from './solids';
import {
	accessFor,
	chooseFrame,
	clipSegment,
	CORE,
	facetsOf,
	HEADHOUSE,
	HEADHOUSE_DOOR,
	inset,
	ROOF_ACCESS_FROM,
	STAIR,
	STAIR_PLAN,
	insideConvex,
	interiorSeed,
	len,
	lerp,
	minusRects,
	outlineOf,
	rectToWorld,
	SKIN,
	SPINE,
	sub,
	toLocal,
	toWorld,
	wallTopAt,
	type Facet,
	type Frame,
	type Rect,
	type RoofAccess,
	type XZ
} from './stairFrame';
import { hasTallLobby } from './tallLobby';
import { bridgeEnds, type BridgeEnd } from './bridgeDoor';
import { FOOTBRIDGE_DECK, FOOTBRIDGE_RAIL } from './decks';
import {
	openingApproach,
	openingOnFacet,
	openingsOf,
	OPENING_APPROACH,
	type StoreyOpening
} from './openings';
import { inBand, inHull } from './hull';
import { groundAt, levelsOf, tramStairRects } from './levels';
import { bunkerInterior } from './bunker';
import type { Placement } from './dressing';
import { placedDoorways } from './prefabs';
import { homeInterior } from '../earth/homeInterior';
import { isHomeId } from '../earth/homePrefabs';
import type { HomeUse } from './rooms';

export {
	cellsAround,
	clipPoly,
	facetsOf,
	interiorSeed,
	minusRect,
	minusRects,
	SKIN,
	type Facet,
	type Rect,
	type XZ
} from './stairFrame';

/**
 * The inside of Macross City's buildings (#217): the skeleton an on-foot
 * pilot (#222) or a Battloid will one day walk through. Doors onto the
 * street, a stair from the lobby to the top floor, windows cut exactly where
 * the facade paints them (facade.ts), and floor plans built separately and
 * mixed per building and per floor, so the same street is different inside
 * on every city seed.
 *
 * Nothing here runs until asked: `interiorFor(layout, id)` builds one
 * building from its own seeded stream (the city's seed and the building's
 * index), so the exteriors never move and an interior costs nothing until
 * someone stands at its door. Engine-free; render/city/interior draws it.
 *
 * The frame is the city's (layout.ts): metres, y up, storeys of 4 m. Human
 * scale inside: doors 2.4 m by 2.7 m to the street, 1 m inside.
 */

export const STOREY = CITY.floor;
/** Floor slab thickness: a ceiling is the slab above's underside. */
export const SLAB = 0.3;
/** Floor tops stand this far over the storey lines, clear of the exterior's roof faces. */
export const LIFT = 0.05;
/** The ground floor's top: over the sidewalk's kerb (0.25). */
export const GROUND = 0.3;
export const PARTITION = 0.15;
/** The lift shaft's walls and the headhouse's (#465, #409). */
export const CORE_WALL = 0.2;
export const STREET_DOOR = { width: 2.4, height: 2.7 } as const;
export const INNER_DOOR = { width: 1, height: 2.2 } as const;
/** A party-wall doorway (#1065): an open doorway through to the neighbour's ground floor. */
export const PARTY_DOOR = { width: 1.8, height: 2.4 } as const;
/** The lift's doorway (#465), centred in its shaft's inner end: cut through, into the car (#571). */
export const LIFT_DOOR = { width: 0.86, height: 2.2 } as const;
/**
 * The lift's car at its tallest (#634, #633): a storey less its slab. Over a
 * double-height lobby the car keeps this ceiling, not the lobby's.
 */
export const CAR_HEIGHT = STOREY - SLAB;

/** `bunker`: a UN Spacy depot's blockhouse and room (#1074, core/city/bunker): bare concrete. */
export type Plan = 'lobby' | 'shops' | 'open' | 'corridor' | 'offices' | 'hall' | 'bunker';

/** A rectangle on a wall: metres along it from its first corner, and world heights. */
export interface Span {
	readonly u0: number;
	readonly u1: number;
	readonly y0: number;
	readonly y1: number;
}

export interface PerimeterWall extends Facet {
	readonly y0: number;
	readonly y1: number;
	/** Cut through the wall: windows, shopfronts, doors. Metres along a->b. */
	readonly holes: readonly Span[];
	/** Glazed parts of the holes. */
	readonly glass: readonly Span[];
	/** Walk-through parts of the holes. */
	readonly doors: readonly Span[];
	/**
	 * Under a slanted roof (#714): the wall's top at `a` and at `b`, a straight
	 * line between, where the roof's underside meets it; `y1` is the higher.
	 * Holes and glass may run past the line: the wall, its panes and their
	 * reveals are cut off along it. Absent: the wall's top is `y1` all along.
	 */
	readonly top?: readonly [number, number];
	/**
	 * Faces outside standing flush against the wall (#1531): a footbridge's deck
	 * end and its rails' ends. No pane is drawn over them: a pane, PANE_DEPTH in,
	 * lay 12 mm off their plane over the same ground and fought them. Seen from
	 * inside through the window, the bridge's end shows bare. Absent: none.
	 */
	readonly behind?: readonly Span[];
}

export interface Gap {
	/** Metres from `a`. */
	readonly from: number;
	readonly to: number;
	/** World height of the doorway's head. */
	readonly top: number;
}

/** A wall inside: its centre line from a to b, floor to ceiling, with doorways. */
export interface Partition {
	/** `lift`: the lift's shaft (#465); `house`: the headhouse on the roof (#409). The stair has no walls (#533). */
	readonly kind: 'partition' | 'spine' | 'unit' | 'lift' | 'house';
	readonly a: XZ;
	readonly b: XZ;
	readonly y0: number;
	readonly y1: number;
	readonly thickness: number;
	readonly gaps: readonly Gap[];
}

export interface Floor {
	/** Storey index: 0 is the street. */
	readonly level: number;
	/** Which of the building's parts it stands in. */
	readonly part: number;
	/** Floor top. */
	readonly y: number;
	/**
	 * The slab above's underside, or the roof's. Under a `vault`, the storey's
	 * own line: where its partitions, lift shaft and columns' plan stop.
	 */
	readonly ceiling: number;
	/**
	 * The top floor under a slanted roof (#714): its ceiling is the roof's
	 * underside, falling across the floor (`ceilingAt`). Absent on every other floor.
	 */
	readonly vault?: Vault;
	readonly plan: Plan;
	/** The building's outline at this floor, in facade order. */
	readonly outline: readonly XZ[];
	readonly floorHole: Rect | null;
	readonly ceilingHole: Rect | null;
	readonly perimeter: readonly PerimeterWall[];
	readonly walls: readonly Partition[];
	readonly columns: readonly XZ[];
	/** Ceiling light panels. */
	readonly lights: readonly Rect[];
	/** Collision for an on-foot mover: this floor's slab, walls, columns (and ceiling where it is a roof). */
	readonly boxes: readonly Box[];
	/**
	 * Kit pieces fixed to its walls and ceiling, drawn as they are
	 * (render/city/bunkerDressView): a depot bunker's room (#1214,
	 * core/city/bunkerDress). The ones that stand in the way are in `boxes`.
	 * Absent on every other floor.
	 */
	readonly dress?: readonly Placement[];
	/**
	 * Its rooms, wall to wall, and what each is for (#2912, a measured house's):
	 * core/city/office `siteOf` furnishes these and nothing else, with no spine
	 * or stair core of the city's own. Absent: read off the walls and the spine.
	 */
	readonly rooms?: readonly FloorRoom[];
}

/** A room of a floor that names its own (#2912); no `use`, a hall or a bathroom, left bare. */
export interface FloorRoom extends Rect {
	readonly use?: HomeUse;
}

/**
 * A slanted roof's underside over the top floor (#714): a plane, level along
 * the roof's low wall and its high wall, rising from `low` at `lowAt` to
 * `high` at `highAt` on the `axis` it falls along. The roof slab's own
 * thickness over it, the same as every floor's (SLAB less LIFT).
 */
export interface Vault {
	readonly axis: 'x' | 'z';
	readonly lowAt: number;
	readonly highAt: number;
	readonly low: number;
	readonly high: number;
}

/** The floor's ceiling over (x, z): its vault's underside there, or its flat ceiling. */
export function ceilingAt(f: Pick<Floor, 'ceiling' | 'vault'>, x: number, z: number): number {
	const v = f.vault;
	if (!v) return f.ceiling;
	const t = ((v.axis === 'x' ? x : z) - v.lowAt) / (v.highAt - v.lowAt);
	return v.low + (v.high - v.low) * Math.min(1, Math.max(0, t));
}

/** The underside of a part's slanted roof (#714), or null for any other part or the old shortcut. */
export function vaultOf(p: Part): Vault | null {
	if (p.shape !== 'wedge' || !p.slope || p.slope.hollow) return null;
	const { side, drop } = p.slope;
	const axis = side[0] === 'x' ? 'x' : 'z';
	const [lo, hi] = axis === 'x' ? [p.x0, p.x1] : [p.z0, p.z1];
	const low = side[1] === '0';
	const under = LIFT - SLAB;
	return {
		axis,
		lowAt: low ? lo : hi,
		highAt: low ? hi : lo,
		low: p.y1 - drop + under,
		high: p.y1 + under
	};
}

/** A building's flight: the one flight kind every stair shares (core/world/flight, #992). */
export interface Flight extends StairFlight {
	/** Out in the room, its sides drawn (#409, #533): every flight now. */
	readonly open?: boolean;
}

export interface Landing extends Rect {
	readonly y: number;
}

/**
 * The open stair (#533): no walls, rails round its hole, one straight flight a
 * storey (STAIR_PLAN in stairFrame). It replaced the walled core of #217.
 */
export interface Stair {
	/** Its footprint on plan: the hole, the landings either end, the lift's shaft and the margins. Plans keep off it. */
	readonly core: Rect;
	/** Where you stand on the spine in front of it, on plan: every floor has floor there. */
	readonly door: XZ;
	/** Floor tops it reaches, one per storey from the street (a double-height lobby's gap included). */
	readonly levels: readonly number[];
	/** One per storey, the front lane going +a and the back lane -a by turns: the last always +a. */
	readonly flights: readonly Flight[];
	/** Where a flight turns with no floor there: the middle of a double-height lobby. */
	readonly landings: readonly Landing[];
	/** Round the hole on every floor but where the flights come and go, beside every flight, round the landings. */
	readonly rails: readonly Rail[];
	/** The flights' run, both lanes: the stair's well. */
	readonly hole: Rect;
	/**
	 * The hole in each floor it comes up to (and the roof's), by the floor's top:
	 * over the lane coming up, the flight going on up standing on the floor beside it.
	 */
	readonly holes: readonly { readonly y: number; readonly rect: Rect }[];
	/** The lift's shaft (#465) on plan, or null in a building without one. */
	readonly shaft: Rect | null;
	readonly boxes: readonly Box[];
}

/**
 * A guard rail (#409): its line on plan from a to b, its foot at y0 over a
 * and y1 over b (a rail beside a flight slopes with it), `height` tall.
 */
export interface Rail {
	readonly a: XZ;
	readonly b: XZ;
	readonly y0: number;
	readonly y1: number;
	readonly height: number;
}

/**
 * An open-well stair from one floor to the next (#409): two flights either
 * side of a narrow well and a half landing, out in the room, through a hole
 * in the floor above that a rail runs round.
 */
export interface OpenWell {
	/** The floors it joins, by index into `Interior.floors`: from the lower's top up to the upper's. */
	readonly lower: number;
	readonly upper: number;
	/** The hole in the upper floor, and so in the lower floor's ceiling. */
	readonly hole: Rect;
	/** What it takes of both floors: the hole, its rails and room to step on and off. */
	readonly footprint: Rect;
	readonly flights: readonly Flight[];
	readonly landing: Landing;
	readonly rails: readonly Rail[];
	readonly boxes: readonly Box[];
}

/**
 * Where the stair comes out on the roof (#409): a headhouse over the
 * stair with a door onto the roof, and a parapet or rail round the edge.
 * The headhouse's outside is the city's (roofs.ts, a 'headhouse' prop); this
 * is its inside and what a pilot on the roof stands on and runs into.
 */
export interface RoofExit {
	/** The roof's top, where the stair's last landing comes out. */
	readonly y: number;
	/** The headhouse's outer walls on plan, and its ceiling inside. */
	readonly house: Rect;
	readonly ceiling: number;
	/** Its walls, the door in the far end one, and the lift shaft's inner wall. */
	readonly walls: readonly Partition[];
	/** The door, on the headhouse's outer face. */
	readonly door: StreetDoor;
	/** What keeps a pilot on the roof: the building's parapet, or the rail roofs.ts stands round it. */
	readonly edge: 'parapet' | 'rail';
	/** The headhouse, its roof, the edge and the roof's machinery. */
	readonly boxes: readonly Box[];
}

export interface StreetDoor {
	/** On the facade plane: the doorway's two sides. */
	readonly a: XZ;
	readonly b: XZ;
	readonly out: XZ;
	readonly y0: number;
	readonly y1: number;
	/** A shop unit's own door, in a shopfront bay. */
	readonly shop: boolean;
	readonly street: boolean;
	/**
	 * A back or side door (#1065): a plain service door on a wall that fronts
	 * no street, onto the walkable ground behind (an alley, a lot gap, a plaza),
	 * so no building is a dead end. A street door in every other way (`street`
	 * is set: it opens at the ground, shows from the Veritech, opens for the pilot).
	 */
	readonly back?: true;
	/**
	 * A doorway through a party wall (#1065): the neighbour it opens into,
	 * where the two stand wall to wall. An open doorway at the ground floor,
	 * no leaves; the same opening is in both buildings' walls.
	 */
	readonly party?: number;
	/**
	 * Up a storey, not onto the street: an opening in the wall at a storey
	 * (#996, core/city/openings), and what it opens onto. Absent on a street door.
	 */
	readonly onto?: StoreyOpening['onto'];
	/** A doorway with no leaves of ours (#2912): its door is gone, or hangs open in the model. */
	readonly bare?: true;
}

/** Whether a street door has leaves to hang, swing or draw: not a party wall's doorway (#1065), nor a `bare` one. */
export const hasLeaves = (d: StreetDoor): boolean => d.party === undefined && !d.bare;

/**
 * A door a pilot on foot uses (#996): a street door, or one onto a footbridge
 * up a storey. Not the headhouse's (its own) nor a lift's.
 */
export function walkDoor(d: StreetDoor): boolean {
	return d.street || d.onto !== undefined;
}

export interface Interior {
	readonly id: number;
	readonly seed: number;
	/**
	 * `?tvs=off` (#1059): its office floors are planned with no TVs, as its city
	 * was laid out (`CityLayout.tvs`, #1980). Absent: TVs left on.
	 */
	readonly tvs?: false;
	readonly floors: readonly Floor[];
	readonly stair: Stair;
	readonly doors: readonly StreetDoor[];
	/** Open-well stairs between pairs of floors (#409): none in most buildings. */
	readonly wells: readonly OpenWell[];
	/** The way out onto the roof, or null where the stair stops at the top floor. */
	readonly roof: RoofExit | null;
	/**
	 * What its shop units sell (#1218): its shopfront sign's words (`SIGN_LABELS`),
	 * `''` for shop units under no sign. Absent where the street floor has no
	 * shop units: core/city/shopFit furnishes nothing then.
	 */
	readonly shop?: string;
	/**
	 * Its shopfront signs (#1487), where `shop` is set: each one's foot on the
	 * facade, outward, and its width. The sign wins: core/city/shopFit fits
	 * the floor behind every one of them as `shop`, units or none.
	 */
	readonly fronts?: readonly ShopFront[];
	/**
	 * The White Dragon's units furnished as its restaurant (#1318,
	 * core/city/whiteDragon): set on the White Dragon's building only, and only
	 * with layout `whiteDragonRoom` (standard; absent only in tests that build a plain city).
	 */
	readonly dragon?: true;
	/**
	 * A home (#1290, core/city/homes): its upper `open` and `corridor` floors are
	 * flats, furnished by core/city/rooms. Absent on every other building.
	 */
	readonly home?: true;
	/**
	 * Left for years (#2892, core/world/locale `abandoned`): every floor laid out
	 * as a house's rooms, picked over (core/city/looted), its power off, so no
	 * ceiling light and no TV left on. Absent everywhere else.
	 */
	readonly abandoned?: true;
}

type Rnd = () => number;
const range = (rnd: Rnd, a: number, b: number) => a + (b - a) * rnd();
const pick = <T>(rnd: Rnd, list: readonly T[]): T => list[Math.floor(rnd() * list.length)]!;

const QUAT_ID: Quat = { x: 0, y: 0, z: 0, w: 1 };
function yawQuat(yaw: number): Quat {
	return { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
}

/** An upright box from a to b (its length), `thick` across, y0 to y1. */
function wallBox(a: XZ, b: XZ, thick: number, y0: number, y1: number): Box {
	const d = sub(b, a);
	const l = len(d);
	// Local x along the wall: a turn about +y by -atan2(dz, dx) (y up, right-handed).
	const yaw = -Math.atan2(d[1], d[0]);
	const flat = Math.abs(Math.sin(2 * yaw)) < 1e-9;
	const axisX = Math.abs(d[1]) < 1e-9;
	const half = flat
		? axisX
			? { x: l / 2, y: (y1 - y0) / 2, z: thick / 2 }
			: { x: thick / 2, y: (y1 - y0) / 2, z: l / 2 }
		: { x: l / 2, y: (y1 - y0) / 2, z: thick / 2 };
	return box(
		{ x: (a[0] + b[0]) / 2, y: (y0 + y1) / 2, z: (a[1] + b[1]) / 2 },
		half,
		flat ? QUAT_ID : yawQuat(yaw)
	);
}

function rectBox(r: Rect, y0: number, y1: number): Box {
	return box(
		{ x: (r.x0 + r.x1) / 2, y: (y0 + y1) / 2, z: (r.z0 + r.z1) / 2 },
		{ x: (r.x1 - r.x0) / 2, y: (y1 - y0) / 2, z: (r.z1 - r.z0) / 2 }
	);
}

/** Collision strip width under curved and cut-corner floors. */
const STRIP = 0.3;

/**
 * Boxes for a convex slab: itself if it is an upright rectangle, else strips
 * 0.3 m wide, each the polygon's narrowest span over its width, so no
 * box pokes out past a round or cut-off wall.
 */
function slabBoxes(poly: readonly XZ[], y0: number, y1: number): Box[] {
	const xs = poly.map((p) => p[0]);
	const zs = poly.map((p) => p[1]);
	const x0 = Math.min(...xs),
		x1 = Math.max(...xs),
		z0 = Math.min(...zs),
		z1 = Math.max(...zs);
	const rect = poly.every(
		(p) =>
			(Math.abs(p[0] - x0) < 1e-6 || Math.abs(p[0] - x1) < 1e-6) &&
			(Math.abs(p[1] - z0) < 1e-6 || Math.abs(p[1] - z1) < 1e-6)
	);
	if (rect) return [rectBox({ x0, x1, z0, z1 }, y0, y1)];
	// Strips this narrow leave at most their width uncovered along a slanted wall:
	// all of it inside the wall's own thickness (SKIN) and the step a foot takes.
	const out: Box[] = [];
	const n = Math.max(1, Math.ceil((x1 - x0) / STRIP));
	const span = (x: number): [number, number] | null => {
		const t = clipSegment(poly, [x, z0 - 1], [x, z1 + 1]);
		if (!t) return null;
		const h = z1 - z0 + 2;
		return [z0 - 1 + t[0] * h, z0 - 1 + t[1] * h];
	};
	for (let i = 0; i < n; i++) {
		const xa = x0 + ((x1 - x0) * i) / n,
			xb = x0 + ((x1 - x0) * (i + 1)) / n;
		const sa = span(xa + 1e-4),
			sb = span(xb - 1e-4);
		if (!sa || !sb) continue;
		const za = Math.max(sa[0], sb[0]),
			zb = Math.min(sa[1], sb[1]);
		if (zb - za > 0.05) out.push(rectBox({ x0: xa, x1: xb, z0: za, z1: zb }, y0, y1));
	}
	return out;
}

/** Does the side a->b, facing `out`, front a street across the sidewalk? */
export function streetTest(layout: CityLayout) {
	const closed = (layout.superblocks ?? []).flatMap((m) => m.closed);
	return (a: XZ, b: XZ, out: XZ): boolean => {
		const alongX = Math.abs(a[1] - b[1]) < 1e-6;
		const alongZ = Math.abs(a[0] - b[0]) < 1e-6;
		if (!alongX && !alongZ) return false;
		// Not onto a street a superblock closed (#664, #971 S6): a building
		// stands there now, and a door would open onto its wall.
		const mx = (a[0] + b[0]) / 2 + out[0] * (SIDEWALK + 1),
			mz = (a[1] + b[1]) / 2 + out[1] * (SIDEWALK + 1);
		if (closed.some((c) => mx > c.x0 && mx < c.x1 && mz > c.z0 && mz < c.z1)) return false;
		for (const s of layout.streets) {
			if (alongX && s.axis === 'x' && Math.abs(out[1]) > 0.5) {
				const kerb = s.at - out[1] * (s.width / 2 + SIDEWALK);
				if (
					Math.abs(kerb - a[1]) < 0.05 &&
					Math.max(a[0], b[0]) > s.from &&
					Math.min(a[0], b[0]) < s.to
				)
					return true;
			}
			if (alongZ && s.axis === 'z' && Math.abs(out[0]) > 0.5) {
				const kerb = s.at - out[0] * (s.width / 2 + SIDEWALK);
				if (
					Math.abs(kerb - a[0]) < 0.05 &&
					Math.max(a[1], b[1]) > s.from &&
					Math.min(a[1], b[1]) < s.to
				)
					return true;
			}
		}
		// A lot the hull cut back (#672) fronts its bent road, or the street it was
		// cut back from, across the paving the cut left.
		const hull = layout.hull;
		if (hull) {
			const mx = (a[0] + b[0]) / 2,
				mz = (a[1] + b[1]) / 2;
			for (let d = SIDEWALK + 0.5; d <= SIDEWALK + 24; d += 1) {
				const x = mx + out[0] * d,
					z = mz + out[1] * d;
				if (inBand(hull, x, z)) return true;
				if (
					layout.streets.some((s) =>
						s.axis === 'x'
							? Math.abs(z - s.at) < s.width / 2 && x > s.from && x < s.to
							: Math.abs(x - s.at) < s.width / 2 && z > s.from && z < s.to
					)
				)
					return true;
				if (
					layout.buildings.some((q) => x > q.lot.x0 && x < q.lot.x1 && z > q.lot.z0 && z < q.lot.z1)
				)
					return false;
			}
		}
		return false;
	};
}

// ---------------------------------------------------------------- plans

interface PlanContext {
	readonly frame: Frame;
	readonly rnd: Rnd;
	/** The floor's inside, local frame. */
	readonly room: readonly XZ[];
	readonly y: number;
	readonly ceiling: number;
	readonly walls: Partition[];
	readonly columns: XZ[];
	/** Local points a column must keep clear of (door approaches), with radius. */
	readonly keepClear: readonly { p: XZ; r: number }[];
}

function bounds(poly: readonly XZ[]) {
	const as = poly.map((p) => p[0]),
		bs = poly.map((p) => p[1]);
	return { a0: Math.min(...as), a1: Math.max(...as), b0: Math.min(...bs), b1: Math.max(...bs) };
}

/** True if a local point sits on the stair's footprint (CORE) or the spine in front of it. */
const nearCore = (p: XZ, pad: number) =>
	Math.abs(p[0]) < CORE.a + pad && p[1] > SPINE.b0 - pad && p[1] < CORE.b1 + pad;

/**
 * An inside wall along local a->b (axis-aligned), clipped to the floor and
 * cut where it would cross the stair's footprint, with doorways centred at `doors`
 * (local distance from a).
 */
function addWall(
	ctx: PlanContext,
	kind: Partition['kind'],
	a: XZ,
	b: XZ,
	doors: readonly number[],
	doorWidth: number = INNER_DOOR.width
) {
	const t = clipSegment(ctx.room, a, b);
	if (!t) return;
	const total = len(sub(b, a));
	let pieces: [number, number][] = [[t[0] * total, t[1] * total]];
	// Cut out the stair's footprint: it stands open onto the spine (#533).
	const alongA = Math.abs(a[1] - b[1]) < 1e-9;
	const cross = alongA ? a[1] : a[0];
	const [lo, hi] = alongA ? [-CORE.a, CORE.a] : [CORE.b0, CORE.b1];
	const [clo, chi] = alongA ? [CORE.b0, CORE.b1] : [-CORE.a, CORE.a];
	if (cross >= clo - 0.01 && cross <= chi + 0.01) {
		const start = alongA ? a[0] : a[1];
		const dir = alongA ? Math.sign(b[0] - a[0]) : Math.sign(b[1] - a[1]);
		const c0 = Math.min((lo - start) * dir, (hi - start) * dir);
		const c1 = Math.max((lo - start) * dir, (hi - start) * dir);
		pieces = pieces.flatMap(([p, q]) => {
			const out: [number, number][] = [];
			if (Math.min(q, c0) - p > 0.3) out.push([p, Math.min(q, c0)]);
			if (q - Math.max(p, c1) > 0.3) out.push([Math.max(p, c1), q]);
			return out;
		});
	}
	for (const [p, q] of pieces) {
		if (q - p < 0.3) continue;
		const gaps: Gap[] = [];
		for (const d of doors) {
			const from = d - doorWidth / 2 - p,
				to = d + doorWidth / 2 - p;
			if (from >= 0.15 && to <= q - p - 0.15)
				gaps.push({ from, to, top: Math.min(ctx.y + INNER_DOOR.height, ctx.ceiling - 0.2) });
		}
		ctx.walls.push({
			kind,
			a: toWorld(ctx.frame, lerp(a, b, p / total)),
			b: toWorld(ctx.frame, lerp(a, b, q / total)),
			y0: ctx.y,
			y1: ctx.ceiling,
			thickness: PARTITION,
			gaps
		});
	}
}

function columnGrid(ctx: PlanContext, spacing: number, avoid: (p: XZ) => boolean = () => false) {
	const { a0, a1, b0, b1 } = bounds(ctx.room);
	const edge = inset(ctx.room, 1.4);
	if (edge.length < 3) return;
	const offB = (spacing / 2) % spacing;
	for (let i = Math.floor(a0 / spacing); i * spacing <= a1; i++)
		for (let j = Math.floor((b0 - offB) / spacing); j * spacing + offB <= b1; j++) {
			const p: XZ = [i * spacing, j * spacing + offB];
			if (!insideConvex(edge, p) || nearCore(p, 1.2) || avoid(p)) continue;
			if (ctx.keepClear.some((k) => len(sub(k.p, p)) < k.r)) continue;
			ctx.columns.push(toWorld(ctx.frame, p));
		}
}

/** Rooms along one band, each opening onto the spine wall at `wallB` through its own door. */
function roomBand(ctx: PlanContext, side: -1 | 1, wallB: number, far: number) {
	const { a0, a1 } = bounds(ctx.room);
	const cuts: number[] = [];
	let a = a0 + range(ctx.rnd, 3.5, 6);
	while (a < a1 - 3) {
		// The near band's rooms keep clear of the stair: one room wraps it.
		if (!(side === 1 && Math.abs(a) < CORE.a + 2.6)) cuts.push(a);
		a += range(ctx.rnd, 4, 6.5);
	}
	const edges = [a0, ...cuts, a1];
	const doors: number[] = [];
	for (let i = 0; i + 1 < edges.length; i++) {
		const l = edges[i]!,
			r = edges[i + 1]!;
		if (r - l < 2) continue;
		let d = (l + r) / 2;
		// Not into the back of the stair.
		if (side === 1 && Math.abs(d) < CORE.a + 0.8)
			d = l < -CORE.a - 1.4 ? (l + -CORE.a) / 2 : (CORE.a + r) / 2;
		doors.push(d - a0);
	}
	addWall(ctx, 'spine', [a0, wallB], [a1, wallB], doors);
	for (const c of cuts) addWall(ctx, 'partition', [c, wallB], [c, far], []);
}

function planOpen(ctx: PlanContext) {
	columnGrid(ctx, pick(ctx.rnd, [6, 7.2, 8.4]));
}

function planCorridor(ctx: PlanContext) {
	const { b0, b1 } = bounds(ctx.room);
	roomBand(ctx, -1, SPINE.b0, b0 - 1);
	roomBand(ctx, 1, SPINE.b1, b1 + 1);
}

function planOffices(ctx: PlanContext) {
	const { b0 } = bounds(ctx.room);
	roomBand(ctx, -1, SPINE.b0, b0 - 1);
	columnGrid(ctx, 7.2, (p) => p[1] < SPINE.b0 + 0.8);
}

function planHall(ctx: PlanContext) {
	const { a0, a1, b0, b1 } = bounds(ctx.room);
	const left = a0 + (a1 - a0) * range(ctx.rnd, 0.25, 0.4);
	const at = Math.abs(left) < CORE.a + 3 ? a1 - (a1 - a0) * 0.3 : left;
	if (Math.abs(at) > CORE.a + 3) {
		const w = b1 - b0;
		addWall(ctx, 'partition', [at, b0 - 1], [at, b1 + 1], [w * 0.25 + 1, w * 0.75 + 1], 2.4);
	}
	columnGrid(ctx, 9, (p) => Math.abs(p[0] - at) < 1.2);
}

/** How a house's rooms are cut (#2892). Pacing guesses, not yet seen by David. */
const HOUSE = {
	/** The narrowest room, and the width past which another wall goes in (m). */
	least: 3.4,
	most: 7.5,
	/** The chance a front room stands open to the hall, no wall between. */
	open: 0.35,
	/** The chance the two back rooms join through a door of their own, behind the stair. */
	through: 0.6,
	/** An inside wall keeps this far off a street door's middle (m), and the hall's walls this far in from one (m). */
	offDoor: 1.8,
	entry: 1.6,
	/** The least a wall cut back for a door keeps (m). */
	stub: 2.2
} as const;

/**
 * A house's floor (#2892): a hall along the stair, rooms off it front and back,
 * each with a door of its own, and every wall between two rooms meeting the
 * outside on a pier, never across a window. The front rooms may open onto the
 * hall; the back is two rooms, meeting behind the stair. The side a shop's
 * front is on (`shop`) is left whole, the hall with it.
 */
function planHouse(
	ctx: PlanContext,
	part: Part,
	facets: readonly Facet[],
	doors: readonly DoorPlan[],
	shop: Facet | null,
	doorWidth?: number
) {
	const { frame } = ctx;
	const { a0, a1, b0, b1 } = bounds(ctx.room);
	/** The piers of the wall on the `side` of the hall, along it, clear of its doors. */
	const piers = (side: -1 | 1): number[] =>
		facets.flatMap((f, i) => {
			const mid = toLocal(frame, lerp(f.a, f.b, 0.5));
			if (Math.abs(mid[0]) > 1 || Math.sign(mid[1]) !== side || !isHouse(part.facade)) return [];
			const taken = doors
				.filter((d) => d.facet === i)
				.map((d) => toLocal(frame, along(f, (d.span.u0 + d.span.u1) / 2))[0]);
			return housePiers(part.facade, len(sub(f.b, f.a)))
				.map((m) => toLocal(frame, along(f, m))[0])
				.filter((a) => a > a0 + HOUSE.least && a < a1 - HOUSE.least)
				.filter((a) => taken.every((t) => Math.abs(a - t) > HOUSE.offDoor));
		});
	const at = shop && toLocal(frame, lerp(shop.a, shop.b, 0.5));
	const selling = (side: -1 | 1) => !!at && (Math.abs(at[0]) > 1 || Math.sign(at[1]) === side);
	if (!selling(-1)) houseFront(ctx, piers(-1), a0, a1, b0, doorWidth);
	if (!selling(1)) houseBack(ctx, piers(1), a0, a1, b1, doorWidth);
	clearWaysIn(ctx, facets, doors);
}

/** The rooms before the hall. */
function houseFront(
	ctx: PlanContext,
	piers: number[],
	a0: number,
	a1: number,
	b0: number,
	doorWidth?: number
) {
	const { rnd } = ctx;
	const front: number[] = [];
	let last = a0;
	for (const a of piers.sort((p, q) => p - q)) {
		if (a - last < HOUSE.least) continue;
		// The next pier may do as well: some rooms are wide.
		if (a - last < HOUSE.most / 2 + 1 && rnd() < 0.3) continue;
		front.push(a);
		last = a;
	}
	const edges = [a0, ...front, a1];
	const open = rnd() < HOUSE.open ? Math.floor(rnd() * (edges.length - 1)) : -1;
	for (let i = 0; i + 1 < edges.length; i++) {
		const l = edges[i]!,
			r = edges[i + 1]!;
		if (i !== open) addWall(ctx, 'spine', [l, SPINE.b0], [r, SPINE.b0], [(r - l) / 2], doorWidth);
	}
	for (const c of front) addWall(ctx, 'partition', [c, SPINE.b0], [c, b0 - 1], []);
}

/** The rooms behind the stair: a door either side of it, and one wall between. */
function houseBack(
	ctx: PlanContext,
	piers: number[],
	a0: number,
	a1: number,
	b1: number,
	doorWidth?: number
) {
	const { rnd } = ctx;
	const left = (a0 - CORE.a) / 2,
		right = (CORE.a + a1) / 2;
	addWall(ctx, 'spine', [a0, SPINE.b1], [a1, SPINE.b1], [left - a0, right - a0], doorWidth);
	const behind = piers.filter((a) => Math.abs(a) < CORE.a - 1);
	if (behind.length) {
		const c = pick(rnd, behind);
		const depth = b1 - CORE.b1;
		const through = rnd() < HOUSE.through ? [depth / 2] : [];
		addWall(ctx, 'partition', [c, CORE.b1 + 0.01], [c, b1 + 1], through, doorWidth);
	}
}

/** No wall across the way in from a street door. */
function clearWaysIn(ctx: PlanContext, facets: readonly Facet[], doors: readonly DoorPlan[]) {
	for (const d of doors) {
		const f = facets[d.facet]!;
		const p = along(f, d.span.u0),
			q = along(f, d.span.u1);
		const xs = [p[0], q[0], p[0] - f.out[0] * HOUSE.entry, q[0] - f.out[0] * HOUSE.entry];
		const zs = [p[1], q[1], p[1] - f.out[1] * HOUSE.entry, q[1] - f.out[1] * HOUSE.entry];
		const way = {
			x0: Math.min(...xs),
			x1: Math.max(...xs),
			z0: Math.min(...zs),
			z1: Math.max(...zs)
		};
		// A stub left by the cut comes down with it: no slab stands alone in a room.
		const whole = new Set(ctx.walls);
		const kept = clearOf(ctx.walls, way).filter(
			(w) => whole.has(w) || w.gaps.length || len(sub(w.b, w.a)) > HOUSE.stub
		);
		ctx.walls.length = 0;
		ctx.walls.push(...kept);
	}
}

const UPPER: readonly Plan[] = ['open', 'corridor', 'corridor', 'offices', 'offices', 'hall'];

/** Rooms either side of the spine need this much depth past it. */
function fitsBands(room: readonly XZ[]): boolean {
	const { b0, b1 } = bounds(room);
	return b0 < SPINE.b0 - 3 && b1 > CORE.b1 - 1;
}

// ---------------------------------------------------------------- ground floor

interface DoorPlan {
	readonly facet: number;
	readonly span: Span;
	readonly shop: boolean;
	/** A back or side door (#1065), on a wall that fronts no street. */
	readonly back?: true;
	/** A doorway through a party wall into this building (#1065). */
	readonly party?: number;
}

/** Facade metres along a facet to a world point on the facade plane. */
const along = (f: Facet, m: number): XZ => lerp(f.a, f.b, m / len(sub(f.b, f.a)));

function doorSpanInBay(k: number): Span {
	const mid = k * SHOP_BAY + SHOP_BAY / 2;
	return {
		u0: mid - STREET_DOOR.width / 2,
		u1: mid + STREET_DOOR.width / 2,
		y0: GROUND,
		y1: GROUND + STREET_DOOR.height
	};
}

/** Where a house's street door may stand (#2892): on the piers between its windows, the middle ones first. */
function houseDoors(facade: 'house' | 'housewide', l: number, back: boolean): Span[] {
	const half = STREET_DOOR.width / 2;
	const from = (m: number) => Math.abs(m - l / 2) + (back === m < l / 2 ? 0.01 : 0);
	return housePiers(facade, l)
		.filter((m) => m - half >= 1 && m + half <= l - 1)
		.sort((p, q) => from(p) - from(q))
		.map((m) => ({ u0: m - half, u1: m + half, y0: GROUND, y1: GROUND + STREET_DOOR.height }));
}

/** How far in from its door a building keeps clear of the stair (m): a house's (#2892) is small. */
const approachOf = (p: Part) => (isHouse(p.facade) ? 2.2 : 3);

/** Is the inside of the doorway (3 m deep, or `deep`) clear of the core? */
function approachClear(frame: Frame, f: Facet, span: Span, deep = 3): boolean {
	for (const m of [span.u0, (span.u0 + span.u1) / 2, span.u1])
		for (const d of [0.5, deep / 2, deep]) {
			const p = along(f, m);
			const q: XZ = [p[0] - f.out[0] * d, p[1] - f.out[1] * d];
			if (nearCore(toLocal(frame, q), 0.6)) return false;
		}
	return true;
}

/**
 * The ground floor: shop units along the front when the building has
 * shopfronts and room for them, else an open lobby; a street door on every
 * side that faces a street.
 */
function groundFloor(
	rnd: Rnd,
	frame: Frame,
	part: Part,
	facets: readonly Facet[],
	ctx: PlanContext
): { plan: Plan; doors: DoorPlan[] } {
	const doors: DoorPlan[] = [];
	let plan: Plan = 'lobby';
	const fronts = facets
		.map((f, i) => ({ f, i, l: len(sub(f.b, f.a)) }))
		.filter((x) => x.f.street && (Math.abs(x.f.out[0]) > 0.999 || Math.abs(x.f.out[1]) > 0.999))
		.sort((p, q) => q.l - p.l);
	if (part.shops && fronts.length) {
		const { f, i, l } = fronts[0]!;
		const depth = range(rnd, 6, 8);
		const inward = (m: number, d: number): XZ => {
			const p = along(f, m);
			return [p[0] - f.out[0] * d, p[1] - f.out[1] * d];
		};
		// Bays clear of the core all the way back.
		const ok: number[] = [];
		for (let k = 0; (k + 1) * SHOP_BAY <= l; k++) {
			let clear = true;
			for (let m = k * SHOP_BAY; m <= (k + 1) * SHOP_BAY + 1e-6; m += 1.5)
				for (let d = 0; d <= depth + 1; d += 1)
					if (nearCore(toLocal(frame, inward(m, d)), 0.8)) clear = false;
			if (clear) ok.push(k);
		}
		// Group runs of bays into units of one to three.
		const units: [number, number][] = [];
		let k = 0;
		while (k < ok.length) {
			const n = 1 + Math.floor(rnd() * 3);
			let end = k;
			while (end + 1 < ok.length && end + 1 - k < n && ok[end + 1] === ok[end]! + 1) end++;
			units.push([ok[k]!, ok[end]!]);
			k = end + 1;
		}
		if (units.length) {
			plan = 'shops';
			const sides = new Set<number>();
			for (const [first, last] of units) {
				sides.add(first);
				sides.add(last + 1);
				const m0 = first * SHOP_BAY,
					m1 = (last + 1) * SHOP_BAY;
				const bay = first + Math.floor((last - first + 1) / 2);
				// The back wall, a door through to the lobby straight across from the street door.
				addWorldWall(ctx, 'unit', inward(m0, depth), inward(m1, depth), [
					(bay + 0.5) * SHOP_BAY - m0
				]);
				doors.push({ facet: i, span: doorSpanInBay(bay), shop: true });
			}
			for (const s of sides)
				addWorldWall(ctx, 'unit', inward(s * SHOP_BAY, SKIN), inward(s * SHOP_BAY, depth), []);
		}
	}
	// The lobby's own entrance on every street side the units leave free.
	for (const { f, i, l } of fronts) {
		if (doors.some((d) => d.facet === i)) continue;
		const candidates: Span[] = [];
		if (part.shops) {
			const bays = Math.floor(l / SHOP_BAY);
			const mid = Math.floor(bays / 2);
			for (let o = 0; o < bays; o++) {
				const k = mid + (o % 2 ? -1 : 1) * Math.ceil(o / 2);
				if (k >= 0 && k < bays) candidates.push(doorSpanInBay(k));
			}
		} else if (isHouse(part.facade)) {
			candidates.push(...houseDoors(part.facade, l, rnd() < 0.5));
		} else {
			for (const t of [0.5, 0.3, 0.7, 0.2, 0.8]) {
				const m = l * t;
				if (m - STREET_DOOR.width / 2 < 1.5 || m + STREET_DOOR.width / 2 > l - 1.5) continue;
				candidates.push({
					u0: m - STREET_DOOR.width / 2,
					u1: m + STREET_DOOR.width / 2,
					y0: GROUND,
					y1: GROUND + STREET_DOOR.height
				});
			}
		}
		// A short flat (a corner lobby's 5.35 m) cannot keep 1.5 m of wall either side of the
		// door: then the door stands centred, with whatever wall the side has left.
		if (!part.shops && !candidates.length && l >= STREET_DOOR.width + 2) {
			candidates.push({
				u0: l / 2 - STREET_DOOR.width / 2,
				u1: l / 2 + STREET_DOOR.width / 2,
				y0: GROUND,
				y1: GROUND + STREET_DOOR.height
			});
		}
		const span = candidates.find((c) => approachClear(frame, f, c, approachOf(part)));
		if (span) doors.push({ facet: i, span, shop: false });
	}
	// Street doors on the diagonals and round walls are left for later: every lot fronts a straight street.
	return { plan, doors };
}

/**
 * A walk-in pre-built building's street doors (#1381): one our size on each
 * of the model's doorways, given by its middle on the facade, on the facet
 * whose plane it lies in.
 */
function fixedDoors(
	facets: readonly Facet[],
	at: readonly (readonly [number, number])[]
): DoorPlan[] {
	return at.flatMap((c) => {
		const d = doorAt(facets, c, STREET_DOOR.width, GROUND + STREET_DOOR.height);
		return d ? [d] : [];
	});
}

/**
 * A door on the facet whose plane holds `c` (its middle), `width` wide, from
 * the ground floor up to `top`; null where no facet holds it whole.
 */
function doorAt(
	facets: readonly Facet[],
	c: readonly [number, number],
	width: number,
	top: number
): DoorPlan | null {
	const i = facets.findIndex((f) => {
		const l = len(sub(f.b, f.a));
		const u = ((c[0] - f.a[0]) * (f.b[0] - f.a[0]) + (c[1] - f.a[1]) * (f.b[1] - f.a[1])) / l;
		const off = (c[0] - f.a[0]) * f.out[0] + (c[1] - f.a[1]) * f.out[1];
		return Math.abs(off) < 0.01 && u > width / 2 && u < l - width / 2;
	});
	if (i < 0) return null;
	const m = len(sub([c[0], c[1]], facets[i]!.a));
	return {
		facet: i,
		span: { u0: m - width / 2, u1: m + width / 2, y0: GROUND, y1: top },
		shop: false
	};
}

/**
 * The city with a back door in each walk-in pre-built building (#1706): the
 * first of its model's own doorways (core/city/prefabs `PrefabEnter.back`)
 * that is clear of its stair core inside and has walkable ground outside, as
 * `backDoors` picks a generated building's, so none is a dead end (#1065).
 * Where its core, as its stream draws it, crosses the way in from every one,
 * the core is `turned` the other way when that clears one (#1742).
 * Chosen once on the city, so its inside (`openPrefabInterior`) and its shell
 * (render/city/build, which leaves that doorway's leaf out) read one record.
 * None with `deadEnds` (the kill switch). Last on the city: it reads the
 * ground, the props and the buildings round each.
 */
export function withPrefabBackDoors(layout: CityLayout): CityLayout {
	if (layout.deadEnds) return layout;
	const made = new Map<number, Building>();
	layout.buildings.forEach((b, id) => {
		const open = b.prefab?.open;
		if (!open || open.back) return;
		const proxy = openProxy(b);
		const facets = facetsOf(proxy.parts[0]!, streetTest(layout));
		// The frame its inside is planned in: the first draw of its own stream, as in interiorOf.
		const frameOf = (c: Building) => chooseFrame(c, seeded(interiorSeed(layout.seed, id))).frame;
		const clearIn = (frame: Frame) =>
			placedDoorways(b).find((d) => {
				const plan = doorAt(facets, d.at, d.width, d.top);
				if (!plan) return false;
				const f = facets[plan.facet]!;
				// A step in and room to turn (2.4 m): the model's doorway stays where it is, so the
				// cafe's side door, its one, faces its core 3.2 m in.
				return approachClear(frame, f, plan.span, 2.4) && outsideClear(layout, id, f, plan.span);
			});
		const frame = frameOf(proxy);
		const door = clearIn(frame);
		if (door) {
			made.set(id, { ...b, prefab: { ...b.prefab!, open: { ...open, back: [door] } } });
			return;
		}
		// None clear (#1742): the core the other way, where it fits so and that clears one.
		const turn = { ...open, turned: true as const };
		const turned = frameOf({ ...proxy, prefab: { ...proxy.prefab!, open: turn } });
		const other = turned.s !== frame.s ? clearIn(turned) : undefined;
		if (other) made.set(id, { ...b, prefab: { ...b.prefab!, open: { ...turn, back: [other] } } });
	});
	if (!made.size) return layout;
	return { ...layout, buildings: layout.buildings.map((b, id) => made.get(id) ?? b) };
}

/** How far a back door's ground outside keeps from a ground prop, by kind (m, times its size): a tree's canopy is wide, in a planter too. */
const PROP_CLEAR: Partial<Record<string, number>> = {
	car: 3,
	sedan: 3,
	van: 3.4,
	tree: 3.8,
	planter: 3.4
};

/** How far out from its wall a back door's ground is clear (m): two strides. */
const BACK_REACH = 2.4;
/**
 * The same where every gap round a building is narrower (#3315): the city's
 * narrowest gap between lots is 2 m (layout `split`), room for a pilot to walk.
 */
const NARROW_REACH = 1.9;

/**
 * Is the ground outside a doorway walkable (#1065)? Each point a step, a
 * stride and `reach` out, across the doorway and a hand past each side:
 * inside the locale's ground, off the hull, on ground level with the building's own,
 * not in another building (nor a part of its own), a ramp or the tram's
 * stairs, and clear of the cars, trees and planters laid there.
 */
export function outsideClear(
	layout: CityLayout,
	id: number,
	f: Facet,
	span: Span,
	reach = BACK_REACH
): boolean {
	// A pre-built building's parts stand on its seat (#1500), over the street-level lot it takes
	// (prefabCandidates): its ground is the street's.
	const b = layout.buildings[id]!;
	const base = b.prefab ? 0 : b.parts[0]!.y0;
	const near = outsideIndex(layout);
	const { ground } = localeOf(layout);
	for (const m of [span.u0 - 0.4, (span.u0 + span.u1) / 2, span.u1 + 0.4])
		for (const d of [0.3, 1.2, reach]) {
			const p = along(f, m);
			const x = p[0] + f.out[0] * d,
				z = p[1] + f.out[1] * d;
			if (x < ground.x0 + 2 || x > ground.x1 - 2 || z < ground.z0 + 2 || z > ground.z1 - 2)
				return false;
			if (layout.hull && inHull(layout.hull, x, z, 1)) return false;
			if (Math.abs(groundAt(layout, x, z) - base) > 0.05) return false;
			if (near.blocked.some((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1)) return false;
			for (const q of near.parts(x, z))
				if (
					q.y0 < base + 3 &&
					x > q.x0 - 0.05 &&
					x < q.x1 + 0.05 &&
					z > q.z0 - 0.05 &&
					z < q.z1 + 0.05
				)
					return false;
			for (const q of near.props(x, z)) {
				if (Math.abs(q.y - base) > 1) continue;
				const r = (PROP_CLEAR[q.kind] ?? 1) * Math.max(1, q.size);
				if (Math.hypot(q.x - x, q.z - z) < r) return false;
			}
		}
	return true;
}

/** What `outsideClear` looks through, bucketed on a grid once per city. */
interface OutsideIndex {
	readonly blocked: readonly Rect[];
	parts(x: number, z: number): readonly Part[];
	props(x: number, z: number): readonly CityLayout['props'][number][];
}

const OUTSIDE_CELL = 16;
const outsideIndexes = new WeakMap<CityLayout, OutsideIndex>();

function outsideIndex(layout: CityLayout): OutsideIndex {
	const got = outsideIndexes.get(layout);
	if (got) return got;
	const key = (cx: number, cz: number) => (cx + 4096) * 8192 + (cz + 4096);
	const cell = (v: number) => Math.floor(v / OUTSIDE_CELL);
	const parts = new Map<number, Part[]>();
	const props = new Map<number, CityLayout['props'][number][]>();
	const put = <T>(m: Map<number, T[]>, x0: number, x1: number, z0: number, z1: number, v: T) => {
		for (let cx = cell(x0); cx <= cell(x1); cx++)
			for (let cz = cell(z0); cz <= cell(z1); cz++) {
				const k = key(cx, cz);
				let list = m.get(k);
				if (!list) m.set(k, (list = []));
				list.push(v);
			}
	};
	for (const b of layout.buildings)
		for (const q of b.parts) put(parts, q.x0 - 1, q.x1 + 1, q.z0 - 1, q.z1 + 1, q);
	for (const q of layout.props ?? []) {
		const r = (PROP_CLEAR[q.kind] ?? 1) * Math.max(1, q.size);
		put(props, q.x - r, q.x + r, q.z - r, q.z + r, q);
	}
	const lv = levelsOf(layout);
	const none: never[] = [];
	const index: OutsideIndex = {
		blocked: [...lv.ramps, ...tramStairRects(lv.tram, 0.5)],
		parts: (x, z) => parts.get(key(cell(x), cell(z))) ?? none,
		props: (x, z) => props.get(key(cell(x), cell(z))) ?? none
	};
	outsideIndexes.set(layout, index);
	return index;
}

/** Is the way in from a doorway, 3 m deep, clear of the walls already on the floor (the shop units)? */
function clearOfWalls(walls: readonly Partition[], f: Facet, span: Span): boolean {
	for (const m of [span.u0, (span.u0 + span.u1) / 2, span.u1])
		for (const d of [0.5, 1.5, 3]) {
			const p = along(f, m);
			const q: XZ = [p[0] - f.out[0] * d, p[1] - f.out[1] * d];
			for (const w of walls) {
				const ab = sub(w.b, w.a);
				const l2 = ab[0] * ab[0] + ab[1] * ab[1] || 1;
				const t = Math.max(
					0,
					Math.min(1, ((q[0] - w.a[0]) * ab[0] + (q[1] - w.a[1]) * ab[1]) / l2)
				);
				const dx = q[0] - (w.a[0] + ab[0] * t),
					dz = q[1] - (w.a[1] + ab[1] * t);
				if (Math.hypot(dx, dz) < 0.6) return false;
			}
		}
	return true;
}

/** The salt of the back doors' own stream (#1065), so every other draw stays as it was. */
const BACK_SALT = 0x1065b0d5;

/**
 * Back and side doors (#1065): where the street doors leave a building only
 * one side to leave by, a plain service door on another wall with walkable
 * ground outside, the far side first, then the sides. Two where it has no
 * street door at all. From its own stream; none with `deadEnds` (the kill switch).
 * `reach`: how far out its ground is clear.
 */
function backDoors(
	layout: CityLayout,
	id: number,
	seed: number,
	frame: Frame,
	facets: readonly Facet[],
	doors: readonly DoorPlan[],
	walls: readonly Partition[],
	shops: boolean,
	reach = BACK_REACH
): DoorPlan[] {
	// A depot (#446) is its own prefab, roll-up doors and all.
	if (layout.deadEnds || layout.buildings[id]!.depot) return [];
	const sides = new Set(doors.map((d) => d.facet));
	const want = 2 - sides.size;
	if (want <= 0) return [];
	const rnd = seeded((seed ^ BACK_SALT) >>> 0);
	const front = doors.length ? facets[doors[0]!.facet]!.out : null;
	const stair = layout.officeStair?.building === id ? layout.officeStair.side : null;
	const isStairSide = (out: XZ) =>
		(stair === 'x0' && out[0] < -0.9) ||
		(stair === 'x1' && out[0] > 0.9) ||
		(stair === 'z0' && out[1] < -0.9) ||
		(stair === 'z1' && out[1] > 0.9);
	const candidates = facets
		.map((f, i) => ({ f, i, l: len(sub(f.b, f.a)) }))
		.filter(
			(x) =>
				!sides.has(x.i) &&
				!x.f.street &&
				!isStairSide(x.f.out) &&
				(Math.abs(x.f.out[0]) > 0.999 || Math.abs(x.f.out[1]) > 0.999) &&
				x.l >= STREET_DOOR.width + 2
		)
		// The far side first (a back door), then the sides; the longer wall first.
		.sort((p, q) => {
			const back = (x: typeof p) => (front ? -(x.f.out[0] * front[0] + x.f.out[1] * front[1]) : 0);
			return back(q) - back(p) || q.l - p.l;
		});
	const out: DoorPlan[] = [];
	const mirrored = rnd() >= 0.5;
	const ts = mirrored ? [0.5, 0.7, 0.3, 0.8, 0.2] : [0.5, 0.3, 0.7, 0.2, 0.8];
	const part = layout.buildings[id]!.parts[0]!;
	for (const { f, i, l } of candidates) {
		if (out.length >= want) break;
		// On a shop part every wall's street storey is shopfront: the door in a bay, as the lobby's is.
		const spans: Span[] = shops
			? Array.from({ length: Math.floor(l / SHOP_BAY) }, (_, k) => doorSpanInBay(k)).sort(
					(p, q) => Math.abs(p.u0 + p.u1 - l) - Math.abs(q.u0 + q.u1 - l)
				)
			: isHouse(part.facade)
				? houseDoors(part.facade, l, mirrored)
				: ts.map((t) => ({
						u0: l * t - STREET_DOOR.width / 2,
						u1: l * t + STREET_DOOR.width / 2,
						y0: GROUND,
						y1: GROUND + STREET_DOOR.height
					}));
		for (const span of spans) {
			if (span.u0 < 1 || span.u1 > l - 1) continue;
			if (!approachClear(frame, f, span, approachOf(part))) continue;
			if (!clearOfWalls(walls, f, span)) continue;
			if (!outsideClear(layout, id, f, span, reach)) continue;
			out.push({ facet: i, span, shop: false, back: true });
			break;
		}
	}
	return out;
}

// ---------------------------------------------------------------- party walls (#1065)

/** What a building's ground floor is, for a neighbour's party-wall doorway: its frame, walls and own doors. */
interface GroundInfo {
	readonly frame: Frame;
	readonly facets: readonly Facet[];
	/** The ground floor's walls when its doors are chosen (the shop units'). */
	readonly walls: readonly Partition[];
	/** Its own doors to the outside: street and back doors, not party ones. */
	readonly doors: readonly DoorPlan[];
}

const groundInfos = new WeakMap<CityLayout, Map<number, GroundInfo>>();

function groundInfoMap(layout: CityLayout): Map<number, GroundInfo> {
	let m = groundInfos.get(layout);
	if (!m) groundInfos.set(layout, (m = new Map()));
	return m;
}

/** Building `id`'s ground floor, planned as its inside plans it (its first slice), without party doors. */
function groundInfo(layout: CityLayout, id: number): GroundInfo {
	const m = groundInfoMap(layout);
	const got = m.get(id);
	if (got) return got;
	interiorOf(layout, lowered(layout.buildings[id]!), id, false).next();
	return m.get(id)!;
}

/** A wall two buildings share (#1065): my facet, theirs, and the stretch they share along the axis. */
interface Shared {
	readonly j: number;
	readonly mine: number;
	readonly theirs: number;
	readonly lo: number;
	readonly hi: number;
}

/** The facet's along-axis coordinate: x for a wall facing z, z for one facing x. */
const axisOf = (f: Facet): 0 | 1 => (Math.abs(f.out[0]) > 0.999 ? 1 : 0);

/** The buildings standing wall to wall with `id` at its ground floor, on the same ground. */
function sharedWalls(layout: CityLayout, id: number, me: GroundInfo): Shared[] {
	const b = layout.buildings[id]!;
	if (b.depot) return [];
	const lot = b.lot;
	const base = b.parts[0]!.y0;
	const out: Shared[] = [];
	layout.buildings.forEach((q, j) => {
		// A prefab (#1295) is sealed: no doorway through a party wall into it.
		if (j === id || q.depot || q.prefab || Math.abs(q.parts[0]!.y0 - base) > 0.01) return;
		const l = q.lot;
		if (l.x0 > lot.x1 + 0.1 || l.x1 < lot.x0 - 0.1 || l.z0 > lot.z1 + 0.1 || l.z1 < lot.z0 - 0.1)
			return;
		const them = groundInfo(layout, j);
		me.facets.forEach((f, mi) => {
			if (f.street || !(Math.abs(f.out[0]) > 0.999 || Math.abs(f.out[1]) > 0.999)) return;
			const ax = axisOf(f);
			const across = (1 - ax) as 0 | 1;
			them.facets.forEach((g, ti) => {
				if (f.out[0] * g.out[0] + f.out[1] * g.out[1] > -0.999) return;
				if (Math.abs(f.a[across] - g.a[across]) > 0.05) return;
				const lo = Math.max(Math.min(f.a[ax], f.b[ax]), Math.min(g.a[ax], g.b[ax]));
				const hi = Math.min(Math.max(f.a[ax], f.b[ax]), Math.max(g.a[ax], g.b[ax]));
				if (hi - lo >= PARTY_DOOR.width + 2) out.push({ j, mine: mi, theirs: ti, lo, hi });
			});
		});
	});
	return out;
}

/** A world stretch along a facet's axis as metres along the facet from its `a`. */
function spanOn(f: Facet, w0: number, w1: number): Span {
	const ax = axisOf(f);
	const dir = Math.sign(f.b[ax] - f.a[ax]) || 1;
	const m0 = (w0 - f.a[ax]) * dir,
		m1 = (w1 - f.a[ax]) * dir;
	return {
		u0: Math.min(m0, m1),
		u1: Math.max(m0, m1),
		y0: GROUND,
		y1: GROUND + PARTY_DOOR.height
	};
}

/** Is a doorway on this side of a party wall clear: its way in, and of the doors already in that wall? */
function partySideClear(g: GroundInfo, fi: number, span: Span): boolean {
	const f = g.facets[fi]!;
	if (!approachClear(g.frame, f, span) || !clearOfWalls(g.walls, f, span)) return false;
	return g.doors.every((d) => d.facet !== fi || d.span.u1 + 1 < span.u0 || span.u1 + 1 < d.span.u0);
}

/**
 * Where building `id` cuts its own party-wall doorway, if it needs one: when
 * its own doors are fewer than two, through the wall it shares with the
 * neighbour that has the most doors of its own (the longer wall on a tie),
 * the doorway as near the wall's middle as both sides keep clear. The same
 * from either side, so both buildings cut the one opening.
 */
function partyPick(
	layout: CityLayout,
	id: number,
	me: GroundInfo
): { readonly j: number; readonly w0: number; readonly w1: number } | null {
	if (me.doors.length >= 2) return null;
	const walls = sharedWalls(layout, id, me)
		.map((s) => ({ s, n: groundInfo(layout, s.j).doors.length }))
		.filter((x) => x.n > 0)
		.sort((p, q) => q.n - p.n || q.s.hi - q.s.lo - (p.s.hi - p.s.lo) || p.s.j - q.s.j);
	for (const { s } of walls) {
		const them = groundInfo(layout, s.j);
		for (const t of [0.5, 0.35, 0.65, 0.2, 0.8]) {
			const c = s.lo + (s.hi - s.lo) * t;
			const w0 = c - PARTY_DOOR.width / 2,
				w1 = c + PARTY_DOOR.width / 2;
			if (w0 < s.lo + 1 || w1 > s.hi - 1) continue;
			if (!partySideClear(me, s.mine, spanOn(me.facets[s.mine]!, w0, w1))) continue;
			if (!partySideClear(them, s.theirs, spanOn(them.facets[s.theirs]!, w0, w1))) continue;
			return { j: s.j, w0, w1 };
		}
	}
	return null;
}

/**
 * Building `id`'s party-wall doorways (#1065): its own, if it needs one, and
 * each neighbour's that opens into it. None with `deadEnds` (the kill switch).
 */
function partyDoors(layout: CityLayout, id: number, me: GroundInfo): DoorPlan[] {
	if (layout.deadEnds) return [];
	const out: DoorPlan[] = [];
	const shared = sharedWalls(layout, id, me);
	const add = (j: number, w0: number, w1: number) => {
		const s = shared.find((x) => x.j === j && x.lo <= w0 + 1e-6 && x.hi >= w1 - 1e-6);
		if (!s) return;
		const span = spanOn(me.facets[s.mine]!, w0, w1);
		if (out.some((d) => d.facet === s.mine && Math.abs(d.span.u0 - span.u0) < 1e-6)) return;
		out.push({ facet: s.mine, span, shop: false, party: j });
	};
	const mine = partyPick(layout, id, me);
	if (mine) add(mine.j, mine.w0, mine.w1);
	for (const j of new Set(shared.map((s) => s.j))) {
		const them = groundInfo(layout, j);
		const theirs = partyPick(layout, j, them);
		if (theirs && theirs.j === id) add(j, theirs.w0, theirs.w1);
	}
	return out;
}

/** A door up a storey on one floor (#996): its opening, the span it cuts in a facet, and the door. */
interface UpDoor {
	readonly opening: StoreyOpening;
	readonly facet: number;
	readonly span: Span;
	readonly door: StreetDoor;
}

/**
 * The openings in building `id`'s walls (core/city/openings) on one floor:
 * those in its part whose sill is its storey line, each where it falls on the
 * floor's facets. In the building's own frame (`base` under the world's).
 * A storey with no floor (a sealed crown, a double-height lobby's upper half)
 * opens none: its bridge keeps the closed door #866 drew.
 */
function storeyDoors(
	layout: CityLayout,
	id: number,
	base: number,
	slot: { readonly level: number; readonly part: number; readonly y: number },
	ceiling: number,
	facets: readonly Facet[]
): UpDoor[] {
	const out: UpDoor[] = [];
	for (const world of openingsOf(layout, id)) {
		if (world.part !== slot.part || Math.abs(world.y0 - base - slot.level * STOREY) > 0.01)
			continue;
		const o = { ...world, y0: world.y0 - base, y1: world.y1 - base };
		for (const [fi, f] of facets.entries()) {
			const on = openingOnFacet(o, f);
			if (!on) continue;
			const span: Span = { u0: on.u0, u1: on.u1, y0: slot.y, y1: Math.min(o.y1, ceiling) };
			out.push({
				opening: o,
				facet: fi,
				span,
				door: {
					a: along(f, on.u0),
					b: along(f, on.u1),
					out: f.out,
					y0: o.y0,
					y1: span.y1,
					shop: false,
					street: false,
					onto: o.onto
				}
			});
			break;
		}
	}
	return out;
}

/**
 * `walls` with whatever crosses `r` (on plan, a wall's thickness and a pilot's
 * width grown) cut out of it (#996): the way in from a door up a storey. The
 * lift's shaft is never cut. A piece left shorter than 0.3 m goes; a doorway
 * keeps its place along what is left of its wall.
 */
function clearOf(walls: readonly Partition[], r: Rect): Partition[] {
	const out: Partition[] = [];
	for (const w of walls) {
		if (w.kind === 'lift' || w.kind === 'house') {
			out.push(w);
			continue;
		}
		const g = grow(r, w.thickness / 2 + 0.3);
		const d = sub(w.b, w.a);
		// The segment's stretch inside the rect, by the slab method.
		let t0 = 0,
			t1 = 1;
		for (const [p, dp, lo, hi] of [
			[w.a[0], d[0], g.x0, g.x1],
			[w.a[1], d[1], g.z0, g.z1]
		] as const) {
			if (Math.abs(dp) < 1e-9) {
				if (p < lo || p > hi) t1 = -1;
				continue;
			}
			const ta = (lo - p) / dp,
				tb = (hi - p) / dp;
			t0 = Math.max(t0, Math.min(ta, tb));
			t1 = Math.min(t1, Math.max(ta, tb));
		}
		if (t1 - t0 <= 1e-6) {
			out.push(w);
			continue;
		}
		const l = len(d);
		for (const [m0, m1] of [
			[0, t0 * l],
			[t1 * l, l]
		] as const) {
			if (m1 - m0 < 0.3) continue;
			out.push({
				...w,
				a: lerp(w.a, w.b, m0 / l),
				b: lerp(w.a, w.b, m1 / l),
				gaps: w.gaps
					.filter((q) => q.from >= m0 - 1e-6 && q.to <= m1 + 1e-6)
					.map((q) => ({ ...q, from: q.from - m0, to: q.to - m0 }))
			});
		}
	}
	return out;
}

/** An inside wall given in world points (the shop units, laid off the facade). */
function addWorldWall(
	ctx: PlanContext,
	kind: Partition['kind'],
	a: XZ,
	b: XZ,
	doors: readonly number[]
) {
	const la = toLocal(ctx.frame, a),
		lb = toLocal(ctx.frame, b);
	const t = clipSegment(ctx.room, la, lb);
	if (!t) return;
	const total = len(sub(lb, la));
	const p = t[0] * total,
		q = t[1] * total;
	if (q - p < 0.3) return;
	const gaps: Gap[] = [];
	for (const d of doors) {
		const from = d - INNER_DOOR.width / 2 - p,
			to = d + INNER_DOOR.width / 2 - p;
		if (from >= 0.15 && to <= q - p - 0.15) gaps.push({ from, to, top: ctx.y + INNER_DOOR.height });
	}
	ctx.walls.push({
		kind,
		a: toWorld(ctx.frame, lerp(la, lb, t[0])),
		b: toWorld(ctx.frame, lerp(la, lb, t[1])),
		y0: ctx.y,
		y1: ctx.ceiling,
		thickness: PARTITION,
		gaps
	});
}

// ---------------------------------------------------------------- walls with holes

/**
 * The bridges' ends against facet `f` (#1531), as spans on it: from the deck's
 * underside to its rails' tops, across the deck. Heights on the building's own
 * ground, `base` under the world's.
 */
function bridgeEndSpans(ends: readonly BridgeEnd[], f: Facet, base: number): Span[] {
	const out: Span[] = [];
	for (const e of ends) {
		const on = openingOnFacet(e, f);
		if (!on) continue;
		const y = e.y0 - base;
		out.push({ u0: on.u0, u1: on.u1, y0: y - FOOTBRIDGE_DECK, y1: y + FOOTBRIDGE_RAIL.height });
	}
	return out;
}

/**
 * A facet's holes on one floor: the facade's panes (facade.ts) and, on the
 * ground floor, its street doors. A door inside a shopfront pane (or across
 * a double-height lobby's tall ones, #633) takes the panes' middle; the rest
 * stays glass.
 */
function perimeterWall(
	f: Facet,
	part: Part,
	y0: number,
	y1: number,
	doors: readonly Span[],
	lobby: boolean,
	/** Under a slanted roof (#714): the wall's top at a and at b. */
	slant: readonly [number, number] | null = null
): PerimeterWall {
	const l = len(sub(f.b, f.a));
	const toM = (u: number) => (u - f.u0) / f.uScale;
	const top = f.u0 + l * f.uScale;
	// Under a slant, every pane the city paints below the line, as far as the line
	// leaves room for (a pane it cuts across is cut there too, render/city/interior).
	const under = (r: Span) =>
		!slant ||
		Math.max(
			slant[0] + ((slant[1] - slant[0]) * r.u0) / l,
			slant[0] + ((slant[1] - slant[0]) * r.u1) / l
		) -
			r.y0 >
			MIN_PANE;
	// And only the panes the city paints at all: whole ones, under the wall's real
	// top at both their ends (#2246, core/city/facade underSlant), as core/city/glass keeps.
	const dir: XZ = [(f.b[0] - f.a[0]) / l, (f.b[1] - f.a[1]) / l];
	const wallTop = (s: number) => wallTopAt(part, f.a[0] + dir[0] * s, f.a[1] + dir[1] * s);
	const whole = (r: Span) => r.y1 <= Math.min(wallTop(r.u0), wallTop(r.u1)) + 1e-6;
	const panes = windowRects(part.facade, part.shops, f.u0, top, y0, y1, f.faceTop, lobby, f.uEnd)
		.map((r) => ({ u0: toM(r.u0), u1: toM(r.u1), y0: r.y0, y1: r.y1 }))
		.filter((r) => r.u1 - r.u0 > 0.05 && r.y1 - r.y0 > 0.05 && whole(r) && under(r));
	const holes: Span[] = [];
	const glass: Span[] = [];
	const overlaps = (p: Span, d: Span) => p.u0 < d.u1 && d.u0 < p.u1 && p.y0 < d.y1 && d.y0 < p.y1;
	const done = new Set<Span>();
	for (const p of panes) {
		const door = doors.find((d) => overlaps(p, d));
		if (!door) {
			holes.push(p);
			glass.push(p);
			continue;
		}
		if (done.has(door)) continue;
		done.add(door);
		// The door and the panes it takes (one in a shopfront bay; in a double-height
		// lobby's tall glass, #633, as many as it spans) make one hole, as tall as any.
		const group = panes.filter((q) => overlaps(q, door));
		const hole = {
			u0: Math.min(door.u0, ...group.map((q) => q.u0)),
			u1: Math.max(door.u1, ...group.map((q) => q.u1)),
			y0: Math.min(door.y0, ...group.map((q) => q.y0)),
			y1: Math.max(door.y1, ...group.map((q) => q.y1))
		};
		holes.push(hole);
		if (door.u0 > hole.u0) glass.push({ ...hole, u1: door.u0 });
		if (hole.u1 > door.u1) glass.push({ ...hole, u0: door.u1 });
		if (hole.y1 > door.y1) glass.push({ u0: door.u0, u1: door.u1, y0: door.y1, y1: hole.y1 });
	}
	for (const d of doors) if (!panes.some((p) => overlaps(p, d))) holes.push(d);
	return { ...f, y0, y1, holes, glass, doors: [...doors], ...(slant ? { top: slant } : {}) };
}

/**
 * A wall's top at its two ends under a vault (#714): where the roof's
 * underside meets its inside face, SKIN in from the facade.
 */
function slantOf(f: Facet, v: Vault): [number, number] {
	const at = (p: XZ) =>
		ceilingAt({ ceiling: 0, vault: v }, p[0] - f.out[0] * SKIN, p[1] - f.out[1] * SKIN);
	return [at(f.a), at(f.b)];
}

/**
 * How far a drawn pane runs on past its opening into the frame round it, m
 * (#933): under every mullion, transom and floor band, so the edge the city's
 * shader clears (the opening, to the pixel) always has glass behind it. Less
 * than half the narrowest frame (a curtain wall's 0.2 m mullion), so two panes
 * either side of one never meet.
 */
export const PANE_OVERLAP = 0.08;
/**
 * How far in from the facade a pane stands, m (#933): in front of its
 * opening's reveals and the slab's edge (0.02 in), so nothing the facade
 * leaves clear is seen past the glass, untinted. It was 0.06, behind them:
 * slivers of reveal down every mullion and the slab's edge bare under the
 * floor bands, and at a slant, through.
 */
export const PANE_DEPTH = 0.012;
/** Where an opening's reveals (jambs, head, sill) start in from the facade, m: and the slab's edge (slabBoxes). */
export const REVEAL_FRONT = 0.02;

/**
 * Where a wall's pane is drawn (#933): its glass grown by PANE_OVERLAP into the
 * frame on every side, never past the wall's ends, nor into a doorway or the
 * next piece of the same opening beside it. A pane the ceiling cuts runs on
 * up to the next floor: the city's shader glazes a curtain wall (and fins)
 * from its floor band to the next one, past the ceiling, and that strip, in
 * front of the slab's edge, needs its glass too. Not under a slanted roof (#714), whose underside closes the top.
 * `below`: a storey under this one, whose panes run up to this floor's line.
 */
export function paneQuad(w: PerimeterWall, p: Span, below = false): Span {
	const l = len(sub(w.b, w.a));
	const e = 1e-6;
	// A side against a doorway, or against the next piece of the same opening
	// (the glass either side of a door and over it), stays put: no frame there.
	// Toward any other pane, half the frame between at most: they never meet.
	const others = w.glass.filter((d) => d !== p);
	const overU = (d: Span) => d.y0 < p.y1 - e && p.y0 < d.y1 - e;
	const overY = (d: Span) => d.u0 < p.u1 - e && p.u0 < d.u1 - e;
	const reach = (gaps: number[]) =>
		gaps.reduce((r, g) => (g < -e ? r : Math.min(r, g < 1e-3 ? 0 : g / 2)), PANE_OVERLAP);
	const left = reach([...w.doors, ...others].filter(overU).map((d) => p.u0 - d.u1));
	const right = reach([...w.doors, ...others].filter(overU).map((d) => d.u0 - p.u1));
	const down = reach([...w.doors, ...others].filter(overY).map((d) => p.y0 - d.y1));
	const up = reach([...w.doors, ...others].filter(overY).map((d) => d.y0 - p.y1));
	const cut = !w.top && p.y1 >= w.y1 - 1e-3 && up === PANE_OVERLAP;
	// A pane down to its floor's line over another storey (the glass beside a bridge
	// door, #1250) stops there: the storey below's pane runs up through the slab to
	// that line (`cut`), and reaching on down past it, the two lay in one plane and fought.
	const onFloor = below && p.y0 <= w.y0 + e;
	return {
		u0: Math.max(0, p.u0 - left),
		u1: Math.min(l, p.u1 + right),
		y0: onFloor ? p.y0 : p.y0 - down,
		y1: cut ? Math.max(p.y1 + up, w.y1 + SLAB) : p.y1 + up
	};
}

/** A pane cut down by a slanted roof to less than this (m) is left out, wall (#714). */
const MIN_PANE = 0.2;

// ---------------------------------------------------------------- stairs

const TREAD = STAIR.tread;
/** An open well's flights (#409) go half a storey each, round a half landing. */
const WELL_RISERS = 10;

/** A rail stands this far off the edge it guards. */
export const RAIL_OFF = 0.06;

/** A plan rectangle in the frame, in the world. */
const planRect = (frame: Frame, r: { a0: number; a1: number; b0: number; b1: number }) =>
	rectToWorld(frame, r.a0, r.a1, r.b0, r.b1);

/** How many flights a level's gap takes: one a storey. */
const flightsIn = (y0: number, y1: number) => Math.max(1, Math.round((y1 - y0) / STOREY));

/**
 * The open stair (#533), from the street to the top floor or on up to the
 * roof: one straight flight a storey, by turns up the front lane (+a) and
 * the back one (-a), counted from the top so the last always comes up the
 * front lane to the far landing, where the headhouse's door is. At a level
 * with no floor (a double-height lobby's missing one) the flights turn on a
 * landing of their own.
 *
 * Each floor it comes up to has a hole over the lane coming up, the next
 * flight standing on the floor beside it. Rails: both sides of every flight,
 * sloping with it; on every floor, across the dead end (where no flight comes
 * or goes) and along the hole's outer side, where the flight falls away; at
 * the top, where none goes on up, along its inner side too, so the floor
 * beside the hole is a way round it (in the headhouse, to the lift).
 */
function stairOf(
	frame: Frame,
	levels: readonly number[],
	floorYs: readonly number[],
	lift: boolean,
	roofLevel: boolean
): Stair {
	const P = STAIR_PLAN;
	const H = P.hole;
	const flights: Flight[] = [];
	const landings: Landing[] = [];
	const rails: Rail[] = [];
	const holes: { y: number; rect: Rect }[] = [];
	const boxes: Box[] = [];
	const at = (a: number, b: number) => toWorld(frame, [a, b]);
	const level = (a0: number, b0: number, a1: number, b1: number, y: number): Rail => ({
		a: at(a0, b0),
		b: at(a1, b1),
		y0: y,
		y1: y,
		height: RAIL
	});
	const total = levels.slice(1).reduce((n, y, k) => n + flightsIn(levels[k]!, y), 0);
	/** Flight j goes +a up the front lane, or -a up the back one: the last always +a. */
	const up = (j: number) => (total - 1 - j) % 2 === 0;
	const laneOf = (j: number) => (up(j) ? P.front : P.back);
	let j = 0;
	for (let k = 0; k + 1 < levels.length; k++) {
		const y0 = levels[k]!,
			y1 = levels[k + 1]!;
		const n = flightsIn(y0, y1);
		for (let s = 0; s < n; s++, j++) {
			const ya = y0 + ((y1 - y0) * s) / n,
				yb = y0 + ((y1 - y0) * (s + 1)) / n;
			const lane = laneOf(j);
			const mb = (lane.b0 + lane.b1) / 2;
			const [fa, ta] = up(j) ? [H.a0, H.a1] : [H.a1, H.a0];
			const f: Flight = {
				from: at(fa, mb),
				to: at(ta, mb),
				width: STAIR.lane,
				y0: ya,
				y1: yb,
				steps: STAIR.risers,
				open: true
			};
			flights.push(f);
			boxes.push(...stepBoxes(f, [-1, 1]));
			// Beside it, sloping with it: foot on the first tread, up to the head.
			const rise = (yb - ya) / STAIR.risers;
			for (const b of [lane.b0 + RAIL_OFF, lane.b1 - RAIL_OFF])
				rails.push({ a: at(fa, b), b: at(ta, b), y0: ya + rise, y1: yb, height: RAIL });
		}
		const into = j - 1;
		if (!floorYs.some((y) => Math.abs(y - y1) < 1e-6)) {
			// No floor here: a landing of its own at the end it turns at, its three open sides railed.
			const end = up(into) ? P.far : P.near;
			const r = planRect(frame, { a0: end.a0, a1: end.a1, b0: H.b0, b1: H.b1 });
			landings.push({ ...r, y: y1 });
			boxes.push(rectBox(r, y1 - SLAB, y1));
			const outer = up(into) ? end.a1 - RAIL_OFF : end.a0 + RAIL_OFF;
			const inner = up(into) ? end.a0 : end.a1;
			for (const r of [
				level(inner, H.b0 + RAIL_OFF, outer, H.b0 + RAIL_OFF, y1),
				level(outer, H.b0 + RAIL_OFF, outer, H.b1 - RAIL_OFF, y1),
				level(outer, H.b1 - RAIL_OFF, inner, H.b1 - RAIL_OFF, y1)
			]) {
				rails.push(r);
				boxes.push(...railBoxes(r));
			}
			continue;
		}
		// The floor this gap comes up to: a hole in it over the lane coming up, railed round.
		const goesOn = j < total;
		const inUp = up(into);
		const lane = laneOf(into);
		holes.push({ y: y1, rect: planRect(frame, { a0: H.a0, a1: H.a1, b0: lane.b0, b1: lane.b1 }) });
		const roof = !goesOn && y1 === levels.at(-1) && roofLevel;
		const active = inUp ? H.a1 : H.a0;
		const dead = inUp ? H.a0 - RAIL_OFF : H.a1 + RAIL_OFF;
		const outer = inUp ? lane.b0 - RAIL_OFF : lane.b1 + RAIL_OFF;
		const inner = inUp ? lane.b1 + RAIL_OFF : lane.b0 - RAIL_OFF;
		const round: Rail[] = [
			// The dead end: across the hole, and on across the lane going on up,
			// under its head, where the floor runs on under the flight.
			goesOn
				? level(dead, H.b0 - RAIL_OFF, dead, H.b1 + RAIL_OFF, y1)
				: level(dead, outer, dead, inner, y1)
		];
		// The hole's outer side, where the flight falls away (on the roof the headhouse's wall stands there).
		if (!roof) round.push(level(dead, outer, active, outer, y1));
		// Its inner side at the top, where no flight goes on up beside it: the floor runs on there.
		if (!goesOn) round.push(level(dead, inner, active, inner, y1));
		for (const r of round) {
			rails.push(r);
			boxes.push(...railBoxes(r));
		}
	}
	const mid = (P.near.a0 + CORE.a) / 2;
	return {
		core: rectToWorld(frame, -CORE.a, CORE.a, CORE.b0, CORE.b1),
		door: at(mid, CORE.b0 - 0.8),
		levels,
		flights,
		landings,
		rails,
		hole: stairHole(frame),
		holes,
		shaft: lift ? planRect(frame, { ...P.shaft, b0: CORE.b0, b1: CORE.b1 }) : null,
		boxes
	};
}

/** Does building `b` (on its own ground) have a lift (#465)? lifts.ts `hasLift`, without the import. */
const liftIn = (b: Building) => b.parts.at(-1)!.y1 - b.parts[0]!.y0 >= ROOF_ACCESS_FROM - 1e-6;

/** A guard rail's height over what it stands on, and its bar's thickness. */
export const RAIL = 1.05;
const RAIL_THICK = 0.08;

/** A level rail's collision: one thin wall, its full height. */
export function railBoxes(r: Rail): Box[] {
	return [wallBox(r.a, r.b, RAIL_THICK, Math.min(r.y0, r.y1), Math.max(r.y0, r.y1) + r.height)];
}

/**
 * A flight's collision. What a foot stands on is the walk surface every flight
 * shares (core/world/flight, #533, #992): a ramp of slices a few centimetres
 * high, so a pilot climbs it smoothly, not a riser at a jolt. On an open
 * flight, a rail's worth of wall over each tread along the sides `rails` names
 * (-1 and 1: either edge), where its rail is drawn: RAIL_OFF in from the edge
 * (#1089; it stood on the edge, so the body went that far into the rail).
 */
export function stepBoxes(f: Flight, rails: readonly (-1 | 1)[] = []): Box[] {
	const d = sub(f.to, f.from);
	const run = len(d);
	const dir: XZ = [d[0] / run, d[1] / run];
	const side: XZ = [-dir[1], dir[0]];
	const tread = run / (f.steps - 1);
	const rise = (f.y1 - f.y0) / f.steps;
	const at = (m: number, s: number): XZ => [
		f.from[0] + dir[0] * m + side[0] * s,
		f.from[1] + dir[1] * m + side[1] * s
	];
	const out: Box[] = walkSurface(f);
	for (let i = 0; i < f.steps - 1; i++) {
		const top = f.y0 + (i + 1) * rise;
		for (const s of rails)
			out.push(
				wallBox(
					at(i * tread, s * (f.width / 2 - RAIL_OFF)),
					at((i + 1) * tread, s * (f.width / 2 - RAIL_OFF)),
					RAIL_THICK,
					top,
					top + RAIL
				)
			);
	}
	return out;
}

/**
 * The lift's shaft (#465) on one floor: front and back run its full length,
 * the ends stand between them, so each corner is filled once (#311). Floor to
 * ceiling: the slab runs on over it, and inside it is the car (#571). Its
 * doorway is cut through the inner end, onto the near landing, and its doors
 * are #420's shutters, drawn on that end's face.
 */
function liftWalls(frame: Frame, y0: number, y1: number): Partition[] {
	const w = (a: XZ, b: XZ, gaps: Gap[] = []): Partition => ({
		kind: 'lift',
		a: toWorld(frame, a),
		b: toWorld(frame, b),
		y0,
		y1,
		thickness: CORE_WALL,
		gaps
	});
	const t = CORE_WALL / 2;
	const { a0, a1 } = STAIR_PLAN.shaft;
	const end0 = CORE.b0 + 2 * t;
	return [
		w([a0, CORE.b0 + t], [a1, CORE.b0 + t]),
		w([a0, CORE.b1 - t], [a1, CORE.b1 - t]),
		w([a0 + t, end0], [a0 + t, CORE.b1 - 2 * t]),
		w([a1 - t, end0], [a1 - t, CORE.b1 - 2 * t], [liftDoorway(end0, y0)])
	];
}

/** The lift's doorway (#571) in its shaft's inner end, a wall that starts across the core at `end0`. */
function liftDoorway(end0: number, y0: number): Gap {
	const mid = (CORE.b0 + CORE.b1) / 2;
	return {
		from: mid - LIFT_DOOR.width / 2 - end0,
		to: mid + LIFT_DOOR.width / 2 - end0,
		top: y0 + LIFT_DOOR.height
	};
}

/**
 * Where two inside walls meet, make them meet once (#311). Every plan lays
 * its walls centre line to centre line, so a wall running into another
 * poked half its thickness into it, and two walls ending at one corner
 * overlapped inside it and left a notch outside. Here a wall that ends on
 * another's side stops at its face (a T), and at a corner (an L) one wall
 * runs on to the other's outer face while the other stops at its inner one.
 * Walls run along x or z; a slanted one is left as it is.
 */
export function joinWalls(walls: readonly Partition[]): Partition[] {
	const eps = 1e-6;
	interface Run {
		/** 0: along x, 1: along z. */
		axis: 0 | 1;
		/** The other coordinate: the centre line. */
		at: number;
		lo: number;
		hi: number;
		t: number;
	}
	const runs: (Run | null)[] = walls.map((w) => {
		const axis: 0 | 1 | null =
			Math.abs(w.a[1] - w.b[1]) < eps ? 0 : Math.abs(w.a[0] - w.b[0]) < eps ? 1 : null;
		if (axis === null) return null;
		return {
			axis,
			at: w.a[axis === 0 ? 1 : 0],
			lo: Math.min(w.a[axis], w.b[axis]),
			hi: Math.max(w.a[axis], w.b[axis]),
			t: w.thickness / 2
		};
	});
	/** Does `w`'s end at `end` (its coordinate along w) stand on `v`'s centre band and within its run? */
	const endsOn = (w: Run, end: number, v: Run) =>
		Math.abs(end - v.at) <= v.t + eps && w.at >= v.lo - eps && w.at <= v.hi + eps;
	/** Does another wall carry wall `i`'s line on from its end at `end`? */
	const continues = (i: number, end: number) => {
		const w = runs[i]!;
		return runs.some(
			(r, k) =>
				r &&
				k !== i &&
				r.axis === w.axis &&
				Math.abs(r.at - w.at) < eps &&
				(Math.abs(r.lo - end) < eps || Math.abs(r.hi - end) < eps)
		);
	};
	// New end positions, along each wall's own axis, by wall: [lo, hi].
	const ends = runs.map((r) => (r ? [r.lo, r.hi] : null));
	const set = (i: number, which: 0 | 1, value: number) => {
		const e = ends[i]!;
		e[which] = value;
	};
	for (let i = 0; i < runs.length; i++)
		for (let j = 0; j < runs.length; j++) {
			const w = runs[i],
				v = runs[j];
			if (!w || !v || i === j || w.axis === v.axis) continue;
			if (walls[i]!.y1 <= walls[j]!.y0 || walls[j]!.y1 <= walls[i]!.y0) continue;
			for (const which of [0, 1] as const) {
				const end = which ? w.hi : w.lo;
				if (!endsOn(w, end, v)) continue;
				// Which way w runs from this end: into the wall's own length.
				const inward = which ? -1 : 1;
				const vEnd =
					Math.abs(v.lo - w.at) <= w.t + eps ? 0 : Math.abs(v.hi - w.at) <= w.t + eps ? 1 : -1;
				if (vEnd >= 0 && endsOn(v, vEnd ? v.hi : v.lo, w)) {
					// An L. If either wall goes on past the corner in a wall of its own
					// line, the other is a T into it; else the wall listed first runs
					// to the outer face and the other stops at its inner one.
					const wOn = continues(i, end),
						vOn = continues(j, vEnd ? v.hi : v.lo);
					if (wOn && !vOn) continue;
					if (vOn || i > j) set(i, which, v.at + inward * v.t);
					else set(i, which, v.at - inward * v.t);
				} else set(i, which, v.at + inward * v.t);
			}
		}
	return walls.map((w, i) => {
		const r = runs[i],
			e = ends[i];
		if (!r || !e) return w;
		const axis = r.axis;
		const aIsLo = w.a[axis] <= w.b[axis];
		const [na, nb] = aIsLo ? [e[0]!, e[1]!] : [e[1]!, e[0]!];
		const shift = Math.abs(na - w.a[axis]);
		const moved = aIsLo ? na - w.a[axis] : w.a[axis] - na;
		const l = Math.abs(nb - na);
		const point = (m: number): XZ => (axis === 0 ? [m, r.at] : [r.at, m]);
		if (shift < eps && Math.abs(nb - w.b[axis]) < eps) return w;
		return {
			...w,
			a: point(na),
			b: point(nb),
			gaps: w.gaps
				.map((g) => ({ ...g, from: g.from - moved, to: g.to - moved }))
				.filter((g) => g.from >= 0 && g.to <= l)
		};
	});
}

/** The hole a floor leaves for the stair (#533): the flights' run, both lanes. */
function stairHole(frame: Frame): Rect {
	return planRect(frame, STAIR_PLAN.hole);
}

// ---------------------------------------------------------------- collision

function wallBoxesWithGaps(
	a: XZ,
	b: XZ,
	thick: number,
	y0: number,
	y1: number,
	gaps: readonly { from: number; to: number; top: number }[],
	shift: XZ = [0, 0]
): Box[] {
	const l = len(sub(b, a));
	const at = (m: number): XZ => {
		const p = lerp(a, b, m / l);
		return [p[0] + shift[0], p[1] + shift[1]];
	};
	const out: Box[] = [];
	let m = 0;
	for (const g of [...gaps].sort((p, q) => p.from - q.from)) {
		if (g.from - m > 0.01) out.push(wallBox(at(m), at(g.from), thick, y0, y1));
		if (y1 - g.top > 0.01) out.push(wallBox(at(g.from), at(g.to), thick, g.top, y1));
		m = g.to;
	}
	if (l - m > 0.01) out.push(wallBox(at(m), at(l), thick, y0, y1));
	return out;
}

export function floorBoxes(
	floor: Omit<Floor, 'boxes'>,
	roof: boolean,
	wells: { readonly floor: readonly Rect[]; readonly ceiling: readonly Rect[] }
): Box[] {
	const out: Box[] = [];
	const surface = inset(floor.outline, REVEAL_FRONT);
	const bottom = floor.level === 0 ? 0 : floor.y - SLAB;
	for (const piece of minusRects(surface, [floor.floorHole, ...wells.floor]))
		out.push(...slabBoxes(piece, bottom, floor.y));
	// A vault (#714) is the roof's underside, out of a jump's reach: no flat lid under it.
	if (roof && !floor.vault)
		for (const piece of minusRects(surface, [floor.ceilingHole, ...wells.ceiling]))
			out.push(...slabBoxes(piece, floor.ceiling, floor.ceiling + SLAB));
	for (const w of floor.perimeter) {
		// Between the inside face and the facade, solid but for the doors.
		const half = SKIN / 2;
		out.push(
			...wallBoxesWithGaps(
				w.a,
				w.b,
				SKIN,
				w.y0,
				w.y1,
				w.doors.map((d) => ({ from: d.u0, to: d.u1, top: d.y1 })),
				[-w.out[0] * half, -w.out[1] * half]
			)
		);
	}
	for (const w of floor.walls)
		out.push(...wallBoxesWithGaps(w.a, w.b, w.thickness, w.y0, w.y1, w.gaps));
	for (const [x, z] of floor.columns)
		out.push(
			rectBox(
				{ x0: x - 0.3, x1: x + 0.3, z0: z - 0.3, z1: z + 0.3 },
				floor.y,
				// Under a vault (#714), up to the roof's underside.
				Math.max(floor.ceiling, ceilingAt(floor, x, z))
			)
		);
	return out;
}

// ---------------------------------------------------------------- lights

function lightsFor(
	frame: Frame,
	room: readonly XZ[],
	walls: readonly Partition[],
	columns: readonly XZ[] = []
): Rect[] {
	// A column's square on plan (0.3 m each way, columnBoxes) in the room's frame, and a hair.
	const posts = columns.map((c) => toLocal(frame, c));
	const onColumn = (a: number, b: number) =>
		posts.some(
			(c) => Math.abs(c[0] - a) < 0.7 + 0.3 + 0.02 && Math.abs(c[1] - b) < 0.3 + 0.3 + 0.02
		);
	const { a0, a1, b0, b1 } = bounds(room);
	const edge = inset(room, 0.9);
	if (edge.length < 3) return [];
	const out: Rect[] = [];
	const step = 4.8;
	// Each wall in the room's frame, once for all the lights tried (#4032).
	const lines = walls.map((w) => {
		const la = toLocal(frame, w.a),
			lb = toLocal(frame, w.b);
		const d = sub(lb, la);
		return { la, lb, d, l2: d[0] * d[0] + d[1] * d[1] };
	});
	const onWall = (p: XZ) =>
		lines.some(({ la, lb, d, l2 }) => {
			const t = Math.max(0, Math.min(1, ((p[0] - la[0]) * d[0] + (p[1] - la[1]) * d[1]) / l2));
			return len(sub(p, lerp(la, lb, t))) < 0.9;
		});
	for (let a = Math.ceil(a0 / step) * step - step / 2; a < a1; a += step)
		for (let b = Math.ceil(b0 / step) * step - step / 2; b < b1; b += step) {
			const p: XZ = [a, b];
			// Never through a column (#971 S6: only the centre was kept off the walls).
			if (!insideConvex(edge, p) || nearCore(p, 0.4) || onWall(p) || onColumn(a, b)) continue;
			out.push(rectToWorld(frame, a - 0.7, a + 0.7, b - 0.3, b + 0.3));
		}
	return out;
}

// ---------------------------------------------------------------- the building

function partTop(p: Part): number {
	return p.shape === 'wedge' && p.slope ? p.y1 - p.slope.drop : p.y1;
}

export function interiorFor(layout: CityLayout, id: number): Interior {
	const steps = interiorBuild(layout, id);
	for (;;) {
		const r = steps.next();
		if (r.done) return r.value;
	}
}

/**
 * One building's inside, built a slice at a time (#410): each `next()` plans
 * one floor, or lays out one floor's collision, so a caller can spread a tall
 * tower over several frames. Draining it is `interiorFor`, the same inside to
 * the bit: the slices take the same seeded stream in the same order.
 *
 * The slice after the ground floor yields the building's street doors (in the
 * world's frame); every other slice yields null.
 */
export function* interiorBuild(
	layout: CityLayout,
	id: number
): Generator<readonly StreetDoor[] | null, Interior, void> {
	const inside = yield* buildingInside(layout, id);
	// The city's TV switch (#1059) on each of its insides (#1980), where its floors are planned.
	return layout.tvs === false ? { ...inside, tvs: false } : inside;
}

function* buildingInside(
	layout: CityLayout,
	id: number
): Generator<readonly StreetDoor[] | null, Interior, void> {
	const b = layout.buildings[id];
	if (!b)
		throw new RangeError(`No building ${id} in the city (0 to ${layout.buildings.length - 1})`);
	// A pre-built building you can walk into (#1381): the inside of its body, its doors the model's.
	if (b.prefab?.open && isHomeId(b.prefab.id)) {
		// The Earth town's homes (#2912): as their models were measured, every slice at once.
		const inside = homeInterior(b, b.prefab.id, id, interiorSeed(layout.seed, id));
		yield inside.doors;
		return inside;
	}
	if (b.prefab?.open) return yield* openPrefabInterior(layout, b, id, b.prefab.open);
	// A pre-built building (#1295): sealed, no door and no inside, its walls the model's.
	if (b.prefab) {
		const inside = sealedInterior(b, id);
		yield inside.doors;
		return inside;
	}
	// A depot's bunker (#1074): its own blockhouse and room, every slice at once.
	if (b.bunker) {
		const inside = bunkerInterior(layout, id);
		yield inside.doors;
		return inside;
	}
	// On a terrace (#297): laid out on its own ground, as on the street, then
	// raised onto the terrace, so its street doors open at the terrace's level
	// and its windows stay where the facade (measured from that ground) paints them.
	const base = b.parts[0]!.y0;
	const steps = interiorOf(layout, lowered(b), id);
	let r = steps.next();
	while (!r.done) {
		yield r.value && base
			? r.value.map((d) => ({ ...d, y0: d.y0 + base, y1: d.y1 + base }))
			: r.value;
		r = steps.next();
	}
	const inside = base ? raised(r.value, base) : r.value;
	// The roof's machinery (roofs.ts) is the city's, in the world's frame: a pilot up there runs into it.
	if (!inside.roof) return inside;
	return {
		...inside,
		roof: { ...inside.roof, boxes: [...inside.roof.boxes, ...roofKit(layout, b)] }
	};
}

/** A walk-in pre-built building as its inside is planned (#1381): its body alone, sealed to the roof (the prefab kept: no roof access), no shopfronts. */
function openProxy(b: Building): Building {
	return { ...b, parts: [{ ...b.parts.at(-1)!, shops: false }] };
}

/**
 * A walk-in pre-built building's inside (#1381, core/city/prefabs OPEN_PREFABS):
 * planned as any building's, but of its body alone (its last part: the model's
 * outer walls' faces), its street doors where the model's doorways are, its
 * back door one of the model's own (#1706, `withPrefabBackDoors`) and no party
 * doorway (the model's walls have none), and its
 * top floor's ceiling the model's own where that is not a storey's. No way onto
 * the roof: the model's roof has no headhouse. Its floors stand in the body.
 * The model's walls are the inside's walls (render/city/interior draws no
 * perimeter of its own for it).
 */
function* openPrefabInterior(
	layout: CityLayout,
	b: Building,
	id: number,
	open: PrefabOpen
): Generator<readonly StreetDoor[] | null, Interior, void> {
	const body = b.parts.length - 1;
	const inside = yield* interiorOf(layout, openProxy(b), id, false, open);
	// Never a home's flats (#1290): a bank or a cafe, whatever the coin said for the lot.
	const rest: Interior = { ...inside, floors: inside.floors.map((f) => ({ ...f, part: body })) };
	delete (rest as { home?: true }).home;
	return rest;
}

/**
 * Whether an inside has anything in it to draw, furnish or walk (#1380): a
 * sealed building's (a prefab or landmark tower, `sealedInterior`) has no
 * floor at all. Every view or plan that indexes `floors` by a floor number
 * asks this first, or checks the number against `floors.length`.
 */
export const hasFloors = (inside: Interior): boolean => inside.floors.length > 0;

/**
 * A sealed building's inside (#1295, a prefab, core/city/prefabs): none. No
 * floor, no stair, no street door, no roof exit: it is a solid of its parts,
 * which the city's boxes already hold, and a pilot on its roof stands on its
 * top part as on any roof, coming down the way a Veritech took them up.
 */
export function sealedInterior(b: Building, id: number): Interior {
	const top = b.parts.at(-1)!;
	const at: XZ = [(top.x0 + top.x1) / 2, (top.z0 + top.z1) / 2];
	const none: Rect = { x0: at[0], x1: at[0], z0: at[1], z1: at[1] };
	return {
		id,
		seed: id,
		floors: [],
		stair: {
			core: none,
			door: at,
			levels: [],
			flights: [],
			landings: [],
			rails: [],
			hole: none,
			holes: [],
			shaft: null,
			boxes: []
		},
		doors: [],
		wells: [],
		roof: null
	};
}

/** streetDoorsOf once per building of a layout (#3113). */
const doorsMade = new WeakMap<CityLayout, Map<number, readonly StreetDoor[]>>();

/**
 * A building's street doors (#410, #420), without building the rest of its
 * inside: only its ground floor is planned. The same doors `interiorFor` gives.
 * Planned once per layout (#3113): the dressing, the alleys and the glass each
 * ask for every building's as a city is built.
 */
export function streetDoorsOf(layout: CityLayout, id: number): readonly StreetDoor[] {
	let made = doorsMade.get(layout);
	if (!made) doorsMade.set(layout, (made = new Map()));
	let doors = made.get(id);
	if (!doors) made.set(id, (doors = planStreetDoors(layout, id)));
	return doors;
}

function planStreetDoors(layout: CityLayout, id: number): readonly StreetDoor[] {
	const steps = interiorBuild(layout, id);
	for (;;) {
		const r = steps.next();
		if (r.done) return r.value.doors;
		if (r.value) return r.value;
	}
}

/**
 * The boxes of what roofs.ts stood on a building's top roof: every kind
 * core/city/solids gives the roof exit (`by: 'roof'`), its machinery, dome,
 * skylight, bushes and beacon posts. Not the rails or the headhouse, which
 * the roof exit builds itself.
 */
function roofKit(layout: CityLayout, b: Building): Box[] {
	const top = b.parts.at(-1)!;
	const out: Box[] = [];
	for (const p of layout.props) {
		if (Math.abs(p.y - top.y1) > 1e-6) continue;
		if (p.x < top.x0 || p.x > top.x1 || p.z < top.z0 || p.z > top.z1) continue;
		const rule = PROP_SOLIDS[p.kind];
		if (rule.by === 'roof') out.push(...rule.shape(p));
	}
	return out;
}

function raised(inside: Interior, dy: number): Interior {
	const boxUp = (b: Box): Box => ({ ...b, center: { ...b.center, y: b.center.y + dy } });
	const spanUp = (s: Span): Span => ({ ...s, y0: s.y0 + dy, y1: s.y1 + dy });
	const wallUp = (w: Partition): Partition => ({
		...w,
		y0: w.y0 + dy,
		y1: w.y1 + dy,
		gaps: w.gaps.map((g) => ({ ...g, top: g.top + dy }))
	});
	const flightUp = (f: Flight): Flight => ({ ...f, y0: f.y0 + dy, y1: f.y1 + dy });
	const railUp = (r: Rail): Rail => ({ ...r, y0: r.y0 + dy, y1: r.y1 + dy });
	const roof = inside.roof;
	return {
		...inside,
		floors: inside.floors.map((f) => ({
			...f,
			y: f.y + dy,
			ceiling: f.ceiling + dy,
			...(f.vault ? { vault: { ...f.vault, low: f.vault.low + dy, high: f.vault.high + dy } } : {}),
			perimeter: f.perimeter.map((w) => ({
				...w,
				faceTop: w.faceTop + dy,
				y0: w.y0 + dy,
				y1: w.y1 + dy,
				...(w.top ? { top: [w.top[0] + dy, w.top[1] + dy] as const } : {}),
				holes: w.holes.map(spanUp),
				glass: w.glass.map(spanUp),
				doors: w.doors.map(spanUp),
				...(w.behind ? { behind: w.behind.map(spanUp) } : {})
			})),
			walls: f.walls.map(wallUp),
			boxes: f.boxes.map(boxUp)
		})),
		stair: {
			...inside.stair,
			levels: inside.stair.levels.map((y) => y + dy),
			flights: inside.stair.flights.map(flightUp),
			landings: inside.stair.landings.map((l) => ({ ...l, y: l.y + dy })),
			rails: inside.stair.rails.map(railUp),
			holes: inside.stair.holes.map((h) => ({ ...h, y: h.y + dy })),
			boxes: inside.stair.boxes.map(boxUp)
		},
		doors: inside.doors.map((d) => ({ ...d, y0: d.y0 + dy, y1: d.y1 + dy })),
		wells: inside.wells.map((w) => ({
			...w,
			flights: w.flights.map(flightUp),
			landing: { ...w.landing, y: w.landing.y + dy },
			rails: w.rails.map(railUp),
			boxes: w.boxes.map(boxUp)
		})),
		roof: roof && {
			...roof,
			y: roof.y + dy,
			ceiling: roof.ceiling + dy,
			walls: roof.walls.map(wallUp),
			door: { ...roof.door, y0: roof.door.y0 + dy, y1: roof.door.y1 + dy },
			boxes: roof.boxes.map(boxUp)
		}
	};
}

/** A building on its own ground (#297): its parts lowered by its base, as its inside is laid out. */
function lowered(b: Building): Building {
	const base = b.parts[0]!.y0;
	return base
		? { ...b, parts: b.parts.map((p) => ({ ...p, y0: p.y0 - base, y1: p.y1 - base })) }
		: b;
}

function* interiorOf(
	layout: CityLayout,
	b: Building,
	id: number,
	/** Its party-wall doorways (#1065): off only to plan its ground floor for a neighbour's. */
	party = true,
	/** A walk-in pre-built building's (#1381): its doors and its top floor's ceiling fixed. */
	fixed: PrefabOpen | null = null
): Generator<readonly StreetDoor[] | null, Interior, void> {
	const seed = interiorSeed(layout.seed, id);
	const rnd = seeded(seed);
	const streets = streetTest(layout);
	const abandoned = !!localeOf(layout).abandoned;
	const facetsByPart = b.parts.map((p) => facetsOf(p, streets));

	// The frame: the ground part's long side; the core centred on the highest part it fits.
	const { frame, parts } = chooseFrame(b, rnd);

	// Storeys.
	interface Slot {
		level: number;
		part: number;
		y: number;
		ceiling: number;
	}
	const slots: Slot[] = [];
	for (const pi of parts) {
		const p = b.parts[pi]!;
		const k0 = Math.round(p.y0 / STOREY);
		const k1 = Math.floor(partTop(p) / STOREY + 1e-9);
		for (let k = k0; k < k1; k++)
			slots.push({
				level: k,
				part: pi,
				y: k === 0 ? GROUND : k * STOREY + LIFT,
				ceiling: (k + 1) * STOREY + LIFT - SLAB
			});
	}
	// A walk-in pre-built building (#1381): its top floor's ceiling the model's own.
	if (fixed?.ceiling !== undefined && slots.length) slots.at(-1)!.ceiling = fixed.ceiling;
	const levels = slots.map((s) => s.y);
	// Up onto the roof (#409), where the core rises through the top part and its
	// roof is open: one more storey of stair, into a headhouse. Its landing is the
	// top floor's slab, LIFT over the city's roof face, like every floor's.
	const access = accessFor(b, frame, parts);
	const topSlot = slots.at(-1);
	const roofY = topSlot ? topSlot.ceiling + SLAB : 0;
	const exit =
		access && topSlot && Math.abs(roofY - (b.parts.at(-1)!.y1 + LIFT)) < 1e-6 ? access : null;
	if (exit) levels.push(roofY);

	// A lift in the tall buildings (#465): its shaft at the stair's near end.
	const lift = liftIn(b) && slots.length >= 2;
	// Plans, ground first: its street doors shape what fits behind them.
	const plans: Plan[] = [];
	let doors: DoorPlan[] = [];
	const built: Omit<Floor, 'boxes'>[] = [];
	// A double-height lobby (#633): the first storey's floor left out, where the
	// city chose one (core/city/tallLobby), so its facade, glass and lift agree.
	// The coin #217 tossed for it here is still drawn, so every plan after it
	// stays as it was; it decides nothing now.
	if (slots.length >= 5) rnd();
	const doubleLobby = hasTallLobby(b) && slots[1]?.level === 1 && slots[1].part === slots[0]!.part;
	const skipped = doubleLobby ? slots.splice(1, 1)[0]! : null;
	const tallGlass = hasTallLobby(b);
	// The openings in its walls at a storey (#996): a footbridge's end, each on the floor
	// whose storey line is its sill. Laid out on the building's own ground, as the rest is.
	const base = layout.buildings[id]!.parts[0]!.y0;
	const upDoors = slots.map((slot, i) =>
		storeyDoors(
			layout,
			id,
			base,
			slot,
			i === 0 && skipped ? skipped.ceiling : slot.ceiling,
			facetsByPart[slot.part]!
		)
	);
	let run: Plan | null = null;
	let lastPart = -1;
	let streetDoors: StreetDoor[] = [];
	const bridgeEndsHere = bridgeEnds(layout).filter((e) => e.building === id);
	for (let i = 0; i < slots.length; i++) {
		const slot = slots[i]!;
		const facets = facetsByPart[slot.part]!;
		const outline = outlineOf(facets);
		const room = inset(outline, SKIN).map((p) => toLocal(frame, p));
		const walls: Partition[] = [];
		const columns: XZ[] = [];
		const keepClear: { p: XZ; r: number }[] = [];
		let ceiling = slot.ceiling;
		if (i === 0 && skipped) ceiling = skipped.ceiling;
		// The top floor under a slanted roof (#714): its ceiling the roof's underside.
		const vault =
			i === slots.length - 1 && slot.part === b.parts.length - 1
				? vaultOf(b.parts[slot.part]!)
				: null;
		const ctx: PlanContext = { frame, rnd, room, y: slot.y, ceiling, walls, columns, keepClear };
		// No column in front of a door up a storey (#996).
		for (const u of upDoors[i]!) {
			const c = openingApproach(u.opening, OPENING_APPROACH / 2);
			const half = Math.max(c.x1 - c.x0, c.z1 - c.z0) / 2;
			keepClear.push({ p: toLocal(frame, [(c.x0 + c.x1) / 2, (c.z0 + c.z1) / 2]), r: half + 1.5 });
		}
		let plan: Plan;
		if (i === 0) {
			const g = groundFloor(rnd, frame, b.parts[slot.part]!, facets, ctx);
			const backs = (own: readonly DoorPlan[], reach?: number) =>
				backDoors(layout, id, seed, frame, facets, own, walls, b.parts[slot.part]!.shops, reach);
			doors = fixed
				? [
						...fixedDoors(facets, fixed.doors),
						// Its back door (#1706): one of its model's doorways, chosen on the city.
						...(fixed.back ?? []).flatMap((d) => {
							const plan = doorAt(facets, d.at, d.width, d.top);
							return plan ? [{ ...plan, back: true as const }] : [];
						})
					]
				: [...g.doors, ...backs(g.doors)];
			// What a neighbour needs of this floor for a party-wall doorway (#1065).
			const info: GroundInfo = { frame, facets, walls: [...walls], doors };
			groundInfoMap(layout).set(id, info);
			if (party && !fixed) {
				doors = [...doors, ...partyDoors(layout, id, info)];
				// One way out and no more, a footbridge's door counted (#3315): its alleys are too
				// narrow for a back door and too wide for a party doorway. Then a back door onto one
				// all the same. Last, so a building with two ways out keeps the doors it has.
				if (doors.length + upDoors.flat().length === 1)
					doors = [...doors, ...backs(doors, NARROW_REACH)];
			}
			plan = g.plan;
			for (const d of doors) {
				const f = facets[d.facet]!;
				const p = along(f, (d.span.u0 + d.span.u1) / 2);
				keepClear.push({ p: toLocal(frame, p), r: 4 });
			}
			// A house (#2892) and the corporate office (#3444) both have partitioned rooms on their street storey;
			// office doorways are wider (1.4 m) than house bedroom doors.
			if (abandoned && plan === 'lobby') {
				const part = b.parts[slot.part]!;
				// A shop's floor (#2892) stays one: rooms behind it only.
				if (!part.shops) plan = 'corridor';
				planHouse(
					ctx,
					part,
					facets,
					doors,
					part.shops ? facets[doors[0]?.facet ?? 0]! : null,
					b.office ? 1.4 : undefined
				);
			} else if (plan === 'lobby' || plan === 'shops')
				columnGrid(ctx, plan === 'lobby' ? 8.4 : 9, (p) => walls.some((w) => near(w, frame, p)));
		} else {
			if (slot.part !== lastPart || run === null || rnd() < 0.45) run = pick(rnd, UPPER);
			plan = abandoned ? 'corridor' : run;
			if (!abandoned && (plan === 'corridor' || plan === 'offices') && !fitsBands(room))
				plan = 'open';
			if (plan === 'open') planOpen(ctx);
			else if (abandoned)
				planHouse(ctx, b.parts[slot.part]!, facets, [], null, b.office ? 1.4 : undefined);
			else if (plan === 'corridor') planCorridor(ctx);
			else if (plan === 'offices') planOffices(ctx);
			else planHall(ctx);
		}
		lastPart = slot.part;
		// The way in from a door up a storey (#996): no partition across it.
		for (const u of upDoors[i]!) {
			const kept = clearOf(walls, openingApproach(u.opening));
			walls.length = 0;
			walls.push(...kept);
		}
		// The lift's shaft (#465), floor to ceiling on every floor; the stair has no walls (#533).
		if (lift) walls.push(...liftWalls(frame, slot.y, ceiling));
		plans.push(plan);
		const doorSpans = [...(i === 0 ? doors : []), ...upDoors[i]!];
		const ends = bridgeEndsHere.filter((e) => e.part === slot.part);
		const perimeter = facets.map((f, fi) => {
			const slant = vault ? slantOf(f, vault) : null;
			const wall = perimeterWall(
				f,
				b.parts[slot.part]!,
				slot.y,
				slant ? Math.max(...slant) : ceiling,
				doorSpans.filter((d) => d.facet === fi).map((d) => d.span),
				// Its tall panes (#633) where the city's shader paints them: the ground part's.
				tallGlass && slot.part === 0,
				slant
			);
			const behind = bridgeEndSpans(ends, f, base);
			return behind.length ? { ...wall, behind } : wall;
		});
		built.push({
			level: slot.level,
			part: slot.part,
			y: slot.y,
			ceiling,
			...(vault ? { vault } : {}),
			plan,
			outline,
			floorHole: null,
			ceilingHole: null,
			perimeter,
			walls: joinWalls(walls),
			columns,
			// The power is off for good in a house left for years (#2892): no lit panel.
			lights: abandoned ? [] : lightsFor(frame, room, walls, columns)
		});
		// A slice a floor (#410); after the ground floor, its street doors.
		if (i === 0) {
			streetDoors = doors.map((d) => {
				const f = facets[d.facet]!;
				return {
					a: along(f, d.span.u0),
					b: along(f, d.span.u1),
					out: f.out,
					y0: d.span.y0,
					y1: d.span.y1,
					shop: d.shop,
					// A back door (#1065) opens at the ground as a street door does; a walk-in
					// pre-built building's (#1381) is its model's front door, on its street.
					street: f.street || !!d.back || !!fixed,
					...(d.back ? { back: true as const } : {}),
					...(d.party !== undefined ? { street: false, party: d.party } : {})
				};
			});
			// And every door up a storey (#996): known from the layout, before its floor is planned.
			streetDoors.push(...upDoors.flat().map((u) => u.door));
			yield streetDoors;
		} else yield null;
	}
	// Open wells (#409), from their own stream so the plans above stay as they were.
	const wells = openWells(
		seeded((seed ^ 0x2c1b3c6d) >>> 0),
		frame,
		built,
		streetDoors.filter((d) => !d.onto),
		upDoors.map((list) => list.map((u) => u.door))
	);
	// The stair (#533), and the hole it leaves in each floor it comes up to.
	const stair = stairOf(
		frame,
		levels,
		[...built.map((f) => f.y), ...(exit ? [roofY] : [])],
		lift,
		!!exit
	);
	const holeAt = (y: number | undefined) =>
		y === undefined ? null : (stair.holes.find((h) => Math.abs(h.y - y) < 1e-6)?.rect ?? null);
	const floorsNoBoxes = built.map((f, k) => {
		const taken = wells.filter((w) => w.lower === k || w.upper === k).map((w) => w.footprint);
		const under = wells.filter((w) => w.lower === k).map((w) => grow(w.hole, 0.4));
		return {
			...f,
			floorHole: k > 0 ? holeAt(f.y) : null,
			ceilingHole: holeAt(built[k + 1]?.y ?? (exit ? roofY : undefined)),
			// A well clears the columns it would stand on and the lights in its hole.
			columns: f.columns.filter(([x, z]) => !taken.some((r) => inRect(grow(r, 0.4), x, z))),
			lights: f.lights.filter((l) => !under.some((r) => overlapRect(r, l)))
		};
	});
	const floors: Floor[] = [];
	for (let k = 0; k < floorsNoBoxes.length; k++) {
		const f = floorsNoBoxes[k]!;
		const next = floorsNoBoxes[k + 1];
		const roof = !next || next.part !== f.part;
		const holes = {
			floor: wells.filter((w) => w.upper === k).map((w) => w.hole),
			ceiling: wells.filter((w) => w.lower === k).map((w) => w.hole)
		};
		floors.push({ ...f, boxes: floorBoxes(f, roof, holes) });
		// Every few floors' collision, a slice (#410).
		if (k % 4 === 3) yield null;
	}
	const roof = exit ? roofExit(frame, exit, b, roofY, lift) : null;
	// A shop floor's kind; and a lobby's under a shopfront sign (#1487): where no
	// unit fitted along its front, the sign still names what stands behind it.
	const fronts = abandoned
		? oldFront(b, doors, facetsByPart[0]!)
		: floors[0]?.plan === 'shops' || floors[0]?.plan === 'lobby'
			? shopFronts(layout, id)
			: [];
	const sells = floors[0]?.plan === 'shops' || fronts.length;
	const shop = !sells ? null : abandoned ? oldShop(seed) : shopLabel(layout, id);
	return {
		id,
		seed,
		floors,
		stair,
		doors: streetDoors,
		wells,
		roof,
		...(shop !== null ? { shop } : {}),
		...(shop !== null && fronts.length ? { fronts } : {}),
		...(shop === WHITE_DRAGON && layout.whiteDragonRoom ? { dragon: true as const } : {}),
		...(isHome(layout, id) ? { home: true as const } : {}),
		...(abandoned ? { abandoned: true as const, tvs: false as const } : {})
	};
}

/** A shopfront sign as its building's inside reads it (#1487): its foot on the facade, outward, its width. */
export interface ShopFront {
	readonly at: XZ;
	readonly out: XZ;
	readonly width: number;
}

/** A building's shopfront signs (#1487), as its inside reads them. */
function shopFronts(layout: CityLayout, id: number): ShopFront[] {
	return layout.signs
		.filter((s) => !s.roof && s.building === id)
		.map((s) => ({ at: [s.x, s.z], out: [Math.sin(s.yaw), Math.cos(s.yaw)], width: s.width }));
}

/**
 * A building's shop kind (#1218): its shopfront signs' words, as they read
 * (one business a building, #1094: every sign reads the same); `''` with none.
 * As they read, not as the seeded stream drew them (#1487): a TAILOR whose
 * later sign was drawn RECORDS is a tailor's. The cassette's two shops read
 * RECORDS and RADIO on every sign (cassette/shopSigns): they keep their own dressing.
 */
function shopLabel(layout: CityLayout, id: number): string {
	const signs = layout.signs.filter((s) => !s.roof && s.building === id);
	return (signs.find((s) => OWN_DRESSING.has(s.label)) ?? signs[0])?.label ?? '';
}
/** A shop in a house (#2892) with no sign over it: the floor behind its front door's wall. */
function oldFront(b: Building, doors: readonly DoorPlan[], facets: readonly Facet[]): ShopFront[] {
	const f = b.parts[0]!.shops && doors[0] ? facets[doors[0].facet] : undefined;
	return f ? [{ at: lerp(f.a, f.b, 0.5), out: f.out, width: len(sub(f.b, f.a)) }] : [];
}

/** What a shop nobody has run for years sold (#2892): no sign says, its fittings do. */
const oldShop = (seed: number): string =>
	pick(seeded((seed ^ 0x2892) >>> 0), ['MARKET', 'PHARMACY', 'DINER', 'BOOKS', 'BAKERY']);
/** The record store and the radio shop (#655): their desk and its tape or stereo, nothing else. */
const OWN_DRESSING: ReadonlySet<string> = new Set(['RECORDS', 'RADIO']);

const grow = (r: Rect, d: number): Rect => ({
	x0: r.x0 - d,
	x1: r.x1 + d,
	z0: r.z0 - d,
	z1: r.z1 + d
});
const pointRect = (p: XZ): Rect => ({ x0: p[0], x1: p[0], z0: p[1], z1: p[1] });
const inRect = (r: Rect, x: number, z: number) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;
const overlapRect = (p: Rect, q: Rect) => p.x0 < q.x1 && q.x0 < p.x1 && p.z0 < q.z1 && q.z0 < p.z1;

// ---------------------------------------------------------------- the roof

/**
 * The headhouse over the stair and the roof round it (#409): walls round the
 * stair's whole footprint from the roof to the headhouse's ceiling, the door
 * in the far end, straight on from the last flight (#533), onto the apron
 * roofs.ts keeps clear; the lift's shaft inside it. The edge is the building's
 * parapet or the rail roofs.ts stands round a roof without one.
 */
function roofExit(
	frame: Frame,
	access: RoofAccess,
	b: Building,
	y: number,
	lift: boolean
): RoofExit {
	const top = b.parts.at(-1)!;
	const ceiling = top.y1 + HEADHOUSE - SLAB;
	const walls = houseWalls(frame, y, ceiling, lift);
	const boxes: Box[] = [];
	for (const w of walls)
		boxes.push(...wallBoxesWithGaps(w.a, w.b, w.thickness, w.y0, w.y1, w.gaps));
	boxes.push(rectBox(access.house, ceiling, top.y1 + HEADHOUSE));
	const edge = b.parapet ? 'parapet' : 'rail';
	if (b.parapet) {
		const { x0, x1, z0, z1, y1 } = top;
		const w = PARAPET.width,
			h = PARAPET.height;
		boxes.push(
			rectBox({ x0, x1, z0, z1: z0 + w }, y1, y1 + h),
			rectBox({ x0, x1, z0: z1 - w, z1 }, y1, y1 + h),
			rectBox({ x0, x1: x0 + w, z0: z0 + w, z1: z1 - w }, y1, y1 + h),
			rectBox({ x0: x1 - w, x1, z0: z0 + w, z1: z1 - w }, y1, y1 + h)
		);
	} else
		for (const r of edgeRails(top))
			boxes.push(wallBox(r.a, r.b, 0.2, top.y1, top.y1 + RAIL_HEIGHT + 0.15));
	const half = HEADHOUSE_DOOR.width / 2;
	const mid = (CORE.b0 + CORE.b1) / 2;
	return {
		y,
		house: access.house,
		ceiling,
		walls,
		door: {
			a: toWorld(frame, [CORE.a, mid - half]),
			b: toWorld(frame, [CORE.a, mid + half]),
			out: access.out,
			y0: y,
			y1: y + HEADHOUSE_DOOR.height,
			shop: false,
			street: false
		},
		edge,
		boxes
	};
}

/**
 * The headhouse's walls (#409, #533): front and back the footprint's length,
 * the ends between them, the door in the far one; and the lift shaft's inner
 * end, where it rides up into the headhouse.
 */
function houseWalls(frame: Frame, y0: number, y1: number, lift: boolean): Partition[] {
	const t = CORE_WALL / 2;
	const mid = (CORE.b0 + CORE.b1) / 2;
	const w = (a: XZ, b: XZ, gaps: Gap[] = []): Partition => ({
		kind: 'house',
		a: toWorld(frame, a),
		b: toWorld(frame, b),
		y0,
		y1,
		thickness: CORE_WALL,
		gaps
	});
	const end0 = CORE.b0 + 2 * t,
		end1 = CORE.b1 - 2 * t;
	const half = HEADHOUSE_DOOR.width / 2;
	const out = [
		w([-CORE.a, CORE.b0 + t], [CORE.a, CORE.b0 + t]),
		w([-CORE.a, CORE.b1 - t], [CORE.a, CORE.b1 - t]),
		w([-CORE.a + t, end0], [-CORE.a + t, end1]),
		w(
			[CORE.a - t, end0],
			[CORE.a - t, end1],
			[{ from: mid - half - end0, to: mid + half - end0, top: y0 + HEADHOUSE_DOOR.height }]
		)
	];
	if (lift) {
		const a = STAIR_PLAN.shaft.a1 - t;
		out.push({ ...w([a, end0], [a, end1], [liftDoorway(end0, y0)]), kind: 'lift' });
	}
	return out;
}

// ---------------------------------------------------------------- open wells

/** An open well's flights: this wide, either side of a well this wide, and its half landing this deep. */
const WELL = { flight: 1.1, gap: 0.5, landing: 1.3 } as const;
/** The share of buildings with an open well, and of those with a second. */
export const WELL_SHARE = 0.5;
const SECOND_WELL = 0.3;

/**
 * Open-well stairs (#409): now and then a stair from one floor up to the
 * next, out in the room. Tried at random places on random pairs of floors
 * one storey apart in one part, kept only where it stands clear of every wall
 * on both, of the core and the spine before it, and of the street doors.
 */
function openWells(
	rnd: Rnd,
	frame: Frame,
	floors: readonly Omit<Floor, 'boxes'>[],
	doors: readonly StreetDoor[],
	/** Each floor's doors up a storey (#996): a well keeps clear of them too. */
	upDoors: readonly (readonly StreetDoor[])[] = []
): OpenWell[] {
	const wells: OpenWell[] = [];
	if (rnd() >= WELL_SHARE) return wells;
	const want = rnd() < SECOND_WELL ? 2 : 1;
	const pairs: number[] = [];
	for (let k = 0; k + 1 < floors.length; k++)
		if (floors[k + 1]!.level === floors[k]!.level + 1 && floors[k + 1]!.part === floors[k]!.part)
			pairs.push(k);
	// Shuffled, so the well is as likely on any storey.
	for (let i = pairs.length - 1; i > 0; i--) {
		const j = Math.floor(rnd() * (i + 1));
		[pairs[i], pairs[j]] = [pairs[j]!, pairs[i]!];
	}
	const run = TREAD * (WELL_RISERS - 1);
	const H = WELL.flight + WELL.gap / 2;
	const used = new Set<number>();
	for (const k of pairs) {
		if (wells.length >= want) break;
		if (used.has(k) || used.has(k + 1)) continue;
		const lower = floors[k]!,
			upper = floors[k + 1]!;
		const room = inset(lower.outline, SKIN + 0.3);
		if (room.length < 3) continue;
		const local = room.map((p) => toLocal(frame, p));
		const { a0, a1, b0, b1 } = bounds(local);
		for (let tries = 0; tries < 40; tries++) {
			const dirs: XZ[] = [
				[1, 0],
				[-1, 0],
				[0, 1],
				[0, -1]
			];
			const u = dirs[Math.floor(rnd() * 4)]!;
			const m = rnd() < 0.5 ? 1 : -1;
			const v: XZ = [-u[1] * m, u[0] * m];
			const o: XZ = [range(rnd, a0, a1), range(rnd, b0, b1)];
			const at = (pu: number, pv: number): XZ =>
				toWorld(frame, [o[0] + u[0] * pu + v[0] * pv, o[1] + u[1] * pu + v[1] * pv]);
			const rect = (u0: number, u1: number, v0: number, v1: number): Rect => {
				const p = at(u0, v0),
					q = at(u1, v1);
				return {
					x0: Math.min(p[0], q[0]),
					x1: Math.max(p[0], q[0]),
					z0: Math.min(p[1], q[1]),
					z1: Math.max(p[1], q[1])
				};
			};
			const footprint = rect(-1.5, run + WELL.landing + 0.5, -H - 0.5, H + 0.5);
			const near = [...(k === 0 ? doors : []), ...(upDoors[k] ?? []), ...(upDoors[k + 1] ?? [])];
			if (!wellFits(frame, footprint, room, [lower, upper], near)) continue;
			used.add(k);
			used.add(k + 1);
			wells.push(openWell(at, rect, k, lower.y, upper.y, footprint));
			break;
		}
	}
	return wells;
}

/** Does a well's footprint stand clear on both its floors? */
function wellFits(
	frame: Frame,
	footprint: Rect,
	room: readonly XZ[],
	floors: readonly Omit<Floor, 'boxes'>[],
	doors: readonly StreetDoor[]
): boolean {
	const corners: XZ[] = [
		[footprint.x0, footprint.z0],
		[footprint.x1, footprint.z0],
		[footprint.x1, footprint.z1],
		[footprint.x0, footprint.z1]
	];
	if (!corners.every((p) => insideConvex(room, p))) return false;
	// Clear of the core and of the spine before its door, the whole floor long.
	const local = corners.map((p) => toLocal(frame, p));
	const la0 = Math.min(...local.map((p) => p[0])),
		la1 = Math.max(...local.map((p) => p[0]));
	const lb0 = Math.min(...local.map((p) => p[1])),
		lb1 = Math.max(...local.map((p) => p[1]));
	if (lb0 < SPINE.b1 + 0.3 && lb1 > SPINE.b0 - 0.3) return false;
	if (la0 < CORE.a + 1 && la1 > -CORE.a - 1 && lb0 < CORE.b1 + 1 && lb1 > CORE.b0) return false;
	for (const f of floors)
		for (const w of f.walls) {
			const t = w.thickness / 2 + 0.3;
			const r: Rect = {
				x0: Math.min(w.a[0], w.b[0]) - t,
				x1: Math.max(w.a[0], w.b[0]) + t,
				z0: Math.min(w.a[1], w.b[1]) - t,
				z1: Math.max(w.a[1], w.b[1]) + t
			};
			if (overlapRect(r, footprint)) return false;
			// Nor in front of a doorway.
			const l = len(sub(w.b, w.a));
			for (const g of w.gaps)
				if (overlapRect(grow(footprint, 1.2), pointRect(lerp(w.a, w.b, (g.from + g.to) / 2 / l))))
					return false;
		}
	for (const d of doors) {
		const m = lerp(d.a, d.b, 0.5);
		const dx = Math.max(footprint.x0 - m[0], 0, m[0] - footprint.x1),
			dz = Math.max(footprint.z0 - m[1], 0, m[1] - footprint.z1);
		if (Math.hypot(dx, dz) < 4.5) return false;
	}
	return true;
}

/**
 * One open well, in its own frame: flight one up the -v side from the lower
 * floor to the half landing at the far end, flight two back down the +v side
 * to the upper floor's edge, the well between them. Rails along both sides of
 * each flight and round the landing; on the upper floor, round the hole but
 * where flight two arrives.
 */
function openWell(
	at: (u: number, v: number) => XZ,
	rect: (u0: number, u1: number, v0: number, v1: number) => Rect,
	lower: number,
	y0: number,
	y1: number,
	footprint: Rect
): OpenWell {
	const run = TREAD * (WELL_RISERS - 1);
	const { flight: W, gap: G, landing: D } = WELL;
	const H = W + G / 2;
	const half = (y0 + y1) / 2;
	const rise = (y1 - y0) / (2 * WELL_RISERS);
	const mid = G / 2 + W / 2;
	const flights: Flight[] = [
		{
			from: at(0, -mid),
			to: at(run, -mid),
			width: W,
			y0,
			y1: half,
			steps: WELL_RISERS,
			open: true
		},
		{ from: at(run, mid), to: at(0, mid), width: W, y0: half, y1, steps: WELL_RISERS, open: true }
	];
	const boxes: Box[] = flights.flatMap((f) => stepBoxes(f, [-1, 1]));
	const landingRect = rect(run, run + D, -H, H);
	const landing: Landing = { ...landingRect, y: half };
	boxes.push(rectBox(landingRect, half - SLAB, half));
	const e = 0.06;
	const flat = (a: XZ, b: XZ, y: number): Rail => ({ a, b, y0: y, y1: y, height: RAIL });
	const level: Rail[] = [
		// The upper floor, round the hole: across the head of flight one and the well, then on round.
		flat(at(-e, -H - e), at(-e, G / 2), y1),
		flat(at(-e, -H - e), at(run + D + e, -H - e), y1),
		flat(at(run + D + e, -H - e), at(run + D + e, H + e), y1),
		flat(at(run + D + e, H + e), at(-e, H + e), y1),
		// The half landing's three open sides.
		flat(at(run + D - e, -H + e), at(run + D - e, H - e), half),
		flat(at(run, -H + e), at(run + D - e, -H + e), half),
		flat(at(run, H - e), at(run + D - e, H - e), half)
	];
	for (const r of level) boxes.push(...railBoxes(r));
	// Beside the flights, sloping with them: foot on the first tread, up to the landing.
	const sloped: Rail[] = [];
	for (const s of [-1, 1]) {
		const outer = s * H,
			inner = s * (G / 2);
		for (const side of [outer + (s < 0 ? e : -e), inner + (s < 0 ? -e : e)])
			sloped.push(
				s < 0
					? { a: at(0, side), b: at(run, side), y0: y0 + rise, y1: half, height: RAIL }
					: { a: at(run, side), b: at(0, side), y0: half + rise, y1, height: RAIL }
			);
	}
	return {
		lower,
		upper: lower + 1,
		hole: rect(0, run + D, -H, H),
		footprint,
		flights,
		landing,
		rails: [...level, ...sloped],
		boxes
	};
}

/** What open wells take of floor `k`: where furniture and pickups keep off. */
export function wellFootprints(inside: Interior, k: number): Rect[] {
	return inside.wells.filter((w) => w.lower === k || w.upper === k).map((w) => w.footprint);
}

/** Is the local point within a metre of a wall? */
function near(w: Partition, frame: Frame, p: XZ): boolean {
	const la = toLocal(frame, w.a),
		lb = toLocal(frame, w.b);
	const d = sub(lb, la);
	const l2 = d[0] * d[0] + d[1] * d[1];
	if (l2 < 1e-9) return false;
	const t = Math.max(0, Math.min(1, ((p[0] - la[0]) * d[0] + (p[1] - la[1]) * d[1]) / l2));
	return len(sub(p, lerp(la, lb, t))) < 1.2;
}

/**
 * The lazy door to every interior: nothing is built until a building is
 * asked for, and each is built once. What a later on-foot or Battloid
 * system (#222, #191) holds on to.
 */
export interface Interiors {
	interiorFor(id: number): Interior;
	/** How many have been built so far, rebuilds included. */
	readonly built: number;
	/** How many are held now: at most the cache's size. */
	readonly size: number;
}

/**
 * A walker passes many doors: keep the last few insides, least recently used
 * out first. Rebuilding one is a few milliseconds and the same every time.
 */
export function createInteriors(layout: CityLayout, keep = 8): Interiors {
	const cache = new Map<number, Interior>();
	let built = 0;
	return {
		interiorFor(id) {
			let inside = cache.get(id);
			if (inside) {
				cache.delete(id);
			} else {
				inside = interiorFor(layout, id);
				built++;
			}
			cache.set(id, inside);
			while (cache.size > keep) cache.delete(cache.keys().next().value!);
			return inside;
		},
		get built() {
			return built;
		},
		get size() {
			return cache.size;
		}
	};
}

/** The building whose lot holds (x, z), or -1. */
export function buildingAt(layout: CityLayout, x: number, z: number): number {
	return layout.buildings.findIndex(
		(b) => x >= b.lot.x0 && x <= b.lot.x1 && z >= b.lot.z0 && z <= b.lot.z1
	);
}

/**
 * `well`, `above`: an open well from its lower floor, and looking down into it from
 * the upper; `roof`: in the headhouse, looking out of its door; `vista`: at the
 * roof's edge, looking out over the city (#409); `corner`: out in the street at
 * an outer corner, looking at the last bay of glass before it (#933); `frames`:
 * a metre and a half off a wall, looking along it and up at its panes and
 * frames (#933, the glass met its frames up close); `lip`: on a floor under a
 * stair's hole, by the flight's foot, looking up across the hole at its far
 * side's edge (#1306, a bunker's well, where the street's level meets the
 * inside's). Capture poses, for the checks.
 */
export type InteriorAim =
	| 'door'
	| 'core'
	| 'stair'
	| 'street'
	| 'well'
	| 'above'
	| 'roof'
	| 'vista'
	| 'corner'
	| 'frames'
	| 'lip';
const AIMS: readonly InteriorAim[] = [
	'door',
	'core',
	'stair',
	'street',
	'well',
	'above',
	'roof',
	'vista',
	'corner',
	'frames',
	'lip'
];

export interface InteriorView {
	readonly building: number;
	readonly floor: number;
	/** Where the camera starts: inside a street door, on the spine before the stair, or on its landing. */
	readonly aim: InteriorAim;
	/** Which of its doors `door` and `street` frame (`&door=<k>`, debug): the first when absent. */
	readonly door?: number;
}

/**
 * The debug look inside (#217): `?interior=<building>` (with `&floor=<n>` and
 * `&aim=door|core|stair|street`) stands a free camera in that building; `?at=inside`
 * picks a tall shop building on the boulevard near the street spawn.
 */
export function pickInteriorView(search: string, layout: CityLayout): InteriorView | null {
	const params = new URLSearchParams(search);
	const floorRaw = Number(params.get('floor') ?? '0');
	const floor = Number.isInteger(floorRaw) && floorRaw >= 0 ? floorRaw : 0;
	const aimRaw = params.get('aim')?.trim().toLowerCase();
	const aim: InteriorAim =
		aimRaw && (AIMS as readonly string[]).includes(aimRaw)
			? (aimRaw as InteriorAim)
			: floor === 0
				? 'door'
				: 'core';
	const raw = params.get('interior')?.trim();
	if (raw) {
		const n = Number(raw);
		const door = Number(params.get('door') ?? '');
		return Number.isInteger(n) && n >= 0 && n < layout.buildings.length
			? {
					building: n,
					floor,
					aim,
					...(params.has('door') && Number.isInteger(door) ? { door } : {})
				}
			: null;
	}
	const at = params.get('at')?.trim().toLowerCase();
	// Capture pose (#1306): the first depot bunker's room, up at its well's side.
	if (at === 'bunkerstair') {
		const id = layout.buildings.findIndex((b) => b.bunker);
		return id >= 0 ? { building: id, floor: 1, aim: 'lip' } : null;
	}
	if (at !== 'inside') return null;
	const boulevard = layout.streets.find((s) => s.median > 0)!;
	const kerb = (b: Building) =>
		Math.min(
			Math.abs(b.lot.z0 - (boulevard.at + boulevard.width / 2 + SIDEWALK)),
			Math.abs(b.lot.z1 - (boulevard.at - boulevard.width / 2 - SIDEWALK))
		);
	const startX = CITY.x0 + 260;
	const candidates = layout.buildings
		.map((b, i) => ({ b, i }))
		.filter(
			({ b }) => b.parts[0]!.shops && kerb(b) < 0.05 && Math.max(...b.parts.map((p) => p.y1)) >= 28
		)
		.sort(
			(p, q) =>
				Math.abs((p.b.lot.x0 + p.b.lot.x1) / 2 - startX) -
				Math.abs((q.b.lot.x0 + q.b.lot.x1) / 2 - startX)
		);
	for (const { i } of candidates) {
		const inside = interiorFor(layout, i);
		if (inside.floors.length >= 6 && inside.floors[0]!.plan === 'shops')
			return { building: i, floor, aim };
	}
	return candidates.length ? { building: candidates[0]!.i, floor, aim } : null;
}

export interface Viewpoint {
	readonly eye: { x: number; y: number; z: number };
	readonly target: { x: number; y: number; z: number };
}

/**
 * Where the debug camera starts. `street`: on the sidewalk facing the first
 * street door. `door`: just inside the ground floor's first
 * street door, looking in. `core`: on the spine in front of the stair, looking
 * down the spine to the far end of the floor. `stair`: on the landing at a flight's foot, looking up it.
 */
export function interiorViewpoint(
	inside: Interior,
	floorIndex: number,
	aim: InteriorAim,
	/** The city, for `frames` to pick a wall with open ground before it. */
	layout?: CityLayout,
	/** Which door `door` and `street` frame (#1065's stills): the first by default. */
	which = 0
): Viewpoint {
	const k = Math.min(floorIndex, inside.floors.length - 1);
	const floor = inside.floors[k]!;
	const eyeY = floor.y + 1.65;
	if (aim === 'street' && inside.doors.length) {
		// Out on the sidewalk, looking back at the first street door.
		const d = inside.doors[which] ?? inside.doors[0]!;
		const m = lerp(d.a, d.b, 0.5);
		const eye = { x: m[0] + d.out[0] * 9, y: 1.9, z: m[1] + d.out[1] * 9 };
		return { eye, target: { x: m[0], y: 2.4, z: m[1] } };
	}
	if (aim === 'door' && inside.doors.length) {
		const d = inside.doors[which] ?? inside.doors[0]!;
		const m = lerp(d.a, d.b, 0.5);
		const eye = {
			x: m[0] - d.out[0] * 1.2,
			y: inside.floors[0]!.y + 1.65,
			z: m[1] - d.out[1] * 1.2
		};
		return { eye, target: { x: eye.x - d.out[0] * 10, y: eye.y - 0.4, z: eye.z - d.out[1] * 10 } };
	}
	const c = inside.stair.core;
	const mid: XZ = [(c.x0 + c.x1) / 2, (c.z0 + c.z1) / 2];
	const door = inside.stair.door;
	const dir = sub(door, mid);
	const l = len(dir);
	const out: XZ = [dir[0] / l, dir[1] / l];
	const well = inside.wells[0];
	if ((aim === 'well' || aim === 'above') && well) {
		const [f0, f1] = well.flights as [Flight, Flight];
		const d = sub(f0.to, f0.from);
		const l = len(d);
		const u: XZ = [d[0] / l, d[1] / l];
		const mid: XZ = lerp(f0.from, f1.from, 0.5);
		if (aim === 'well') {
			// On the lower floor, back from the foot and off to the side, looking up the flights.
			const y = f0.y0 + 1.65;
			const side: XZ = sub(f0.from, f1.to);
			const eye = {
				x: f0.from[0] - u[0] * 4.5 + side[0] * 2.2,
				y,
				z: f0.from[1] - u[1] * 4.5 + side[1] * 2.2
			};
			return { eye, target: { x: mid[0], y: y + 0.6, z: mid[1] } };
		}
		// On the upper floor at the head of the flights, looking down them to the landing.
		const head = lerp(f0.from, f1.to, 0.5);
		const landing = lerp(f0.to, f1.from, 0.5);
		const eye = { x: head[0] - u[0] * 0.9, y: f1.y1 + 1.65, z: head[1] - u[1] * 0.9 };
		const target = { x: landing[0] + u[0] * 0.65, y: f0.y1, z: landing[1] + u[1] * 0.65 };
		return { eye, target };
	}
	if (aim === 'corner') {
		// Out in the street before the wall that ends at the floor's first outline
		// corner (#933): 7 m out, 6 m short of the corner, looking at its edge, the
		// last bay's glass between. Where a face's glass met the corner, open.
		const o = floor.outline;
		const c = o[0]!,
			prev = o[o.length - 1]!;
		const d = sub(c, prev);
		const l = len(d);
		const along: XZ = [d[0] / l, d[1] / l];
		// Out of the building: the wall's normal, away from the outline's middle.
		const mid = o.reduce<XZ>((m, p) => [m[0] + p[0] / o.length, m[1] + p[1] / o.length], [0, 0]);
		let out: XZ = [along[1], -along[0]];
		if (out[0] * (c[0] - mid[0]) + out[1] * (c[1] - mid[1]) < 0) out = [-out[0], -out[1]];
		const eye = {
			x: c[0] + out[0] * 7 - along[0] * 6,
			y: floor.y + 2.6,
			z: c[1] + out[1] * 7 - along[1] * 6
		};
		return { eye, target: { x: c[0], y: floor.y + 1.6, z: c[1] } };
	}
	if (aim === 'frames') {
		// Close off one of the floor's walls, as David stood on a walkway (#933):
		// 3 m out from the middle of its longest wall with open ground 8 m out,
		// looking along it and up at the panes' edges against the frames, at
		// the grazing angle where a gap shows.
		const o = floor.outline;
		const mid = o.reduce<XZ>((m, p) => [m[0] + p[0] / o.length, m[1] + p[1] / o.length], [0, 0]);
		const walls = o.map((a, k) => {
			const b = o[(k + 1) % o.length]!;
			const d = sub(b, a);
			const l = len(d);
			const along: XZ = [d[0] / l, d[1] / l];
			const m = lerp(a, b, 0.5);
			let out: XZ = [along[1], -along[0]];
			if (out[0] * (m[0] - mid[0]) + out[1] * (m[1] - mid[1]) < 0) out = [-out[0], -out[1]];
			const p: XZ = [m[0] + out[0] * 8, m[1] + out[1] * 8];
			const open = !layout?.buildings.some(
				(q) => p[0] > q.lot.x0 && p[0] < q.lot.x1 && p[1] > q.lot.z0 && p[1] < q.lot.z1
			);
			return { l, along, m, out, open };
		});
		const w = walls.filter((v) => v.open).sort((p, q) => q.l - p.l)[0] ?? walls[0]!;
		const eye = { x: w.m[0] + w.out[0] * 3, y: floor.y + 2.2, z: w.m[1] + w.out[1] * 3 };
		return {
			eye,
			target: {
				x: eye.x + w.along[0] * 6 - w.out[0] * 2.5,
				y: floor.y + 4.6,
				z: eye.z + w.along[1] * 6 - w.out[1] * 2.5
			}
		};
	}
	const hole = floor.ceilingHole;
	const flight = inside.stair.flights.find((f) => Math.abs(f.y0 - floor.y) < 0.01);
	if (aim === 'lip' && hole && flight) {
		// By the flight's foot, back a step and toward one side, looking up across the hole at
		// the far side's edge, where the floor above meets this one's ceiling (#1306).
		const d = sub(flight.to, flight.from);
		const l = len(d);
		const u: XZ = [d[0] / l, d[1] / l];
		const across: XZ = [-u[1], u[0]];
		const half = flight.width / 2;
		const eye = {
			x: flight.from[0] - u[0] * 1.5 + across[0] * (half - 0.8),
			y: eyeY,
			z: flight.from[1] - u[1] * 1.5 + across[1] * (half - 0.8)
		};
		const target = {
			x: flight.from[0] + u[0] * (l / 2) - across[0] * half,
			y: floor.ceiling + 0.15,
			z: flight.from[1] + u[1] * (l / 2) - across[1] * half
		};
		return { eye, target };
	}
	const roof = inside.roof;
	if (aim === 'roof' && roof) {
		// Inside the headhouse on its landing, looking out of the door at the roof.
		const m = lerp(roof.door.a, roof.door.b, 0.5);
		const o = roof.door.out;
		const eye = { x: m[0] - o[0] * 1.0, y: roof.y + 1.65, z: m[1] - o[1] * 1.0 };
		return { eye, target: { x: m[0] + o[0] * 10, y: roof.y + 1.2, z: m[1] + o[1] * 10 } };
	}
	if (aim === 'vista' && roof) {
		// Out at the roof's edge, past the door, looking on out over the city.
		const m = lerp(roof.door.a, roof.door.b, 0.5);
		const o = roof.door.out;
		const t = clipSegment(floor.outline, m, [m[0] + o[0] * 400, m[1] + o[1] * 400]);
		const reach = t ? t[1] * 400 - 1.2 : 4;
		const eye = { x: m[0] + o[0] * reach, y: roof.y + 1.65, z: m[1] + o[1] * reach };
		return { eye, target: { x: eye.x + o[0] * 60, y: roof.y - 8, z: eye.z + o[1] * 60 } };
	}
	if (aim === 'stair') {
		// On the landing at the foot of the flight up from this floor (the last one, at the top), looking up it.
		const flights = inside.stair.flights;
		const up =
			flights.find((f) => Math.abs(f.y0 - floor.y) < 0.01) ??
			[...flights].reverse().find((f) => f.y0 <= floor.y + 0.01);
		if (up) {
			const d = sub(up.to, up.from);
			const l = len(d);
			// Back on the landing, in line with the flight.
			const eye = {
				x: up.from[0] - (d[0] / l) * 1.15,
				y: up.y0 + 1.65,
				z: up.from[1] - (d[1] / l) * 1.15
			};
			return { eye, target: { x: up.to[0], y: up.y1 - 0.7, z: up.to[1] } };
		}
	}
	// Down the spine, toward whichever end of the floor is further: the corridor and its doors, or the open floor.
	const reach = (dx: number, dz: number) => {
		const t = clipSegment(floor.outline, door, [door[0] + dx * 200, door[1] + dz * 200]);
		return t ? t[1] * 200 : 0;
	};
	const [dx, dz] =
		reach(-out[1], out[0]) >= reach(out[1], -out[0]) ? [-out[1], out[0]] : [out[1], -out[0]];
	const eye = { x: door[0], y: eyeY, z: door[1] };
	return { eye, target: { x: eye.x + dx * 10, y: eyeY - 0.4, z: eye.z + dz * 10 } };
}
