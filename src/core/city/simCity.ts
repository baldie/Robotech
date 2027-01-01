/**
 * The city's sim side (#835 slice 4, the plan's 2c): everything of Macross City
 * the sim stands on, from the query string and the seed alone. Its layout, its
 * one box set (#971 S1) and the views of it the rules read (the craft's solid
 * boxes, its graze, the floor, the roam brain's world and its occluders), the
 * spawn, and the arrival's breach and route.
 *
 * Engine-free (Decision 0002), so the page's city (render/city/biome) and a
 * server built from the same data (core/net/rules `buildCityRules`) lay out the
 * same city box for box. What breaks in its street while a run plays is
 * core/city/street's (#2425), and its buildings' falls core/city/ruinSim's; what
 * draws them is the page's.
 */
import { withPrefabBackDoors } from './interior';
import type { CeilingBreach } from '../arrival/arrival';
import { cityEntry, pickEntry, raidHall } from '../arrival/wall';
import type { GrazeTuning } from '../collision/graze';
import type { Box } from '../collision/proxy';
import { pickDepotKind, pickRepair, withDepots } from '../depot/depots';
import { pickDepotMast } from '../depot/mast';
import { CITY_FLOOR, type Floor } from '../guardian/floor';
import { boulevardZ, leadRoute } from '../guide/route';
import { roamWorld, type RoamWorld } from '../guide/roam';
import type { Path } from '../mission/path';
import type { SpawnPose } from '../sdf1';
import type { RaidHall } from '../waves/raid';
import { pickOcclusion } from '../world/occlusion';
import { localeOf } from '../world/locale';
import { brokenPanes } from '../earth/brokenPanes';
import { pickSaddleGun } from '../earth/debris';
import { pickFlowers } from '../earth/flowers';
import { pickAlphaHives } from '../earth/alphaHives';
import { pickGasPumps } from '../earth/gasPumps';
import { pickMesaStart } from '../earth/mesa';
import { townLayout, townSpawn } from '../earth/town';
import { cityWorld, solidBoxes, withFurniture, type CityWorld } from '../world/city';
import { citySpawn, colliderOver, type CityCollider } from './biome';
import { checkpointPlacements, checkpointsIn, type Checkpoint } from './checkpoints';
import { depotStores, type StorePiece } from './depotStores';
import { dressCity } from './dressing';
import { evacuate, type Evacuation } from './evacuation';
import { pickEndDoors } from './endDoors';
import { pickHoldDress } from './holdDress';
import {
	pickBakedCollision,
	pickPrefabDoors,
	pickTowers,
	withOpenPrefabs,
	withPrefabs,
	withTowers
} from './prefabs';
import {
	withDeadEnds,
	withGridPaving,
	withHollowSlantRoofs,
	withWhiteDragonRoom,
	type CityLayout
} from './layout';
import { Panes, type Pane } from './glass';
import { macrossCity } from './levels';
import type { Placement } from './dressing';
import {
	pickBiome,
	pickBreakables,
	pickSignBands,
	pickDeadEnds,
	pickGlassFix,
	pickHullEdge,
	pickRoads,
	pickSlantRoof,
	pickTallLobbies,
	pickTunnel,
	pickDrive
} from './pick';
import { withoutTallLobbies } from './tallLobby';
import { tunnelFloor } from './tunnel';
import { pickSpacyHangar, spacyFloor, withSpacyHangar, type SpacyHangar } from './spacyHangar';
import { withSignBands } from './signBands';
import { pickTvs } from './tvs';
import { windowSightEnabled } from './windowSight';

/**
 * The switches a city's plan reads (#933's glass ends, #1059's TVs), on its
 * layout (#1980): read where a facade's panes or an office floor are planned,
 * so two cities in one process never flip each other's.
 */
function withSwitches(layout: CityLayout, search: string): CityLayout {
	// Glass closed at both of a face's corners (#933): standard, `?glassfix=off` the old open far ends.
	const open = !pickGlassFix(search);
	// TVs left on (#1059): standard since #1139, `?tvs=off` the kill switch.
	const tvs = pickTvs(search);
	if (!open && tvs) return layout;
	return {
		...layout,
		...(open
			? {
					openEnds: true as const,
					buildings: layout.buildings.map((b) => ({
						...b,
						parts: b.parts.map((p) => ({ ...p, openEnds: true as const }))
					}))
				}
			: {}),
		...(tvs ? {} : { tvs: false as const })
	};
}

/** The city as laid out for `seed`, every layout switch in `search` applied. */
export function cityLayout(search: string, seed: number): CityLayout {
	// The Earth town (#2889) has its own plan: none of the city's steps below lays anything in it.
	if (pickBiome(search) === 'earth') {
		const mesa = pickMesaStart(search);
		return withSwitches(
			townLayout(
				seed,
				mesa === 'opening' ? mesa : mesa !== null,
				pickFlowers(search),
				pickSaddleGun(search),
				pickGasPumps(search),
				pickAlphaHives(search)
			),
			search
		);
	}
	// Double-height lobbies (#633): standard; `?atrium=off` leaves every ground floor one storey.
	// The diagonal avenue and the superblocks (#664) are the city's own.
	// The hull's rounded corners and bulges (#672): standard; `?hulledge=off` the straight walls.
	// The road tunnel (#671): standard since #1027; `?tunnel=off` the kill switch.
	const laid = macrossCity(seed, { hull: pickHullEdge(search), tunnel: pickTunnel(search) });
	const lobbied = pickTallLobbies(search) ? laid : withoutTallLobbies(laid);
	// Slanted roofs built honestly (#714): standard; `?slantroof=old` the old shortcut.
	const city = pickSlantRoof(search) === 'old' ? withHollowSlantRoofs(lobbied) : lobbied;
	// Repair (#446): a few buildings become UN Spacy depots; underground bunkers since #1074, `?depot=shed` the sheds.
	const repaired = pickRepair(search)
		? withDepots(city, undefined, undefined, pickDepotKind(search))
		: city;
	// Pre-built buildings (#1295): a few lots take Tactical City's whole buildings, sealed;
	// standard (David's A on #1780). After the depots, so none moves.
	// Their collision baked from each model's geometry (#1525): standard, `?bakedcollision=off`
	// (a `sim` kill switch) the hand-made boxes.
	const sealed = withPrefabs(repaired, undefined, pickBakedCollision(search) === 'baked');
	// Pre-built doors (#1381): sealed, as ever; `?prefabdoors=open` (Options > Experimental) the
	// bank and the cafe enterable, on the same lots. `sim`: their doors and insides are walked.
	const prefabbed = pickPrefabDoors(search) === 'open' ? withOpenPrefabs(sealed) : sealed;
	// River City's landmark towers (#1294, David's A on #1310): a few downtown lots take the
	// twist, the sail, the diagrid and the town hall, sealed; standard, `?landmarks=off` the
	// generated towers. After the Tactical City picks, from a stream of their own, so none moves.
	const built = pickTowers(search) === 'off' ? prefabbed : withTowers(prefabbed);
	// The bunker's room dressed as a room inside a warship (#1214): standard, David's verdict on #1252.
	// No dead-end buildings (#1065): standard; `?deadends=on` the street doors only.
	const ended = pickDeadEnds(search) ? withDeadEnds(built) : built;
	// The road's own surfaces (#1046): standard; `?roads=grid` (debug) the old sidewalk grid.
	const roaded = pickRoads(search) === 'grid' ? withGridPaving(ended) : ended;
	// The EH98 packs' street props (#1045): standard, David's verdict on #1252.
	// Crates, cartons and pallets that break into a heap (#1210), the shop units' floor
	// fixtures (#1218) and shopfronts that follow the shop's sign (#1292): David's verdict (#1385).
	// The White Dragon's room (#1318): standard, David's verdict A on #1318 (#1784).
	const fitted = withWhiteDragonRoom(roaded);
	// Shop signs off the windows (#1386): standard; `?signband=off` the old fixed heights.
	// Last, so every wall and awning it reads is the one drawn.
	const banded = pickSignBands(search) ? withSignBands(fitted) : fitted;
	// The U.N. Spacy hangar (#1258): on, `?unhangar=off` kills it. `sim`: its hall is dug
	// out of the floor and the lift carries a machine down to it.
	const hangared = pickSpacyHangar(search) && pickRepair(search) ? withSpacyHangar(banded) : banded;
	// A back door in each walk-in prefab (#1706): one of its model's own doorways, so none is a
	// dead end (#1065). `sim`; `?deadends=on` (withDeadEnds, above) leaves them shut. Last: it
	// reads the ground, props and buildings round each.
	// The glass ends' and TVs' switches (#1980): the city's own, last, so every part carries them.
	return withSwitches(withPrefabBackDoors(hangared), search);
}

/** The depots' stores off every hangar's lift (#1258, #1771): nothing stands on a door. */
function offTheLift(stores: readonly StorePiece[], hangars: readonly SpacyHangar[]): StorePiece[] {
	const pad = 4;
	return stores.filter(({ placement: p }) =>
		hangars.every(
			(h) =>
				p.x < h.pad.x0 - pad || p.x > h.pad.x1 + pad || p.z < h.pad.z0 - pad || p.z > h.pad.z1 + pad
		)
	);
}

/** What is left where nobody fled in a rush (#2889): none of #336's signs. */
const NOBODY_FLED: Evacuation = { smokes: [], cars: [], things: [], debris: [] };

export interface CitySim {
	readonly seed: number;
	readonly layout: CityLayout;
	/** The street's dressing (#318): the props the kits draw, the boxes the world takes from them. */
	readonly dressing: readonly Placement[];
	/** Signs of the evacuation (#336): its jam cars stand in the world too. */
	readonly evacuation: Evacuation;
	/** The UN Spacy's checkpoints at the city's road exits (#1211): none with the `checkpoints` option false (tests only). */
	readonly checkpoints: readonly Checkpoint[];
	/** Their pieces, as the kits draw them and the world stands them. */
	readonly checkpointPieces: readonly Placement[];
	/** The UN Spacy stores on the depots' aprons (#1213): the big ones are solid to the pilot. */
	readonly stores: readonly StorePiece[];
	/** The city's one box set (#971 S1). */
	readonly world: CityWorld;
	/** Every box, cars among them: what missiles burst on. */
	readonly proxies: readonly Box[];
	/** What stops the craft: `proxies` less the cars while the street breaks (#413). */
	readonly solid: readonly Box[];
	/** The craft's graze against `solid` (#215). */
	readonly collider: CityCollider;
	/** The floor a standing machine is kept on (#902), the tunnel's road and ramps with it (#671). */
	readonly floor: Floor;
	/** The panes already broken when a run starts (#2892, core/earth/brokenPanes): the Earth town's. */
	readonly brokenPanes: readonly Pane[];
	/** `world` as the roam brain reads it (#411): streets, buildings, and every ray's occluders (#971 S2). */
	readonly roam: RoamWorld;
	readonly spawn: SpawnPose;
	/**
	 * Where the arrival comes in (#215, through the wall since #594): the run may not arrive.
	 * It, its route and the raids' hall are the ship's: null in a place with no hold (#2889).
	 */
	readonly breach: CeilingBreach | null;
	/** The intruder's route on from the breach (#226). */
	readonly route: Path | null;
	/** Where the raids' waves come in (#834). */
	readonly hall: RaidHall | null;
}

export interface CitySimOptions {
	/** Low power leaves the pavement's small things out (#318): fewer boxes in the world. */
	readonly lowPower: boolean;
	readonly graze: GrazeTuning;
	/** The evacuation checkpoints (#1211, standard): false only for a test comparing the city without them. */
	readonly checkpoints?: boolean;
}

/** The city's sim side for `seed`: the same boxes on every side that builds it from the same data. */
export function citySim(
	search: string,
	seed: number,
	{ lowPower, graze, checkpoints = true }: CitySimOptions
): CitySim {
	const layout = cityLayout(search, seed);
	// Aboard the SDF-1: the evacuation, the checkpoints and the ways in are its story, no other place's (#2889).
	const { shell } = localeOf(layout);
	const dressing = dressCity(layout, { lowPower });
	// What was left on the pavements (#1212): the shops' things with the rest, standard (#1252).
	const evacuation = shell ? evacuate(layout, { lowPower }, dressing) : NOBODY_FLED;
	// The depots' stores (#1213): standard (#1252). `sim`: the big ones are solid.
	const stores = offTheLift(depotStores(layout), layout.spacyHangars ?? []);
	// The world's boxes take the dressing and the jams; never the lanterns (#1056), which touch nothing.
	const base = cityWorld(layout, {
		extraCars: evacuation.cars,
		// The hold dressed as a ship's inside (#670): standard, `?holddress=off` the kill switch.
		holdDress: pickHoldDress(search),
		// Closed doors where the roads meet the hold's walls (#863): standard, `?enddoors=off`.
		endDoors: pickEndDoors(search),
		placements: evacuation.cars.length ? [...dressing, ...evacuation.cars] : dressing,
		stores,
		// The depots' masts (#1699): solid where they are drawn, gone with `?depotmast=off`.
		masts: pickDepotMast(search)
	});
	// The UN Spacy's checkpoints at the road exits (#1211): standard (#1252), `sim`: solid to
	// the pilot. Laid round everything the pilot meets already.
	// Their tunnel mouths open once the player can drive (#1246): standard (#810, #1385), `?drive=off` closes them.
	const posts =
		checkpoints && shell ? checkpointsIn(base, { lowPower, driving: pickDrive(search) }) : [];
	const checkpointPieces = checkpointPlacements(posts);
	const world = withFurniture(base, checkpointPieces);
	const proxies = solidBoxes(world);
	// City breakables (#413): a car breaks and slows the craft, so it is no wall to it.
	const solid = pickBreakables(search) ? solidBoxes(world, { cars: false }) : proxies;
	// Enemy sight through windows (#731, `?windowsight=off`); one ray, one hit (#971 S2, `?occlusion=off`).
	const roam = roamWorld(layout, world, windowSightEnabled(search), {
		legacy: !pickOcclusion(search)
	});
	const breach = shell ? cityEntry(layout, pickEntry(search)) : null;
	return {
		seed,
		layout,
		dressing,
		evacuation,
		checkpoints: posts,
		checkpointPieces,
		stores,
		world,
		proxies,
		solid,
		collider: colliderOver(solid, graze, world),
		floor: cityFloor(layout),
		roam,
		brokenPanes: brokenPanes(layout, roam.panes ?? new Panes(layout)),
		spawn: shell ? citySpawn(layout, search) : townSpawn(search),
		breach,
		route: breach && leadRoute(breach, boulevardZ(layout, breach)),
		hall: shell ? raidHall(layout) : null
	};
}

/**
 * The floor a standing machine is kept on (#902): the street, the tunnel's
 * road and ramps (#671), and the U.N. Spacy hangar's hall (#1258).
 */
function cityFloor(layout: CityLayout): Floor {
	const tunnel = layout.tunnel ?? null;
	const hangars = layout.spacyHangars ?? [];
	if (!hangars.length) return tunnel ? (x, z, y) => tunnelFloor(tunnel, x, z, y) : CITY_FLOOR;
	const street = (x: number, z: number, y = -Infinity) =>
		tunnel ? tunnelFloor(tunnel, x, z, y) : CITY_FLOOR;
	const floor = spacyFloor(hangars, street);
	return (x, z, y) => floor(x, z, y);
}
