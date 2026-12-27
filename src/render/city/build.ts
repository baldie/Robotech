// The city's layout (core/city/layout) turned into geometry (#216). Engine-free:
// index.ts hands the arrays to Babylon. The city is cut into tiles, each one
// merged mesh, so the camera culls what it cannot see and a frame costs a
// handful of draw calls however many buildings stand in it.
import {
	CITY,
	PALETTE,
	GANTRY_POST,
	PILASTER,
	pilasters,
	SIDEWALK,
	overhangs,
	WINDOW_DEPTH,
	type Awning,
	type Building,
	type Gantry,
	type Highway,
	type CityLayout,
	type Part,
	type Prop,
	type Sign,
	type Street
} from '../../core/city/layout';
import {
	Geo,
	IDENTITY,
	P,
	ROAD_HEX,
	rgb,
	scaleRGB,
	type BoxFaces,
	type FaceStyle,
	type Pattern,
	type RGB,
	type V3
} from './geometry';
import { BARRIER, FOOTBRIDGE_DECK, pilasterHidden, PYLON } from '../../core/city/biome';
import { FOOTBRIDGE_RAIL } from '../../core/city/decks';
import { BRIDGE_DOOR, bridgeDoors, type BridgeDoor } from '../../core/city/bridgeDoor';
import { capped, CORNICE } from '../../core/city/cornice';
import { storeyOpenings } from '../../core/city/openings';
import { ownersOf, rubbleShape } from '../../core/city/ruin';
import { DEPOT } from '../../core/depot/depots';
import { rubble, RUBBLE_MAX_TRIS } from './rubble';
import { placeRect, prefabOf } from '../../core/city/prefabs';
import { END_DOOR, endDoors, frameOf, type EndDoor } from '../../core/city/endDoors';
import { holdDress, holdWalls, type HoldDress, type WallRun } from '../../core/city/holdDress';
import { drawHoldDress, holdCeiling } from './holdDress';
import { drawnGroundSlabs, drawnStreetPlate, isFlat } from '../../core/city/ground';
import { builtOf, localeOf } from '../../core/world/locale';
import {
	shotengaiPaving,
	streetCharacter,
	streetGaps,
	streetRuns
} from '../../core/city/roadMarks';
import { drawRoadMarks, zebraQuad } from './roadPaint';
import { gardenRoof, grassSlab } from '../../core/city/grass';
import { drawTunnel } from './tunnelBuild';
import { segments, wayLength } from '../../core/city/ways';
import { drawLand } from './land';
import { hullFaces } from '../../core/city/hull';
import { PLANTER } from '../../core/city/solids';
import { BEACON_POST, PARAPET, RAIL_HEIGHT, ROOF_DIMS } from '../../core/city/roofs';
import { BALUSTRADE, overpassRails, terraceRails, tramStairRails } from '../../core/world/barriers';
import { CORE, HEADHOUSE, HEADHOUSE_DOOR, roofHoles, type Rect } from '../../core/city/stairFrame';
import { hasTallLobby } from '../../core/city/tallLobby';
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
	type Overpass,
	type Ramp,
	type Terrace,
	type Tram
} from '../../core/city/levels';

/** Which props a device draws. Low power drops the small clutter and coarsens the trees. */
export interface BuildOptions {
	readonly lowPower: boolean;
	/** The buildings' colours, '#rrggbb', indexed like core's PALETTE. */
	readonly palette?: readonly string[];
	/**
	 * Building destruction (#454): note which triangles each building owns,
	 * and bake each one's rubble into its tile's vertices, drawn by no triangle
	 * until it falls (render/city/ruinView.ts). Off, the city is as ever.
	 */
	readonly ruins?: boolean;
	/** The hold dressed as a ship's inside (#670): standard; false with `?holddress=off`. */
	readonly holdDress?: boolean;
	/** A door where each bridge meets a building (#866): standard; false with `?bridgedoors=off`. */
	readonly bridgeDoors?: boolean;
	/** Closed doors where the roads meet the hold's walls (#863): standard; false with `?enddoors=off`. */
	readonly endDoors?: boolean;
}

/** A run of a tile's index buffer: `start` and `count` are indices, three a triangle. */
export interface IndexRange {
	readonly tile: number;
	readonly start: number;
	readonly count: number;
}

/** What goes when a building falls (#454), and what takes its place. */
export interface BuildingRuin {
	/** Every range it owns: the first is its body, the rest its roof's dressing, awnings, boards, walkways. */
	readonly ranges: IndexRange[];
	/**
	 * Its rubble's triangles, as indices into its body's tile's vertices: never
	 * more than its body's own, so they are written into the body's range.
	 */
	rubble: Uint32Array;
}

export const TILES_X = 4;
export const TILES_Z = 3;

export interface CityGeometry {
	/** Buildings, ground, props: TILES_X x TILES_Z merged meshes, x-major. */
	readonly tiles: Geo[];
	/** The hold: street plate, walls, ceiling, girders, the window wall's frame; the plate alone with no shell (#2808). */
	readonly hold: Geo;
	/** Lane paint, drawn over the road with a depth offset. */
	readonly markings: Geo;
	/** Shop signs' faces, for the lettering (index.ts maps them on the atlas). */
	readonly signs: readonly Sign[];
	/** The tallest towers' red warning lights (#337), blinked by beacons.ts. */
	readonly beacons: readonly Beacon[];
	/** With `ruins` (#454): each building's ranges and rubble, by building index. */
	readonly ruins?: readonly BuildingRuin[];
	/** With `ruins`: the building each sign (as `signs`) and beacon (as `beacons`) goes with, or -1. */
	readonly signOwners?: readonly number[];
	readonly beaconOwners?: readonly number[];
	/**
	 * With `ruins` (#581): building `id` drawn again on its own, its body and
	 * what stands on its roof, in world metres, for the mesh it sinks in.
	 */
	readonly sinking?: (id: number) => Geo;
}

export interface Beacon {
	/** One of City lights' (#2443): amber and steady. */
	readonly amber?: boolean;
	readonly x: number;
	readonly y: number;
	readonly z: number;
	/** Where in the blink it is, 0-1. */
	readonly phase: number;
}

const C = {
	road: rgb(ROAD_HEX),
	paving: rgb('#d2cdbf'),
	grass: rgb('#9fcb76'),
	foliage: rgb('#72b257'),
	foliageDark: rgb('#5a9a4a'),
	trunk: rgb('#8a6a4a'),
	wall: rgb('#9fada7'),
	ceiling: rgb('#7d8b8a'),
	girder: rgb('#6a7977'),
	frame: rgb('#d9ddd8'),
	pole: rgb('#eef0ec'),
	light: rgb('#fffbe6'),
	glass: rgb('#5d7896'),
	skylight: rgb('#9fd3e8'),
	planter: rgb('#e6dcc3'),
	bench: rgb('#b08a5a'),
	deck: rgb('#e8e2d2'),
	roof: rgb('#cfccc4'),
	paint: rgb('#f4f4ee'),
	yellow: rgb('#f2c94c'),
	tyre: rgb('#3a3d44'),
	/** The highway's concrete: the pale blue-grey of inside_sdf_1_11_large.jpg. */
	concrete: rgb('#c3cbd2'),
	pylon: rgb('#b3bcc4'),
	housing: rgb('#3e4a4c'),
	red: rgb('#ff4a3c'),
	amber: rgb('#8a6a2a'),
	green: rgb('#2f5a44'),
	canvas: rgb('#f6f1e4'),
	dome: rgb('#e9e4d6'),
	/** A bridge door's leaves (#866): dark, so the opening reads at range. */
	door: rgb('#4a5561')
} as const;

/** Awning stripes, each against the canvas white (core AWNING_STYLES): teal as in the reference still, then red, blue, ochre, violet. */
export const AWNING_COLOURS: readonly RGB[] = [
	'#3f9c9a',
	'#d8544c',
	'#4f78c4',
	'#e3a73e',
	'#8a6fc4'
].map(rgb);

let palette: RGB[] = PALETTE.map(rgb);
const face = (color: RGB, pattern: Pattern, extra: Partial<FaceStyle> = {}): FaceStyle => ({
	color,
	pattern,
	...extra
});

/** The tile (x, z) falls in, the place's `ground` cut into TILES_X x TILES_Z (#2808). */
function tileOf(ground: Rect, x: number, z: number): number {
	const { x0, x1, z0, z1 } = ground;
	const i = Math.min(TILES_X - 1, Math.max(0, Math.floor(((x - x0) / (x1 - x0)) * TILES_X)));
	const k = Math.min(TILES_Z - 1, Math.max(0, Math.floor(((z - z0) / (z1 - z0)) * TILES_Z)));
	return i * TILES_Z + k;
}

export function buildCity(
	layout: CityLayout,
	{
		lowPower,
		palette: colours = PALETTE,
		ruins: withRuins = false,
		holdDress: dressed = true,
		bridgeDoors: bridgeDoorsOn = true,
		endDoors: endDoorsOn = true
	}: BuildOptions
): CityGeometry {
	palette = colours.map(rgb);
	const tiles = Array.from({ length: TILES_X * TILES_Z }, () => new Geo());
	const place = localeOf(layout);
	const builtOn = builtOf(place);
	const tile = (x: number, z: number) => tiles[tileOf(builtOn, x, z)]!;
	const hold = new Geo();
	const markings = new Geo();
	// Building destruction (#454): which triangles go with which building.
	const ruins: BuildingRuin[] | null = withRuins
		? layout.buildings.map(() => ({ ranges: [], rubble: new Uint32Array(0) }))
		: null;
	const owners = withRuins ? ownersOf(layout) : null;
	/** Draws `draw` into the tile at (x, z), noting its triangles as `ids`' own. */
	const owned = (x: number, z: number, ids: readonly number[], draw: (g: Geo) => void) => {
		const t = tileOf(builtOn, x, z);
		const g = tiles[t]!;
		const start = g.indices.length;
		draw(g);
		const count = g.indices.length - start;
		if (ruins && count) for (const id of ids) ruins[id]!.ranges.push({ tile: t, start, count });
	};
	const nearest = (ids: number[], x: number, z: number) => {
		if (ids.length < 2) return ids;
		const d = (id: number) => {
			const l = layout.buildings[id]!.lot;
			return Math.hypot(Math.max(l.x0 - x, 0, x - l.x1), Math.max(l.z0 - z, 0, z - l.z1));
		};
		return [ids.reduce((a, b) => (d(b) < d(a) ? b : a))];
	};
	const NONE: number[] = [];

	ground(layout, tile, hold, lowPower);
	const shared = sharedCornices(layout.buildings);
	layout.buildings.forEach((b, i) =>
		owned((b.lot.x0 + b.lot.x1) / 2, (b.lot.z0 + b.lot.z1) / 2, [i], (g) =>
			building(
				g,
				b,
				i,
				// The roofs the stair goes through are left open (#409, #1249): from inside, it goes on down.
				roofHoles(layout.seed, i, b),
				shared
			)
		)
	);
	let lamps = 0;
	const beacons: Beacon[] = [];
	const beaconOwners: number[] = [];
	for (const p of layout.props) {
		const mine = owners ? owners.roof(p.x, p.y, p.z) : NONE;
		if (p.kind === 'beacon') {
			if (p.color === 1) owned(p.x, p.z, mine, (g) => post(g, p));
			beacons.push({ x: p.x, y: p.y + p.height, z: p.z, phase: p.size });
			beaconOwners.push(mine[0] ?? -1);
			continue;
		}
		if (lowPower && LOW_POWER_SKIPS.has(p.kind)) continue;
		// Every other street lamp on low power: they are the commonest prop.
		if (lowPower && p.kind === 'lamp' && lamps++ % 2) continue;
		owned(p.x, p.z, mine, (g) => prop(g, p, lowPower));
	}
	// Each bridge's doors (#866) go with it: in its tile, and with whichever building takes it down.
	const doors = bridgeDoorsOn ? bridgeDoors(layout) : [];
	// Where a door opens onto a floor (#996), its leaves are the shutter's (render/city/shutterView,
	// farDoorView): the frame is drawn here, the opening left for them.
	const opens = new Set(storeyOpenings(layout).map((o) => `${o.onto.index}:${o.out}`));
	layout.bridges.forEach((b, i) =>
		owned(
			(b.x0 + b.x1) / 2,
			(b.z0 + b.z1) / 2,
			owners ? owners.against(b, b.y, 1.5) : NONE,
			(g) => {
				bridge(g, b);
				for (const d of doors)
					if (d.bridge === i) bridgeDoor(g, d, !opens.has(`${d.bridge}:${d.out}`));
			}
		)
	);
	if (layout.highway) highway(tile, layout.highway);
	// The doors are in the ship's walls: none where the place has no walls (#2808).
	if (endDoorsOn && place.shell) {
		const walls = holdWalls();
		for (const d of endDoors(layout, walls)) endDoor(tile, walls[d.wall]!, d);
	}
	for (const g of layout.gantries) gantry(tile((g.x0 + g.x1) / 2, (g.z0 + g.z1) / 2), g);
	levels(layout, tile);
	for (const a of layout.awnings) {
		const at = { x0: a.x, x1: a.x, z0: a.z, z1: a.z };
		const mine = owners ? nearest(owners.against(at, a.y, 1.5), a.x, a.z) : NONE;
		owned(a.x, a.z, mine, (g) => awning(g, a, lowPower));
	}
	// What a building takes down with it as it sinks (#581): its roof's own props.
	const onRoof: Prop[][] = layout.buildings.map(() => []);
	if (owners)
		for (const p of layout.props) {
			if (
				p.kind === 'beacon'
					? p.color !== 1
					: lowPower && (LOW_POWER_SKIPS.has(p.kind) || p.kind === 'lamp')
			)
				continue;
			for (const id of owners.roof(p.x, p.y, p.z)) onRoof[id]!.push(p);
		}
	const built = palette;
	const sinking = (id: number): Geo => {
		const was = palette;
		palette = built;
		const g = new Geo();
		const b = layout.buildings[id]!;
		building(g, b, id, roofHoles(layout.seed, id, b), shared);
		for (const p of onRoof[id]!) {
			if (p.kind === 'beacon') post(g, p);
			else prop(g, p, lowPower);
		}
		g.place = IDENTITY;
		palette = was;
		return g;
	};
	const signOwners: number[] = [];
	for (const s of layout.signs) {
		const at = { x0: s.x, x1: s.x, z0: s.z, z1: s.z };
		const mine = owners
			? s.roof
				? owners.roof(s.x, s.y, s.z)
				: nearest(owners.against(at, s.y, 1.5), s.x, s.z)
			: NONE;
		signOwners.push(mine[0] ?? -1);
		owned(s.x, s.z, mine, (g) => board(g, s));
	}
	lanes(layout, markings);
	wayLanes(layout, markings);
	// The road tunnel (#671): its shell in the tiles it runs under, its paint with the streets'.
	if (layout.tunnel) drawTunnel(layout.tunnel, tile, markings);
	deckLanes(layout, markings);
	// The ship's walls, ceiling and window frame: only where the place has them (#2808).
	if (place.shell)
		holdShell(layout, hold, dressed ? holdDress(layout, { endDoors: endDoorsOn }) : null, lowPower);
	for (const g of [...tiles, hold, markings]) g.place = IDENTITY;
	// Each building's rubble (#454): its vertices baked into its body's tile, its
	// triangles kept aside, within the body's own count.
	if (ruins)
		ruins.forEach((r, id) => {
			const body = r.ranges[0];
			if (!body) return;
			const b = layout.buildings[id]!;
			const heap = new Geo();
			rubble(heap, rubbleShape(layout, id), palette[b.parts[0]!.color]!, body.count / 3);
			r.rubble = tiles[body.tile]!.adopt(heap);
		});
	return {
		tiles,
		hold,
		markings,
		signs: layout.signs,
		beacons,
		...(ruins ? { ruins, signOwners, beaconOwners, sinking } : {})
	};
}

const LOW_POWER_SKIPS = new Set<Prop['kind']>([
	'crate',
	'canister',
	'vent',
	'mast',
	'bench',
	'shrub',
	// The roof's finer dressing (#337): the machinery stays, the thin things go.
	'rail',
	'dish',
	'aerial',
	'duct'
]);

/**
 * One street lamp in its own frame (#386): the shell's T-lamp as an item the
 * kit path instances, so it can topple. Built by the shell's own `prop`, so
 * the two never differ.
 */
export function lampGeometry(): Geo {
	const g = new Geo();
	prop(g, { kind: 'lamp', x: 0, y: 0, z: 0, yaw: 0, size: 1, height: 7.5, color: 0 }, false);
	return g;
}

/**
 * The T-lamp's head alone (#1045): its lit underside and its top, 4
 * triangles, where the lamp's own head is. What a pack lamp is drawn as past
 * its T-lamp (core/city/budget LAMP_STAND_INS), so the lamps still line the
 * streets from across the city.
 */
export function lampHeadGeometry(): Geo {
	const g = new Geo();
	const pole = face(C.pole, P.plain);
	g.box(-0.35, 0.35, 6.9, 7.2, 1.7, 2.7, face(C.light, P.light, { ink: false }), pole, {
		sides: false,
		bottom: true
	});
	return g;
}

/**
 * A lantern's cord (#1318, core/city/whiteDragon `CORD_ITEM`): a dark strand a
 * metre long, up from its foot, scaled to the drop from a tall room's ceiling
 * to the lantern's hook. Four sides, no ends: 8 triangles.
 */
export function cordGeometry(): Geo {
	const g = new Geo();
	const cord = face(rgb('#3a2a24'), P.plain);
	const r = CORD_HALF;
	g.box(-r, r, 0, 1, -r, r, cord, cord, { top: false });
	return g;
}
/** Half the cord's width a metre of it (m): scaled with its length, about 2 cm at 4 m. */
const CORD_HALF = 0.0025;

/**
 * One prop or sign board alone, in world metres, as the shell draws it: for the
 * check that what stands on a roof stays above that roof (#628).
 */
export function propGeometry(p: Prop, lowPower = false): Geo {
	const g = new Geo();
	if (p.kind === 'beacon') post(g, p);
	else prop(g, p, lowPower);
	return g;
}
export function boardGeometry(s: Sign): Geo {
	const g = new Geo();
	board(g, s);
	return g;
}

/** A warning light's own post, on a tower's corner. */
function post(g: Geo, p: Prop) {
	g.place = { x: p.x, y: p.y, z: p.z, yaw: 0, size: 1 };
	const pole = face(rgb('#e6e6e2'), P.plain);
	g.box(-0.15, 0.15, 0, BEACON_POST, -0.15, 0.15, pole, pole);
	g.place = IDENTITY;
}

/** The street plate, the raised sidewalks round every block, parks, the median, the esplanade. */
function ground(
	layout: CityLayout,
	tile: (x: number, z: number) => Geo,
	hold: Geo,
	lowPower: boolean
) {
	const { x0, x1, z0, z1 } = localeOf(layout).ground;
	const road = face(C.road, P.road, { ink: false });
	// With the tunnel (#671), open over its mouths: the plate in pieces round them.
	// And open over the depots' bunkers' stair wells (#1074), inside each blockhouse,
	// and over the U.N. Spacy hangar's shaft (#1479).
	// And open under the boulevard's median (#2840), whose grass lies in its plane.
	for (const r of drawnStreetPlate(layout))
		hold.quad(
			[r.x0, 0, r.z0],
			[r.x1, 0, r.z0],
			[r.x1, 0, r.z1],
			[r.x0, 0, r.z1],
			road,
			[
				[r.x0 - x0, r.z0 - z0],
				[r.x1 - x0, r.z0 - z0],
				[r.x1 - x0, r.z1 - z0],
				[r.x0 - x0, r.z1 - z0]
			],
			[x1 - x0, z1 - z0]
		);
	// An open place's dunes, old foundations and rubble (#2891): none in the city.
	drawLand(layout, tile, hold, road, lowPower);
	// The paving, the lawns, the median and the esplanade (core/city/ground: the bullet holes lie on
	// them too; core/city/grass says which are grass, for the footsteps too). Open under a
	// pre-built building's own floor (#1500), level with it.
	for (const g of drawnGroundSlabs(layout)) {
		const t = tile(g.at[0], g.at[1]);
		const [side, top] = grassSlab(g)
			? [face(C.planter, P.plain), face(C.grass, P.grass)]
			: [
					face(C.paving, P.paving),
					// A shopping street's small pavers (#1046).
					face(C.paving, shotengaiPaving(layout, g) ? P.pavers : P.paving)
				];
		if (g.poly) polygonSlab(t, g.poly, g.y0, g.y1, side, top);
		else
			// Level with the road (#2840): its top alone, no kerb round it.
			t.box(g.x0, g.x1, g.y0, g.y1, g.z0, g.z1, side, top, { sides: !isFlat(g) });
	}
}

/**
 * A slab whose footprint is a convex polygon (#664: paving the avenue cut,
 * its turned median): its top as a fan, its kerbs all round. The top's
 * pattern runs in plan metres from the polygon's corner, as a box's does.
 */
export function polygonSlab(
	g: Geo,
	poly: readonly (readonly [number, number])[],
	y0: number,
	y1: number,
	side: FaceStyle,
	top: FaceStyle
) {
	// Wound so the top faces up: positive on plan as (x, z) the way a box's top runs.
	let shoelace = 0;
	for (let i = 0; i < poly.length; i++) {
		const p = poly[i]!,
			q = poly[(i + 1) % poly.length]!;
		shoelace += p[0] * q[1] - q[0] * p[1];
	}
	const pts = shoelace >= 0 ? poly : [...poly].reverse();
	const x0 = Math.min(...pts.map((p) => p[0])),
		z0 = Math.min(...pts.map((p) => p[1]));
	const w = Math.max(...pts.map((p) => p[0])) - x0,
		h = Math.max(...pts.map((p) => p[1])) - z0;
	const uv = (p: readonly [number, number]): [number, number] => [p[0] - x0, p[1] - z0];
	const v = (p: readonly [number, number], y: number): [number, number, number] => [p[0], y, p[1]];
	const a = pts[0]!;
	for (let i = 1; i + 1 < pts.length; i++) {
		const b = pts[i]!,
			c = pts[i + 1]!;
		g.quad(v(a, y1), v(b, y1), v(c, y1), v(c, y1), top, [uv(a), uv(b), uv(c), uv(c)], [w, h]);
	}
	for (let i = 0; i < pts.length; i++) {
		const p = pts[i]!,
			q = pts[(i + 1) % pts.length]!;
		if (Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.01) continue;
		g.quad(v(p, y0), v(q, y0), v(q, y1), v(p, y1), side);
	}
}

/**
 * A few finishes for a roof (#337): the old beige and pastels from the city's
 * own palette, with seams, boards or none. `seed` is each building's golden-ratio
 * step, so the next building lands on another finish.
 */
const FINISHES: readonly (readonly [string, Pattern])[] = [
	['#cfccc4', P.roof],
	['#aeb9c1', P.plain],
	['#bccbb0', P.paving],
	['#dcb9a6', P.roof],
	['#c3d1de', P.plain],
	['#e6dfc8', P.paving],
	['#9fb0ac', P.roof],
	['#cfc3d8', P.plain],
	['#b5b0a6', P.paving]
];

function roofFinish(seed: number): FaceStyle {
	const [color, pattern] = FINISHES[Math.floor(seed * FINISHES.length)]!;
	return face(rgb(color), pattern, { seed });
}

function partStyle(
	p: Part,
	seed: number,
	top: boolean,
	ground: number,
	lobby = false
): [FaceStyle, FaceStyle] {
	const color = palette[p.color]!;
	const pattern: Pattern = P[p.facade];
	const walls = face(color, pattern, { shops: p.shops, seed, ground, ...(lobby ? { lobby } : {}) });
	const roof = top ? roofFinish(seed) : face(scaleRGB(color, 0.95), P.roof, { seed });
	return [walls, roof];
}

function building(
	g: Geo,
	b: Building,
	index: number,
	/** By part: its roof left open where the stair goes through it (core/city/stairFrame roofHoles). */
	holes: readonly (Rect | null)[],
	shared: ReadonlyMap<Part, CorniceSides> = new Map()
) {
	const seed = (((index * 0.61803398875) % 1) + 1) % 1;
	if (b.depot) {
		depotBody(g, b.parts[0]!, seed);
		return;
	}
	if (b.prefab) {
		prefabStandIn(g, b, seed);
		return;
	}
	b.parts.forEach((p, i) => {
		// A soffit reads as shadowed: the wall's colour, darker, plain and unlined.
		const under = overhangs(b.parts, i)
			? face(scaleRGB(palette[p.color]!, 0.6), P.plain, { seed, ink: false })
			: null;
		const top = i === b.parts.length - 1;
		// Where the stair goes through its roof (#409's headhouse, #1249 into the part on it).
		const hole = holes[i] ?? null;
		// And through the roof of the part it stands on, its soffit too where it overhangs (#1249).
		const below = i > 0 ? (holes[i - 1] ?? null) : null;
		// A double-height lobby (#633): the ground part's two lowest storeys one tall pane a bay.
		const lobby = i === 0 && hasTallLobby(b);
		const [walls, roofFace] = partStyle(p, seed, top, b.parts[0]!.y0, lobby);
		const roof =
			top && gardenRoof(b)
				? face(C.grass, P.grass, { seed })
				: top && b.roof === 'pad'
					? face(C.roof, P.pad, { seed })
					: roofFace;
		if (p.shape === 'cylinder') {
			const sides = 16;
			// Flush: four sides flat on the lot's edges (core/city/interior facetsOf matches).
			const grow = p.flush ? 1 / Math.cos(Math.PI / sides) : 1;
			g.cylinder(
				(p.x0 + p.x1) / 2,
				(p.z0 + p.z1) / 2,
				((p.x1 - p.x0) / 2) * grow,
				((p.z1 - p.z0) / 2) * grow,
				p.y0,
				p.y1,
				sides,
				walls,
				roof,
				p.flush ? Math.PI / sides : 0,
				under,
				hole
			);
		} else if (p.shape === 'chamfer') {
			g.chamfered(p.x0, p.x1, p.y0, p.y1, p.z0, p.z1, p.chamfer ?? 4, walls, roof, under, hole);
		} else if (p.shape === 'wedge' && p.slope) {
			g.wedge(
				p.x0,
				p.x1,
				p.y0,
				p.y1,
				p.z0,
				p.z1,
				p.slope.side,
				p.slope.drop,
				walls,
				face(C.skylight, P.curtain, { seed }),
				under
			);
		} else {
			const open = hole;
			g.box(p.x0, p.x1, p.y0, p.y1, p.z0, p.z1, walls, roof, {
				top: !open && !capped(p),
				bottom: under !== null && !below,
				...(under ? { under } : {})
			});
			if (under && below) {
				const ring = [
					[p.x0, p.z1],
					[p.x1, p.z1],
					[p.x1, p.z0],
					[p.x0, p.z0]
				] as const;
				g.flatAround(ring, p.y0, below, under, [(p.x0 + p.x1) / 2, p.y0, (p.z0 + p.z1) / 2], true);
			}
			if (capped(p)) cornice(g, p, seed, roof, open, shared.get(p));
			else if (open) roofAround(g, p, p.y1, open, roof);
		}
	});
	if (b.parapet) {
		const t = b.parts.at(-1)!;
		const rim = face(scaleRGB(palette[t.color]!, 0.92), P.plain, { seed });
		const y0 = t.y1,
			y1 = t.y1 + PARAPET.height,
			w = PARAPET.width;
		g.box(t.x0, t.x1, y0, y1, t.z0, t.z0 + w, rim);
		g.box(t.x0, t.x1, y0, y1, t.z1 - w, t.z1, rim);
		g.box(t.x0, t.x0 + w, y0, y1, t.z0 + w, t.z1 - w, rim);
		g.box(t.x1 - w, t.x1, y0, y1, t.z0 + w, t.z1 - w, rim);
	}
	if (b.roof === 'pad') helipadH(g, b.parts.at(-1)!);
}

/**
 * The depot's colours (#446): olive-painted concrete under a grey concrete
 * coping, the run's supplies' olive and grey (render/city/supplyView), so UN
 * Spacy hardware reads as one family. Taste: materials, a guess not yet seen by David.
 */
export const DEPOT_BODY = { wall: rgb('#626b3f'), coping: rgb('#9a9f9b'), roof: rgb('#8d918c') };
/** The grey coping band round the top of the depot's walls: this deep (m). */
const DEPOT_COPING = 0.8;

/**
 * A UN Spacy depot's shell (#446): squat olive walls under a grey coping
 * band and a concrete roof. Its walls, the band and the roof: 18 triangles,
 * never more than the building it stands in for (core/depot/depots picks
 * only those that cost more; depot.test.ts measures it). Its doors, rack and
 * roof mark are render/city/depotView's, counted in the lobbies' cap.
 */
export const DEPOT_BODY_TRIANGLES = DEPOT.shell;

/**
 * A pre-built building's shell (#1295, core/city/prefabs): its parts drawn as
 * plain boxes set in from the model's walls (`Prefab.inset`), the model
 * drawn over them (render/city/prefabView). Near the eye its walls hide them;
 * past the model's reach they stand in for it; through its doorways they read
 * as shut doors. Padded with hidden triangles to a whole pile's count, so its
 * rubble (#454), drawn within its own triangles, is a whole pile.
 */
function prefabStandIn(g: Geo, b: Building, seed: number) {
	// A walk-in one (#1381): its own stand-in, hidden in the model's slabs, never seen through its glass.
	const prefab = prefabOf(b.prefab!);
	const start = g.indices.length;
	const s = prefab.inset;
	const walls = face(palette[b.parts[0]!.color]!, P.plain, { seed });
	const roof = face(scaleRGB(palette[b.parts[0]!.color]!, 0.95), P.roof, { seed });
	if (prefab.standIn) {
		// An open-sided one's own (the parking garage): its boxes inside the model's concrete, as they are.
		const { x, y, z, yaw } = b.prefab!;
		// A walk-in one's own doorways (#1706): each shut by its leaf but its back door, which is open.
		const opened = new Set((b.prefab!.open?.back ?? []).map((d) => d.index));
		const shut = (prefab.enter?.back ?? []).filter((_, i) => !opened.has(i)).map((d) => d.leaf);
		for (const q of [...prefab.standIn, ...shut]) {
			const r = placeRect(q, x, z, yaw);
			g.box(r.x0, r.x1, y + q.y0, y + q.y1, r.z0, r.z1, walls, roof);
		}
	} else
		b.parts.forEach((p, i) => {
			if (prefab.parts[i]?.solidOnly) return;
			g.box(p.x0 + s, p.x1 - s, p.y0, p.y1 - s, p.z0 + s, p.z1 - s, walls, roof);
		});
	const drawn = (g.indices.length - start) / 3;
	const blank = face(palette[b.parts[0]!.color]!, P.plain, { seed });
	// A centimetre square, deep inside the stand-in's closed box: never seen.
	const p = b.parts.at(-1)!;
	const [x, y, z] = [(p.x0 + p.x1) / 2, (p.y0 + p.y1) / 2, (p.z0 + p.z1) / 2];
	for (let n = drawn; n < RUBBLE_MAX_TRIS; n += 2)
		g.quad([x, y, z], [x + 0.01, y, z], [x + 0.01, y + 0.01, z], [x, y + 0.01, z], blank);
}

function depotBody(g: Geo, p: Part, seed: number) {
	const wall = face(DEPOT_BODY.wall, P.plain, { seed });
	const coping = face(DEPOT_BODY.coping, P.plain, { seed });
	const roof = face(DEPOT_BODY.roof, P.roof, { seed });
	const top = p.y1 - DEPOT_COPING;
	g.box(p.x0, p.x1, p.y0, top, p.z0, p.z1, wall, wall, { top: false });
	g.box(p.x0, p.x1, top, p.y1, p.z0, p.z1, coping, roof);
}

/**
 * A box part's roof round the headhouse's footprint (#409): the one roof with
 * the stair core's footprint left open, eight triangles (`Geo.roofRing`).
 */
function roofAround(g: Geo, p: Rect, y: number, hole: Rect, style: FaceStyle) {
	g.roofRing(p.x0, p.x1, p.z0, p.z1, y, hole, style);
}

// The cornice (#419): its band lives in core/city/cornice (#1732), re-exported for the tests.
export { capped, CORNICE };

/** Which sides of a part's cornice stand flush instead of carried out: true, flush. */
export interface CorniceSides {
	readonly x0: boolean;
	readonly x1: boolean;
	readonly z0: boolean;
	readonly z1: boolean;
}

const SIDES = ['x0', 'x1', 'z0', 'z1'] as const;

/**
 * Where two buildings stand wall to wall at one height, a cornice carried out
 * 0.55 m over the party wall lay on the other's roof, or on its cornice, the
 * two tops and the two fronts in one plane, and the roofs flashed along the
 * join as the camera moved (#486). There it stands flush, and the join is the wall's.
 * So too beside a taller one whose walls rise past it (#1707): carried out, it
 * stood 0.2 m through that building's wall, inside its room.
 * The parts whose cornices have such a side, and which sides.
 */
export function sharedCornices(buildings: readonly Building[]): Map<Part, CorniceSides> {
	const caps: { p: Part; b: number }[] = [];
	// Every part, with how far its top reaches out: a cornice's, or its own walls.
	const tops: { p: Part; b: number; e: number }[] = [];
	const e = CORNICE.out;
	buildings.forEach((b, i) => {
		for (const p of b.parts) {
			if (capped(p)) caps.push({ p, b: i });
			tops.push({ p, b: i, e: capped(p) ? e : 0 });
		}
	});
	const out = new Map<Part, CorniceSides>();
	for (const { p, b } of caps) {
		const flush = { x0: false, x1: false, z0: false, z1: false };
		for (const side of SIDES) {
			// The strip this side's overhang covers.
			const strip = {
				x0: side === 'x0' ? p.x0 - e : side === 'x1' ? p.x1 : p.x0 - e,
				x1: side === 'x1' ? p.x1 + e : side === 'x0' ? p.x0 : p.x1 + e,
				z0: side === 'z0' ? p.z0 - e : side === 'z1' ? p.z1 : p.z0 - e,
				z1: side === 'z1' ? p.z1 + e : side === 'z0' ? p.z0 : p.z1 + e
			};
			const meets = (q: Part, qe: number) =>
				Math.min(strip.x1, q.x1 + qe) - Math.max(strip.x0, q.x0 - qe) > 1e-3 &&
				Math.min(strip.z1, q.z1 + qe) - Math.max(strip.z0, q.z0 - qe) > 1e-3;
			flush[side] = tops.some(
				(q) =>
					q.b !== b &&
					// Level with it: the two tops (and cornices) in one plane (#486).
					((Math.abs(q.p.y1 - p.y1) < CORNICE.depth && meets(q.p, q.e)) ||
						// A taller one's walls across the cornice's height (#1707): carried
						// out, it stood through that building's wall into its top room.
						(q.p.y0 < p.y1 && q.p.y1 > p.y1 - CORNICE.depth && meets(q.p, 0)))
			);
		}
		if (SIDES.some((s) => flush[s])) out.set(p, flush);
	}
	return out;
}

function cornice(
	g: Geo,
	p: Part,
	seed: number,
	roof: FaceStyle,
	hole: Rect | null = null,
	flush?: CorniceSides
) {
	const cap = face(scaleRGB(palette[p.color]!, 0.84), P.plain, { seed });
	const e = (side: keyof CorniceSides) => (flush?.[side] ? 0 : CORNICE.out);
	const r = { x0: p.x0 - e('x0'), x1: p.x1 + e('x1'), z0: p.z0 - e('z0'), z1: p.z1 + e('z1') };
	// Under a headhouse (#409) the carried-out roof leaves the stair core's footprint open.
	g.box(r.x0, r.x1, p.y1 - CORNICE.depth, p.y1, r.z0, r.z1, cap, roof, {
		top: !hole,
		// A flush side is the wall's own plane, against the neighbour's: never drawn.
		skip: SIDES.filter((side) => flush?.[side])
	});
	if (hole) roofAround(g, r, p.y1, hole, roof);
}

/** The "H" inside a helipad's ring, painted on the roof. */
function helipadH(g: Geo, t: Part) {
	const cx = (t.x0 + t.x1) / 2,
		cz = (t.z0 + t.z1) / 2;
	const h = Math.min(t.x1 - t.x0, t.z1 - t.z0) * 0.3;
	const bar = h * 0.2;
	const y = t.y1 + 0.03;
	const paint = face(C.paint, P.plain, { ink: false });
	const up = (x0: number, x1: number, z0: number, z1: number) =>
		g.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], paint);
	up(cx - h * 0.5, cx - h * 0.5 + bar, cz - h * 0.5, cz + h * 0.5);
	up(cx + h * 0.5 - bar, cx + h * 0.5, cz - h * 0.5, cz + h * 0.5);
	up(cx - h * 0.5 + bar, cx + h * 0.5 - bar, cz - bar / 2, cz + bar / 2);
}

/** The elevated highway (#243): deck, barriers, and T-headed pylons under it. */
function highway(tile: (x: number, z: number) => Geo, hw: Highway) {
	const side = face(C.concrete, P.plain);
	const top = face(C.road, P.road, { ink: false });
	const barrier = face(C.frame, P.plain);
	const w = hw.width / 2;
	const under = hw.y - hw.depth;
	for (const s of hw.spans) {
		const g = tile(s.x, s.z);
		g.place = { x: s.x, y: 0, z: s.z, yaw: s.yaw, size: 1 };
		const l = s.length / 2;
		g.box(-w, w, under, hw.y, -l, l, side, top, { bottom: true });
		g.box(-w, -w + 0.5, hw.y, hw.y + BARRIER, -l, l, barrier);
		g.box(w - 0.5, w, hw.y, hw.y + BARRIER, -l, l, barrier);
		g.place = IDENTITY;
	}
	const pylon = face(C.pylon, P.plain);
	for (const p of hw.pylons) {
		// Turned to the span it holds up: its cap runs across the deck.
		const s = hw.spans.reduce((a, b) =>
			Math.hypot(b.x - p.x, b.z - p.z) < Math.hypot(a.x - p.x, a.z - p.z) ? b : a
		);
		const g = tile(p.x, p.z);
		g.place = { x: p.x, y: 0, z: p.z, yaw: s.yaw, size: 1 };
		g.box(-PYLON, PYLON, 0, under - 1.6, -PYLON, PYLON, pylon, pylon, { top: false });
		g.box(-w + 1, w - 1, under - 1.6, under, -1.2, 1.2, pylon, pylon, { top: false, bottom: true });
		g.place = IDENTITY;
	}
}

/** A signal head: a dark housing, red lit above amber and green, its lamps facing `facing` along local x. */
function signalHead(g: Geo, x: number, y: number, z: number, facing: number) {
	const housing = face(C.housing, P.plain);
	g.box(x - 0.45, x + 0.45, y - 2.6, y, z - 0.5, z + 0.5, housing, housing, { bottom: true });
	const fx = x + facing * 0.47;
	const lamp = (yy: number, c: RGB, lit: boolean) => {
		const st = face(c, lit ? P.light : P.plain, { ink: false });
		const [a, b] = facing > 0 ? [z - 0.3, z + 0.3] : [z + 0.3, z - 0.3];
		g.quad([fx, yy - 0.3, a], [fx, yy - 0.3, b], [fx, yy + 0.3, b], [fx, yy + 0.3, a], st);
	};
	// Stopped in a rush: every light in the city held on red.
	lamp(y - 0.5, C.red, true);
	lamp(y - 1.3, C.amber, false);
	lamp(y - 2.1, C.green, false);
}

/** A signal gantry over the boulevard: posts, the beam, and a head over each lane pair. */
function gantry(g: Geo, gt: Gantry) {
	const pole = face(C.pole, P.plain);
	const x = (gt.x0 + gt.x1) / 2;
	for (const z of gt.posts)
		g.box(
			x - GANTRY_POST,
			x + GANTRY_POST,
			0,
			gt.y0,
			z - GANTRY_POST,
			z + GANTRY_POST,
			pole,
			pole,
			{ top: false }
		);
	g.box(gt.x0, gt.x1, gt.y0, gt.y1, gt.z0, gt.z1, pole, pole, { bottom: true });
	const mid = gt.posts[1]!;
	const kerb = gt.posts[0]!;
	const lane = Math.abs(mid - kerb);
	for (const side of [-1, 1])
		for (const k of [0.35, 0.7]) {
			const z = mid + side * lane * k;
			g.box(x - 0.08, x + 0.08, gt.y0 - 0.8, gt.y0, z - 0.08, z + 0.08, pole, pole, { top: false });
			signalHead(g, x, gt.y0 - 0.8, z, gt.facing);
		}
}

/** A striped awning over a shopfront, sloping out and down, with a striped valance and a plain underside. */
function awning(g: Geo, a: Awning, lowPower: boolean) {
	g.place = { x: a.x, y: 0, z: a.z, yaw: a.yaw, size: 1 };
	const stripe = AWNING_COLOURS[a.style % AWNING_COLOURS.length]!;
	const top = a.y,
		low = a.y - a.drop,
		d = a.depth;
	const w = a.width / 2;
	const n = lowPower ? 1 : Math.max(3, Math.round(a.width / 1.4) | 1);
	for (let i = 0; i < n; i++) {
		const xa = -w + (a.width * i) / n,
			xb = -w + (a.width * (i + 1)) / n;
		const st = face(i % 2 && !lowPower ? C.canvas : stripe, P.plain, { ink: false });
		g.quad([xb, low, d], [xa, low, d], [xa, top, 0.05], [xb, top, 0.05], st);
	}
	const valance = face(stripe, P.plain, { ink: false });
	g.quad([w, low - 0.5, d], [-w, low - 0.5, d], [-w, low, d], [w, low, d], valance);
	const under = face(scaleRGB(stripe, 0.7), P.plain);
	g.quad([-w, low, d], [w, low, d], [w, top, 0.05], [-w, top, 0.05], under);
	g.place = IDENTITY;
}

/** One prop, built in its own frame: +z is its front (or its length). */
function prop(g: Geo, p: Prop, lowPower: boolean) {
	g.place = { x: p.x, y: p.y, z: p.z, yaw: p.yaw, size: p.size };
	const body = palette[p.color] ?? C.pole;
	switch (p.kind) {
		case 'lamp': {
			// The tall white T-lamps of the reference streets, the arm over the road.
			const pole = face(C.pole, P.plain);
			g.box(-0.15, 0.15, 0, 7.5, -0.15, 0.15, pole, pole, { top: false });
			g.box(-0.12, 0.12, 7.2, 7.5, 0, 2.6, pole, pole);
			g.box(-0.35, 0.35, 6.9, 7.2, 1.7, 2.7, face(C.light, P.light, { ink: false }), pole, {
				top: false,
				bottom: true
			});
			break;
		}
		case 'crate':
			g.box(-0.7, 0.7, 0, 1.4, -0.7, 0.7, face(scaleRGB(body, 0.9), P.plain));
			break;
		case 'canister':
			g.cylinder(
				0,
				0,
				0.45,
				0.45,
				0,
				1.3,
				8,
				face(body, P.grille),
				face(scaleRGB(body, 0.85), P.plain)
			);
			break;
		case 'tree': {
			g.box(-0.25, 0.25, 0, 3.2, -0.25, 0.25, face(C.trunk, P.plain), face(C.trunk, P.plain), {
				top: false
			});
			const leaf = face(C.foliage, P.foliage);
			g.blob(0, 5.6, 0, 2.8, 2.6, leaf, lowPower ? 0 : 1);
			if (!lowPower) g.blob(0.9, 7.4, -0.4, 1.9, 1.7, face(C.foliageDark, P.foliage), 0);
			break;
		}
		case 'planter':
			// The box and its soil only: the tree on it is a kit tree (#412, dressing.ts
			// plantedTrees), so it topples like every other.
			g.box(
				-PLANTER.half,
				PLANTER.half,
				0,
				PLANTER.top,
				-PLANTER.half,
				PLANTER.half,
				face(C.planter, P.plain),
				face(C.grass, P.grass)
			);
			break;
		case 'shrub':
			g.blob(0, 1.2, 0, 1.6, 1.3, face(C.foliage, P.foliage), 0);
			break;
		case 'car': {
			// A 1980s wedge of a car: a long low body, a glass cabin, dark wheels.
			const paint = face(body, P.plain);
			g.box(-0.95, 0.95, 0.35, 1.05, -2.2, 2.2, paint, paint);
			g.box(-0.85, 0.85, 1.05, 1.55, -0.9, 0.9, face(C.glass, P.glass), paint);
			const tyre = face(C.tyre, P.plain, { ink: false });
			for (const [x, z] of [
				[-0.85, -1.4],
				[0.85, -1.4],
				[-0.85, 1.4],
				[0.85, 1.4]
			] as const)
				g.box(x - 0.15, x + 0.15, 0, 0.6, z - 0.35, z + 0.35, tyre, tyre, { top: false });
			break;
		}
		case 'sedan': {
			// The show's long low sedan: a flat body, a low glasshouse set back.
			const paint = face(body, P.plain);
			g.box(-1, 1, 0.3, 0.85, -2.7, 2.7, paint, paint);
			g.box(-0.85, 0.85, 0.85, 1.3, -1.2, 0.9, face(C.glass, P.glass), paint);
			wheels(g, 0.95, 1.8);
			break;
		}
		case 'van': {
			const paint = face(body, P.plain);
			g.box(-1.05, 1.05, 0.4, 2.5, -2.3, 2.3, paint, paint);
			g.quad(
				[0.9, 1.4, 2.32],
				[-0.9, 1.4, 2.32],
				[-0.9, 2.25, 2.32],
				[0.9, 2.25, 2.32],
				face(C.glass, P.glass, { ink: false })
			);
			wheels(g, 0.95, 1.5);
			break;
		}
		case 'signal': {
			// A corner traffic light: a white pole, its arm out over the road, the head facing the traffic.
			const pole = face(C.pole, P.plain);
			g.box(-0.15, 0.15, 0, 6.5, -0.15, 0.15, pole, pole, { top: false });
			g.box(-0.1, 0.1, 6.2, 6.4, 0, 3.6, pole, pole);
			signalHead(g, 0, 6.2, 3.2, 1);
			break;
		}
		case 'dome': {
			// Sized in metres already: undo the prop scale. A drum, then the dome on it:
			// the ball's lower half pressed flat on the roof, never through it into the
			// top floor (#628).
			const r = p.size;
			g.place = { ...g.place, size: 1 };
			const drum = face(C.dome, P.plain);
			g.cylinder(0, 0, r * 1.04, r * 1.04, 0, 1.5, 12, drum, null);
			g.blob(0, 1.5, 0, r, r * 0.75, face(body, P.plain), lowPower ? 0 : 1, 0);
			break;
		}
		case 'bench':
			g.box(-1.2, 1.2, 0.4, 0.55, -0.3, 0.3, face(C.bench, P.plain));
			g.box(-1.1, -0.9, 0, 0.4, -0.25, 0.25, face(C.tyre, P.plain, { ink: false }));
			g.box(0.9, 1.1, 0, 0.4, -0.25, 0.25, face(C.tyre, P.plain, { ink: false }));
			break;
		case 'ac':
			g.box(
				-1.6,
				1.6,
				0,
				2.4,
				-1.1,
				1.1,
				face(rgb('#c9cdd0'), P.grille),
				face(rgb('#b5babd'), P.plain)
			);
			break;
		case 'tank':
			g.cylinder(
				0,
				0,
				2,
				2,
				0,
				5.5,
				10,
				face(rgb('#dcd6c6'), P.plain),
				face(rgb('#c4bfb0'), P.plain)
			);
			break;
		case 'vent':
			g.box(-0.8, 0.8, 0, 1.6, -0.8, 0.8, face(rgb('#b8bcc0'), P.grille));
			break;
		case 'mast':
			g.box(-0.2, 0.2, 0, 8, -0.2, 0.2, face(rgb('#e6e6e2'), P.plain));
			g.box(-1.2, 1.2, 6.5, 6.7, -0.1, 0.1, face(rgb('#e6e6e2'), P.plain));
			break;
		case 'chiller': {
			// A long low plant box with a louvred fan deck on it.
			const d = ROOF_DIMS.chiller;
			g.box(
				-d.hx,
				d.hx,
				0,
				1.4,
				-d.hz,
				d.hz,
				face(rgb('#d3d6d6'), P.plain),
				face(rgb('#bfc4c6'), P.plain)
			);
			const fan = face(rgb('#9aa3a8'), P.grille);
			g.box(-d.hx + 0.4, d.hx - 0.4, 1.4, d.h, -d.hz + 0.3, d.hz - 0.3, fan, fan);
			break;
		}
		case 'duct': {
			// `size` x 10 m of ducting on a low trestle, one elbow rising at the end.
			const d = ROOF_DIMS.duct;
			const metal = face(rgb('#c9ced1'), P.plain);
			g.box(-d.hx, d.hx, 0.6, 1.5, -d.hz, d.hz, metal, face(rgb('#dfe3e4'), P.plain));
			const leg = face(rgb('#8f979b'), P.plain, { ink: false });
			g.box(-0.3, 0.3, 0, 0.6, -0.2, 0.2, leg, leg, { top: false });
			g.box(d.hx - 1, d.hx, 1.5, d.h, -d.hz, d.hz, metal, face(rgb('#dfe3e4'), P.plain));
			break;
		}
		case 'housing': {
			// A stair or lift head: a plain box, a slab roof, a dark door on its front.
			const d = ROOF_DIMS.housing;
			const wall = face(rgb('#e3dccb'), P.plain);
			g.box(-d.hx, d.hx, 0, d.h - 0.3, -d.hz, d.hz, wall, wall, { top: false });
			g.box(
				-d.hx - 0.25,
				d.hx + 0.25,
				d.h - 0.3,
				d.h,
				-d.hz - 0.25,
				d.hz + 0.25,
				face(rgb('#b9b4a6'), P.plain),
				face(rgb('#cfccc4'), P.plain)
			);
			g.quad(
				[0.55, 0, d.hz + 0.03],
				[-0.55, 0, d.hz + 0.03],
				[-0.55, 2.1, d.hz + 0.03],
				[0.55, 2.1, d.hz + 0.03],
				face(rgb('#57697a'), P.plain)
			);
			break;
		}
		case 'headhouse': {
			// The stair's headhouse (#409): the open stair's own footprint (#533), in the building's
			// colour a shade deeper, like its parapet; a pale flat top, and the door the stair comes
			// out of in its far end (the pilot's door cut opens it). Sized in metres, its door toward +z.
			const hx = (CORE.b1 - CORE.b0) / 2,
				hz = CORE.a;
			g.box(
				-hx,
				hx,
				0,
				HEADHOUSE,
				-hz,
				hz,
				face(scaleRGB(body, 0.92), P.plain),
				face(rgb('#cfccc4'), P.plain)
			);
			const d = HEADHOUSE_DOOR.width / 2;
			g.quad(
				[d, 0, hz + 0.03],
				[-d, 0, hz + 0.03],
				[-d, HEADHOUSE_DOOR.height, hz + 0.03],
				[d, HEADHOUSE_DOOR.height, hz + 0.03],
				face(rgb('#57697a'), P.plain)
			);
			break;
		}
		case 'stilt': {
			// A water tank up on legs (two shown: the rest hide behind the tank from the air).
			const leg = face(rgb('#8f979b'), P.plain, { ink: false });
			for (const [x, z] of [
				[-1.2, -1.2],
				[1.2, 1.2]
			] as const)
				g.box(x - 0.16, x + 0.16, 0, 2.4, z - 0.16, z + 0.16, leg, leg, { top: false });
			g.cylinder(
				0,
				0,
				1.8,
				1.8,
				2.4,
				ROOF_DIMS.stilt.h,
				7,
				face(rgb('#d9d2bf'), P.plain),
				face(rgb('#c4bfb0'), P.plain)
			);
			break;
		}
		case 'dish': {
			const pole = face(rgb('#e6e6e2'), P.plain);
			g.box(-0.1, 0.1, 0, 1.7, -0.1, 0.1, pole, pole);
			g.blob(0, 2.2, 0, 0.9, 0.5, face(rgb('#f1efe8'), P.plain), 0);
			break;
		}
		case 'aerial': {
			const pole = face(rgb('#e6e6e2'), P.plain);
			g.box(-0.07, 0.07, 0, ROOF_DIMS.aerial.h, -0.07, 0.07, pole, pole);
			g.box(-0.8, 0.8, 5.2, 5.3, -0.05, 0.05, pole, pole);
			g.box(-0.55, 0.55, 6.1, 6.2, -0.05, 0.05, pole, pole);
			break;
		}
		case 'rail': {
			// Sized in metres: undo the prop scale. A barred band, seen from both sides, and a top rail.
			const l = p.size / 2;
			g.place = { ...g.place, size: 1 };
			const bars = face(rgb('#e6e6e2'), P.grille, { ink: false });
			g.quad([-l, 0, 0], [l, 0, 0], [l, RAIL_HEIGHT, 0], [-l, RAIL_HEIGHT, 0], bars);
			g.quad([l, 0, 0], [-l, 0, 0], [-l, RAIL_HEIGHT, 0], [l, RAIL_HEIGHT, 0], bars);
			// The top rail: one face up, the line a roof reads by from the air.
			const bar = face(rgb('#e6e6e2'), P.plain);
			g.quad(
				[-l, RAIL_HEIGHT, -0.06],
				[l, RAIL_HEIGHT, -0.06],
				[l, RAIL_HEIGHT, 0.06],
				[-l, RAIL_HEIGHT, 0.06],
				bar
			);
			break;
		}
		case 'skylight': {
			// Sized in metres already: undo the prop scale.
			const s = p.size / 2;
			g.place = { ...g.place, size: 1 };
			g.box(-s, s, 0, 0.6, -s, s, face(C.frame, P.plain), face(C.frame, P.plain), { top: false });
			g.pyramid(-s, s, 0.6, p.height, -s, s, face(C.skylight, P.curtain));
			break;
		}
	}
	g.place = IDENTITY;
}

/**
 * A bridge door (#866, core/city/bridgeDoor): a jamb either side of the
 * opening and a lintel over it, standing proud of the wall, and two dark
 * leaves set back between them, split by a seam. Proud of the wall, it covers
 * the windows the shader paints behind it. Built into the bridge's own tile:
 * no draw call of its own.
 */
function bridgeDoor(g: Geo, d: BridgeDoor, leaves = true) {
	const { jamb, frameDepth, leafDepth, seam } = BRIDGE_DOOR;
	const frame = face(C.frame, P.plain);
	const leaf = face(C.door, P.plain);
	const alongZ = d.axis === 'z';
	// The face against the wall is never seen; nor the leaves' ends inside the jambs.
	type Side = 'x0' | 'x1' | 'z0' | 'z1';
	const wall: Side = alongZ ? (d.out > 0 ? 'z0' : 'z1') : d.out > 0 ? 'x0' : 'x1';
	const ends: Side[] = alongZ ? ['x0', 'x1'] : ['z0', 'z1'];
	/** A box from a0 to a1 along the wall, y0 to y1, `depth` out from it. */
	const piece = (
		a0: number,
		a1: number,
		y0: number,
		y1: number,
		depth: number,
		style: FaceStyle,
		faces: BoxFaces
	) => {
		const [d0, d1] = d.out > 0 ? [d.at, d.at + depth] : [d.at - depth, d.at];
		const opts: BoxFaces = { ...faces, skip: [wall, ...(faces.skip ?? [])] };
		if (alongZ) g.box(a0, a1, y0, y1, d0, d1, style, style, opts);
		else g.box(d0, d1, y0, y1, a0, a1, style, style, opts);
	};
	piece(d.a0 - jamb, d.a0, d.y0, d.y1, frameDepth, frame, { top: false, bottom: true });
	piece(d.a1, d.a1 + jamb, d.y0, d.y1, frameDepth, frame, { top: false, bottom: true });
	piece(d.a0 - jamb, d.a1 + jamb, d.y1, d.top, frameDepth, frame, { bottom: true });
	if (!leaves) return;
	piece(d.a0, d.a1, d.y0, d.y1, leafDepth, leaf, { top: false, skip: ends });
	const mid = (d.a0 + d.a1) / 2;
	piece(mid - seam / 2, mid + seam / 2, d.y0, d.y1, leafDepth + 0.04, frame, { top: false });
}

/**
 * A closed door where a road meets a wall of the hold (#863, core/city/endDoors):
 * plated jambs either side and a lintel over, proud of the wall, and two shut
 * leaves set back between them, ribbed across, split by a seam, a hazard band
 * at their foot. In the hull's own greys and plating. Built into the city's
 * tile where it stands: no draw call of its own.
 */
function endDoor(tile: (x: number, z: number) => Geo, w: WallRun, d: EndDoor) {
	const { lintel, frameDepth, leafDepth, rib, ribDepth, ribEvery, band } = END_DOOR;
	const mid = { x: w.a.x + w.along.x * d.s, z: w.a.z + w.along.z * d.s };
	const g = tile(mid.x, mid.z);
	// Local z out of the wall's face, local x along it: x = along's way (yaw turns +z onto inward).
	const yaw = Math.atan2(w.inward.x, w.inward.z);
	g.place = { x: mid.x, y: 0, z: mid.z, yaw, size: 1 };
	// Which way local +x runs along the wall, so a corner-cut jamb lands on its own side.
	const sx = Math.cos(yaw) * w.along.x - Math.sin(yaw) * w.along.z > 0 ? 1 : -1;
	const { a0, a1 } = frameOf(w, d);
	const [l0, l1] = sx > 0 ? [a0 - d.s, a1 - d.s] : [d.s - a1, d.s - a0];
	const h = d.half;
	const frame = face(scaleRGB(C.wall, 0.86), P.plating);
	const leaf = face(scaleRGB(C.wall, 0.66), P.plating);
	const ribs = face(scaleRGB(C.wall, 0.78), P.plain);
	const seam = face(C.housing, P.plain);
	const hazard = face(C.wall, P.hazard, { ink: false });
	const back: BoxFaces = { skip: ['z0'] };
	const lo = d.y0 - d.foot;
	if (l0 < -h)
		g.box(l0, -h, lo, d.y1, 0, frameDepth, frame, frame, { ...back, top: false, bottom: true });
	if (l1 > h)
		g.box(h, l1, lo, d.y1, 0, frameDepth, frame, frame, { ...back, top: false, bottom: true });
	g.box(l0, l1, d.y1, d.y1 + lintel, 0, frameDepth, frame, frame, { ...back, bottom: true });
	g.box(-h, h, d.y0, d.y1, 0, leafDepth, leaf, leaf, { skip: ['z0', 'x0', 'x1'], top: false });
	g.box(-h, h, d.y0, d.y0 + band, leafDepth, leafDepth + 0.06, hazard, hazard, {
		skip: ['z0', 'x0', 'x1'],
		top: false
	});
	for (let y = d.y0 + band + ribEvery; y < d.y1 - rib; y += ribEvery)
		g.box(-h, h, y, y + rib, leafDepth, leafDepth + ribDepth, ribs, ribs, {
			skip: ['z0', 'x0', 'x1'],
			bottom: true
		});
	g.box(-0.2, 0.2, d.y0, d.y1, leafDepth, leafDepth + ribDepth + 0.1, seam, seam, {
		skip: ['z0'],
		top: false
	});
	g.place = IDENTITY;
}

function bridge(g: Geo, b: CityLayout['bridges'][number]) {
	const deck = face(C.deck, P.plain);
	g.box(b.x0, b.x1, b.y - FOOTBRIDGE_DECK, b.y, b.z0, b.z1, deck, face(C.paving, P.paving), {
		bottom: true
	});
	const rail = face(C.frame, P.grille);
	const { height: rh, width: rw } = FOOTBRIDGE_RAIL;
	if (b.axis === 'x') {
		g.box(b.x0, b.x1, b.y, b.y + rh, b.z0, b.z0 + rw, rail);
		g.box(b.x0, b.x1, b.y, b.y + rh, b.z1 - rw, b.z1, rail);
	} else {
		g.box(b.x0, b.x0 + rw, b.y, b.y + rh, b.z0, b.z1, rail);
		g.box(b.x1 - rw, b.x1, b.y, b.y + rh, b.z0, b.z1, rail);
	}
}

/** Four flattened wheels, `x` out from the middle and `z` fore and aft. */
function wheels(g: Geo, x: number, z: number) {
	const tyre = face(C.tyre, P.plain, { ink: false });
	for (const sx of [-1, 1])
		for (const sz of [-1, 1])
			g.box(sx * x - 0.15, sx * x + 0.15, 0, 0.55, sz * z - 0.35, sz * z + 0.35, tyre, tyre, {
				top: false
			});
}

/** The board behind each sign's lettering; the lettering is index.ts's. A roof sign stands on legs. */
function board(g: Geo, s: Sign) {
	g.place = { x: s.x, y: s.y, z: s.z, yaw: s.yaw, size: 1 };
	const style = face(SIGN_BOARDS[s.style] ?? C.paint, P.plain);
	g.box(-s.width / 2, s.width / 2, 0, s.height, 0, SIGN_DEPTH, style, style, { bottom: true });
	if (s.roof) {
		const leg = face(rgb('#e6e6e2'), P.plain);
		for (const x of [-s.width / 3, s.width / 3])
			g.box(x - 0.2, x + 0.2, -2.5, 0, -0.2, 0.2, leg, leg, { top: false });
	}
	g.place = IDENTITY;
}

/** How far a sign board stands proud of its wall; the lettering sits just in front. */
export const SIGN_DEPTH = 0.4;
/** Board and letter colours per sign style (core SIGN_STYLES); style 0 is the White Dragon's red. */
export const SIGN_BOARDS: readonly RGB[] = [
	'#b8262c',
	'#1d1d24',
	'#b9b2ea',
	'#f4f0e6',
	'#2f6fb2',
	'#f2c94c'
].map(rgb);
// The letters are unlit, so an ink is its displayed colour: each stays under
// bloom's threshold (bloom/looks.ts), or the glow swallows the word (#1248:
// pure white on the blue board bloomed into a smear). A guess (Taste.md).
export const SIGN_INKS: readonly string[] = [
	'#f0dfa0',
	'#ff4a4a',
	'#f07a2a',
	'#24408e',
	'#dde1e6',
	'#5a3a1a'
];

/**
 * Painted lane lines, stop lines and arrows. The road's own surfaces (#1046,
 * standard since #1176): core/city/roadMarks lays
 * the crossings, stop lines, stop words, kerb strips, grates and manholes
 * (render/city/roadPaint draws them), and here a shopping street loses its
 * centre line and arrows, and the dashes stand clear of the crossings.
 */
function lanes(layout: CityLayout, g: Geo) {
	const white = face(C.paint, P.plain, { ink: false });
	const yellow = face(C.yellow, P.plain, { ink: false });
	const y = 0.01;
	// Left for years (#2893): what is left of its paint is drawn in the road itself (oldRoad.ts).
	if (localeOf(layout).abandoned) return;
	for (const s of layout.streets) {
		const gaps = streetGaps(layout, s);
		const runs = streetRuns(s, gaps);
		const shotengai = streetCharacter(layout, s) === 'shotengai';
		// A strip a..b along the street, off0..off1 across it. Either pair may come
		// in either order: the strip is wound from their min to their max, so it
		// always faces up (#512: the stop lines at a run's start came reversed,
		// faced down and were culled).
		const put = (a0: number, b0: number, o0: number, o1: number, style: typeof white) => {
			const [a, b] = a0 < b0 ? [a0, b0] : [b0, a0];
			const [off0, off1] = o0 < o1 ? [o0, o1] : [o1, o0];
			if (s.axis === 'x')
				g.quad(
					[a, y, s.at + off0],
					[b, y, s.at + off0],
					[b, y, s.at + off1],
					[a, y, s.at + off1],
					style
				);
			else
				g.quad(
					[s.at + off1, y, a],
					[s.at + off1, y, b],
					[s.at + off0, y, b],
					[s.at + off0, y, a],
					style
				);
		};
		const half = s.width / 2;
		// No two marks on one patch of road (#486): one mesh, one plane, so where
		// two overlap the depth buffer cannot choose and the overlap flickers.
		// On the boulevard the zebra fills the first 5.5 m of a run and the arrow
		// sits on the lane line 7-13 m in, so the dashes start past both, and the
		// stop line stands behind the zebra rather than across it.
		const zebra = s.median > 0;
		for (const [a, b] of runs) {
			const marked = b - a > 40;
			const clear = zebra ? (marked ? 14 : 6) : 4;
			if (s.median > 0) {
				const lane = (half - s.median / 2) / 2 + s.median / 2;
				for (const side of [-1, 1])
					for (let d = a + clear; d + 6 < b - clear; d += 12)
						put(d, d + 6, side * lane - 0.15, side * lane + 0.15, white);
			} else if (!shotengai) {
				// Clear of the crossings (roadMarks: 0.5-4.5 m in from a run's end).
				for (let d = a + 6; d + 6 < b - 5; d += 12) put(d, d + 6, -0.15, 0.15, yellow);
			}
			// Stop lines and arrows at each end, in the lane that drives toward it.
			if (marked && !shotengai) {
				const laneMid = s.median > 0 ? (half + s.median / 2) / 2 : half / 2;
				const stop = zebra ? 6 : 0.6;
				for (const [end, dir, side] of [
					[b, 1, 1],
					[a, -1, -1]
				] as const) {
					// roadMarks lays a grid street's stop lines.
					if (zebra)
						put(
							end - dir * (stop + 0.6),
							end - dir * stop,
							side * (s.median > 0 ? s.median / 2 : 0.4),
							side * (half - 0.6),
							white
						);
					arrow(g, s, end - dir * 10, dir, side * laneMid, white, y);
				}
			}
		}
	}
	drawRoadMarks(layout, g, y);
}

/**
 * The avenue's paint (#664), laid in its own frame piece by piece (the
 * place's yaw turns its lanes onto the heading): four lanes each way, the
 * lane lines dashed, and at every crossing of the grid a bow-tie: zebras
 * across both carriageways, the stop lines behind them, an arrow in each
 * lane. Nothing is painted where a grid street's road crosses, so no two
 * marks share a patch of road (#486).
 */
function wayLanes(layout: CityLayout, g: Geo) {
	const white = face(C.paint, P.plain, { ink: false });
	const yellow = face(C.yellow, P.plain, { ink: false });
	const y = 0.01;
	for (const w of layout.ways ?? []) {
		const list = segments(w);
		const total = wayLength(w);
		const local: Street = {
			axis: 'z',
			at: 0,
			width: w.width,
			median: w.median,
			from: 0,
			to: total
		};
		/** Paint a strip from a to b along the way, o0..o1 across it: on the piece its middle falls in. */
		// `at`, if given, picks the piece instead: a crossing's marks share one, so on a
		// curve (#672) no two of them, laid in two pieces' frames, overlap toward its inside.
		const put = (a0: number, b0: number, o0: number, o1: number, style = white, at?: number) => {
			const [a, b] = a0 < b0 ? [a0, b0] : [b0, a0];
			const [off0, off1] = o0 < o1 ? [o0, o1] : [o1, o0];
			const seg = list.find((q) => (at ?? (a + b) / 2) <= q.start + q.length) ?? list.at(-1)!;
			g.place = { x: seg.ax, y: 0, z: seg.az, yaw: seg.yaw, size: 1 };
			const ta = a - seg.start,
				tb = b - seg.start;
			g.quad([off1, y, ta], [off1, y, tb], [off0, y, tb], [off0, y, ta], style);
			g.place = IDENTITY;
		};
		const turnArrow = (along: number, dir: number, off: number, at = along) => {
			const seg = list.find((q) => at <= q.start + q.length) ?? list.at(-1)!;
			g.place = { x: seg.ax, y: 0, z: seg.az, yaw: seg.yaw, size: 1 };
			arrow(g, local, along - seg.start, dir, off, white, y);
			g.place = IDENTITY;
		};
		const half = w.width / 2;
		const lane = (half - w.median / 2) / w.lanes;
		// Runs between the crossings.
		const runs: [number, number][] = [];
		let at = 0;
		for (const [a, b] of w.crossings) {
			if (a - 2 > at) runs.push([at, a - 2]);
			at = Math.max(at, b + 2);
		}
		if (at < total) runs.push([at, total]);
		for (const [a, b] of runs) {
			const marked = b - a > 40;
			const clear = marked ? 14 : 6;
			// No median (#672, the hull's bent perimeter street): the grid's yellow centre dashes,
			// short enough to follow the curve piece by piece.
			// Clear of the zebras and stop lines at a marked run's ends (#486).
			if (w.median <= 0) {
				const back = marked ? 8 : 4;
				for (let d = a + back; d + 6 < b - (marked ? back : 0); d += 12)
					put(d, d + 6, -0.15, 0.15, yellow);
			}
			for (const side of [-1, 1])
				for (let k = 1; k < w.lanes; k++) {
					const o = side * (w.median / 2 + k * lane);
					for (let d = a + clear; d + 6 < b - clear; d += 12) put(d, d + 6, o - 0.15, o + 0.15);
				}
			if (!marked) continue;
			// The bow-tie's paint at each end, in the lanes driving toward it (on the right, +x).
			for (const [end, dir, side] of [
				[b, 1, 1],
				[a, -1, -1]
			] as const) {
				const open = w.crossings.some(
					([c0, c1]) => Math.abs(end - c0 + 2) < 0.01 || Math.abs(end - c1 - 2) < 0.01
				);
				if (!open) continue;
				// Zebras across both carriageways, the stop line behind them, all on the zebras' piece.
				const at = end - dir * 3;
				// As the kits paint them (#1046): one quad a carriageway, the bars the shader's.
				const seg = list.find((q) => at <= q.start + q.length) ?? list.at(-1)!;
				g.place = { x: seg.ax, y: 0, z: seg.az, yaw: seg.yaw, size: 1 };
				const pt = (a: number, o: number): V3 => [o, y, a - seg.start];
				const k = half - 1;
				const pieces: [number, number][] =
					w.median > 0
						? [
								[-k, -w.median / 2],
								[w.median / 2, k]
							]
						: [[-k, k]];
				for (const [o0, o1] of pieces) zebraQuad(g, pt, end - dir * 0.5, end - dir * 5.5, o0, o1);
				g.place = IDENTITY;
				put(end - dir * 6.6, end - dir * 6, side * (w.median / 2), side * (half - 0.6), white, at);
				for (let k = 0; k < w.lanes; k++)
					turnArrow(end - dir * 13, dir, side * (w.median / 2 + (k + 0.5) * lane), at);
			}
		}
	}
}

/** The streets' centre line: 0.3 m dashes, 6 m on and 6 off, the first 4 m in. */
const DASH = { half: 0.15, on: 6, period: 12, lead: 4 } as const;

/**
 * Lane paint up on the raised road decks (#322), as the streets' own: the
 * yellow dashed centre line of a street with no median, a hair over the deck
 * and pulled forward in depth with the rest of the paint (index.ts), down the
 * elevated highway (#243) and over every road bridge of the levels (#297).
 * Footbridges and the tram's beam are no road and get none.
 */
function deckLanes(layout: CityLayout, g: Geo) {
	const yellow = face(C.yellow, P.plain, { ink: false });
	const hw = layout.highway;
	if (hw) {
		const y = hw.y + 0.01;
		// One dash pattern down the whole road, cut where one span meets the next.
		let start = 0;
		for (const s of hw.spans) {
			const end = start + s.length;
			g.place = { x: s.x, y: 0, z: s.z, yaw: s.yaw, size: 1 };
			const mid = start + s.length / 2;
			const first = Math.floor((start - DASH.lead) / DASH.period) * DASH.period + DASH.lead;
			for (let d = first; d < end; d += DASH.period) {
				const a = Math.max(start, d),
					b = Math.min(end, d + DASH.on);
				if (b - a < 0.05) continue;
				// Local x across the deck, z along it, as the deck's box (highway()).
				g.quad(
					[DASH.half, y, a - mid],
					[DASH.half, y, b - mid],
					[-DASH.half, y, b - mid],
					[-DASH.half, y, a - mid],
					yellow
				);
			}
			start = end;
		}
		g.place = IDENTITY;
	}
	for (const o of levelsOf(layout).overpasses) {
		const y = o.y + 0.01;
		if (o.axis === 'x') {
			const at = (o.z0 + o.z1) / 2;
			for (let d = o.x0 + DASH.lead; d + DASH.on < o.x1; d += DASH.period)
				g.quad(
					[d, y, at - DASH.half],
					[d + DASH.on, y, at - DASH.half],
					[d + DASH.on, y, at + DASH.half],
					[d, y, at + DASH.half],
					yellow
				);
		} else {
			const at = (o.x0 + o.x1) / 2;
			for (let d = o.z0 + DASH.lead; d + DASH.on < o.z1; d += DASH.period)
				g.quad(
					[at + DASH.half, y, d],
					[at + DASH.half, y, d + DASH.on],
					[at - DASH.half, y, d + DASH.on],
					[at - DASH.half, y, d],
					yellow
				);
		}
	}
}

/** A straight-ahead arrow painted in a lane, pointing along `dir`. */
function arrow(
	g: Geo,
	s: Street,
	along: number,
	dir: number,
	off: number,
	style: FaceStyle,
	y: number
) {
	const pt = (d: number, o: number): [number, number, number] =>
		s.axis === 'x' ? [along + dir * d, y, s.at + off + o] : [s.at + off + o, y, along + dir * d];
	// Shaft, then the head as a quad folded to a triangle. Turned to face up.
	const shaft = [pt(-3, -0.2), pt(-3, 0.2), pt(1, 0.2), pt(1, -0.2)] as const;
	const head = [pt(1, -0.8), pt(1, 0.8), pt(3, 0), pt(3, 0)] as const;
	for (const q of [shaft, head]) {
		// Pick the order that faces up.
		const [a, b, c, d] = q;
		const ux = b[0] - a[0],
			uz = b[2] - a[2],
			vx = d[0] - a[0],
			vz = d[2] - a[2];
		// The quad's normal is cross(d - a, b - a); its y is this.
		const up = vz * ux - vx * uz > 0;
		if (up) g.quad(a, b, c, d, style);
		else g.quad(b, a, d, c, style);
	}
}

/**
 * Walls, ceiling and girders, and the window wall's sill and frame at +x.
 * With `dress` (#670), the ceiling in bays with their lights, and what stands
 * out of the walls and hangs from the ceiling.
 */
function holdShell(layout: CityLayout, g: Geo, dress: HoldDress | null, lowPower: boolean) {
	const { x0, x1, z0, z1, ceiling, girderDepth } = CITY;
	// One seed to each wall, so the three differ (#359).
	const wall = (seed: number) => face(C.wall, P.holdPlate, { seed });
	// Inward-facing walls: the -x end and both long sides.
	g.quad([x0, 0, z1], [x0, 0, z0], [x0, ceiling, z0], [x0, ceiling, z1], wall(0.17));
	g.quad([x0, 0, z0], [x1, 0, z0], [x1, ceiling, z0], [x0, ceiling, z0], wall(0.52));
	g.quad([x1, 0, z1], [x0, 0, z1], [x0, ceiling, z1], [x1, ceiling, z1], wall(0.86));
	// Flip the sides so they face in: built as an outside box, seen from within.
	flipLast(g, 3);
	// The hull's rounded corners and bulges (#672): each a curved face floor to
	// ceiling, plated as its wall, inked round the whole face and not each piece.
	if (layout.hull)
		for (const f of hullFaces(layout.hull)) {
			const pts = f.points;
			const seed = f.wall === 'south' ? 0.52 : 0.86;
			let total = 0;
			for (let i = 1; i < pts.length; i++)
				total += Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.z - pts[i - 1]!.z);
			let s = 0;
			for (let i = 1; i < pts.length; i++) {
				const a = pts[i - 1]!,
					b = pts[i]!;
				const l = Math.hypot(b.x - a.x, b.z - a.z);
				const uvs: [number, number][] = [
					[s, 0],
					[s + l, 0],
					[s + l, ceiling],
					[s, ceiling]
				];
				// Facing the city: the south wall's faces run +x with the city to their left (+z).
				if (f.wall === 'south')
					g.quad(
						[b.x, 0, b.z],
						[a.x, 0, a.z],
						[a.x, ceiling, a.z],
						[b.x, ceiling, b.z],
						wall(seed),
						[
							[s + l, 0],
							[s, 0],
							[s, ceiling],
							[s + l, ceiling]
						],
						[total, ceiling]
					);
				else
					g.quad(
						[a.x, 0, a.z],
						[b.x, 0, b.z],
						[b.x, ceiling, b.z],
						[a.x, ceiling, a.z],
						wall(seed),
						uvs,
						[total, ceiling]
					);
				s += l;
			}
		}
	const hidden = (x: number, z: number) =>
		pilasterHidden(layout.hull, z === z0 ? 'south' : 'north', x);
	if (dress) holdCeiling(g, dress, C.ceiling);
	else
		g.quad(
			[x0, ceiling, z1],
			[x1, ceiling, z1],
			[x1, ceiling, z0],
			[x0, ceiling, z0],
			face(C.ceiling, P.ceiling)
		);
	const girder = face(C.girder, P.plain);
	// Main girders across the hold, ribs along it, pilasters down the walls.
	for (const x of pilasters()) {
		g.box(x - 5, x + 5, ceiling - girderDepth, ceiling, z0, z1, girder, girder, {
			top: false,
			bottom: true,
			skip: ['z0', 'z1']
		});
		for (const z of [z0, z1]) {
			// Not where the hull stands in front of the wall (#672): it would stand inside it.
			if (hidden(x, z)) continue;
			const inward = z === z0 ? 1 : -1;
			const d = PILASTER.depth;
			g.box(
				x - PILASTER.half,
				x + PILASTER.half,
				0,
				ceiling,
				Math.min(z, z + inward * d),
				Math.max(z, z + inward * d),
				girder,
				girder,
				// Not the face against the wall: hidden, and in the wall's plane (#486).
				{ top: false, skip: [z === z0 ? 'z0' : 'z1'] }
			);
		}
	}
	for (let z = z0 + 175; z < z1 - 20; z += 350) {
		g.box(x0, x1, ceiling - girderDepth * 0.5, ceiling, z - 3, z + 3, girder, girder, {
			top: false,
			bottom: true,
			skip: ['x0', 'x1']
		});
	}
	// The window wall: a sill, then mullions and transoms with the glass between.
	const ww = layout.windowWall;
	const frame = face(C.frame, P.plain);
	// The frame's faces on the hold's edges look out of it, never seen, each in
	// another's plane (#486): left out.
	g.box(ww.x - WINDOW_DEPTH, ww.x, 0, ww.sill, z0, z1, face(C.wall, P.plating), frame, {
		skip: ['z0', 'z1', 'x1']
	});
	for (const z of [z0, ...ww.columns, z1]) {
		const w = z === z0 || z === z1 ? 8 : 3;
		g.box(
			ww.x - WINDOW_DEPTH,
			ww.x,
			ww.sill,
			ceiling,
			Math.max(z0, z - w / 2),
			Math.min(z1, z + w / 2),
			frame,
			frame,
			{ bottom: true, skip: z === z0 ? ['z0', 'x1'] : z === z1 ? ['z1', 'x1'] : ['x1'] }
		);
	}
	for (const y of ww.rows)
		g.box(ww.x - 5, ww.x, y - 1.5, y + 1.5, z0, z1, frame, frame, {
			bottom: true,
			skip: ['z0', 'z1', 'x1']
		});
	g.box(ww.x - 8, ww.x, ceiling - 10, ceiling, z0, z1, girder, girder, {
		top: false,
		bottom: true,
		skip: ['z0', 'z1', 'x1']
	});
	if (dress) drawHoldDress(g, dress, lowPower);
}

/** Turns the last `n` quads to face the other way. */
function flipLast(g: Geo, n: number) {
	const start = g.indices.length - n * 6;
	for (let i = start; i < g.indices.length; i += 3) {
		const t = g.indices[i + 1]!;
		g.indices[i + 1] = g.indices[i + 2]!;
		g.indices[i + 2] = t;
	}
	const vStart = g.normals.length - n * 12;
	for (let i = vStart; i < g.normals.length; i++) g.normals[i] = -g.normals[i]!;
}

/** Triangles a layout costs, per mesh group: what the PR reports. */
export function triangleCounts(geometry: CityGeometry): {
	tiles: number;
	hold: number;
	markings: number;
} {
	return {
		tiles: geometry.tiles.reduce((n, t) => n + t.triangleCount, 0),
		hold: geometry.hold.triangleCount,
		markings: geometry.markings.triangleCount
	};
}

export { SIDEWALK };

const L = {
	/** Retaining walls: a warm pale stone, plated in panels. */
	wall: rgb('#cdc6b4'),
	/** A deck's sides: the planters' cream. */
	deck: rgb('#e6dcc3'),
	tread: rgb('#dcd6c8'),
	rail: rgb('#eef0ec'),
	/** The tram stations' canopies in salmon (the cars are trains.ts's). */
	canopy: rgb('#eba6a9')
} as const;

/** The levels (#297): terraces, decks, ramps and stairs, road bridges over the cuts, the tram. */
function levels(layout: CityLayout, tile: (x: number, z: number) => Geo) {
	const lv = levelsOf(layout);
	for (const t of lv.terraces)
		terrace(tile((t.x0 + t.x1) / 2, (t.z0 + t.z1) / 2), t, lv.ramps, lv.overpasses);
	for (const r of lv.ramps) ramp(tile((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2), r);
	for (const o of lv.overpasses) overpass(tile((o.x0 + o.x1) / 2, (o.z0 + o.z1) / 2), o);
	if (lv.tram) tram(tile, lv.tram);
}

const RAIL = BALUSTRADE;

/**
 * A terrace or a deck: solid to its top, its walls plated, its top paved (a
 * district, a plaza) or the lawn's to lay (a park: ground() lays it), and a
 * balustrade round its edge, open where a ramp, stairs or a road bridge meet it.
 */
function terrace(g: Geo, t: Terrace, ramps: readonly Ramp[], overpasses: readonly Overpass[]) {
	const side = face(t.kind === 'district' ? L.wall : L.deck, P.plating);
	g.box(t.x0, t.x1, 0, t.y, t.z0, t.z1, side, face(C.paving, P.paving));
	const rail = face(L.rail, P.grille);
	for (const r of terraceRails(t, ramps, overpasses))
		g.box(r.x0, r.x1, r.y0, r.y1, r.z0, r.z1, rail);
}

/**
 * A road ramp, smooth over its collision's staircase, its outer side walled
 * and railed; or a flight of stairs, drawn as the very steps it collides as.
 * Both stand against a terrace's wall, which hides their inner side.
 */
function ramp(g: Geo, r: Ramp) {
	const alongX = r.high[0] === 'x';
	const up = r.high[1] === '1';
	// Local frame: s along the climb (0 low, len high), c across from the wall (0) out (wid).
	const len = alongX ? r.x1 - r.x0 : r.z1 - r.z0;
	const wid = alongX ? r.z1 - r.z0 : r.x1 - r.x0;
	const sx = (s: number) => (alongX ? (up ? r.x0 + s : r.x1 - s) : 0);
	const sz = (s: number) => (!alongX ? (up ? r.z0 + s : r.z1 - s) : 0);
	const wallAt = r[r.wall];
	const outSign = r.wall[1] === '0' ? 1 : -1;
	const P3 = (s: number, y: number, c: number): [number, number, number] =>
		alongX ? [sx(s), y, wallAt + outSign * c] : [wallAt + outSign * c, y, sz(s)];
	// Winding: the quads below are written for one handedness; mirror when it flips.
	const flip = (up ? 1 : -1) * outSign * (alongX ? -1 : 1) < 0;
	const quad = (
		a: [number, number, number],
		b: [number, number, number],
		c: [number, number, number],
		d: [number, number, number],
		st: FaceStyle
	) => (flip ? g.quad(a, d, c, b, st) : g.quad(a, b, c, d, st));
	const wall = face(L.wall, P.plating);
	if (r.kind === 'road') {
		quad(
			P3(0, r.y0, wid),
			P3(len, r.y1, wid),
			P3(len, r.y1, 0),
			P3(0, r.y0, 0),
			face(C.road, P.road, { ink: false })
		);
		// The outer side: a wall under the slope.
		quad(P3(0, 0, wid), P3(len, 0, wid), P3(len, r.y1, wid), P3(0, r.y0 + 0.01, wid), wall);
		// The high end's face.
		quad(P3(len, 0, wid), P3(len, 0, 0), P3(len, r.y1, 0), P3(len, r.y1, wid), wall);
		// Its balustrade, both faces.
		const rail = face(L.rail, P.plain);
		const h = RAIL.height;
		quad(P3(0, r.y0 + h, wid), P3(len, r.y1 + h, wid), P3(len, r.y1, wid), P3(0, r.y0, wid), rail);
		quad(
			P3(0, r.y0, wid - 0.05),
			P3(len, r.y1, wid - 0.05),
			P3(len, r.y1 + h, wid - 0.05),
			P3(0, r.y0 + h, wid - 0.05),
			rail
		);
		return;
	}
	const n = Math.max(1, Math.ceil((r.y1 - r.y0) / r.riser - 1e-9));
	const run = len / n;
	const tread = face(L.tread, P.plain);
	for (let k = 0; k < n; k++) {
		const y = r.y0 + ((k + 1) * (r.y1 - r.y0)) / n;
		const yb = r.y0 + (k * (r.y1 - r.y0)) / n;
		const s0 = k * run,
			s1 = s0 + run;
		quad(P3(s0, y, wid), P3(s1, y, wid), P3(s1, y, 0), P3(s0, y, 0), tread);
		// Riser, facing down the flight.
		quad(P3(s0, yb, wid), P3(s0, y, wid), P3(s0, y, 0), P3(s0, yb, 0), tread);
		// The outer side of this step, down to the street.
		quad(P3(s0, 0, wid), P3(s1, 0, wid), P3(s1, y, wid), P3(s0, y, wid), wall);
	}
	quad(P3(len, 0, wid), P3(len, 0, 0), P3(len, r.y1, 0), P3(len, r.y1, wid), wall);
}

/** A road bridge across a cut: its slab, road on top, a balustrade down each side. */
function overpass(g: Geo, o: Overpass) {
	const side = face(L.wall, P.plating);
	g.box(
		o.x0,
		o.x1,
		o.y - OVERPASS.depth,
		o.y,
		o.z0,
		o.z1,
		side,
		face(C.road, P.road, { ink: false }),
		{
			bottom: true
		}
	);
	const rail = face(L.rail, P.grille);
	for (const r of overpassRails(o)) g.box(r.x0, r.x1, r.y0, r.y1, r.z0, r.z1, rail);
}

/**
 * The elevated tram (#297, #1016): two slim beams, one under each track, on
 * pylons down the crown whose heads carry both, and island stations between the tracks under a canopy
 * that spans both, with a yellow line along each edge. The trains are no
 * part of the city's meshes: each is its own (trains.ts), slid along its
 * track by index.ts.
 */
function tram(tile: (x: number, z: number) => Geo, t: Tram) {
	const beam = face(C.concrete, P.plain);
	const { y, z } = t;
	const half = TRAM.beam / 2;
	const under = y - TRAM.depth;
	// Each beam in pieces, so each tile holds its own.
	const piece = 120;
	for (const k of TRACKS) {
		const c = trackZ(t, k);
		for (let x = t.x0; x < t.x1 - 0.01; x += piece) {
			const end = Math.min(t.x1, x + piece);
			tile((x + end) / 2, c).box(x, end, under, y, c - half, c + half, beam, beam, {
				bottom: true
			});
		}
	}
	const pylon = face(C.pylon, P.plain);
	for (const p of tramPylons(t)) {
		const g = tile(p.x, p.z);
		g.box(
			p.x - TRAM.pylon,
			p.x + TRAM.pylon,
			0,
			under - 1.4,
			p.z - TRAM.pylon,
			p.z + TRAM.pylon,
			pylon,
			pylon,
			{ top: false }
		);
		g.box(p.x - 1, p.x + 1, under - 1.4, under, p.z - PYLON_HEAD, p.z + PYLON_HEAD, pylon, pylon, {
			top: false,
			bottom: true
		});
	}
	const deck = face(C.deck, P.plain);
	const canopy = face(L.canopy, P.plain);
	const post = face(C.pole, P.plain);
	const line = face(C.yellow, P.plain, { ink: false });
	const edge = PLATFORM_EDGE;
	for (const s of t.stations) {
		const g = tile((s.x0 + s.x1) / 2, z);
		const top = y + TRAM.floor;
		g.box(s.x0, s.x1, y - 1, top, z - edge, z + edge, deck, deck, { top: false, bottom: true });
		// The paving and the yellow line along each edge, side by side in the
		// platform's one plane (#1531): the line once lay a centimetre over the
		// paving, under a depth step past 90 m on foot, and fought it.
		const lines = [-1, 1]
			.map((side) => [z + side * (edge - 0.55), z + side * (edge - 0.25)] as const)
			.map(([a, b]) => ({ z0: Math.min(a, b), z1: Math.max(a, b), style: line }));
		g.bands(s.x0, s.x1, top, z - edge, z + edge, face(C.paving, P.paving), lines);
		// The canopy's posts, down the island's middle.
		for (let x = s.x0 + 3; x < s.x1 - 2; x += 13)
			g.box(x, x + 0.4, y + TRAM.floor, y + TRAM.canopy, z - 0.2, z + 0.2, post, post, {
				top: false
			});
		const reach = TRAM.track + TRAM.car.width / 2 + 0.6;
		const roof = y + TRAM.canopy;
		g.box(s.x0 + 2, s.x1 - 2, roof, roof + 0.6, z - reach, z + reach, canopy, canopy, {
			bottom: true
		});
		tramStair(g, t, s);
	}
}

/**
 * A station's switchback stair (#932), drawn as the very slabs it collides
 * as: each step and landing a concrete slab, paved on top, the posts under
 * the landings, and a low rail along every open edge, sloped with each flight.
 */
function tramStair(g: Geo, t: Tram, s: Tram['stations'][number]) {
	const parts = stairOf(t, s);
	const side = face(L.wall, P.plain);
	const tread = face(L.tread, P.paving);
	const { slab } = TRAM_STAIR;
	for (const p of [...parts.steps, ...parts.landings])
		g.box(p.x0, p.x1, Math.max(0, p.y - slab), p.y, p.z0, p.z1, side, tread, { bottom: true });
	const post = face(C.pylon, P.plain);
	for (const p of parts.posts) g.box(p.x0, p.x1, 0, p.y, p.z0, p.z1, post, post, { top: false });
	// The rails (core/world/barriers, #1089): a thin panel along each open edge, both faces.
	const rail = face(L.rail, P.grille);
	const h = RAIL.height;
	for (const { a, b, ya, yb } of tramStairRails(t, s)) {
		g.quad([a.x, ya, a.z], [b.x, yb, b.z], [b.x, yb + h, b.z], [a.x, ya + h, a.z], rail);
		g.quad([b.x, yb, b.z], [a.x, ya, a.z], [a.x, ya + h, a.z], [b.x, yb + h, b.z], rail);
	}
}
