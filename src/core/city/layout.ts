import type { HomeId } from '../earth/homePlans';
import type { RuinId } from '../earth/ruinPlans';
import type { Placement } from './dressing';
import type { Bunker } from './bunker';
import type { PrefabId, TowerId } from './kits';
import { seeded } from '../breach/random';
import type { Levels } from './levels';
import type { Tunnel } from './tunnel';
import type { SpacyHangar } from './spacyHangar';
import type { PlaceDef } from '../place/kinds';
import type { HangarPlace } from '../earth/alphaHangar';
import type { Garage } from '../earth/garage';
import type { AlphaWreck } from '../earth/alphaWreck';
import type { OfficeStair } from '../earth/officeStair';
import type { Patch } from '../earth/flowers';
import type { Truck } from '../earth/trucks';
import type { Hive } from '../earth/hive';
import type { Mound } from '../earth/land';
import type { Mesa } from '../earth/mesa';
import type { Locale } from '../world/locale';
import { roofDressing, type RoofMemory } from './roofs';
import { settlePlanters } from './planterSpots';
import { withTallLobbies } from './tallLobby';
import { hitsWay, locate, onWay, pointAt, segments, wayLength } from './ways';
import { parkPlan, plantingAt, type ParkPlan } from './parkPlan';
import {
	HULL_EDGE,
	hullCut,
	hullWays as bentWays,
	inBand,
	inHull,
	makeHull,
	type Hull
} from './hull';

/**
 * Macross City inside the SDF-1 (#216): the shell the interior biome stands
 * on. Engine-free and seeded: the same seed is the same city, a new seed a new
 * one (street rhythm, buildings, roofs and clutter all reroll).
 *
 * The frame is the city's own: metres, y up from the street, x along the hold
 * toward the window wall at +x, z across it. The hold is not measured from the
 * SDF-1 model: the city is its own biome (render/city), and its size is a
 * guess at what reads as a city at the ship's 5x scale (Decisions/0014),
 * cheap to change here.
 *
 * Scale is the mecha's: a Guardian stands 11.3 m and a Battloid 4.0 m
 * (Canon.md). Floors are 4 m, streets at least two Guardians wide.
 */
export const GUARDIAN_HEIGHT = 11.3;
export const BATTLOID_HEIGHT = 4;

export const CITY = {
	x0: -1200,
	x1: 1200,
	z0: -700,
	z1: 700,
	/** The ceiling plate's underside, above the street. */
	ceiling: 440,
	/** How far the ceiling's main girders hang below it. */
	girderDepth: 18,
	/** Open promenade between the last street and the window wall. */
	esplanade: 120,
	/** Storey height: the facades' window rhythm follows it. */
	floor: 4
} as const;

/** How deep the window wall's sill and frame stand in from the hold's end. */
export const WINDOW_DEPTH = 6;
/** The pilasters down both long walls: half-width along x, depth off the wall. */
export const PILASTER = { half: 6, depth: 8 } as const;

/** Where the main girders cross the hold, and the pilasters under their ends stand: x of each. */
export function pilasters(): number[] {
	const out: number[] = [];
	for (let x = CITY.x0 + 80; x < CITY.x1 - 20; x += 160) out.push(x);
	return out;
}

/** Clear air kept between the highest thing on any roof and the girders. */
export const AIRSPACE = 220;
/** The tallest roof, clutter included, stays under this. */
export const MAX_TOP = CITY.ceiling - CITY.girderDepth - AIRSPACE;

export const SIDEWALK = 6;
const STREET = 26;
const AVENUE = 32;
const BOULEVARD = 52;
const MEDIAN = 10;
const PERIMETER = 30;

export interface Rect {
	readonly x0: number;
	readonly x1: number;
	readonly z0: number;
	readonly z1: number;
}

export interface Street {
	/** 'x': runs along x, at z = `at`. 'z': runs along z, at x = `at`. */
	readonly axis: 'x' | 'z';
	readonly at: number;
	readonly width: number;
	/** Planted median down the middle; 0 for none. */
	readonly median: number;
	readonly from: number;
	readonly to: number;
	/**
	 * Paved span `[from, to]` along the street (#3815): absent means paved end to end,
	 * `null` means unpaved dirt end to end, and `[a, b]` is paved between `a` and `b`
	 * and unpaved dirt beyond.
	 */
	readonly paved?: readonly [number, number] | null;
}

/** Whether street `s` is paved at `along` metres along its axis (#3815). */
export function streetPavedAt(s: Street, along: number): boolean {
	if (s.paved === null) return false;
	if (!s.paved) return true;
	return along >= s.paved[0] && along <= s.paved[1];
}

/** A point on plan. */
export interface WayPoint {
	readonly x: number;
	readonly z: number;
}

/**
 * A street off the grid (#664, core/city/ways): its centre line a polyline,
 * any heading, so a straight avenue is two points and a curve is many. The
 * grid's streets cross it where their lines meet its road (`crossings`), as
 * a grid street crosses another; its median is planted between them.
 */
export interface Way {
	/**
	 * `avenue`: the city's diagonal main drag (#664). `hull`: the perimeter
	 * street bent round a rounded corner or a bulge of the hull (#672,
	 * core/city/hull), the hull on one side of it, the city on its `city` side.
	 */
	readonly kind: 'avenue' | 'hull';
	/** The centre line, start to end. */
	readonly path: readonly WayPoint[];
	/** Kerb to kerb. */
	readonly width: number;
	/** The planted median's width; 0 for none. */
	readonly median: number;
	/** Lanes each way. */
	readonly lanes: number;
	/** Where the grid's streets cross its road: [from, to] metres along the centre line, in order. */
	readonly crossings: readonly (readonly [number, number])[];
	/** Where the median is planted: [from, to] along the centre line, open across the crossings. */
	readonly medianRuns: readonly (readonly [number, number])[];
	/** A hull way's (#672): the side of it the city lies on, as the sign of `across` (core/city/ways locate). */
	readonly city?: 1 | -1;
}

/**
 * Blocks merged into one (#664): the cross streets between them built over
 * (`closed`, each from kerb to kerb), the streets that met them ending in a T.
 * The rect is the merged ground, kerb to kerb, sidewalks and all.
 */
export interface Superblock extends Rect {
	/** `hall`: one big building; `court`: buildings round a shared courtyard; `park`: a park. */
	readonly kind: 'hall' | 'court' | 'park';
	readonly closed: readonly Rect[];
}

/** The open square where the avenue crosses the boulevard (#664): its middle and its reach. */
export interface Square {
	readonly x: number;
	readonly z: number;
	readonly radius: number;
}

export type Facade =
	| 'plain'
	| 'ribbon'
	| 'grid'
	| 'fins'
	| 'curtain'
	| 'panel'
	| 'banded'
	/** A house's (#2892, the Earth town): windows on the street storey too, a pier between wide enough for a door. */
	| 'house'
	| 'housewide';
/** `chamfer`: a box with its four upright corners cut off, by `chamfer` metres. */
export type Shape = 'box' | 'cylinder' | 'wedge' | 'chamfer';

export interface Part extends Rect {
	readonly shape: Shape;
	readonly y0: number;
	readonly y1: number;
	readonly facade: Facade;
	/** Index into PALETTE. */
	readonly color: number;
	/** Shop fronts along the bottom storey. */
	readonly shops: boolean;
	/**
	 * Cylinder only: turned half a side and widened so four of its sixteen sides
	 * lie flat on its rect's edges, where a street door can open (#243 lobbies).
	 */
	readonly flush?: boolean;
	/** Chamfer only: how much is cut off each corner. */
	readonly chamfer?: number;
	/** Wedge only: the side whose top edge drops, and by how much. */
	readonly slope?: Slope;
	/**
	 * `?glassfix=off` (#933, debug; #1980 on the layout): its glass runs open to
	 * each face's far corner, as before the fix (its facets have no `uEnd`).
	 * Absent: closed at both corners.
	 */
	readonly openEnds?: true;
	/** Out on the ground past its walls and porch (#3495, a tree fallen on it): solid, but no part of its plan or its pile. */
	readonly outlying?: true;
}

/**
 * A wedge's slanted roof: the side whose top edge drops, and by how much.
 * Built honestly (#714): inside, the top floor rises to the roof, its ceiling
 * the roof's underside (core/city/interior Vault) and its walls and glass up
 * to it, as a flat roof's underside is its top floor's ceiling.
 * `hollow`: the old shortcut instead (`?slantroof=old`, the kill switch): the
 * roof's one outward face over the top floor's flat ceiling, and between them
 * nothing, open to the glass all round.
 */
export interface Slope {
	readonly side: 'x0' | 'x1' | 'z0' | 'z1';
	readonly drop: number;
	readonly hollow?: true;
}

/** The city with every slanted roof the old shortcut (`?slantroof=old`, #714). */
/** The city with street doors only (#1065's kill switch, `?deadends=on`): no back doors nor party doorways. */
export function withDeadEnds(layout: CityLayout): CityLayout {
	return layout.deadEnds ? layout : { ...layout, deadEnds: true };
}

/** The new road with the sidewalks' old 2 m grid (`?roads=grid`, debug, #1046's paving card). */
export function withGridPaving(layout: CityLayout): CityLayout {
	return layout.gridPaving ? layout : { ...layout, gridPaving: true };
}

/** The city with the old street props (#1045): the kits before the EH98 packs'. Tests only since #1252 (the world goldens). */
export function withOldProps(layout: CityLayout): CityLayout {
	return layout.oldProps ? layout : { ...layout, oldProps: true };
}

/** The depots' bunker rooms left bare (#1214): no pipes, gear or rack. Tests only since #1252. */
export function withPlainBunkers(layout: CityLayout): CityLayout {
	return layout.plainBunkers ? layout : { ...layout, plainBunkers: true };
}

/** The White Dragon's units as its restaurant (#1318). */
export function withWhiteDragonRoom(layout: CityLayout): CityLayout {
	return layout.whiteDragonRoom ? layout : { ...layout, whiteDragonRoom: true };
}

export function withHollowSlantRoofs(layout: CityLayout): CityLayout {
	const hollow = (p: Part): Part => (p.slope ? { ...p, slope: { ...p.slope, hollow: true } } : p);
	if (!layout.buildings.some((b) => b.parts.some((p) => p.slope))) return layout;
	return {
		...layout,
		buildings: layout.buildings.map((b) =>
			b.parts.some((p) => p.slope) ? { ...b, parts: b.parts.map(hollow) } : b
		)
	};
}

/**
 * Whether a part shows an underside (#401): it floats above the building's lowest
 * part and the part under it does not cover its whole footprint. Stacked parts
 * keep their hidden bottoms off, so a floor inside stays a floor.
 */
export function overhangs(parts: readonly Part[], i: number): boolean {
	const p = parts[i]!;
	if (i === 0) return false;
	const low = Math.min(...parts.map((q) => q.y0));
	if (p.y0 <= low) return false;
	const q = parts[i - 1]!;
	const covered =
		q.shape === 'box' &&
		q.y1 >= p.y0 &&
		q.y0 <= p.y0 &&
		q.x0 <= p.x0 &&
		q.x1 >= p.x1 &&
		q.z0 <= p.z0 &&
		q.z1 >= p.z1;
	return !covered;
}

/** `lobby` (#243): a round glass lobby on a street corner, a block standing over it. */
export type Archetype = 'block' | 'stepped' | 'podium' | 'round' | 'wedge' | 'chamfer' | 'lobby';
/** `pad`: a helipad, its ring and "H" painted on. `dome`: a dome on a low drum. */
export type Roof = 'plant' | 'garden' | 'glass' | 'pad' | 'dome' | 'bare';

export interface Building {
	readonly lot: Rect;
	readonly archetype: Archetype;
	readonly roof: Roof;
	/** Bottom to top; each stands on the one below. */
	readonly parts: readonly Part[];
	/** A raised rim round the top roof. */
	readonly parapet: boolean;
	/**
	 * A UN Spacy depot (#446, core/depot/depots withDepots): squat concrete,
	 * roll-up doors, drawn as its own prefab. Only with Options > Experimental
	 * > Repair on; absent on every ordinary building.
	 */
	readonly depot?: true;
	/**
	 * The depot as an underground bunker (#1074, core/city/bunker): its one
	 * part is the blockhouse over the stair; the room is under the apron.
	 * Absent on a shed (`?depot=shed`) and every ordinary building.
	 */
	readonly bunker?: Bunker;
	/**
	 * A double-height ground floor (#633, core/city/tallLobby): its lobby's
	 * ceiling two storeys up, the floor between left out, the two storeys
	 * glazed as one from outside. Chosen with the city (cityLayout); absent
	 * on every other building and with `?atrium=off`.
	 */
	readonly tallLobby?: true;
	/**
	 * A pre-built building (#1295, core/city/prefabs): a whole model dropped on
	 * the lot in a generated building's place, sealed shut (exterior only).
	 * `parts` are boxes approximating it, so collision, sight, ruin and radar
	 * read it as any building; the model is drawn over them (render/city/
	 * prefabView). River City's landmark towers (#1294) are prefabs too. Absent on
	 * every other building, with `?landmarks=off` (the towers).
	 */
	readonly prefab?: PrefabPlace;
	/**
	 * Minmei's White Dragon (#1705): the boulevard shopfront whose signs read
	 * WHITE_DRAGON, reserved with the city so no depot, prefab or landmark
	 * tower picks its lot (`claimable`). Absent on every other building.
	 */
	readonly whiteDragon?: true;
	/**
	 * The Earth town's small corporate office (#3444): two storeys with a flat
	 * roof, furnished as an office (with a copier and server rack) and fitted
	 * with an exterior metal stair (`CityLayout.officeStair`) up to its roof.
	 */
	readonly office?: true;
}

/**
 * Whether a later step may put something else in building `b`'s place (#1705):
 * not a depot or a prefab already, and not the White Dragon, reserved first.
 */
export const claimable = (b: Building): boolean => !b.depot && !b.prefab && !b.whiteDragon;

/** Where a pre-built building's model stands (#1295): its origin on the ground, turned to face its street. */
export interface PrefabPlace {
	/** Or one of the Earth town's homes (#2912, core/earth/homePrefabs), or a standing ruin (#3405, core/earth/ruinPlans). */
	readonly id: PrefabId | TowerId | HomeId | RuinId;
	readonly x: number;
	readonly y: number;
	readonly z: number;
	/** Radians about +y, 0 = +z (dressing Placement): the model's front turned to its street. */
	readonly yaw: number;
	/**
	 * Walked into (#1381, core/city/prefabs OPEN_PREFABS): its doors open onto
	 * the city's own inside (core/city/interior), its model the `openprefabs`
	 * kit's, at `scale`; its last part is the body the inside fills. Absent: sealed.
	 */
	readonly open?: PrefabOpen;
	/**
	 * Its parts baked from its model's geometry (#1525, core/city/prefabs
	 * BAKED_PREFABS), not the hand-made boxes: so the render's stand-in reads
	 * the same prefab its parts came from. Absent with `?bakedcollision=off`.
	 */
	readonly baked?: true;
	/** A gas station that still stands whole (#4019, core/earth/gasStation), in the ruin's place and on its ground. Absent: the ruin. */
	readonly whole?: true;
	/**
	 * Where its model draws its own ground floor (#1500), in the world: that
	 * floor's top is the paving's (core/city/ground KERB), so the paving is drawn
	 * open under it (render/city/build), never two floors in one plane. The
	 * pilot's paving stays whole there: its top is the floor's. Absent: the
	 * model draws no floor at the street (its walls stand on the paving).
	 */
	readonly floor?: Rect;
}

/** A walk-in pre-built building's inside (#1381), as core/city/interior plans it: plain numbers. */
export interface PrefabOpen {
	/** Its model's scale. */
	readonly scale: number;
	/** Each street door's middle, in the world, on its body's front face. */
	readonly doors: readonly (readonly [number, number])[];
	/** Its top floor's ceiling (m over its ground), where the model's own is not a storey's. */
	readonly ceiling?: number;
	/**
	 * Its back door (#1706, core/city/interior withPrefabBackDoors): one of its
	 * model's own doorways (`PrefabEnter.back`, by index), opened where the
	 * ground outside is walkable, so it is no dead end. Absent: none opened.
	 */
	readonly back?: readonly PrefabBackDoor[];
	/**
	 * Its stair core faces the other way from its stream's first draw (#1742,
	 * withPrefabBackDoors; core/city/stairFrame chooseFrame reads it): where the
	 * drawn way's spine runs across the way in from every one of its model's
	 * doorways, and the other way clears one.
	 */
	readonly turned?: true;
}

/** A walk-in pre-built building's back door (#1706): which of its model's doorways, where, how wide and how high. */
export interface PrefabBackDoor {
	/** Its index in its model's doorways (`PrefabEnter.back`). */
	readonly index: number;
	/** Its middle on the body's face, in the world. */
	readonly at: readonly [number, number];
	readonly width: number;
	/** Its head's height (m, the world's). */
	readonly top: number;
}

export type PropKind =
	| 'lamp'
	| 'crate'
	| 'canister'
	| 'tree'
	| 'planter'
	| 'car'
	| 'bench'
	| 'ac'
	| 'tank'
	| 'skylight'
	| 'mast'
	| 'vent'
	| 'shrub'
	/** A traffic light on a street corner, its arm out over the road. */
	| 'signal'
	/** The show's long low sedan, and a van: the cars that are not the wedge. */
	| 'sedan'
	| 'van'
	/** A roof dome on its drum; `size` is its radius in metres. */
	| 'dome'
	/** Roof machinery (#337, roofs.ts). `duct`: `size` x 10 m long. */
	| 'chiller'
	| 'duct'
	| 'housing'
	/** The stair's headhouse on a roof it comes up onto (#409, roofs.ts): the core's footprint, its door facing +z. */
	| 'headhouse'
	| 'stilt'
	| 'dish'
	| 'aerial'
	/** A railing along a roof edge: `size` is its length in metres. */
	| 'rail'
	/** A red warning light, `height` above `y`; `size` is its blink phase 0-1, `color` 0 on a mast, 1 on its own post. */
	| 'beacon';

export interface Prop {
	readonly kind: PropKind;
	readonly x: number;
	/** The ground (or roof) it stands on. */
	readonly y: number;
	readonly z: number;
	/** Radians about +y. */
	readonly yaw: number;
	/** Size multiplier on the kind's own. */
	readonly size: number;
	/** Top of the prop above `y`, for clearance checks. */
	readonly height: number;
	/** Index into PALETTE, for the props that take a body colour. */
	readonly color: number;
	/**
	 * Where a park's or plaza's tree or planter was drawn, before its plan stood
	 * it on a slot (#2274): the dressing spends that spot's accent draws, so no
	 * street prop's pick after it moves.
	 */
	readonly drawnAt?: readonly [number, number];
}

/** A raised walkway over a street, between two buildings. */
export interface Bridge extends Rect {
	/** Deck height. */
	readonly y: number;
	readonly axis: 'x' | 'z';
}

export interface Sign {
	readonly x: number;
	readonly y: number;
	readonly z: number;
	/** Outward facing direction about +y, radians (0 = +z). */
	readonly yaw: number;
	readonly width: number;
	readonly height: number;
	readonly label: string;
	/** Index into SIGN_COLOURS. */
	readonly style: number;
	/** A billboard on legs on a roof's street edge, not a board on a shopfront. */
	readonly roof?: boolean;
	/**
	 * The building whose shopfront it hangs over (an index into `buildings`):
	 * the shop's kind, as a passer-by reads it (#655: Minmei's disc is in a
	 * RECORDS shop, the stereo in a RADIO one). Absent on a roof's billboard.
	 */
	readonly building?: number;
	/**
	 * What the seeded stream drew for it, set only where that is not what it
	 * reads: a building is one business (#1094), so its later signs repeat its
	 * first's name. The cassette shops are still picked by the drawn names
	 * (cassette/sites), so they stand where they stood before.
	 */
	readonly drawn?: string;
}

/** The name the seeded stream drew for a sign, before its building was made one business (#1094). */
export const drawnLabel = (s: Sign): string => s.drawn ?? s.label;

function withoutDrawn(s: Sign): Sign {
	const out: { -readonly [K in keyof Sign]: Sign[K] } = { ...s };
	delete out.drawn;
	return out;
}

/** A straight piece of the elevated highway's deck: its centre, heading and length. */
export interface DeckSpan {
	readonly x: number;
	readonly z: number;
	/** The heading of its length about +y, radians (0 = +z, like a prop's yaw). */
	readonly yaw: number;
	readonly length: number;
}

/**
 * The elevated highway (#243): out of the hold's far wall along one street,
 * round a curve over a corner block, then across the city to a long wall.
 */
export interface Highway {
	readonly width: number;
	/** The deck's top. */
	readonly y: number;
	/** The deck's thickness: its underside is `y - depth`. */
	readonly depth: number;
	readonly spans: readonly DeckSpan[];
	/** Where its columns stand. */
	readonly pylons: readonly { readonly x: number; readonly z: number }[];
}

/** An overhead signal gantry across the boulevard (#243): the beam's footprint, its height and its posts. */
export interface Gantry extends Rect {
	readonly y0: number;
	readonly y1: number;
	/** z of each upright: one on each sidewalk, one on the median. */
	readonly posts: readonly number[];
	/** Which way along x its signal heads face: toward the traffic coming at them. */
	readonly facing: 1 | -1;
}

/** A striped awning over a shopfront (#243), in the frame of the wall it hangs from. */
export interface Awning {
	readonly x: number;
	readonly z: number;
	/** Outward from the wall, like a sign's. */
	readonly yaw: number;
	readonly width: number;
	/** How far it reaches out over the sidewalk. */
	readonly depth: number;
	/** Its top edge, against the wall. */
	readonly y: number;
	/** How far its front edge hangs below `y`. */
	readonly drop: number;
	/** Index into the awning colours (render/city/build). */
	readonly style: number;
}

export interface WindowWall {
	readonly x: number;
	/** The solid wall below the glass. */
	readonly sill: number;
	/** z of each vertical mullion. */
	readonly columns: readonly number[];
	/** y of each horizontal transom. */
	readonly rows: readonly number[];
}

/** Parks and plazas: open blocks. */
export interface Open extends Rect {
	readonly kind: 'park' | 'plaza';
}

/** The street (#1763): the root place, anywhere outdoors no other place claims; roofs and lots too. */
export const STREET_PLACE: PlaceDef<'street'> = {
	kind: 'street',
	within: [],
	rules: { canShoot: true, indoors: false, floor: null }
};

export interface CityLayout {
	readonly seed: number;
	readonly streets: readonly Street[];
	readonly buildings: readonly Building[];
	readonly open: readonly Open[];
	readonly props: readonly Prop[];
	readonly bridges: readonly Bridge[];
	readonly signs: readonly Sign[];
	readonly windowWall: WindowWall;
	/** Null only if no street suits it, which the grid's sizes make rare. */
	readonly highway: Highway | null;
	readonly gantries: readonly Gantry[];
	readonly awnings: readonly Awning[];
	/** Terraces, ramps, cuts and the tram (#297): only with the Options toggle on (levels.ts). */
	readonly levels?: Levels;
	/** The streets off the grid (#664): the diagonal avenue. Empty or absent on the plain grid. */
	readonly ways?: readonly Way[];
	/** Merged blocks (#664). Empty or absent on the plain grid. */
	readonly superblocks?: readonly Superblock[];
	/** Where the avenue crosses the boulevard (#664), or null. */
	readonly square?: Square | null;
	/**
	 * The hull at the city's edges (#672, core/city/hull): rounded corners and
	 * bulges, the perimeter street bent round them (its `hull` ways). Null or
	 * absent with `?hulledge=off`: straight walls.
	 */
	readonly hull?: Hull | null;
	/**
	 * The road tunnel under the boulevard (#671, core/city/tunnel): its line
	 * and two mouths. Null or absent with the Experimental switch off.
	 */
	readonly tunnel?: Tunnel | null;
	/**
	 * The U.N. Spacy hangars (#1258, #1771, core/city/spacyHangar): under every
	 * depot whose lot takes one, its lift on the depot's apron and the hall
	 * under it, in building order. Absent or empty with `?unhangar=off`.
	 */
	readonly spacyHangars?: readonly SpacyHangar[];
	/** The Earth town's garages (#2902, core/earth/garage), one of which holds a spare Cyclone. Absent elsewhere. */
	readonly garages?: readonly Garage[];
	/** The Earth town's hangar with the Alpha Fighter in it (#4362, core/earth/alphaHangar; Experimental `?alphahives=on`). Absent: there is none. */
	readonly hangar?: HangarPlace;
	/** The Earth town's trucks (#2903, core/earth/trucks), where scrap is spent (#3438). Absent elsewhere. */
	readonly trucks?: readonly Truck[];
	/** The Earth town's Flowers of Life (#3227, core/earth/flowers), each with a pod of Protoculture. Absent elsewhere. */
	readonly flowers?: readonly Patch[];
	/** What was left in the yards of the Earth town's homes (#2912, core/earth/yards): fences, toys, mailboxes. Absent elsewhere. */
	readonly yards?: readonly Placement[];
	/** Barricades lie across the Earth town's streets (#3270, core/earth/debris). Absent elsewhere. */
	readonly barricades?: true;
	/** The Earth town's mesa on the way into the Earth town (#2905, core/earth/mesa). Absent elsewhere. */
	readonly mesa?: Mesa;
	/** The Invid hive in its crater out in the ruins (#4365, core/earth/hive; Experimental `?alphahives=on`). Absent elsewhere. */
	readonly hive?: Hive;
	/** The corporate office's exterior metal stair to its roof (#3444, core/earth/officeStair). Absent elsewhere. */
	readonly officeStair?: OfficeStair;
	/** The wrecked grey Alpha Fighter out in the ruins (#3444, core/earth/alphaWreck). Absent elsewhere. */
	readonly alpha?: AlphaWreck;
	/**
	 * The kill switch for #1065 (`?deadends=on`): street doors only, as before,
	 * no back or side doors. Absent in the standard city.
	 */
	readonly deadEnds?: true;
	/** `?roads=grid` (debug, #1046's paving card): the new road, but every sidewalk the old 2 m grid. */
	readonly gridPaving?: true;
	/**
	 * The old street props (#1045) in place of the EH98 packs': the packs are
	 * standard (#1252); kept for the world goldens taken with these. Absent in the standard city.
	 */
	readonly oldProps?: true;
	/**
	 * The depots' bunker rooms bare (#1214), as #1074 built them: no pipes, power
	 * gear, plating or pallet rack (core/city/bunkerDress). Tests only since #1252.
	 * Absent in the standard city.
	 */
	readonly plainBunkers?: true;
	/**
	 * The White Dragon's units as its restaurant (#1318, standard,
	 * #1784): tables, lanterns, a till and a kitchen pass
	 * (core/city/whiteDragon). Absent only in tests that build a plain city.
	 */
	readonly whiteDragonRoom?: true;
	/**
	 * `?glassfix=off` (#933, debug): every part's glass open to its far corners
	 * (`Part.openEnds`), and the shader's (`GLASS_OPEN_ENDS`). Carried by the
	 * city, never a module switch (#1980). Absent: closed.
	 */
	readonly openEnds?: true;
	/**
	 * `?tvs=off` (#1059): its office floors are planned with no TVs (each inside
	 * carries it, `Interior.tvs`). Carried by the city, never a module switch
	 * (#1980). Absent: TVs left on.
	 */
	readonly tvs?: false;
	/**
	 * Where it stands (#2775, core/world/locale): the ground shared code keeps
	 * to. Absent in the SDF-1's city, whose place is its hold (`localeOf`).
	 */
	readonly locale?: Locale;
	/**
	 * What rises from an open place's flat ground (#2891, core/earth/land): dunes
	 * and old rubble. Absent in the SDF-1's city.
	 */
	readonly land?: readonly Mound[];
}

/**
 * How the city is laid out: `avenue` false is the plain grid of before #664.
 * Tests only (#717): their fixtures and the check that the avenue moves none
 * of the grid's streets (ways.checks.ts). The game always lays the avenue.
 * `hull` false the straight walls of before #672 (`?hulledge=off`).
 */
export interface CityOptions {
	readonly avenue?: boolean;
	readonly hull?: boolean;
	/** The road tunnel (#671), placed after the levels (core/city/levels macrossCity): off by default. */
	readonly tunnel?: boolean;
	/**
	 * Footbridges only where both ends land on a floor (#996): standard. False
	 * keeps every footbridge #866 laid, a few of them ending on a wall with no
	 * floor behind it (a wedge's attic, a chamfer's corner): the city the world's
	 * goldens (core/world/golden) were captured from.
	 */
	readonly landings?: boolean;
}

/**
 * Pastels and creams off the reference stills (Reference/city-exteriors):
 * lavender, periwinkle, cream, peach, mint, powder blue, ochre, salmon, the
 * pale greys and the off-white. Hex, so core stays engine-free.
 */
export const PALETTE = [
	'#bdb5ea',
	'#93a3e3',
	'#efe2c2',
	'#f1bd8f',
	'#b7e2cd',
	'#b9d3ec',
	'#e3b25e',
	'#eba6a9',
	'#d9d8cf',
	'#f2efe6',
	'#c9dfa3',
	'#a9b8c6'
] as const;

/** Invented shop names, kept short and of the period, and the White Dragon (Canon.md). */
export const SIGN_LABELS = [
	'CAFE',
	'BOOKS',
	'RADIO',
	'HOTEL',
	'FLOWERS',
	'BANK',
	'RECORDS',
	'BAKERY',
	'TAILOR',
	'CINEMA',
	'PHOTO',
	'NOODLES',
	'DELI',
	'TOYS',
	'SHOES',
	'PHARMACY',
	'DINER',
	'GAMES',
	'MARKET',
	'TV'
] as const;
export const WHITE_DRAGON = 'WHITE DRAGON';
export type SignLabel = (typeof SIGN_LABELS)[number];

/**
 * The shop labels with a Japanese partner (#1292, the city upgrade's slice 8):
 * the Japanese Street pack's shop of the same trade (core/city/kits
 * `JS_SHOPFRONTS`), whose fascia and lettering a shop of that label wears
 * beside its English sign (core/city/relief). Six of the twenty: about one
 * shop sign in three is bilingual. Never RECORDS or RADIO: the story's shops
 * keep their own signs (#655, #690).
 */
export const SIGN_PARTNERS: Readonly<
	Partial<Record<SignLabel, 'ramen' | 'cafe' | 'bakery' | 'books' | 'flowers' | 'greengrocer'>>
> = {
	NOODLES: 'ramen',
	CAFE: 'cafe',
	BAKERY: 'bakery',
	BOOKS: 'books',
	FLOWERS: 'flowers',
	MARKET: 'greengrocer'
};
export const SIGN_STYLES = 6;
/** Rooftop billboards: invented names, no real brands, no show logos. */
export const ROOF_LABELS = [
	'ORBIT',
	'STARLIGHT',
	'SKYWAY',
	'COMET',
	'METEOR',
	'HOTEL',
	'CINEMA'
] as const;
export const AWNING_STYLES = 5;
/** The glass of a corner lobby: the mint of the reference still's (PALETTE index). */
const LOBBY_GLASS = 4;

type Rnd = () => number;

const range = (rnd: Rnd, a: number, b: number) => a + (b - a) * rnd();

/** A park's or plaza's `t`th tree or planter stood on its plan's slot (#2274): where it was drawn without one. */
const onPlan = (plan: ParkPlan | null, t: number, p: Prop): Prop => {
	if (!plan) return p;
	const [x, z] = plantingAt(plan, t);
	return { ...p, x, z, drawnAt: [p.x, p.z] };
};
const pick = <T>(rnd: Rnd, list: readonly T[]): T => list[Math.floor(rnd() * list.length)]!;

/** Street centres across one axis, perimeter to perimeter. */
function streetLines(
	rnd: Rnd,
	from: number,
	to: number,
	minBlock: number,
	maxBlock: number,
	width: () => number
): { at: number; width: number }[] {
	const lines = [{ at: from + PERIMETER / 2, width: PERIMETER }];
	let edge = from + PERIMETER;
	for (;;) {
		const w = width();
		const at = edge + range(rnd, minBlock, maxBlock) + w / 2;
		if (at + w / 2 + minBlock > to - PERIMETER) break;
		lines.push({ at, width: w });
		edge = at + w / 2;
	}
	lines.push({ at: to - PERIMETER / 2, width: PERIMETER });
	return lines;
}

function inset(r: Rect, by: number): Rect {
	return { x0: r.x0 + by, x1: r.x1 - by, z0: r.z0 + by, z1: r.z1 - by };
}

/** Splits a span into pieces no narrower than `min`, about `target` long, with gaps. */
function split(rnd: Rnd, a: number, b: number, min: number, target: number): [number, number][] {
	const len = b - a;
	const n = Math.max(1, Math.min(Math.floor(len / min), Math.round(len / target)));
	const cuts = [a];
	for (let i = 1; i < n; i++) cuts.push(a + (len * i) / n + range(rnd, -0.2, 0.2) * (len / n));
	cuts.push(b);
	const out: [number, number][] = [];
	for (let i = 0; i < n; i++) {
		const gap = i < n - 1 && rnd() < 0.5 ? range(rnd, 2, 5) : 0;
		out.push([cuts[i]!, cuts[i + 1]! - gap]);
	}
	return out;
}

const storeys = (h: number) => Math.max(1, Math.round(h / CITY.floor)) * CITY.floor;

/**
 * How tall a lot builds. The stills' downtown is mostly four to twelve
 * storeys, chunky rather than slender, with the odd tower; downtown (the
 * middle, the boulevard) rises highest.
 */
function heightAt(rnd: Rnd, x: number, z: number): number {
	const centre =
		1 - Math.min(1, Math.hypot(x / (CITY.x1 - CITY.x0), (z / (CITY.z1 - CITY.z0)) * 1.4) * 1.6);
	if (rnd() < 0.05 + 0.1 * centre) return storeys(range(rnd, 70, MAX_TOP - 30));
	return storeys(14 + 46 * rnd() ** 1.6 * (0.55 + 0.45 * centre));
}

function partOf(
	r: Rect,
	y0: number,
	y1: number,
	facade: Facade,
	color: number,
	extra: Partial<Pick<Part, 'shape' | 'shops' | 'slope' | 'chamfer' | 'flush'>> = {}
): Part {
	return {
		x0: r.x0,
		x1: r.x1,
		z0: r.z0,
		z1: r.z1,
		y0,
		y1,
		facade,
		color,
		shape: extra.shape ?? 'box',
		shops: extra.shops ?? false,
		...(extra.slope ? { slope: extra.slope } : {}),
		...(extra.chamfer ? { chamfer: extra.chamfer } : {}),
		...(extra.flush ? { flush: true } : {})
	};
}

const FACADES: readonly Facade[] = [
	'ribbon',
	'ribbon',
	'banded',
	'banded',
	'panel',
	'panel',
	'panel',
	'grid',
	'fins',
	'curtain'
];

/**
 * `wedge`: a lot the avenue cut (#664) leans its roof down toward it, the
 * side named: the flatiron's tip, in the city's own wedge (taste guess).
 */
function building(
	rnd: Rnd,
	lot: Rect,
	onStreet: boolean,
	corner = false,
	wedge?: 'x0' | 'x1' | 'z0' | 'z1'
): Building {
	const w = lot.x1 - lot.x0;
	const d = lot.z1 - lot.z0;
	const cx = (lot.x0 + lot.x1) / 2;
	const cz = (lot.z0 + lot.z1) / 2;
	const h = heightAt(rnd, cx, cz);
	const color = Math.floor(rnd() * PALETTE.length);
	const accent = (color + 1 + Math.floor(rnd() * (PALETTE.length - 1))) % PALETTE.length;
	const facade = pick(rnd, FACADES);
	const shops = onStreet && rnd() < 0.75;
	const parts: Part[] = [];
	let archetype: Archetype;
	const roll = rnd();
	const square = Math.min(w, d) / Math.max(w, d);
	if (wedge && h <= 90) {
		archetype = 'wedge';
		const run = wedge[0] === 'x' ? w : d;
		const drop = Math.min(h * 0.4, run * range(rnd, 0.3, 0.6));
		parts.push(
			partOf(lot, 0, h, rnd() < 0.5 ? 'curtain' : facade, color, {
				shape: 'wedge',
				shops,
				slope: { side: wedge, drop }
			})
		);
	} else if (corner && rnd() < 0.12 && square > 0.75 && Math.min(w, d) >= 20 && h <= 100) {
		// The round glass lobby of city_street_3.jpg: two storeys of glass drum on
		// the corner, the block standing over it and overhanging its curve.
		archetype = 'lobby';
		const glass = CITY.floor * 2;
		parts.push(partOf(lot, 0, glass, 'curtain', LOBBY_GLASS, { shape: 'cylinder', flush: true }));
		parts.push(partOf(lot, glass, Math.max(h, glass + 12), facade, color));
	} else if (roll < 0.1 && square > 0.7 && Math.min(w, d) >= 22 && h <= 100) {
		archetype = 'round';
		const base = Math.min(h, storeys(range(rnd, 8, 16)));
		parts.push(partOf(lot, 0, base, 'plain', accent, { shops }));
		const s = Math.min(w, d) * range(rnd, 0.72, 0.9);
		const core = {
			x0: cx - s / 2,
			x1: cx + s / 2,
			z0: cz - s / 2,
			z1: cz + s / 2
		};
		parts.push(partOf(core, base, Math.max(base + 8, h), 'curtain', color, { shape: 'cylinder' }));
	} else if (roll < 0.32 && h >= 36 && Math.min(w, d) >= 30) {
		archetype = 'podium';
		const base = storeys(range(rnd, 8, 16));
		parts.push(partOf(lot, 0, base, rnd() < 0.5 ? 'plain' : 'ribbon', accent, { shops }));
		const m = range(rnd, 4, Math.min(w, d) * 0.25);
		parts.push(partOf(inset(lot, m), base, h, facade, color));
	} else if (roll < 0.55 && h >= 28 && Math.min(w, d) >= 24) {
		archetype = 'stepped';
		const tiers = h > 70 && Math.min(w, d) > 34 ? 3 : 2;
		let r = lot;
		let y = 0;
		for (let t = 0; t < tiers; t++) {
			const top = t === tiers - 1 ? h : storeys(y + (h - y) * range(rnd, 0.45, 0.7));
			parts.push(partOf(r, y, top, facade, t % 2 ? accent : color, { shops: t === 0 && shops }));
			y = top;
			const m = Math.min((r.x1 - r.x0) * 0.18, (r.z1 - r.z0) * 0.18, range(rnd, 3, 8));
			// Step in on two sides only, now and then: a corner tower.
			r = rnd() < 0.5 ? inset(r, m) : { x0: r.x0 + m * 2, x1: r.x1, z0: r.z0, z1: r.z1 - m * 2 };
		}
	} else if (roll < 0.66 && Math.min(w, d) >= 20) {
		archetype = 'chamfer';
		const cut = Math.min(w, d) * range(rnd, 0.12, 0.25);
		parts.push(partOf(lot, 0, h, facade, color, { shape: 'chamfer', shops, chamfer: cut }));
	} else if (roll < 0.76 && h <= 90) {
		archetype = 'wedge';
		const side = pick(rnd, ['x0', 'x1', 'z0', 'z1'] as const);
		const run = side[0] === 'x' ? w : d;
		const drop = Math.min(h * 0.4, run * range(rnd, 0.3, 0.6));
		parts.push(
			partOf(lot, 0, h, rnd() < 0.5 ? 'curtain' : facade, color, {
				shape: 'wedge',
				shops,
				slope: { side, drop }
			})
		);
	} else {
		archetype = 'block';
		parts.push(partOf(lot, 0, h, facade, color, { shops }));
		// A crown on some: a plant room or a narrower top storey.
		if (rnd() < 0.3 && Math.min(w, d) > 20) {
			const m = Math.min(w, d) * range(rnd, 0.15, 0.3);
			parts.push(partOf(inset(lot, m), h, h + storeys(range(rnd, 4, 9)), 'plain', accent));
		}
	}
	const sloped = archetype === 'wedge';
	const roofRoll = rnd();
	const roof: Roof = sloped
		? 'bare'
		: archetype === 'round'
			? roofRoll < 0.4
				? 'pad'
				: roofRoll < 0.75
					? 'dome'
					: 'plant'
			: roofRoll < 0.44
				? 'plant'
				: roofRoll < 0.6
					? 'glass'
					: roofRoll < 0.74
						? 'garden'
						: roofRoll < 0.82
							? 'pad'
							: roofRoll < 0.9
								? 'dome'
								: 'bare';
	const rimmed = !sloped && archetype !== 'round' && parts.at(-1)!.shape !== 'chamfer';
	return { lot, archetype, roof, parts, parapet: rimmed && rnd() < 0.55 };
}

/**
 * Spends the draws the roofs' old dressing took from the layout's stream
 * (#337), and keeps nothing: the roofs are dressed by roofs.ts from their own
 * generator now, but every street, sign, bridge and car after a roof was laid
 * out from what this left in the stream, and the tuned seeds (and the
 * street-level baselines) depend on them staying where they were. Retire it
 * with the next deliberate reshuffle of the city.
 */
function spendRoofDraws(rnd: Rnd, b: Building) {
	const props: Prop[] = [];
	const top = b.parts.at(-1)!;
	if (top.shape === 'wedge') return;
	const y = top.y1;
	const room = Math.min(MAX_TOP - y, 12);
	const margin = Math.max(2.5, top.chamfer ?? 0);
	const w = top.x1 - top.x0 - margin * 2;
	const d = top.z1 - top.z0 - margin * 2;
	if (w < 4 || d < 4) return;
	const at = () => ({ x: top.x0 + margin + rnd() * w, z: top.z0 + margin + rnd() * d });
	const yaw = rnd() < 0.5 ? 0 : Math.PI / 2;
	const add = (kind: PropKind, size: number, height: number, color = 8) => {
		if (height * size > room) return;
		props.push({ kind, ...at(), y, yaw, size, height: height * size, color });
	};
	const area = w * d;
	switch (b.roof) {
		case 'plant': {
			const n = Math.min(10, 2 + Math.floor(area / 250));
			for (let i = 0; i < n; i++) add('ac', range(rnd, 0.8, 1.4), 2.4, 8);
			if (rnd() < 0.7) add('tank', range(rnd, 0.8, 1.3), 5.5, 11);
			if (rnd() < 0.5) add('vent', range(rnd, 0.8, 1.2), 1.6, 8);
			if (rnd() < 0.35) add('mast', range(rnd, 0.8, 1.4), 8, 9);
			break;
		}
		case 'glass': {
			const s = Math.min(w, d) * range(rnd, 0.3, 0.55);
			props.push({
				kind: 'skylight',
				x: (top.x0 + top.x1) / 2,
				z: (top.z0 + top.z1) / 2,
				y,
				yaw,
				size: s,
				height: Math.min(s * 0.45, room),
				color: 5
			});
			add('ac', 1, 2.4, 8);
			break;
		}
		case 'garden': {
			const n = Math.min(8, 1 + Math.floor(area / 200));
			for (let i = 0; i < n; i++) add('shrub', range(rnd, 0.8, 1.5), 3, 10);
			add('ac', 1, 2.4, 8);
			break;
		}
		case 'dome': {
			// A dome on a low drum, in the middle: sized in metres, like the skylight.
			const r = Math.min(Math.min(w, d) * range(rnd, 0.28, 0.4), 16, (room - 1.5) / 0.75);
			if (r < 3) break;
			props.push({
				kind: 'dome',
				x: (top.x0 + top.x1) / 2,
				z: (top.z0 + top.z1) / 2,
				y,
				yaw,
				size: r,
				height: 1.5 + r * 0.75,
				color: (top.color + 3) % PALETTE.length
			});
			if (rnd() < 0.5) add('ac', 1, 2.4, 8);
			break;
		}
		case 'pad':
			add('vent', 1, 1.6, 8);
			if (rnd() < 0.5) add('mast', 1, 8, 9);
			break;
		case 'bare':
			if (rnd() < 0.5) add('ac', 1, 2.4, 8);
			break;
	}
}

/** Kerb-side clutter along one side of one block: lamps, trees, crates, cars. */
function frontage(
	rnd: Rnd,
	props: Prop[],
	along: 'x' | 'z',
	from: number,
	to: number,
	kerb: number,
	out: number,
	trees: boolean
) {
	// `kerb`: the kerb line; `out`: +1 if the street lies to +z/+x of it.
	const put = (kind: PropKind, s: number, off: number, extra: Partial<Prop> = {}) => {
		const c = kerb - out * off;
		const yaw = along === 'x' ? 0 : Math.PI / 2;
		props.push({
			kind,
			x: along === 'x' ? s : c,
			z: along === 'x' ? c : s,
			y: 0,
			yaw,
			size: 1,
			height: 6,
			color: 9,
			...extra
		});
	};
	const lampStep = range(rnd, 26, 34);
	for (let s = from + 6; s < to - 4; s += lampStep) put('lamp', s, 1.2, { height: 7.5 });
	// The hand-made hydrants are gone (#755); both draws stay so nothing else moves.
	if (rnd() < 0.8) range(rnd, from + 4, to - 4);
	if (trees)
		for (let s = from + 12; s < to - 8; s += 18)
			put('tree', s, 2.6, { height: 9, size: range(rnd, 0.85, 1.2) });
	// Dropped in a rush: crates and canisters in heaps against the shopfronts.
	const heaps = Math.floor(rnd() * 3);
	for (let h = 0; h < heaps; h++) {
		const s = range(rnd, from + 3, to - 3);
		const n = 1 + Math.floor(rnd() * 4);
		for (let i = 0; i < n; i++) {
			const kind: PropKind = rnd() < 0.55 ? 'crate' : 'canister';
			put(kind, s + range(rnd, -2.5, 2.5), SIDEWALK - range(rnd, 0.8, 2), {
				yaw: rnd() * Math.PI,
				size: range(rnd, 0.8, 1.3),
				height: kind === 'crate' ? 1.4 : 1.3,
				color: Math.floor(rnd() * PALETTE.length)
			});
		}
	}
	if (rnd() < 0.25) put('bench', range(rnd, from + 5, to - 5), SIDEWALK - 1, { height: 1 });
}

/** Abandoned cars along one street, stopped where their drivers left them. */
function cars(rnd: Rnd, props: Prop[], s: Street) {
	const lanes = s.width - s.median;
	const half = s.median / 2;
	const len = s.to - s.from;
	const n = Math.floor((len / 70) * range(rnd, 0.5, 1.3));
	for (let i = 0; i < n; i++) {
		const along = range(rnd, s.from + 20, s.to - 20);
		const side = rnd() < 0.5 ? -1 : 1;
		const offset = side * (half + range(rnd, 2, lanes / 2 - 2.5));
		const heading = (side > 0 ? 0 : Math.PI) + range(rnd, -0.45, 0.45);
		const shape = rnd();
		const kind: PropKind = shape < 0.6 ? 'car' : shape < 0.85 ? 'sedan' : 'van';
		props.push({
			kind,
			x: s.axis === 'x' ? along : s.at + offset,
			z: s.axis === 'x' ? s.at + offset : along,
			y: 0,
			yaw: (s.axis === 'x' ? Math.PI / 2 : 0) + heading,
			size: 1,
			height: kind === 'van' ? 2.5 : kind === 'sedan' ? 1.3 : 1.6,
			color: Math.floor(rnd() * PALETTE.length)
		});
	}
}

export function cityLayout(seed: number, options: CityOptions = {}): CityLayout {
	const rnd = seeded(seed);
	const blockEnd = CITY.x1 - CITY.esplanade;
	// Along x: the long blocks; across: shorter ones, and the boulevard nearest the middle.
	const zLines = streetLines(rnd, CITY.z0, CITY.z1, 70, 120, () => (rnd() < 0.3 ? AVENUE : STREET));
	const mid = zLines
		.slice(1, -1)
		.reduce((best, l) => (Math.abs(l.at) < Math.abs(best.at) ? l : best), zLines[1]!);
	mid.width = BOULEVARD;
	const xLines = streetLines(rnd, CITY.x0, blockEnd, 90, 170, () =>
		rnd() < 0.25 ? AVENUE : STREET
	);
	const streets: Street[] = [
		...zLines.map((l) => ({
			axis: 'x' as const,
			at: l.at,
			width: l.width,
			median: l === mid ? MEDIAN : 0,
			from: CITY.x0,
			to: blockEnd
		})),
		...xLines.map((l) => ({
			axis: 'z' as const,
			at: l.at,
			width: l.width,
			median: 0,
			from: CITY.z0,
			to: CITY.z1
		}))
	];
	const grid = highway(rnd, zLines, xLines, mid);
	// The hull at the edges (#672), on a stream of its own, kept off the avenue
	// where it meets a wall and off the highway: made once the avenue's line is
	// drawn, before the superblocks, which keep off it.
	let hull = null as Hull | null;
	const hullOf = (avenue: Way | null) =>
		(hull = options.hull === false ? null : makeHull(seed, { avenue, highway: grid }));
	// The diagonal avenue and the superblocks (#664), on a stream of their own:
	// every draw the grid's city took is still taken, in order, so with them
	// off (`?avenue=off`) this is the city of before, and with them on it is
	// that city cut, not another one.
	const shape =
		options.avenue === false ? null : cityShape(seed, streets, zLines, xLines, mid, grid, hullOf);
	if (!shape) hullOf(null);
	const ways = shape ? [shape.avenue] : [];
	const bent = hull ? bentWays(hull, streets) : [];
	// The hull's own: its cut lots, their pockets, its road's clutter.
	const hullRnd = seeded((seed ^ 0x672e0a11) >>> 0);
	const square = shape?.square ?? null;
	const supers = shape?.superblocks ?? [];
	// The highway's columns never stand in the avenue: its deck spans it.
	// Nor in the hull (#672), nor its bent road.
	const road =
		grid && (ways.length || hull)
			? {
					...grid,
					pylons: grid.pylons.filter(
						(p) => !ways.some((w) => onWay(w, p.x, p.z, 4)) && !(hull && inBand(hull, p.x, p.z, 4))
					)
				}
			: grid;
	const walled = (r: Rect) => !!hull && hullCut(hull, r) !== 'keep';
	// A lot by the hull, cut back off its bent road; checked against the road as
	// drawn, in straight pieces, and cut back further where a piece's corner reaches it.
	const tooNear = (r: Rect) => bent.some((w) => hitsWay(w, r, w.width / 2 + SIDEWALK + 0.05));
	const bentLot = (lot: Rect) => {
		for (const extra of [0, 3, 8]) {
			const got = hullCut(hull!, lot, AVENUE_WAY.minLot, extra);
			if (!got) return null;
			if (!tooNear(got === 'keep' ? lot : got.lot)) return got;
		}
		return null;
	};
	const underDeck = (r: Rect) => !!road && road.spans.some((s) => hitsSpan(s, road.width + 6, r));
	const side = seeded((seed ^ 0x664b10c5) >>> 0);

	const buildings: Building[] = [];
	const open: Open[] = [];
	const props: Prop[] = [];
	const signs: Sign[] = [];
	const awnings: Awning[] = [];
	const roofMemory: RoofMemory = [];
	// What the grid's draws made where the avenue or a superblock now stands: drawn, then dropped.
	const lost = {
		open: [] as Open[],
		props: [] as Prop[],
		signs: [] as Sign[],
		awnings: [] as Awning[]
	};
	/** A building kept: its roof, its signs. */
	const keep = (r: Rnd, b: Building, ground: Rect, spend: boolean) => {
		buildings.push(b);
		if (spend) spendRoofDraws(r, b);
		props.push(...roofDressing(seed, buildings.length - 1, b, MAX_TOP, roofMemory, PALETTE.length));
		if (b.parts[0]!.shops) shopSigns(r, b, buildings.length - 1, ground, signs, awnings);
		if (r() < 0.12) roofSign(r, b, ground, signs);
	};
	for (let i = 0; i + 1 < xLines.length; i++) {
		for (let j = 0; j + 1 < zLines.length; j++) {
			const block: Rect = {
				x0: xLines[i]!.at + xLines[i]!.width / 2,
				x1: xLines[i + 1]!.at - xLines[i + 1]!.width / 2,
				z0: zLines[j]!.at + zLines[j]!.width / 2,
				z1: zLines[j + 1]!.at - zLines[j + 1]!.width / 2
			};
			// A superblock's blocks: the grid's draws spent, nothing kept (its own is laid below).
			const merged = supers.some((m) => within(block, m));
			const into = merged ? lost : { open, props, signs, awnings };
			// Sidewalk dressing on all four sides.
			const leafy = rnd() < 0.45;
			frontage(rnd, into.props, 'x', block.x0, block.x1, block.z0, -1, leafy);
			frontage(rnd, into.props, 'x', block.x0, block.x1, block.z1, 1, leafy);
			frontage(rnd, into.props, 'z', block.z0, block.z1, block.x0, -1, false);
			frontage(rnd, into.props, 'z', block.z0, block.z1, block.x1, 1, false);
			const ground = inset(block, SIDEWALK);
			const kind = rnd();
			// A park or plaza the avenue runs through is paving now, its trees either side.
			const cut = (r: Rect) =>
				merged || ways.some((w) => hitsWay(w, r, w.width / 2)) || inSquare(square, r) || walled(r);
			if (kind < 0.06) {
				const lose = cut(ground);
				(lose ? lost : into).open.push({ ...ground, kind: 'park' });
				// Its trees on its plan (#2274), the same draws spent; a cut one's where they fell.
				const plan = lose ? null : parkPlan(ground, 'park');
				for (let t = 0; t < 14; t++) {
					into.props.push(
						onPlan(plan, t, {
							kind: 'tree',
							x: range(rnd, ground.x0 + 4, ground.x1 - 4),
							z: range(rnd, ground.z0 + 4, ground.z1 - 4),
							y: 0,
							yaw: rnd() * 6.28,
							size: range(rnd, 0.9, 1.5),
							height: 13,
							color: 10
						})
					);
				}
				continue;
			}
			if (kind < 0.09) {
				const lose = cut(ground);
				(lose ? lost : into).open.push({ ...ground, kind: 'plaza' });
				const plan = lose ? null : parkPlan(ground, 'plaza', { planters: true });
				for (let t = 0; t < 6; t++) {
					into.props.push(
						onPlan(plan, t, {
							kind: 'planter',
							x: range(rnd, ground.x0 + 5, ground.x1 - 5),
							z: range(rnd, ground.z0 + 5, ground.z1 - 5),
							y: 0,
							yaw: 0,
							size: range(rnd, 1, 1.6),
							height: 9,
							color: 2
						})
					);
				}
				continue;
			}
			// Lots: split along x, then across z when the block is deep.
			const deep = ground.z1 - ground.z0 > 64;
			const rows: [number, number][] = deep
				? split(rnd, ground.z0, ground.z1, 26, (ground.z1 - ground.z0) / 2)
				: [[ground.z0, ground.z1]];
			for (const [z0, z1] of rows) {
				for (const [x0, x1] of split(rnd, ground.x0, ground.x1, 20, range(rnd, 28, 55))) {
					const lot = { x0, x1, z0, z1 };
					// The highway's curve sweeps over a corner block: nothing builds under it.
					if (underDeck(lot)) continue;
					const isCorner = (l: Rect) =>
						(l.x0 <= ground.x0 + 0.01 || l.x1 >= ground.x1 - 0.01) &&
						(l.z0 <= ground.z0 + 0.01 || l.z1 >= ground.z1 - 0.01);
					const b = building(rnd, lot, true, isCorner(lot));
					// By the hull (#672): cut back behind its bent road's sidewalk, or left open.
					const bend = hull && !merged ? bentLot(lot) : 'keep';
					if (bend !== 'keep') {
						spendRoofDraws(rnd, b);
						if (b.parts[0]!.shops) shopSigns(rnd, b, -1, ground, lost.signs, lost.awnings);
						if (rnd() < 0.12) roofSign(rnd, b, ground, lost.signs);
						const built = bend && lotFate(ways, square, bend.lot, ground) === 'keep' ? bend : null;
						if (built) {
							const lean = hullRnd() < 0.25 ? built.side : undefined;
							keep(
								hullRnd,
								building(hullRnd, built.lot, true, isCorner(built.lot), lean),
								ground,
								false
							);
						}
						pocket(hullRnd, props, ways, square, lot, built ? built.lot : null, hull);
						continue;
					}
					const fate = merged ? null : lotFate(ways, square, lot, ground);
					if (fate === 'keep') {
						keep(rnd, b, ground, true);
						continue;
					}
					// The grid's draws for this lot, kept nowhere.
					spendRoofDraws(rnd, b);
					if (b.parts[0]!.shops) shopSigns(rnd, b, -1, ground, lost.signs, lost.awnings);
					if (rnd() < 0.12) roofSign(rnd, b, ground, lost.signs);
					if (merged) continue;
					// Cut back off the avenue: what stands now, from the avenue's own stream.
					if (fate) {
						const lean = side() < 0.5 ? fate.side : undefined;
						keep(side, building(side, fate.lot, true, isCorner(fate.lot), lean), ground, false);
					}
					pocket(side, props, ways, square, lot, fate ? fate.lot : null);
				}
			}
		}
	}
	// The superblocks' own: their street clutter is added after the grid's is cleared off them.
	const superProps: Prop[] = [];
	for (const m of supers)
		for (const b of superblock(side, m, superProps, open)) keep(side, b, inset(m, SIDEWALK), false);
	// Every street gets its abandoned cars; the boulevard's median its trees.
	for (const s of streets) {
		cars(rnd, props, s);
		if (s.median > 0) {
			for (let x = s.from + 8; x < s.to - 8; x += 14) {
				props.push({
					kind: 'tree',
					x,
					z: s.at,
					y: 0,
					yaw: rnd() * 6.28,
					size: range(rnd, 0.9, 1.2),
					height: 10,
					color: 10
				});
			}
		}
	}
	// The esplanade by the window: planters and benches to stand and watch from.
	for (let z = CITY.z0 + 40; z < CITY.z1 - 40; z += 46) {
		props.push({
			kind: 'planter',
			x: blockEnd + 40,
			z,
			y: 0,
			yaw: 0,
			size: 1.3,
			height: 9,
			color: 2
		});
		props.push({
			kind: 'bench',
			x: CITY.x1 - 18,
			z: z + 20,
			y: 0,
			yaw: Math.PI / 2,
			size: 1,
			height: 1,
			color: 9
		});
		props.push({
			kind: 'lamp',
			x: CITY.x1 - 10,
			z: z + 8,
			y: 0,
			yaw: Math.PI / 2,
			size: 1,
			height: 7.5,
			color: 9
		});
	}
	// The White Dragon (Canon.md): Minmei's family restaurant, on the boulevard.
	const onBoulevard = signs
		.map((s, i) => ({ s, i }))
		.filter(({ s }) => !s.roof && Math.abs(Math.abs(s.z - mid.at) - mid.width / 2 - SIDEWALK) < 2);
	const dragon = onBoulevard.length ? onBoulevard[Math.floor(onBoulevard.length * 0.4)]!.i : 0;
	// Every shopfront sign on its building reads it (#1094): one business per building.
	const dragonAt = signs[dragon]?.building;
	// Reserved before anything else claims buildings (#1705): no depot, prefab or tower takes it.
	if (dragonAt !== undefined && dragonAt >= 0 && buildings[dragonAt])
		buildings[dragonAt] = { ...buildings[dragonAt]!, whiteDragon: true };
	signs.forEach((s, i) => {
		// The dragon's own sign was always read as the White Dragon: it keeps no drawn name.
		if (i === dragon) signs[i] = { ...withoutDrawn(s), label: WHITE_DRAGON, style: 0 };
		else if (dragonAt !== undefined && dragonAt >= 0 && !s.roof && s.building === dragonAt)
			signs[i] = { ...s, label: WHITE_DRAGON, style: 0, drawn: drawnLabel(s) };
	});

	signals(zLines, xLines, props);
	const gantries = signalGantries(
		streets,
		streets.find((s) => s.median > 0)!
	).filter((g) => !underDeck(g) && !ways.some((w) => hitsWay(w, g, w.width / 2 + 2)));
	// Clear the highway's columns of street clutter, and its deck of walkways.
	const clear = (p: Prop) =>
		p.y > 0 || !road || road.pylons.every((y) => Math.hypot(p.x - y.x, p.z - y.z) > 5);
	// Off the avenue's road and out of the superblocks: the grid's street clutter
	// and cars stood there. The avenue's own and the superblocks' come after.
	const offShape = (p: Prop) =>
		p.y > 0 ||
		(!ways.some((w) => onWay(w, p.x, p.z, 1.5)) &&
			!supers.some((m) =>
				p.kind === 'signal'
					? m.closed.some((c) => inRect(c, p.x, p.z, 1.6))
					: inRect(m, p.x, p.z, -0.01)
			));
	// Off the hull and its bent road (#672): the grid's perimeter clutter stood there.
	const offHull = (p: Prop) => p.y > 0 || !hull || !inBand(hull, p.x, p.z, 1.5);
	const kept = [...props.filter(clear).filter(offShape), ...superProps.filter(clear)].filter(
		offHull
	);
	if (shape)
		kept.push(...avenueProps(side, shape.avenue, square, streets, buildings).filter(offHull));
	if (hull) kept.push(...hullProps(hullRnd, hull, bent, streets, buildings, ways).filter(clear));
	const allWays = [...ways, ...bent];
	// Every planter off the road, the doors, the lamps and the other planters (#3549): no draw made.
	const stood = settlePlanters(kept, {
		streets,
		buildings,
		open,
		highway: road,
		gantries,
		ways: allWays,
		superblocks: supers,
		hull
	});
	// Its double-height lobbies (#633), each building's own draw: nothing above moves.
	return withTallLobbies({
		seed,
		streets,
		buildings,
		open,
		props: stood,
		bridges: bridges(rnd, buildings, streets).filter((b) => !underDeck(b) && !walled(b)),
		signs,
		windowWall: windowWall(),
		highway: road,
		gantries,
		awnings,
		ways: allWays,
		superblocks: supers,
		square,
		hull
	});
}

/**
 * The diagonal avenue and the superblocks (#664). David, 2026-12-10: a wide
 * avenue with lots of lanes that cuts across the grid at an angle from one
 * place to another, like Broadway, and some sections that span several
 * blocks instead of following the grid. Taste guesses, not yet seen by David
 * (Taste.md): its width, angle, lanes, the square and the superblocks' share.
 */
export const AVENUE_WAY = {
	/** Kerb to kerb: the city's widest street, over the boulevard's 52 m. */
	width: 64,
	median: 10,
	/** Four lanes each way: 27 m of carriageway each side of the median. */
	lanes: 4,
	/** Its angle off the hold's long axis, degrees: a corner-to-corner line is about 30. */
	angle: [26, 33] as const,
	/** Where it crosses the boulevard, x: the middle third of the hold. */
	cross: [-400, 400] as const,
	/** The square at that crossing: no lot builds this near its middle (m). */
	square: 58,
	/** A lot cut back off it keeps at least this much each way (m), or is left open. */
	minLot: 20,
	/** Superblocks a city: two or three. */
	superblocks: [2, 3] as const
} as const;

/** How near the avenue's centre line no building stands: its road and a sidewalk. */
export const avenueClear = (w: Way) => w.width / 2 + SIDEWALK;

const inRect = (r: Rect, x: number, z: number, pad = 0) =>
	x >= r.x0 - pad && x <= r.x1 + pad && z >= r.z0 - pad && z <= r.z1 + pad;
const within = (a: Rect, b: Rect) =>
	a.x0 >= b.x0 - 0.01 && a.x1 <= b.x1 + 0.01 && a.z0 >= b.z0 - 0.01 && a.z1 <= b.z1 + 0.01;
const overlapsRect = (a: Rect, b: Rect) => a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1;
/** How far a rect comes to a point, on plan: 0 inside. */
const rectDistance = (r: Rect, x: number, z: number) =>
	Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1));
const inSquare = (sq: Square | null, r: Rect) => !!sq && rectDistance(r, sq.x, sq.z) < sq.radius;

/** Is (x, z) on a grid street's road, `pad` metres more either side? */
export function inStreet(streets: readonly Street[], x: number, z: number, pad = 0): boolean {
	return streets.some((s) => {
		const [along, across] = s.axis === 'x' ? [x, z] : [z, x];
		return Math.abs(across - s.at) <= s.width / 2 + pad && along >= s.from && along <= s.to;
	});
}

interface Line {
	at: number;
	width: number;
}

/** The avenue, its square and the superblocks of a city, from its own stream. */
function cityShape(
	seed: number,
	streets: readonly Street[],
	zLines: readonly Line[],
	xLines: readonly Line[],
	mid: Line,
	road: Highway | null,
	hullOf: (avenue: Way) => Hull | null
): { avenue: Way; square: Square; superblocks: Superblock[] } {
	const rnd = seeded((seed ^ 0x664a7e01) >>> 0);
	const blockEnd = CITY.x1 - CITY.esplanade;
	const { width, median, lanes } = AVENUE_WAY;
	const tan = Math.tan((range(rnd, ...AVENUE_WAY.angle) * Math.PI) / 180);
	// Rising toward +z down the hold, or falling: which long wall it leaves from.
	const dir = rnd() < 0.5 ? 1 : -1;
	const zb = mid.at;
	// It ends on the esplanade, clear of the long wall's perimeter street.
	const reach = CITY.z1 - PERIMETER - 40;
	const lo = blockEnd - (reach - dir * zb) / tan;
	const xc = Math.min(
		range(rnd, Math.max(AVENUE_WAY.cross[0], lo), Math.max(AVENUE_WAY.cross[1], lo)),
		blockEnd - 300
	);
	const uz = (dir * tan) / Math.hypot(1, tan);
	const zAt = (x: number) => zb + dir * tan * (x - xc);
	// Its end: its square end's far corner on the esplanade's edge.
	const ex = blockEnd - (width / 2) * Math.abs(uz);
	// Its start: back up the line to the long wall or the end wall, whichever it meets first.
	const zWall = dir > 0 ? CITY.z0 : CITY.z1;
	let sx = Math.max(xc + (zWall - zb) / (dir * tan), CITY.x0);
	// The hull (#672) keeps off it where it meets a wall; where a rounded corner
	// still stands there, the avenue starts at the corner's face.
	const hull = hullOf({
		kind: 'avenue',
		path: [
			{ x: sx, z: zAt(sx) },
			{ x: ex, z: zAt(ex) }
		],
		width,
		median,
		lanes,
		crossings: [],
		medianRuns: []
	});
	if (hull) while (sx < ex - 400 && inHull(hull, sx, zAt(sx))) sx += 1;
	const avenueLine: Way = {
		kind: 'avenue',
		path: [
			{ x: sx, z: zAt(sx) },
			{ x: ex, z: zAt(ex) }
		],
		width,
		median,
		lanes,
		crossings: [],
		medianRuns: []
	};
	const crossings = gridCrossings(avenueLine, streets);
	const total = wayLength(avenueLine);
	// The median: planted between the crossings, 6 m back from each, and from either end.
	const runs: [number, number][] = [];
	let at = 6;
	for (const [a, b] of crossings) {
		if (a - 6 > at + 8) runs.push([at, a - 6]);
		at = Math.max(at, b + 6);
	}
	if (total - 6 > at + 8) runs.push([at, total - 6]);
	const avenue: Way = { ...avenueLine, crossings, medianRuns: runs };
	const square: Square = { x: xc, z: zb, radius: AVENUE_WAY.square };
	return {
		avenue,
		square,
		superblocks: pickSuperblocks(rnd, zLines, xLines, mid, avenue, road, hull)
	};
}

/** Where the grid's streets cross a way's road: [from, to] along its centre line, merged, in order. */
function gridCrossings(way: Way, streets: readonly Street[]): [number, number][] {
	const out: [number, number][] = [];
	const total = wayLength(way);
	for (const st of streets) {
		for (const s of segments(way)) {
			const vals: number[] = [];
			for (const line of [st.at - st.width / 2, st.at + st.width / 2])
				for (const o of [-way.width / 2, way.width / 2]) {
					// The edge at offset o meets the street's kerb line at t.
					const t =
						st.axis === 'z'
							? Math.abs(s.ux) < 1e-6
								? NaN
								: (line - s.ax - s.uz * o) / s.ux
							: Math.abs(s.uz) < 1e-6
								? NaN
								: (line - s.az + s.ux * o) / s.uz;
					if (Number.isFinite(t)) vals.push(s.start + t);
				}
			if (vals.length < 4) continue;
			const a = Math.max(0, Math.min(...vals)),
				b = Math.min(total, Math.max(...vals));
			if (b <= a) continue;
			// Only where the street reaches: its middle along the street is inside its run.
			const m = pointAt(way, (a + b) / 2);
			const along = st.axis === 'x' ? m.x : m.z;
			if (along < st.from - 1 || along > st.to + 1) continue;
			out.push([a, b]);
		}
	}
	out.sort((p, q) => p[0] - q[0]);
	const merged: [number, number][] = [];
	for (const g of out) {
		const last = merged.at(-1);
		if (last && g[0] <= last[1]) last[1] = Math.max(last[1], g[1]);
		else merged.push([g[0], g[1]]);
	}
	return merged;
}

/**
 * Two or three superblocks: two or three neighbouring blocks in a row along x,
 * merged across the cross streets between them. Off the perimeter, the
 * boulevard (neither street along them is it), the avenue, the highway, and
 * each other. Only cross streets close, never a street along x, so the tram's
 * street (core/city/levels, a street along x) is never one.
 */
function pickSuperblocks(
	rnd: Rnd,
	zLines: readonly Line[],
	xLines: readonly Line[],
	mid: Line,
	avenue: Way,
	road: Highway | null,
	hull: Hull | null
): Superblock[] {
	const blockAt = (i: number, j: number): Rect => ({
		x0: xLines[i]!.at + xLines[i]!.width / 2,
		x1: xLines[i + 1]!.at - xLines[i + 1]!.width / 2,
		z0: zLines[j]!.at + zLines[j]!.width / 2,
		z1: zLines[j + 1]!.at - zLines[j + 1]!.width / 2
	});
	const grow = (r: Rect, by: number): Rect => ({
		x0: r.x0 - by,
		x1: r.x1 + by,
		z0: r.z0 - by,
		z1: r.z1 + by
	});
	const nearRoad = (r: Rect) =>
		!!road &&
		(road.spans.some((s) => hitsSpan(s, road.width + 40, r)) ||
			road.pylons.some((p) => inRect(r, p.x, p.z, 20)));
	const want =
		AVENUE_WAY.superblocks[0] +
		Math.floor(rnd() * (AVENUE_WAY.superblocks[1] - AVENUE_WAY.superblocks[0] + 1));
	const out: Superblock[] = [];
	for (let tries = 0; tries < 80 && out.length < want; tries++) {
		const n = rnd() < 0.3 ? 3 : 2;
		const i = 1 + Math.floor(rnd() * Math.max(1, xLines.length - 3 - n));
		const j = 1 + Math.floor(rnd() * Math.max(1, zLines.length - 3));
		if (i + n > xLines.length - 2 || j + 1 > zLines.length - 2) continue;
		if (zLines[j] === mid || zLines[j + 1] === mid) continue;
		const cells = Array.from({ length: n }, (_, k) => blockAt(i + k, j));
		const all: Rect = {
			x0: cells[0]!.x0,
			x1: cells.at(-1)!.x1,
			z0: cells[0]!.z0,
			z1: cells[0]!.z1
		};
		// A row of three of the long blocks is a convention centre too far: keep it under 380 m.
		if (all.x1 - all.x0 > 380) continue;
		if (hitsWay(avenue, grow(all, 30), avenueClear(avenue))) continue;
		if (nearRoad(all)) continue;
		// Off the hull and its bent road (#672), with a block's room to spare.
		if (hull && hullCut(hull, grow(all, 40)) !== 'keep') continue;
		if (out.some((m) => overlapsRect(grow(m, 60), all))) continue;
		const closed: Rect[] = [];
		for (let k = 1; k < n; k++) {
			const l = xLines[i + k]!;
			closed.push({ x0: l.at - l.width / 2, x1: l.at + l.width / 2, z0: all.z0, z1: all.z1 });
		}
		const roll = rnd();
		const kind: Superblock['kind'] = roll < 0.4 ? 'hall' : roll < 0.75 ? 'court' : 'park';
		out.push({ ...all, kind, closed });
	}
	return out;
}

type Side = 'x0' | 'x1' | 'z0' | 'z1';

/**
 * What becomes of a grid lot near the avenue: kept as it was, cut back to
 * stand clear of the avenue's road and sidewalk (keeping a side on its
 * block's edge, so it still fronts a street and has its street door), or
 * left open (null) when what is left is too small or it is the square's.
 */
function lotFate(
	ways: readonly Way[],
	square: Square | null,
	lot: Rect,
	ground: Rect
): 'keep' | { lot: Rect; side: Side } | null {
	if (inSquare(square, lot)) return null;
	const hit = ways.find((w) => hitsWay(w, lot, avenueClear(w)));
	if (!hit) return 'keep';
	const min = AVENUE_WAY.minLot;
	let r: Rect = lot;
	let side: Side | null = null;
	for (let pass = 0; pass < 3 && hitsWay(hit, r, avenueClear(hit) - 0.01); pass++) {
		const c = locate(hit, (r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2);
		if (!c) return null;
		const s = c.segment;
		const H = avenueClear(hit);
		const sign = c.across >= 0 ? 1 : -1;
		// f = sign * across = fx x + fz z + f0, wanted >= H at every corner.
		const fx = sign * s.uz,
			fz = -sign * s.ux,
			f0 = -sign * (s.ax * s.uz - s.az * s.ux);
		const options: { r: Rect; side: Side }[] = [];
		if (Math.abs(fz) > 1e-6) {
			const bound = (x: number) => (H - f0 - fx * x) / fz;
			const b = fz > 0 ? Math.max(bound(r.x0), bound(r.x1)) : Math.min(bound(r.x0), bound(r.x1));
			if (fz > 0) options.push({ r: { ...r, z0: Math.max(r.z0, b) }, side: 'z0' });
			else options.push({ r: { ...r, z1: Math.min(r.z1, b) }, side: 'z1' });
		}
		if (Math.abs(fx) > 1e-6) {
			const bound = (z: number) => (H - f0 - fz * z) / fx;
			const b = fx > 0 ? Math.max(bound(r.z0), bound(r.z1)) : Math.min(bound(r.z0), bound(r.z1));
			if (fx > 0) options.push({ r: { ...r, x0: Math.max(r.x0, b) }, side: 'x0' });
			else options.push({ r: { ...r, x1: Math.min(r.x1, b) }, side: 'x1' });
		}
		const fronts = (q: Rect) =>
			Math.abs(q.x0 - ground.x0) < 0.01 ||
			Math.abs(q.x1 - ground.x1) < 0.01 ||
			Math.abs(q.z0 - ground.z0) < 0.01 ||
			Math.abs(q.z1 - ground.z1) < 0.01;
		const good = options.filter(
			(o) => o.r.x1 - o.r.x0 >= min && o.r.z1 - o.r.z0 >= min && fronts(o.r)
		);
		if (!good.length) return null;
		const best = good.reduce((p, q) =>
			(q.r.x1 - q.r.x0) * (q.r.z1 - q.r.z0) > (p.r.x1 - p.r.x0) * (p.r.z1 - p.r.z0) ? q : p
		);
		r = best.r;
		side = best.side;
	}
	if (hitsWay(hit, r, avenueClear(hit) - 0.01) || !side) return null;
	return { lot: r, side };
}

/**
 * The paving a cut or dropped lot left beside the avenue, or the square's
 * corner: a tree, a planter or a bench, so a sliver reads as a pocket plaza
 * or a planted island rather than a hole in the block.
 */
function pocket(
	rnd: Rnd,
	props: Prop[],
	ways: readonly Way[],
	square: Square | null,
	lot: Rect,
	built: Rect | null,
	hull: Hull | null = null
) {
	const roadside = (x: number, z: number) =>
		ways.some((w) => onWay(w, x, z, 4)) ||
		(square && Math.hypot(x - square.x, z - square.z) < 18) ||
		(hull && inBand(hull, x, z, 4));
	for (let x = lot.x0 + 6; x < lot.x1 - 4; x += 13)
		for (let z = lot.z0 + 6; z < lot.z1 - 4; z += 13) {
			if (built && inRect(built, x, z, 4)) continue;
			if (roadside(x, z) || rnd() < 0.35) continue;
			// Planters, their trees the kits' (dressing plantedTrees): lighter than the shell's own.
			const roll = rnd();
			if (roll < 0.8)
				props.push({
					kind: 'planter',
					x,
					y: 0,
					z,
					yaw: 0,
					size: range(rnd, 1, 1.4),
					height: 9,
					color: 2
				});
			else
				props.push({
					kind: 'bench',
					x,
					y: 0,
					z,
					yaw: rnd() < 0.5 ? 0 : Math.PI / 2,
					size: 1,
					height: 1,
					color: 9
				});
		}
}

/**
 * What fills a superblock: one big building (a civic hall, a department
 * store, a convention hall), buildings round a shared courtyard, or a park.
 * Its sidewalks are dressed round its outside; the closed streets are gone.
 */
function superblock(rnd: Rnd, m: Superblock, props: Prop[], open: Open[]): Building[] {
	const leafy = rnd() < 0.6;
	frontage(rnd, props, 'x', m.x0, m.x1, m.z0, -1, leafy);
	frontage(rnd, props, 'x', m.x0, m.x1, m.z1, 1, leafy);
	frontage(rnd, props, 'z', m.z0, m.z1, m.x0, -1, false);
	frontage(rnd, props, 'z', m.z0, m.z1, m.x1, 1, false);
	const ground = inset(m, SIDEWALK);
	const w = ground.x1 - ground.x0,
		d = ground.z1 - ground.z0;
	// Its park's or courtyard's trees on that place's plan (#2274), the same draws spent.
	const tree = (plan: ParkPlan | null, t: number, x: number, z: number, size: number) =>
		props.push(
			onPlan(plan, t, { kind: 'tree', x, y: 0, z, yaw: rnd() * 6.28, size, height: 13, color: 10 })
		);
	if (m.kind === 'park') {
		open.push({ ...ground, kind: 'park' });
		const plan = parkPlan(ground, 'park');
		const n = Math.round((w * d) / 900);
		for (let t = 0; t < n; t++)
			tree(
				plan,
				t,
				range(rnd, ground.x0 + 4, ground.x1 - 4),
				range(rnd, ground.z0 + 4, ground.z1 - 4),
				range(rnd, 0.9, 1.6)
			);
		return [];
	}
	const color = Math.floor(rnd() * PALETTE.length);
	const accent = (color + 3) % PALETTE.length;
	if (m.kind === 'hall') {
		// The hall on its forecourt: a plaza at either end where the streets used to run.
		// Never more than 150 m long: a hall, not a hangar, and an inside the city can build.
		const court = Math.max(Math.min(range(rnd, 18, 40), (w - 80) / 2), (w - 150) / 2);
		const lot: Rect = {
			x0: ground.x0 + court,
			x1: ground.x1 - court,
			z0: ground.z0,
			z1: ground.z1
		};
		const h = storeys(range(rnd, 16, 36));
		const parts: Part[] = [
			partOf(lot, 0, h, pick(rnd, ['banded', 'panel', 'ribbon'] as const), color, { shops: true })
		];
		// A department store's or a hall's top: a set-back storey, now and then.
		if (rnd() < 0.5)
			parts.push(
				partOf(inset(lot, range(rnd, 8, 16)), h, h + storeys(range(rnd, 4, 9)), 'plain', accent)
			);
		const roof: Roof = pick(rnd, ['glass', 'plant', 'garden', 'dome'] as const);
		const xs: number[] = [];
		for (let x = ground.x0 + 9; x < lot.x0 - 6; x += 18) xs.push(x, ground.x1 - (x - ground.x0));
		for (const x of xs)
			for (let z = ground.z0 + 10; z < ground.z1 - 8; z += 18)
				props.push({ kind: 'planter', x, y: 0, z, yaw: 0, size: 1.2, height: 9, color: 2 });
		return [{ lot, archetype: 'block', roof, parts, parapet: rnd() < 0.6 }];
	}
	// Round a courtyard: a ring of buildings on the block's edges, gaps to walk in through.
	const depth = Math.min(range(rnd, 24, 32), d / 3);
	const out: Building[] = [];
	const add = (lot: Rect) => {
		if (lot.x1 - lot.x0 < 20 || lot.z1 - lot.z0 < 20) return;
		out.push(building(rnd, lot, true, false));
	};
	for (const [z0, z1] of [
		[ground.z0, ground.z0 + depth],
		[ground.z1 - depth, ground.z1]
	] as const)
		for (const [x0, x1] of split(rnd, ground.x0, ground.x1, 22, range(rnd, 30, 50))) {
			// Now and then a lot left out: a way into the courtyard.
			if (rnd() < 0.15) continue;
			add({ x0, x1, z0, z1 });
		}
	const inner: Rect = {
		x0: ground.x0,
		x1: ground.x1,
		z0: ground.z0 + depth,
		z1: ground.z1 - depth
	};
	if (inner.z1 - inner.z0 >= 20)
		for (const [x0, x1] of [
			[ground.x0, ground.x0 + depth],
			[ground.x1 - depth, ground.x1]
		] as const)
			add({ x0, x1, z0: inner.z0 + 4, z1: inner.z1 - 4 });
	const yard = inset({ ...inner, x0: inner.x0 + depth, x1: inner.x1 - depth }, 4);
	if (yard.x1 - yard.x0 > 12 && yard.z1 - yard.z0 > 12) {
		open.push({ ...yard, kind: 'plaza' });
		const plan = parkPlan(yard, 'plaza');
		const n = Math.max(2, Math.round(((yard.x1 - yard.x0) * (yard.z1 - yard.z0)) / 900));
		for (let t = 0; t < n; t++)
			tree(
				plan,
				t,
				range(rnd, yard.x0 + 4, yard.x1 - 4),
				range(rnd, yard.z0 + 4, yard.z1 - 4),
				range(rnd, 0.9, 1.3)
			);
	}
	return out;
}

/**
 * The avenue's street clutter, from its own stream: its stopped cars, its
 * median's trees, lamps and trees down both sidewalks where there is
 * sidewalk, and the square's planters and benches.
 */
function avenueProps(
	rnd: Rnd,
	way: Way,
	square: Square | null,
	streets: readonly Street[],
	buildings: readonly Building[]
): Prop[] {
	const out: Prop[] = [];
	const total = wayLength(way);
	const inCrossing = (t: number, pad: number) =>
		way.crossings.some(([a, b]) => t > a - pad && t < b + pad);
	const free = (x: number, z: number, r: number) =>
		x > CITY.x0 + 6 &&
		x < CITY.x1 - CITY.esplanade &&
		z > CITY.z0 + 6 &&
		z < CITY.z1 - 6 &&
		!inStreet(streets, x, z, r) &&
		!buildings.some((b) => inRect(b.lot, x, z, r));
	// Cars, stopped in its lanes.
	const carriage = (way.width - way.median) / 2;
	const n = Math.floor((total / 60) * range(rnd, 0.6, 1.2));
	for (let i = 0; i < n; i++) {
		const t = range(rnd, 20, total - 20);
		if (inCrossing(t, 2)) continue;
		const side = rnd() < 0.5 ? -1 : 1;
		const o = side * (way.median / 2 + range(rnd, 2.5, carriage - 2.5));
		const p = pointAt(way, t, o);
		const shape = rnd();
		const kind: PropKind = shape < 0.6 ? 'car' : shape < 0.85 ? 'sedan' : 'van';
		// Driving on the right: the +x side of its heading runs with it.
		const yaw = p.yaw + (side > 0 ? 0 : Math.PI) + range(rnd, -0.35, 0.35);
		out.push({
			kind,
			x: p.x,
			y: 0,
			z: p.z,
			yaw,
			size: 1,
			height: kind === 'van' ? 2.5 : kind === 'sedan' ? 1.3 : 1.6,
			color: Math.floor(rnd() * PALETTE.length)
		});
	}
	// The median's trees, down its planted runs.
	for (const [a, b] of way.medianRuns)
		for (let t = a + 6; t < b - 4; t += 20) {
			const p = pointAt(way, t);
			out.push({
				kind: 'tree',
				x: p.x,
				y: 0,
				z: p.z,
				yaw: rnd() * 6.28,
				size: range(rnd, 0.9, 1.2),
				height: 10,
				color: 10
			});
		}
	// Its sidewalks: lamps at the kerb, trees behind them, where there is sidewalk.
	for (const side of [-1, 1]) {
		for (let t = 10; t < total - 6; t += 30) {
			const p = pointAt(way, t, side * (way.width / 2 + 1.2));
			if (!free(p.x, p.z, 1)) continue;
			out.push({
				kind: 'lamp',
				x: p.x,
				y: 0,
				z: p.z,
				yaw: p.yaw + Math.PI / 2,
				size: 1,
				height: 7.5,
				color: 9
			});
		}
		for (let t = 19; t < total - 6; t += 36) {
			const p = pointAt(way, t, side * (way.width / 2 + 2.6));
			if (!free(p.x, p.z, 2)) continue;
			out.push({
				kind: 'tree',
				x: p.x,
				y: 0,
				z: p.z,
				yaw: rnd() * 6.28,
				size: range(rnd, 0.85, 1.2),
				height: 9,
				color: 10
			});
		}
	}
	// The square's corners: planters and benches round its edge.
	if (square)
		for (let k = 0; k < 28; k++) {
			const a = (k / 28) * Math.PI * 2;
			const r = square.radius * range(rnd, 0.7, 1);
			const x = square.x + Math.cos(a) * r,
				z = square.z + Math.sin(a) * r;
			if (!free(x, z, 3) || onWay(way, x, z, 3)) continue;
			const bench = rnd() < 0.35;
			out.push({
				kind: bench ? 'bench' : 'planter',
				x,
				y: 0,
				z,
				yaw: bench ? a : 0,
				size: bench ? 1 : range(rnd, 1.1, 1.5),
				height: bench ? 1 : 9,
				color: bench ? 9 : 2
			});
		}
	return out;
}

/**
 * The hull's bent road's clutter (#672), from its own stream: a few cars
 * stopped in its lanes along the curve, and lamps and trees down its one
 * sidewalk, the city's side; the other side is the hull.
 */
function hullProps(
	rnd: Rnd,
	hull: Hull,
	ways: readonly Way[],
	streets: readonly Street[],
	buildings: readonly Building[],
	avenues: readonly Way[]
): Prop[] {
	const out: Prop[] = [];
	const free = (x: number, z: number, r: number) =>
		x > CITY.x0 + 6 &&
		x < CITY.x1 - CITY.esplanade &&
		!inBand(hull, x, z, 0.5) &&
		!avenues.some((w) => onWay(w, x, z, r + 1)) &&
		!inStreet(streets, x, z, r) &&
		!buildings.some((b) => inRect(b.lot, x, z, r));
	for (const way of ways) {
		const total = wayLength(way);
		const city = way.city ?? 1;
		const inCrossing = (t: number, pad: number) =>
			way.crossings.some(([a, b]) => t > a - pad && t < b + pad);
		// Its cars, stopped in their lanes along the curve, off its leads on the grid's street.
		const lead = HULL_EDGE.lead;
		const n = Math.floor((total / 90) * range(rnd, 0.5, 1.1));
		for (let i = 0; i < n; i++) {
			const t = range(rnd, lead + 10, total - lead - 10);
			const side = rnd() < 0.5 ? -1 : 1;
			const o = side * range(rnd, 2.5, way.width / 2 - 2.5);
			const shape = rnd();
			const yawJitter = range(rnd, -0.3, 0.3);
			const color = Math.floor(rnd() * PALETTE.length);
			if (inCrossing(t, 3)) continue;
			const p = pointAt(way, t, o);
			if (inHull(hull, p.x, p.z, 2.5)) continue;
			const kind: PropKind = shape < 0.6 ? 'car' : shape < 0.85 ? 'sedan' : 'van';
			out.push({
				kind,
				x: p.x,
				y: 0,
				z: p.z,
				yaw: p.yaw + (side > 0 ? 0 : Math.PI) + yawJitter,
				size: 1,
				height: kind === 'van' ? 2.5 : kind === 'sedan' ? 1.3 : 1.6,
				color
			});
		}
		// Its sidewalk, the city's side: lamps at the kerb, trees behind them.
		for (let t = 10; t < total - 6; t += 30) {
			const p = pointAt(way, t, city * (way.width / 2 + 1.2));
			if (!free(p.x, p.z, 1)) continue;
			out.push({
				kind: 'lamp',
				x: p.x,
				y: 0,
				z: p.z,
				yaw: p.yaw + Math.PI / 2,
				size: 1,
				height: 7.5,
				color: 9
			});
		}
		for (let t = 25; t < total - 6; t += 36) {
			const p = pointAt(way, t, city * (way.width / 2 + 2.6));
			const size = range(rnd, 0.85, 1.2);
			const yaw = rnd() * 6.28;
			if (!free(p.x, p.z, 2)) continue;
			out.push({ kind: 'tree', x: p.x, y: 0, z: p.z, yaw, size, height: 9, color: 10 });
		}
	}
	return out;
}

const HIGHWAY = { width: 14, y: 27, depth: 2.4, radius: 70, piece: 48, pylonStep: 46 } as const;

/** Does a deck span, `width` wide, overlap an upright rectangle (seen from above)? */
export function hitsSpan(s: DeckSpan, width: number, r: Rect): boolean {
	const l = s.length / 2,
		w = width / 2;
	// Further off than it could reach however it is turned: most of what a city's build asks (#4032).
	const reach = l + w + 1e-3;
	if (r.x0 > s.x + reach || r.x1 < s.x - reach || r.z0 > s.z + reach || r.z1 < s.z - reach)
		return false;
	const ax = Math.sin(s.yaw),
		az = Math.cos(s.yaw);
	return quadMeets(
		s.x + ax * l + az * w,
		s.z + az * l - ax * w,
		s.x + ax * l - az * w,
		s.z + az * l + ax * w,
		s.x - ax * l - az * w,
		s.z - az * l + ax * w,
		s.x - ax * l + az * w,
		s.z - az * l - ax * w,
		r,
		ax,
		az
	);
}

/**
 * Whether the quad of four corners, its sides along the unit (ux, uz) and square to it,
 * overlaps `r`: separating axes, the rectangle's two and then the quad's two. In plain
 * numbers, as a city's build asks it hundreds of thousands of times (#4032).
 */
export function quadMeets(
	x0: number,
	z0: number,
	x1: number,
	z1: number,
	x2: number,
	z2: number,
	x3: number,
	z3: number,
	r: Rect,
	ux: number,
	uz: number
): boolean {
	for (let k = 0; k < 4; k++) {
		const nx = k === 0 ? 1 : k === 1 ? 0 : k === 2 ? ux : uz;
		const nz = k === 0 ? 0 : k === 1 ? 1 : k === 2 ? uz : -ux;
		const p0 = x0 * nx + z0 * nz,
			p1 = x1 * nx + z1 * nz,
			p2 = x2 * nx + z2 * nz,
			p3 = x3 * nx + z3 * nz;
		const q0 = r.x0 * nx + r.z0 * nz,
			q1 = r.x1 * nx + r.z0 * nz,
			q2 = r.x1 * nx + r.z1 * nz,
			q3 = r.x0 * nx + r.z1 * nz;
		if (
			Math.max(p0, p1, p2, p3) <= Math.min(q0, q1, q2, q3) ||
			Math.max(q0, q1, q2, q3) <= Math.min(p0, p1, p2, p3)
		)
			return false;
	}
	return true;
}

/**
 * The elevated highway of inside_sdf_1_11_large.jpg (#243): in through the
 * hold's -x wall over one street, a curve over the corner block where it meets
 * a cross street, then down that street over the boulevard to the far long
 * wall. Its deck clears a fighter flying the street at 16 m and a Guardian.
 */
function highway(
	rnd: Rnd,
	along: readonly { at: number; width: number }[],
	across: readonly { at: number; width: number }[],
	mid: { at: number }
): Highway | null {
	const { width, radius: R, piece, pylonStep } = HIGHWAY;
	const posts = pilasters();
	const runs = along.slice(1, -1).filter((l) => l !== mid && Math.abs(l.at - mid.at) > 100);
	const turns = across
		.slice(2, -2)
		.filter(
			(l) =>
				l.at - R > CITY.x0 + 250 &&
				posts.every((x) => Math.abs(x - l.at) > PILASTER.half + width / 2 + 4)
		);
	if (!runs.length || !turns.length) return null;
	const S = pick(rnd, runs);
	const T = pick(rnd, turns);
	// Toward the boulevard and over it, to the long wall beyond.
	const dir = S.at < mid.at ? 1 : -1;
	const spans: DeckSpan[] = [];
	const pylons: { x: number; z: number }[] = [];
	const inRoad = (
		x: number,
		z: number,
		lines: readonly { at: number; width: number }[],
		axis: 'x' | 'z'
	) => lines.some((l) => Math.abs((axis === 'x' ? x : z) - l.at) < l.width / 2 + 4);
	const straight = (ax: number, az: number, bx: number, bz: number) => {
		const len = Math.hypot(bx - ax, bz - az);
		const n = Math.max(1, Math.ceil(len / piece));
		const yaw = Math.atan2(bx - ax, bz - az);
		for (let i = 0; i < n; i++) {
			const t = (i + 0.5) / n;
			spans.push({ x: ax + (bx - ax) * t, z: az + (bz - az) * t, yaw, length: len / n });
		}
		// Columns down the street's crown, never in a crossing, clear of the walls.
		for (let d = 30; d < len - 20; d += pylonStep) {
			const x = ax + ((bx - ax) * d) / len;
			const z = az + ((bz - az) * d) / len;
			const crossing = ax === bx ? inRoad(x, z, along, 'z') : inRoad(x, z, across, 'x');
			if (!crossing) pylons.push({ x, z });
		}
	};
	straight(CITY.x0, S.at, T.at - R, S.at);
	// The curve: about a centre on the corner block, from heading +x to heading along z.
	const cx = T.at - R,
		cz = S.at + dir * R;
	const n = 9;
	const step = Math.PI / 2 / n;
	const chord = 2 * (R + width / 2) * Math.sin(step / 2) + 0.4;
	for (let i = 0; i < n; i++) {
		const t = (i + 0.5) * step;
		const x = cx + R * Math.sin(t),
			z = cz - dir * R * Math.cos(t);
		spans.push({ x, z, yaw: Math.atan2(Math.cos(t), dir * Math.sin(t)), length: chord });
		if (i % 3 === 1) pylons.push({ x, z });
	}
	straight(T.at, cz, T.at, dir > 0 ? CITY.z1 : CITY.z0);
	return { width, y: HIGHWAY.y, depth: HIGHWAY.depth, spans, pylons };
}

/** Half a gantry post's square side, metres: drawn, solid and kept clear of trees (#3316) by it. */
export const GANTRY_POST = 0.4;
const GANTRY = { y0: 24, y1: 25.4, half: 0.6, back: 10, out: 2.5 } as const;

/**
 * Signal gantries over the boulevard (city_street_3.jpg has one in frame), one
 * at every crossing. At the mecha's scale the streets are twice
 * a real one's, and so is the beam: a Guardian walks under it, and so does a
 * fighter flying the street at 16 m.
 */
function signalGantries(streets: readonly Street[], b: Street): Gantry[] {
	const out: Gantry[] = [];
	const z0 = b.at - b.width / 2 - GANTRY.out,
		z1 = b.at + b.width / 2 + GANTRY.out;
	streets
		.filter((s) => s.axis === 'z')
		.forEach((c, i) => {
			// One a crossing, on alternate sides: two would roof the boulevard over.
			const side = i % 2 ? 1 : -1;
			const x = c.at + side * (c.width / 2 + GANTRY.back);
			if (x < b.from + 20 || x > b.to - 5) return;
			out.push({
				x0: x - GANTRY.half,
				x1: x + GANTRY.half,
				z0,
				z1,
				y0: GANTRY.y0,
				y1: GANTRY.y1,
				posts: [z0 + GANTRY.half, b.at, z1 - GANTRY.half],
				facing: side
			});
		});
	return out;
}

/** Traffic lights on two opposite corners of every crossing inside the perimeter. */
function signals(
	along: readonly { at: number; width: number }[],
	across: readonly { at: number; width: number }[],
	props: Prop[]
) {
	for (const a of along.slice(1, -1))
		for (const c of across.slice(1, -1))
			for (const s of [-1, 1]) {
				props.push({
					kind: 'signal',
					x: c.at + s * (c.width / 2 + 1.2),
					z: a.at + s * (a.width / 2 + 1.2),
					y: 0,
					// The arm reaches out over the street along x.
					yaw: s > 0 ? Math.PI : 0,
					size: 1,
					height: 6.5,
					color: 9
				});
			}
}

/** A sign over the shopfronts on each side of the lot that faces a street. */
function shopSigns(
	rnd: Rnd,
	b: Building,
	building: number,
	ground: Rect,
	signs: Sign[],
	awnings: Awning[]
) {
	const base = b.parts[0]!;
	const sides: { yaw: number; x: number; z: number; span: number }[] = [];
	const cx = (base.x0 + base.x1) / 2;
	const cz = (base.z0 + base.z1) / 2;
	if (base.z0 <= ground.z0 + 0.01)
		sides.push({ yaw: Math.PI, x: cx, z: base.z0, span: base.x1 - base.x0 });
	if (base.z1 >= ground.z1 - 0.01)
		sides.push({ yaw: 0, x: cx, z: base.z1, span: base.x1 - base.x0 });
	if (base.x0 <= ground.x0 + 0.01)
		sides.push({ yaw: -Math.PI / 2, x: base.x0, z: cz, span: base.z1 - base.z0 });
	if (base.x1 >= ground.x1 - 0.01)
		sides.push({ yaw: Math.PI / 2, x: base.x1, z: cz, span: base.z1 - base.z0 });
	// One business per building (#1094): its first sign names it, and every
	// later sign repeats that name and style. The later draws still happen and
	// are thrown away, so the seeded stream, and every other part of the city,
	// stays as it was.
	let named: { label: string; style: number } | null = null;
	for (const s of sides) {
		// A striped awning over the shop windows, now and then (inside_sdf_1_4_large.jpg).
		if (rnd() < 0.22) {
			const width = Math.min(s.span * range(rnd, 0.35, 0.6), 16);
			const shift = range(rnd, -0.3, 0.3) * (s.span - width);
			awnings.push({
				x: s.x + Math.cos(s.yaw) * shift,
				z: s.z - Math.sin(s.yaw) * shift,
				yaw: s.yaw,
				width,
				depth: range(rnd, 1.8, 2.8),
				y: 4.2,
				drop: 0.9,
				style: Math.floor(rnd() * AWNING_STYLES)
			});
		}
		if (rnd() < 0.3) continue;
		const width = Math.min(s.span * range(rnd, 0.4, 0.7), 22);
		const shift = range(rnd, -0.25, 0.25) * (s.span - width);
		const ax = Math.cos(s.yaw);
		const az = -Math.sin(s.yaw);
		signs.push({
			x: s.x + ax * shift,
			z: s.z + az * shift,
			y: range(rnd, 4.6, 5.4),
			yaw: s.yaw,
			width,
			height: range(rnd, 1.6, 2.6),
			label: pick(rnd, SIGN_LABELS),
			style: 1 + Math.floor(rnd() * (SIGN_STYLES - 1)),
			building
		});
		const sign = signs[signs.length - 1]!;
		if (named && named.label !== sign.label)
			signs[signs.length - 1] = {
				...sign,
				label: named.label,
				style: named.style,
				drawn: sign.label
			};
		else if (named) signs[signs.length - 1] = { ...sign, style: named.style };
		else named = { label: sign.label, style: sign.style };
	}
}

/** A billboard on legs at a flat roof's street edge, facing the street. */
function roofSign(rnd: Rnd, b: Building, ground: Rect, signs: Sign[]) {
	const top = b.parts.at(-1)!;
	if (top.shape !== 'box' || b.roof === 'pad' || b.roof === 'glass') return;
	const base = b.parts[0]!;
	const sides: { yaw: number; x: number; z: number; span: number }[] = [];
	const cx = (top.x0 + top.x1) / 2,
		cz = (top.z0 + top.z1) / 2;
	const back = 1.5;
	if (base.z0 <= ground.z0 + 0.01)
		sides.push({ yaw: Math.PI, x: cx, z: top.z0 + back, span: top.x1 - top.x0 });
	if (base.z1 >= ground.z1 - 0.01)
		sides.push({ yaw: 0, x: cx, z: top.z1 - back, span: top.x1 - top.x0 });
	if (base.x0 <= ground.x0 + 0.01)
		sides.push({ yaw: -Math.PI / 2, x: top.x0 + back, z: cz, span: top.z1 - top.z0 });
	if (base.x1 >= ground.x1 - 0.01)
		sides.push({ yaw: Math.PI / 2, x: top.x1 - back, z: cz, span: top.z1 - top.z0 });
	if (!sides.length) return;
	const s = pick(rnd, sides);
	const width = Math.min(s.span * range(rnd, 0.5, 0.75), 20);
	const height = width * 0.28;
	const y = top.y1 + 2.5;
	if (width < 8 || y + height > MAX_TOP) return;
	// Back from the edge, its lettering on the street side: the board's front faces out.
	signs.push({
		x: s.x - Math.sin(s.yaw) * SIGN_BACK,
		z: s.z - Math.cos(s.yaw) * SIGN_BACK,
		y,
		yaw: s.yaw,
		width,
		height,
		label: pick(rnd, ROOF_LABELS),
		style: 1 + Math.floor(rnd() * (SIGN_STYLES - 1)),
		roof: true
	});
}
/** How far a roof sign's board stands in from where it is measured. */
const SIGN_BACK = 0.5;

/** Walkways across the narrower streets, where two buildings face each other tall enough. */
function bridges(rnd: Rnd, buildings: readonly Building[], streets: readonly Street[]): Bridge[] {
	const out: Bridge[] = [];
	const minHeight = 24;
	for (const s of streets) {
		if (s.median > 0 || s.width > AVENUE) continue;
		const edgeA = s.at - s.width / 2 - SIDEWALK;
		const edgeB = s.at + s.width / 2 + SIDEWALK;
		const lo = s.axis === 'x' ? 'z1' : 'x1';
		const hi = s.axis === 'x' ? 'z0' : 'x0';
		const a0 = s.axis === 'x' ? 'x0' : 'z0';
		const a1 = s.axis === 'x' ? 'x1' : 'z1';
		const sideA = buildings.filter((b) => Math.abs(b.parts[0]![lo] - edgeA) < 0.01);
		const sideB = buildings.filter((b) => Math.abs(b.parts[0]![hi] - edgeB) < 0.01);
		for (const a of sideA) {
			if (rnd() > 0.2) continue;
			const pa = a.parts[0]!;
			const b = sideB.find(
				(c) => Math.min(c.parts[0]![a1], pa[a1]) - Math.max(c.parts[0]![a0], pa[a0]) > 10
			);
			if (!b || b.parts[0]!.y1 < minHeight || pa.y1 < minHeight) continue;
			const pb = b.parts[0]!;
			const mid = (Math.max(pa[a0], pb[a0]) + Math.min(pa[a1], pb[a1])) / 2;
			const y = storeys(range(rnd, 16, Math.min(pa.y1, pb.y1, 32) - 3));
			const half = 3;
			out.push(
				s.axis === 'x'
					? { axis: 'z', x0: mid - half, x1: mid + half, z0: pa.z1, z1: pb.z0, y }
					: { axis: 'x', x0: pa.x1, x1: pb.x0, z0: mid - half, z1: mid + half, y }
			);
		}
	}
	return out;
}

function windowWall(): WindowWall {
	const columns: number[] = [];
	for (let z = CITY.z0 + 70; z < CITY.z1 - 20; z += 70) columns.push(z);
	const rows: number[] = [];
	for (let y = 90; y < CITY.ceiling - 20; y += 85) rows.push(y);
	return { x: CITY.x1, sill: 14, columns, rows };
}
