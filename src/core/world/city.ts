import { box, type Box } from '../collision/proxy';
import { CITY, PILASTER, pilasters, WINDOW_DEPTH, type CityLayout } from '../city/layout';
import { breakKindOf, isPanel, TRUNK } from '../city/breakables';
import { parkedCars, standingCars, type Placement } from '../city/dressing';
import { roofCar } from '../city/roofCar';
import { ITEM_POSTS, itemSize, postAt } from '../city/kits';
import { endDoors, endDoorSolids } from '../city/endDoors';
import { holdDress, holdDressSolids, holdWalls } from '../city/holdDress';
import { decksOf, type Decks } from '../city/decks';
import { footGround } from '../city/ground';
import { hullDepth, hullFaces, type Hull } from '../city/hull';
import { boxBounds, unionBounds, type WorldBounds } from './bounds';
import { tunnelAir, tunnelFloor, tunnelSolids, walkways, type Tunnel } from '../city/tunnel';
import { barrierBoxes } from './barriers';
import {
	bunkerAir,
	bunkerFloor,
	bunkerHoles,
	bunkersOf,
	bunkerSolids,
	carveBoxes
} from '../city/bunker';
import { LAYER, SOLID, WALK } from './layers';
import { hangarSolids } from '../earth/alphaHangar';
import { garageBoxes } from '../earth/garage';
import { officeOwners, officeStairBoxes } from '../earth/officeStair';
import { truckBoxes } from '../earth/trucks';
import { spacyAir, spacyFloor, spacyHoles, spacySolids } from '../city/spacyHangar';
import {
	passageAir,
	passageFloor,
	passageHoles,
	passageSolids,
	type SpacyPassage
} from '../city/spacyPassage';
import { furnitureBoxes, standing, streetPropBoxes, structureBoxes } from '../city/solids';
import { isNatureTree, NATURE_TRUNK_RADIUS, type NatureTreeId } from '../earth/naturePlans';
import { storeBoxes, type StorePiece } from '../city/depotStores';
import { depotsOf } from '../depot/depots';
import { depotMastSolids } from '../depot/mast';
import { ownFittings } from '../city/fittings';
import { bridgeBoxes, gantryBoxes, highwayBoxes, levelBoxes, partBox, span } from './structure';
import { localeOf } from './locale';
import { view, type World, type WorldBox } from './world';

export { BARRIER, cityDecks, deckBoxes, partBox, PYLON, steps } from './structure';

/**
 * The city's one box set (#971 S1). Every box the city's systems collide
 * with, fire through or stand on, built here once and tagged by layer:
 *
 * buildings' parts · footbridges (the craft's box with its rails, and the
 * deck alone) · the highway · gantries · the levels and the tram · cars ·
 * the pilasters · the hold's dressing · the roads' closed doors (#863) · the
 * tunnel's street, roof, ramps and parapets (#671) · the bunkers and the
 * hangar · the depots' masts (#1699) · the hold's six slabs (an open place's floor) ·
 * posts · the street dressing (#1012) · the raised ground (and the tunnel's walkways).
 *
 * That order is fixed: the old lists relied on it (a building's parts first,
 * the slabs last among the solids), and every view keeps it.
 *
 * The pilasters, the hold's dressing, the roads' doors, the walls and the
 * ceiling are the ship's: only a place with a shell has them (core/world/locale).
 */
export interface CityWorld extends World {
	readonly biome: 'city' | 'earth';
	readonly layout: CityLayout;
	/** How many slabs close it in, the last of its solids: the hold's six, or an open place's floor alone. */
	readonly slabs: number;
}

/** What the city's box set holds beyond the layout's own. */
export interface CityWorldOptions {
	/** Cars placed beside the layout's: the evacuation's jams (#336). */
	readonly extraCars?: readonly Placement[];
	/** The hold's dressing (#670): standard; false with `?holddress=off`. */
	readonly holdDress?: boolean;
	/** The closed doors where the roads meet the walls (#863): standard; false with `?enddoors=off`. */
	readonly endDoors?: boolean;
	/** Each tram station's stair from the street (#932): standard; false only to compare with the world before it. */
	readonly tramStairs?: boolean;
	/** The tram's two tracks and island stations (#1016): standard; false only to compare with the world before it. */
	readonly twinTracks?: boolean;
	/** The street's placed props, whose poles and trees become POST boxes (#412). None by default. */
	readonly placements?: readonly Placement[];
	/**
	 * The UN Spacy stores on the depots' aprons (#1213, core/city/depotStores): the big
	 * ones' boxes are street dressing, each tagged with its placement so the foot world
	 * drops it with its depot. None by default.
	 */
	readonly stores?: readonly StorePiece[];
	/**
	 * The depots' comms masts (#1699, core/depot/mast): standard; false with
	 * `?depotmast=off`, which takes the drawn ones away too.
	 */
	readonly masts?: boolean;
}

/** The hold: from the street to the girders' underside, its window end at the frame's face. */
export const CITY_BOUNDS: WorldBounds = boxBounds(
	{ x: CITY.x0, y: 0, z: CITY.z0 },
	{ x: CITY.x1 - WINDOW_DEPTH, y: CITY.ceiling - CITY.girderDepth, z: CITY.z1 }
);

/**
 * Where things may be in `layout`'s place, before anything dug under it: the
 * hold, or an open place's own ground from its street up, with no ceiling.
 */
function placeBounds(layout: CityLayout): WorldBounds {
	const { ground: g, shell } = localeOf(layout);
	if (shell) return CITY_BOUNDS;
	return boxBounds({ x: g.x0, y: 0, z: g.z0 }, { x: g.x1, y: Infinity, z: g.z1 });
}

/**
 * The place's bounds (the hold's, in the SDF-1) with the tunnel's air (#671):
 * the place, or the tunnel and its trenches from their road up, so the safety
 * net (#295) never lifts a craft in the tunnel up through the street. With the
 * depots' bunkers (#1074), each room's air too, its floor under it. The
 * place's alone without either.
 */
export function cityBounds(layout: CityLayout): WorldBounds {
	const place = placeBounds(layout);
	const { tunnel, spacyHangars: hangars = [] } = layout;
	const bunkers = bunkersOf(layout).map((e) => e.bunker);
	if (!tunnel && !bunkers.length && !hangars.length) return place;
	const passages = hangars.flatMap((h) => (h.passage ? [h.passage] : []));
	const floor = passageFloor(
		passages,
		spacyFloor(
			hangars,
			bunkerFloor(bunkers, (x, z, y) => tunnelFloor(tunnel, x, z, y))
		)
	);
	let out = place;
	if (tunnel) {
		const air = tunnelAir(tunnel, place.ceilingAt(0, 0));
		out = unionBounds(out, boxBounds(air.min, air.max), floor);
	}
	for (const b of bunkers) {
		const air = bunkerAir(b);
		out = unionBounds(out, boxBounds(air.min, air.max), floor);
	}
	// The U.N. Spacy hangar (#1258): its shaft and hall.
	for (const h of hangars)
		for (const air of spacyAir(h)) out = unionBounds(out, boxBounds(air.min, air.max), floor);
	// Each passage down to its hangar (#1773): its corridor, well and exit.
	for (const p of passages)
		for (const air of passageAir(p)) out = unionBounds(out, boxBounds(air.min, air.max), floor);
	return out;
}

/**
 * The bunkers' boxes (#1074): the floor's top dug out where each room's air is,
 * and the apron's lid over each; and the U.N. Spacy hangar's shaft and hall (#1258).
 */
function dug(boxes: readonly Box[], layout: CityLayout): Box[] {
	return carveBoxes(boxes, [
		...bunkerHoles(layout),
		...(layout.spacyHangars ?? []).flatMap(spacyHoles),
		...passagesOf(layout).flatMap(passageHoles)
	]);
}

/** Every hangar's passage down from its depot's room (#1773). */
function passagesOf(layout: CityLayout): SpacyPassage[] {
	return (layout.spacyHangars ?? []).flatMap((h) => (h.passage ? [h.passage] : []));
}

export function cityWorld(layout: CityLayout, options: CityWorldOptions = {}): CityWorld {
	const {
		extraCars = [],
		holdDress: dressed = true,
		endDoors: sealed = true,
		tramStairs = true,
		twinTracks = true,
		placements = [],
		stores = [],
		masts = true
	} = options;
	const out: WorldBox[] = [];
	layout.buildings.forEach((b, building) =>
		b.parts.forEach((p, part) =>
			out.push({ box: partBox(p), layers: LAYER.BUILDING | LAYER.GLASS, building, part })
		)
	);
	out.push(...bridgeBoxes(layout), ...highwayBoxes(layout), ...gantryBoxes(layout));
	out.push(...levelBoxes(layout, { tramStairs, twinTracks }));
	// The guard rails the pilot walks against (#1089): its view only, as the footbridges' rails.
	out.push(...barrierBoxes(layout, { tramStairs }));
	for (const c of parkedCars(layout)) out.push(carEntry(c, false));
	for (const c of extraCars) out.push(carEntry(c, true));
	// The garage's roof car (#1857): solid as any parked car, after the rest so their order holds.
	const roof = roofCar(layout);
	if (roof) out.push(carEntry(roof, false));
	// The ship's own walls and what stands on them: only where the place has them (#2806).
	const { shell } = localeOf(layout);
	const { z0, z1, ceiling } = CITY;
	for (const x of shell ? pilasters() : []) {
		const solid = (b: Box): WorldBox => ({ box: b, layers: LAYER.STRUCTURE });
		// Not inside the hull (#672): it stands in front of the wall there, and is solid itself.
		if (!pilasterHidden(layout.hull, 'south', x))
			out.push(
				solid(span(x - PILASTER.half, x + PILASTER.half, 0, ceiling, z0, z0 + PILASTER.depth))
			);
		if (!pilasterHidden(layout.hull, 'north', x))
			out.push(
				solid(span(x - PILASTER.half, x + PILASTER.half, 0, ceiling, z1 - PILASTER.depth, z1))
			);
	}
	if (layout.hull)
		for (const b of hullBoxes(layout.hull)) out.push({ box: b, layers: LAYER.STRUCTURE });
	if (shell && dressed)
		for (const e of holdDressSolids(holdDress(layout, { endDoors: sealed })))
			out.push({ box: span(e.x0, e.x1, e.y0, e.y1, e.z0, e.z1), layers: LAYER.HOLD_DRESS });
	// The closed doors where the roads meet the walls (#863): solid like the wall they stand in.
	if (shell && sealed) {
		const walls = holdWalls();
		for (const e of endDoorSolids(walls, endDoors(layout, walls)))
			out.push({ box: span(e.x0, e.x1, e.y0, e.y1, e.z0, e.z1), layers: LAYER.STRUCTURE });
	}
	// The tunnel (#671): the street round its trenches and its roof are the hold's floor; the
	// ramps and the parapets and portal heads are built, as the levels' ramps are.
	const tunnel = layout.tunnel;
	if (tunnel) {
		const [street, built] = tunnelParts(tunnel);
		for (const b of dug(street, layout)) out.push({ box: b, layers: LAYER.HOLD });
		for (const b of built) out.push({ box: b, layers: LAYER.STRUCTURE });
	}
	// The depots' bunkers (#1074): each room dug out of the floor, the apron's lid over it.
	const bunkers = bunkersOf(layout).map((e) => e.bunker);
	for (const b of bunkers.flatMap((k) => bunkerSolids(k))) out.push({ box: b, layers: LAYER.HOLD });
	// The hangar's deck at the street, and what stands in its hall (#1258).
	for (const b of (layout.spacyHangars ?? []).flatMap((h) => spacySolids(h)))
		out.push({ box: b, layers: LAYER.STRUCTURE });
	// Each passage's landings, the spine between its well's lanes and its guard (#1773, #2421).
	for (const b of passagesOf(layout).flatMap(passageSolids))
		out.push({ box: b, layers: LAYER.STRUCTURE });
	// Each depot's comms mast (#1699): built, so the craft, the rounds and the pilot all meet
	// it; its depot's, so it goes when the depot falls (core/city/fittings, ruin sinkBoxes).
	if (masts) for (const e of mastEntries(layout)) out.push(e);
	// The Earth town's garages (#2902): built, so whatever meets the street's solids meets them, their doors shut.
	(layout.garages ?? []).forEach((g, garage) => {
		const { shell, door } = garageBoxes(g);
		for (const b of shell) out.push({ box: b, layers: LAYER.STRUCTURE });
		out.push({ box: door, layers: LAYER.STRUCTURE, garage });
	});
	// Its hangar (#4362), and the two jets under their cloths in it: built, and no building's, so nothing brings it down.
	if (layout.hangar) {
		const { walls, roof, alpha, beta } = hangarSolids(layout.hangar);
		for (const b of [...walls, ...roof, ...alpha, ...beta])
			out.push({ box: b, layers: LAYER.STRUCTURE });
	}
	// Its trucks (#2903), the same, and each one's pole: no building's, so nothing brings one down.
	for (const t of layout.trucks ?? []) {
		const { body, pole } = truckBoxes(t);
		for (const b of [...body, pole]) out.push({ box: b, layers: LAYER.STRUCTURE });
	}
	// The corporate office's exterior metal stair to its roof (#3444): the office's fitting, as a
	// depot's mast is its depot's, so it goes when the office falls.
	if (layout.officeStair) {
		const { walk, rails, posts } = officeStairBoxes(layout.officeStair);
		const steel = [...walk, ...rails, ...posts];
		ownFittings(layout.officeStair.building, steel);
		for (const b of steel) out.push({ box: b, layers: LAYER.STRUCTURE });
	}
	// (Its Flowers of Life are no solid, #3371: whatever comes to one pushes through, core/earth/flowerStep.)
	// The mesa on the way into the Earth town, and the rocks that shut it (#2905).
	out.push(...(layout.mesa?.built ?? []));
	// The Invid hive's dome and roots (#4365): its crater is `layout.land`'s.
	out.push(...(layout.hive?.built ?? []));
	// Large Earth rocks and formations (#3407): boulders, mesa rocks, sandstone outcrops, rock arches.
	for (const b of structureBoxes(placements)) out.push({ box: b, layers: LAYER.STRUCTURE });
	// The floor's top dug out too: what the digging cut off it goes before the slabs,
	// its largest piece stays the floor, so the slabs stay last (core/city/biome colliderOver).
	const [floor, ...rest] = placeSlabs(layout);
	const pieces = dug([floor!], layout).sort(
		(p, q) => q.half.x * q.half.y * q.half.z - p.half.x * p.half.y * p.half.z
	);
	// An open place's dunes and old rubble (#2891): part of its floor, so before the slab.
	for (const m of layout.land ?? []) out.push({ box: m.box, layers: LAYER.HOLD });
	for (const b of pieces.slice(1)) out.push({ box: b, layers: LAYER.HOLD });
	for (const b of [pieces[0]!, ...rest]) out.push({ box: b, layers: LAYER.HOLD });
	for (const [b, placement] of postsByBox(placements))
		out.push({ box: b, layers: LAYER.POST, placement });
	// The street dressing the pilot cannot walk through (#1012, core/city/solids): the
	// layout's planters, and the street furniture among the placements.
	for (const b of streetPropBoxes(layout.props)) out.push({ box: b, layers: LAYER.DRESSING });
	const furniture = furnitureEntries(placements);
	// The AC cluster on the office's roof (#3444) goes with the office too.
	const owners = officeOwners(layout, placements);
	for (const { box: b, placement } of furniture) {
		const owner = placement && owners.get(placement);
		if (owner !== undefined) ownFittings(owner, [b]);
	}
	out.push(...furniture);
	for (const s of stores)
		for (const b of storeBoxes(s))
			out.push({ box: b, layers: LAYER.DRESSING, placement: s.placement });
	for (const b of openEdges(layout)) out.push({ box: b, layers: LAYER.DRESSING });
	out.push(...(layout.mesa?.edges ?? []));
	for (const b of footGround(layout)) out.push({ box: b, layers: LAYER.GROUND });
	if (tunnel) for (const b of walkways(tunnel)) out.push({ box: b, layers: LAYER.GROUND });
	return {
		biome: localeOf(layout).shell ? 'city' : 'earth',
		layout,
		boxes: out,
		slabs: 1 + rest.length,
		bounds: cityBounds(layout),
		tunnel: tunnel ?? null,
		gone: new Set(),
		fallen: new Set()
	};
}

/**
 * What keeps the pilot on the ground of a place with no walls (#2889): four
 * unseen boxes, a metre past where a driven car stops (core/drive/fence), so
 * no car crashes into them. None in the hold, whose own walls do this.
 */
function openEdges(layout: CityLayout): Box[] {
	const { ground: g, shell } = localeOf(layout);
	if (shell) return [];
	const [x0, x1, z0, z1] = [g.x0 - 1, g.x1 + 1, g.z0 - 1, g.z1 + 1];
	const deep = 10,
		tall = 60;
	return [
		span(x0 - deep, x0, 0, tall, z0 - deep, z1 + deep),
		span(x1, x1 + deep, 0, tall, z0 - deep, z1 + deep),
		span(x0, x1, 0, tall, z0 - deep, z0),
		span(x0, x1, 0, tall, z1, z1 + deep)
	];
}

/** The depots' masts' boxes (#1699), each its depot's fitting (core/city/fittings), never a part. */
function mastEntries(layout: CityLayout): WorldBox[] {
	return depotsOf(layout).flatMap((d) => {
		const boxes = depotMastSolids(layout, d);
		ownFittings(d.building, boxes);
		return boxes.map((b): WorldBox => ({ box: b, layers: LAYER.STRUCTURE }));
	});
}

/**
 * The street furniture's boxes among `placements`, each with its own prop, so
 * its box leaves with it (`gone`): a crate broken into a heap (#1210), or
 * anything the Destroid's hatch opens under (#3077).
 */
function furnitureEntries(placements: readonly Placement[]): WorldBox[] {
	return placements.flatMap((p) =>
		furnitureBoxes([p]).map((b): WorldBox => ({ box: b, layers: LAYER.DRESSING, placement: p }))
	);
}

/**
 * The world with more street furniture in it (#1211: the evacuation
 * checkpoints, placed round what the world already holds): each piece's boxes
 * on LAYER.DRESSING, after the street's own dressing and before the raised
 * ground, as `cityWorld` lays them. Poles, trees and cars are not furniture
 * and take no box here.
 */
export function withFurniture(world: CityWorld, placements: readonly Placement[]): CityWorld {
	const add = furnitureEntries(placements);
	if (!add.length) return world;
	const at = world.boxes.findIndex((e) => e.layers === LAYER.GROUND);
	const i = at < 0 ? world.boxes.length : at;
	return { ...world, boxes: [...world.boxes.slice(0, i), ...add, ...world.boxes.slice(i)] };
}

// ---- Views: each an old copy of the city, now read from its one box set ----

/**
 * What stops a machine (core/city/biome cityProxies): `cars: false` leaves
 * the cars out while the street breaks (#413), a car run through, never a wall.
 */
export function solidBoxes(world: CityWorld, { cars = true }: { cars?: boolean } = {}): Box[] {
	return view(world, SOLID, cars ? 0 : LAYER.CAR);
}

/**
 * What the pilot walks into (#412): every solid, then the posts, then the
 * street dressing (#1012). Not the raised ground: the foot world adds it. The
 * footbridges walkable (#996): their decks and rails, not the machines' block
 * over them.
 */
export function footBoxes(world: CityWorld): Box[] {
	return view(world, WALK | LAYER.POST | LAYER.DRESSING, LAYER.RAILS);
}

/**
 * What the pilot on foot stands on and walks into (#996): the solids, the
 * footbridges walkable (their decks and rails, not the machines' block over
 * them). The foot world's city boxes: a building's parts still come first.
 */
export function walkBoxes(world: CityWorld): Box[] {
	return view(world, WALK, LAYER.RAILS);
}

/** What a held Zentraedi stands clear of (#786): the solids and posts, the hold's slabs left out. */
export function standBoxes(world: CityWorld): Box[] {
	return view(world, SOLID | LAYER.POST, LAYER.HOLD);
}

/**
 * What loose debris comes to rest on (#1039): everything the pilot stands on
 * (the solids with the footbridges walkable, the street dressing, the raised
 * ground), the flights' own steps and not their walk surface, so glass lies
 * on each tread. Not a car, which breaks and is gone (#413), nor a post.
 */
export function landBoxes(world: CityWorld): Box[] {
	return view(world, WALK | LAYER.DRESSING | LAYER.GROUND, LAYER.RAILS | LAYER.CAR);
}

/** The raised ground the pilot stands on (#592). */
export function groundBoxes(world: CityWorld): Box[] {
	return view(world, LAYER.GROUND);
}

/** Each post's box to its prop, so the foot world can drop it once the prop is down (#412). */
export function postsOf(world: CityWorld): Map<Box, Placement> {
	const out = new Map<Box, Placement>();
	for (const e of world.boxes)
		if (e.layers & LAYER.POST && e.placement) out.set(e.box, e.placement);
	return out;
}

/**
 * Each car's box to its car (#1044), so the foot world can drop a car blown
 * to rubble (`World.gone`) as it drops a fallen post.
 */
export function carsOf(world: CityWorld): Map<Box, Placement> {
	const out = new Map<Box, Placement>();
	for (const e of world.boxes) if (e.layers & LAYER.CAR && e.placement) out.set(e.box, e.placement);
	return out;
}

/**
 * Each breaking prop's box to its prop (#1210), so the foot world drops a
 * crate or the barrier broken into a heap (`World.gone`) as it drops a car.
 */
export function heapsOf(world: CityWorld): Map<Box, Placement> {
	const out = new Map<Box, Placement>();
	for (const e of world.boxes)
		if (e.layers & LAYER.DRESSING && e.placement && breakKindOf(e.placement.item) === 'heap')
			out.set(e.box, e.placement);
	return out;
}

/**
 * Each piece of street furniture's box to its prop (#3077), so the foot world
 * drops one taken off the street (`World.gone`) as it drops a car: the
 * breaking props' (`heapsOf`) and all the rest.
 */
export function furnitureOf(world: CityWorld): Map<Box, Placement> {
	const out = new Map<Box, Placement>();
	for (const e of world.boxes)
		if (e.layers & LAYER.DRESSING && e.placement) out.set(e.box, e.placement);
	return out;
}

/** The decks fire and sight stop on (#934), indexed. */
export function decksOfWorld(world: World): Decks {
	return decksOf(view(world, LAYER.DECK));
}

// ---- The rest of the builders, moved here from core/city/biome (#971 S1) ----

/** A car's box: its baked footprint and height, turned to its heading, standing on its street or deck. */
function carEntry(c: Placement, jam: boolean): WorldBox {
	const [w, h, d] = itemSize(c.item);
	return {
		box: box(
			{ x: c.x, y: c.y + h / 2, z: c.z },
			{ x: w / 2, y: h / 2, z: d / 2 },
			{ x: 0, y: Math.sin(c.yaw / 2), z: 0, w: Math.cos(c.yaw / 2) }
		),
		layers: LAYER.CAR,
		placement: c,
		...(jam ? { jam } : {})
	};
}

/**
 * Every abandoned car (dressing.ts standingCars, the roof car last): its baked footprint and
 * height, turned to its heading, standing on its street or deck. One box a
 * car, in parkedCars' order, so a car knocked over later (#224) takes its box
 * with it. A fighter flying the street at 16 m clears them all; below about
 * 10 m it grazes them like any kerb.
 */
export function carBoxes(layout: CityLayout): Box[] {
	return placementBoxes(standingCars(layout));
}

/** The boxes of cars placed beside the layout's (#336's jams), by the same rule. */
export function placementBoxes(cars: readonly Placement[]): Box[] {
	return cars.map((c) => carEntry(c, true).box);
}

const SLAB = 60;

/** The tunnel's boxes (#671): the street round it and its roof (the floor's top), then what is built. */
function tunnelParts(t: Tunnel): [Box[], Box[]] {
	const all = tunnelSolids(t, SLAB);
	// tunnelSolids: the street's four pieces and the roof first.
	return [all.slice(0, 5), all.slice(5)];
}

/**
 * The slabs that close a place in, its floor first. The hold's six: street,
 * ceiling at the girders' underside, the walls; the window end's at the
 * frame's face. An open place (core/world/locale) has its floor alone. With a
 * tunnel (#671) the floor slab tops out at its road, `top`, and the street
 * round it is the tunnel's own.
 */
function placeSlabs(layout: CityLayout): Box[] {
	const t = SLAB;
	const top = layout.tunnel?.road ?? 0;
	const { ground, shell } = localeOf(layout);
	const floor = span(ground.x0 - t, ground.x1 + t, top - t, top, ground.z0 - t, ground.z1 + t);
	if (!shell) return [floor];
	const { x0, x1, z0, z1, ceiling, girderDepth } = CITY;
	const end = x1 - WINDOW_DEPTH;
	return [
		floor,
		span(x0 - t, x1 + t, ceiling - girderDepth, ceiling + t, z0 - t, z1 + t),
		span(x0 - t, x0, 0, ceiling, z0 - t, z1 + t),
		span(end, end + t, 0, ceiling, z0 - t, z1 + t),
		span(x0, end, 0, ceiling, z0 - t, z0),
		span(x0, end, 0, ceiling, z1, z1 + t)
	];
}

/** A post's or a trunk's box for the pilot on foot, by kind: a tree's trunk is this tall at scale 1. */
const TRUNK_HEIGHT = 3;

/**
 * The street's poles and trees as boxes, for the pilot on foot (#412): a
 * person cannot knock over a lamp post or a tree, so each stops them, as a
 * car does. A pole by its post's footprint, a tree by its trunk. Each box
 * maps to its prop, so `standingPosts` can drop it once the prop is down.
 */
export function postsByBox(placements: readonly Placement[]): Map<Box, Placement> {
	const out = new Map<Box, Placement>();
	for (const p of placements) {
		const kind = breakKindOf(p.item);
		if ((kind !== 'pole' && kind !== 'tree') || p.solid) continue;
		// Down for years (#2893): it lies there, a step high, and stands in nobody's way.
		if (p.left && (p.still || p.tip)) continue;
		const [w, h, d] = itemSize(p.item);
		// A panel of fence (#2912) is a wall as long as it is.
		if (isPanel(p.item)) {
			out.set(standing(p.x, p.z, p.yaw, w / 2, d / 2, p.y, p.y + h), p);
			continue;
		}
		if (ITEM_POSTS[p.item]) {
			const at = postAt(p);
			out.set(standing(at.x, at.z, p.yaw, at.hx, at.hz, p.y, p.y + h * p.scale), p);
			continue;
		}
		const trunk = isNatureTree(p.item)
			? NATURE_TRUNK_RADIUS[p.item.slice('nature/'.length) as NatureTreeId]
			: TRUNK;
		const r = kind === 'tree' ? trunk * p.scale : Math.min(w, d) * 0.5 * p.scale;
		const tall = kind === 'tree' ? TRUNK_HEIGHT * p.scale : h * p.scale;
		out.set(box({ x: p.x, y: p.y + tall / 2, z: p.z }, { x: r, y: tall / 2, z: r }), p);
	}
	return out;
}

/** Whether the pilaster at x on a long wall stands inside the hull (#672): neither drawn nor solid. */
export function pilasterHidden(
	hull: Hull | null | undefined,
	wall: 'south' | 'north',
	x: number
): boolean {
	return (
		!!hull && [x - PILASTER.half, x + PILASTER.half].some((px) => hullDepth(hull, wall, px) > 0.5)
	);
}

/**
 * The hull's corners and bulges (#672), solid: a box behind each piece of
 * its face, from the street to the ceiling, turned to the piece and deep
 * enough to reach back past the wall, so a craft at any speed grazes the face
 * and the pieces overlap where the face bends.
 */
export function hullBoxes(hull: Hull): Box[] {
	const out: Box[] = [];
	const { ceiling } = CITY;
	for (const f of hullFaces(hull)) {
		const sign = f.wall === 'south' ? -1 : 1;
		for (let i = 1; i < f.points.length; i++) {
			const a = f.points[i - 1]!,
				b = f.points[i]!;
			if (a.depth < 0.01 && b.depth < 0.01) continue;
			const l = Math.hypot(b.x - a.x, b.z - a.z);
			const ux = (b.x - a.x) / l,
				uz = (b.z - a.z) / l;
			// Behind the face: away from the city, which lies to +z of the south wall's faces.
			let nx = uz,
				nz = -ux;
			if (nz * sign < 0) {
				nx = -nx;
				nz = -nz;
			}
			const deep = Math.max(a.depth, b.depth) + 30;
			const yaw = Math.atan2(ux, uz);
			out.push(
				box(
					{
						x: (a.x + b.x) / 2 + (nx * deep) / 2,
						y: ceiling / 2,
						z: (a.z + b.z) / 2 + (nz * deep) / 2
					},
					{ x: deep / 2, y: ceiling / 2, z: l / 2 + 1 },
					{ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }
				)
			);
		}
	}
	return out;
}
