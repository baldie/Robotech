// The city biome's one entry point (#216): main.ts imports this module only for
// `?biome=city`, so its code (layout, collision, geometry, shaders) is a
// separate chunk the space boot never downloads.
import type { Scene } from '@babylonjs/core/scene';
import { roofTops, type Tops } from '../../core/cassette/songRun';
import { floorIndex } from '../../core/collision/floor';
import type { Graze, GrazeTuning } from '../../core/collision/graze';
import { citySpawn, colliderOver, standingPosts } from '../../core/city/biome';
import {
	cityWorld,
	footBoxes,
	groundBoxes,
	landBoxes,
	carsOf,
	postsOf,
	solidBoxes,
	standBoxes,
	type CityWorld
} from '../../core/world/city';
import { pickRuins, ruinedWorld } from '../../core/city/ruin';
import { createRuinKit, ruinPuffs, type RuinKit } from './ruinView';
import { createFarDoorView, type FarDoorView } from './farDoorView';
import { CeilingLights, pickLightsOut } from '../../core/city/ceilingLights';
import { pickHoldDress } from '../../core/city/holdDress';
import { pickBridgeDoors } from '../../core/city/bridgeDoor';
import { pickEndDoors } from '../../core/city/endDoors';
import type { Box } from '../../core/collision/proxy';
import {
	withDeadEnds,
	withHollowSlantRoofs,
	withGridPaving,
	withOldRoads,
	withOldProps,
	type CityLayout
} from '../../core/city/layout';
import { macrossCity } from '../../core/city/levels';
import { setOpenEnds } from '../../core/city/facade';
import {
	pickBreakables,
	pickTreeFire,
	pickCitySeed,
	pickCityShadows,
	pickFoot,
	pickGlass,
	pickPanes,
	pickAllInteriors,
	pickInteriors,
	pickLifts,
	pickLiftRide,
	pickShutters,
	pickFarDoors,
	pickOffices,
	pickProtoculture,
	pickBillboard,
	pickTallLobbies,
	pickProps,
	pickRelief,
	pickTowers,
	pickDeadEnds,
	pickRoads,
	pickGlassFix,
	pickSlantRoof,
	pickHullEdge,
	pickTunnel,
	wantsInterior
} from '../../core/city/pick';
import { withoutTallLobbies } from '../../core/city/tallLobby';
import type { ChaseView } from '../../core/camera/chase';
import type { SpawnPose } from '../../core/sdf1';
import { dressCity, shellLayout } from '../../core/city/dressing';
import { evacuate, type Evacuation } from '../../core/city/evacuation';
import { createCity, type CityView } from './index';
import { createEvacuationView } from './evacuationView';
import { createBillboardView } from './billboardView';
import { missMacross } from '../../core/city/billboard';
import { pickTvs, setTvsLeftOn } from '../../core/city/tvs';
import { createCityProps } from './props';
import { createShadowRig } from './shadowRig';
import { dimUnderCover, setCover } from './cover';
import { coveredSpaces } from '../../core/city/covered';
import type { InteriorDebug } from './interiorDebug';
import type { KitViewer } from './kitViewer';
import { pickKitViewer } from '../../core/city/kitViewer';
import type { KitId } from '../../core/city/kits';
import { CITY_LOOK, type CityLook } from './looks';
import { createFootWorld, type FootWorld } from '../../core/onfoot/world';
import { allInteriors, INTERIOR_STREAM, NO_STREAM } from '../../core/city/stream';
import { createProtoculture, type Protoculture } from '../../core/onfoot/protoculture';
import { pickupGuess } from '../../core/city/protoculture';
import { createRadar, type Radar, type Target as RadarTarget } from '../../core/onfoot/radar';
import type { PilotTuning } from '../../core/onfoot/pilot';
import { createFootStage, FRAME_MS, type FootStage } from './footStage';
import { createAllInsides } from './allInsides';
import { preloadPilot } from './pilotView';
import { pickPilotModel } from '../../core/onfoot/pilotModel';
import { pickCeilingDust } from '../../core/onfoot/ceilingDust';
import { createCeilingDustView, type CeilingDustView } from './ceilingDustView';
import { isLantern, pickLanterns } from '../../core/city/lanterns';
import { createLanternView, type LanternView } from './lanternView';
import { prefersReducedMotion } from '../motes';
import { createGlassKit, type GlassKit } from './glassView';
import { createBreakablesKit, type BreakablesKit } from './breakablesView';
import { createAcUnitView, type AcUnitView } from './acUnitView';
import { createReliefView, type ReliefView } from './reliefView';
import { pickAcUnits } from '../../core/city/acUnits';
import { CITY_SMOKE_LOOK } from '../smokeView';
import {
	clearOf,
	lineUp,
	placeSupplies,
	likelyFights,
	wantsLineUp,
	type Blocked
} from '../../core/city/supplies';
import { SUPPLIES, type Supply } from '../../core/meters/supplies';
import { cityEntry, pickEntry } from '../../core/arrival/wall';
import { createSupplyView, type SupplyView } from './supplyView';
import { createLootBeams, type LootBeams } from './lootBeams';
import {
	ALWAYS_SHOWN,
	pickLootBeams,
	pickSharpBeam,
	pickRadarLoot,
	type LootPoint,
	type RadarKind
} from '../../core/onfoot/loot';
import { pickBreath, pickPilotLean } from '../../core/onfoot/pilotRig';
import { pickRadarZoom } from '../../core/onfoot/suitRadar';
import { tunnelFloor } from '../../core/city/tunnel';
import { CITY_FLOOR, type Floor } from '../../core/guardian/floor';
import { cityVolume, type HullVolume } from '../../core/camera/hull';
import { pickDepotKind } from '../../core/city/bunker';
import { pickPilotShadow } from '../../core/onfoot/shadow';
import { createBayView, type BayView } from './bayView';
import { bayCandidates } from '../../core/spare/bays';
import type { Vec3 } from '../../core/math';
import { pickCarAlarm } from '../../core/audio/carAlarm';
import { pickHazards } from '../../core/city/hazards';
import { pickTransformers } from '../../core/city/blackout';
import { pickCarBlast } from '../../core/city/carBlast';
import { breakKindOf } from '../../core/city/breakables';
import { createCarFireView } from './carFireView';
import { storeSigns } from '../../core/cassette/signs';
import { cassetteSites, holdSpots, type CassetteSites, type Shop } from '../../core/cassette/sites';
import type { CassettePhase } from '../../core/cassette/cassette';
import { CASSETTE_TRIANGLES, createCassetteView, type CassetteView } from './cassetteView';
import { cassetteEnabled } from '../../core/cassette/cassette';
import { pickDeadRadio } from '../../core/cassette/deadRadio';
import { pickShopBoards, shopBoards, type ShopBoard } from '../../core/cassette/boards';
import { createShopBoards, type ShopBoardsView } from './shopBoards';
import { depotsOf, pickRepair, withDepots, type Depot } from '../../core/depot/depots';
import { pickRepairKit } from '../../core/depot/kitModel';
import { createDepotView, DEPOT_TRIANGLES, type DepotView } from './depotView';
import { createReachFinder, type ReachFinder } from '../../core/guardian/reachTargets';

export interface CityBiome {
	readonly seed: number;
	/** The city as laid out, its levels (#297) included when they are on. */
	readonly layout: CityLayout;
	readonly spawn: SpawnPose;
	/** The hull graze, against the city's buildings, walkways and hold. */
	readonly graze: Graze;
	/** The city's one box set (#971 S1, core/world/city): `proxies`, `solid` and the foot world are views of it. */
	readonly world: CityWorld;
	/**
	 * The floor (#902) a standing machine is kept on: the street, or with the
	 * tunnel (#671) the ramps and its road where they are (core/city/tunnel tunnelFloor).
	 */
	readonly floor: Floor;
	/** The hold as a volume the camera keeps inside (#954), with the tunnel's air (#671). */
	readonly holdVolume: HullVolume;
	/** The city's boxes, every car among them: what missiles burst on, and the debug overlay (render/graze). */
	readonly proxies: readonly Box[];
	/**
	 * What stops the craft, in any form: the boxes it grazes, stands on and
	 * lands on. `proxies` less the cars while the street breaks (#413; all of it with `?breakables=off`): a
	 * car is run through then, slowing the craft, never a wall.
	 */
	readonly solid: readonly Box[];
	readonly view: CityView;
	/**
	 * `?interior=<building>` or `?at=inside` (#217): one building's inside, built
	 * on demand, and a free camera in it. Null on every other visit.
	 */
	readonly interior: InteriorHandle | null;
	/**
	 * `?kit=<id>` (#436): a debug look at one kit's items in a row across a
	 * street, and a free camera. Null on every other visit.
	 */
	readonly kitViewer: KitViewerHandle | null;
	/**
	 * On foot (#222): what the pilot walks on and into, and what draws them
	 * (the pilot, the inside of the building at hand, the open door). Standard; null
	 * only with the debug kill switch `?foot=off`.
	 */
	readonly foot: {
		readonly world: FootWorld;
		/** Protoculture pickups (#361): null with `?protoculture=off`. */
		readonly protoculture: Protoculture | null;
		/** The protoculture radar (#415), with the pickups: a scope that pings a ring going out. */
		radar(): Radar | null;
		/**
		 * What a Battloid can reach in for (#701, core/guardian/reachTargets):
		 * the protoculture behind the windows and doors of the buildings still
		 * standing (`fallen` says which are not), and out on the rubble. Null
		 * with `?protoculture=off`.
		 */
		reach(fallen: (building: number) => boolean): ReachFinder | null;
		stage(tuning: PilotTuning): FootStage;
		/**
		 * Every building inside (#629): the insides round the Veritech while the
		 * pilot is in it, from (x, y, z), this frame. Absent with the switch off.
		 */
		readonly around?: {
			frame(x: number, y: number, z: number): void;
			/** The city left behind (back to space): nothing drawn. */
			clear(): void;
			/** What is drawn and held, for a headless check (allInsides). */
			said(): string;
		};
	} | null;
	/**
	 * Breaking glass (#363): the windows and shopfronts that shatter, and the
	 * glass they throw. Standard; null only with
	 * the debug kill switch `?glass=off`, when the city is drawn exactly as without it.
	 */
	readonly glass: GlassKit | null;
	/**
	 * Breakable props (#224): cars that crumple, poles, signs and trees that
	 * topple. Standard; null only with
	 * the debug kill switch `?breakables=off`: nothing is created and the props are drawn as ever.
	 */
	readonly breakables: BreakablesKit | null;
	/**
	 * Building destruction (#454, standard since #619): what each building has
	 * left, its fall, its rubble. Null with `?buildings=off`: the city is built and drawn exactly as without it.
	 */
	readonly ruins: RuinKit | null;
	/**
	 * Air conditioners on the walls (#1060, standard): a badly hurt building's
	 * come loose and smash on the sidewalk. Null with `?acunits=off`, or with
	 * the buildings' destruction off.
	 */
	readonly acUnits: AcUnitView | null;
	/**
	 * Kit relief on the low-rise streets' walls (#1051, standard): heads, sills,
	 * ledges, balconies and shopfronts; and on the towers (#1052): fins, bands,
	 * canopies and crowns. Null with both `?relief=old` and `?towers=old`.
	 */
	readonly relief: ReliefView | null;
	/**
	 * Ceiling dust (#806, standard since #986): trickles from the ceiling round
	 * the pilot indoors when the building shakes. Null with `?ceilingdust=off`
	 * or when the pilot cannot walk.
	 */
	readonly ceilingDust: CeilingDustView | null;
	/**
	 * The shotengai's paper lanterns (#1056, standard): every shake that
	 * reaches the street swings them. Null on low power, where none hang;
	 * with `?lanterns=off` or reduced motion they hang still.
	 */
	readonly lanterns: LanternView | null;
	/**
	 * The run's supplies (#443, with the run meters, standard since #619):
	 * where a run's lie for `seed`, clear of the street's cars and posts, and
	 * what draws them, made the first time it is asked for.
	 */
	readonly supplies: {
		place(seed: number): readonly Supply[];
		view(): SupplyView;
	};
	/**
	 * The spare's bays (#451, with the spare Veritech, standard since #619):
	 * the intersections clear of the street's cars, debris and dressing, and
	 * what draws the bay doors, each worked out the first time it is asked for.
	 */
	readonly spare: {
		bays(): readonly Vec3[];
		view(): BayView;
	};
	/**
	 * Minmei's cassette (#450, standard since #623, `?cassette=off`):
	 * where the record store and the stereo are, the roof height at
	 * a point on plan (0 over the street), and what draws them, each worked
	 * out the first time it is asked for.
	 */
	readonly cassette: {
		sites(): CassetteSites | null;
		/** Where the song's held Zentraedi stand on the street before the stereo, best first (#786): their soles. */
		spots(): readonly Vec3[];
		/** Where the tape is this frame (main.ts): the radar finds the tape on its shelf, the stereo while it is carried. */
		show(phase: CassettePhase | null): void;
		/** What the radar has to find of it now. */
		targets(): readonly RadarTarget[];
		tops(x: number, z: number): number;
		view(): CassetteView | null;
		/** The two shops' rooftop billboards (#690): where they stand; none with `?shopboards=off`. */
		boards(): readonly ShopBoard[];
		/** What draws them, built the first time it is asked for. */
		boardView(): ShopBoardsView | null;
	};
	/**
	 * The UN Spacy depots (#446, standard since #605 A): each
	 * in an ordinary building's place, its rack where a toolkit is taken, and
	 * what draws their doors, racks, roof marks and the carried toolkit, made
	 * the first time it is asked for. None with `?repair=off`.
	 */
	readonly depots: {
		readonly list: readonly Depot[];
		view(): DepotView | null;
	};
	/**
	 * Every pickup still to take (#556), handed in by the run each frame
	 * (main.ts): the radar marks the supplies and the toolkits from it, and
	 * the loot beams stand on all of them.
	 */
	readonly loot: {
		show(points: readonly LootPoint[]): void;
		/** The beams, made the first time; null with `?lootbeam=off`. */
		beams(): LootBeams | null;
	};
}

/**
 * The inside view while its code loads (its own chunk: a plain city visit never
 * downloads it). `view` is null until it is ready, and the chase seat carries on.
 */
export interface InteriorHandle {
	view(dtMs: number): ChaseView | null;
	/** The building whose inside it draws, or -1 until it is ready (or with none named). */
	readonly building: number;
	/** The debug view once loaded, or null if the URL named no building. */
	readonly ready: Promise<InteriorDebug | null>;
	dispose(): void;
}

/** The kit viewer while its code loads (its own chunk), as InteriorHandle. */
export interface KitViewerHandle {
	view(dtMs: number): ChaseView | null;
	readonly ready: Promise<KitViewer | null>;
	dispose(): void;
}

export function loadCityBiome(
	scene: Scene,
	search: string,
	{ lowPower, graze }: { lowPower: boolean; graze: GrazeTuning }
): CityBiome {
	// Glass closed at both of a face's corners (#933): standard, `?glassfix=off` the old open far ends.
	// Before anything reads a facade's panes: the shell, the insides, the breakable glass.
	setOpenEnds(!pickGlassFix(search));
	// TVs left on (#1059): Options > Experimental, off by default. Before any office floor is planned.
	setTvsLeftOn(pickTvs(search));
	// A new city every visit unless `?cityseed=` pins one.
	const seed = pickCitySeed(search, () => Math.floor(Math.random() * 1e6));
	// Repair (#446): a few buildings become UN Spacy depots. Off, the city is as it was.
	const repairOn = pickRepair(search);
	// Double-height lobbies (#633): standard; `?atrium=off` leaves every ground floor one storey.
	// The diagonal avenue and the superblocks (#664) are the city's own.
	// The hull's rounded corners and bulges (#672): standard; `?hulledge=off` the straight walls.
	// The road tunnel (#671): standard since #1027; `?tunnel=off` the kill switch.
	const laid = macrossCity(seed, { hull: pickHullEdge(search), tunnel: pickTunnel(search) });
	const lobbied = pickTallLobbies(search) ? laid : withoutTallLobbies(laid);
	// Slanted roofs built honestly (#714): standard; `?slantroof=old` the old shortcut.
	const city = pickSlantRoof(search) === 'old' ? withHollowSlantRoofs(lobbied) : lobbied;
	// Underground bunkers since #1074; `?depot=shed` the sheds of #446.
	const repaired = repairOn ? withDepots(city, undefined, undefined, pickDepotKind(search)) : city;
	// No dead-end buildings (#1065): standard; `?deadends=on` the street doors only.
	const ended = pickDeadEnds(search) ? withDeadEnds(repaired) : repaired;
	// The road's own surfaces (#1046): standard; `?roads=old` the road as before.
	const roads = pickRoads(search);
	const roaded =
		roads === 'old' ? withOldRoads(ended) : roads === 'grid' ? withGridPaving(ended) : ended;
	// The EH98 packs' street props (#1045): standard; `?props=old` the kits before them.
	const layout = pickProps(search) === 'old' ? withOldProps(roaded) : roaded;
	// The shell leaves out what David's prop kits draw (#318), and the kits load after it.
	// Building facades (#419, kept by David on #432): framed panes, tinted glass, cornices.
	const look = CITY_LOOK;
	// Under a roof, out of the sun (#1085): every material made from here on takes the city's covered spaces.
	const covered = coveredSpaces(layout);
	setCover(scene, covered);
	// The PBR fighter and foes, lit by Babylon's lights: dimmed while the eye is under a roof. Lives as long as the scene.
	dimUnderCover(scene, covered);
	// Minmei's cassette (#450): placed and drawn only when a run asks; the radar reads what is left to find.
	const cassette = cassetteKit(
		scene,
		layout,
		look,
		pickShopBoards(search),
		pickDeadRadio(search),
		// Where held Zentraedi may stand (#786): clear of everything solid on the street.
		() => standSolids
	);
	// The UN Spacy depots (#446): where they stand; their fittings built when a run asks.
	const depots = depotKit(scene, layout, look, pickRepairKit(search));
	const rig = pickCityShadows(search) ? createShadowRig(scene, layout, { lowPower, look }) : null;
	// City breakables (#224): whether the street's props break. They are instances
	// either way (#412): the shell never bakes a street object a kit draws.
	const breakable = pickBreakables(search);
	// Building destruction (#454): standard since #619; `?buildings=off` is the kill switch.
	const ruinsOn = pickRuins(search);
	// The hold dressed as a ship's inside (#670): standard, `?holddress=off` the kill switch.
	const holdDressOn = pickHoldDress(search);
	// Closed doors where the roads meet the hold's walls (#863): standard, `?enddoors=off` the kill switch.
	const endDoorsOn = pickEndDoors(search);
	const shell = createCity(scene, shellLayout(layout), {
		lowPower,
		look,
		ruins: ruinsOn,
		holdDress: holdDressOn,
		// A door where each bridge meets a building (#866): standard, `?bridgedoors=off` the kill switch.
		bridgeDoors: pickBridgeDoors(search),
		endDoors: endDoorsOn,
		// Every building inside (#629): windows that show the rooms behind them.
		see: pickAllInteriors(search)
	});
	// Signs of the evacuation (#336, David's verdict #376): smoke, jams, things left behind.
	const evacuation: Evacuation = evacuate(layout, { lowPower }, dressCity(layout, { lowPower }));
	const props = createCityProps(scene, layout, {
		lowPower,
		look,
		extra: evacuation.cars
	});
	// `?smoketime=<s>` (capture only, #402): the smoke's clock starts that far on, so two
	// shots from the same pose show how far it moves.
	const smokeTime = Number(new URLSearchParams(search).get('smoketime')) || 0;
	const signs = createEvacuationView(scene, evacuation, { look, lowPower, smokeTime });
	console.info(
		`Macross City evacuation: ${evacuation.smokes.length} smoke columns at ${evacuation.smokes.map((s) => `${Math.round(s.x)},${Math.round(s.z)}`).join(' / ')}, ${evacuation.cars.length} jam cars, ${evacuation.things.length} things left, ${signs.triangles} triangles of its own`
	);
	// The street's contact bands go round the props too; the kits themselves load after this returns.
	// Not the lanterns (#1056): they hang over the pavement, touching nothing.
	rig?.setPlacements(props.placements.filter((p) => !isLantern(p)));
	// The Miss Macross billboard (#271): standard; `?billboard=off` drops it.
	const billboard = pickBillboard(search)
		? createBillboardView(scene, missMacross(layout), look)
		: null;
	// The city's one box set (#971 S1): every list below is a view of it.
	const world = cityWorld(layout, {
		extraCars: evacuation.cars,
		holdDress: holdDressOn,
		endDoors: endDoorsOn,
		placements: props.placements.filter((p) => !isLantern(p))
	});
	// What loose things land on (#1039): the broken glass's shards, the air conditioners (#1060).
	const land = floorIndex(landBoxes(world));
	// Air conditioners on the walls (#1060): standard, `?acunits=off` the kill switch. They fall
	// when a building is badly hurt, so only with the buildings' destruction on.
	const acUnits =
		ruinsOn && pickAcUnits(search)
			? createAcUnitView(scene, layout, look, { lowPower, floor: land })
			: null;
	if (acUnits) props.holdSettle?.(acUnits.ready);
	// Kit relief on the low-rise streets' walls (#1051, the city upgrade's slice 4) and on the
	// towers and downtown (#1052, slice 5): standard, `?relief=old` and `?towers=old` the walls
	// as they were. A fallen building's goes with it.
	const lowRelief = pickRelief(search) === 'kit';
	const towerRelief = pickTowers(search) === 'kit';
	const relief =
		lowRelief || towerRelief
			? createReliefView(scene, layout, look, { lowPower, low: lowRelief, towers: towerRelief })
			: null;
	if (relief) props.holdSettle?.(relief.ready);
	// The ruins' smoke is carved out of the glass's cap (#454, #519): the line holds.
	const glass = pickGlass(search)
		? createGlassKit(scene, layout, look, {
				lowPower,
				cede: ruinsOn ? ruinPuffs(lowPower) : 0,
				// Cracked into shards (#565); `?panes=round` is #363's star-shaped hole.
				panes: pickPanes(search),
				// Every building inside (#629): a hole opens onto the rooms drawn behind it (#651).
				see: shell.seen ?? null,
				// Its shards land on the real floor under them: steps, ramps, kerbs (#1039).
				floor: land
			})
		: null;
	// Car alarms (#430, standard since #545, `?caralarm=off`): a dented car's alarm goes off.
	// Cars blow up under fire (#479): standard, `?carblast=off` the kill switch.
	const carFires =
		breakable && pickCarBlast(search) ? createCarFireView(scene, look, { lowPower }) : null;
	// Shot trees fall and burn (#480; `?treefire=off`, debug): their smoke in the evacuation's look.
	const breakables = breakable
		? createBreakablesKit(props, {
				lowPower,
				alarms: pickCarAlarm(search),
				// Car hazard lights (#807): Options > Experimental, off by default (`?hazards=on`).
				hazards: pickHazards(search),
				// Transformer pops (#1055): Options > Experimental, off by default (`?transformers=on`).
				transformers: pickTransformers(search),
				blast: carFires,
				// River City's cars (#1044, answer 7): a blown one leaves scorch and rubble, its box gone.
				gone: world.gone!,
				// A car the Destroid's hatch clears (#1129) leaves the world too.
				world: world.gone!,
				fire: pickTreeFire(search)
					? {
							scene,
							look: {
								...CITY_SMOKE_LOOK,
								key: look.key,
								haze: look.haze,
								hazeRange: look.hazeRange
							}
						}
					: null
			})
		: null;
	const proxies = solidBoxes(world);
	const tunnel = layout.tunnel ?? null;
	// City breakables (#413): a car breaks and slows the craft, so it is no wall to it.
	const solid = breakable ? solidBoxes(world, { cars: false }) : proxies;
	const collider = colliderOver(solid, graze, world.bounds);
	// The pilot on foot breaks nothing (#412): every car, post and trunk stops
	// them, while it stands. Once it is down, its box goes with it.
	// A car blown to rubble (#1044) leaves the world: its box goes too (World.gone).
	const posts = new Map([...postsOf(world), ...carsOf(world)]);
	const gone = world.gone!;
	const footProxies = footBoxes(world);
	// Everything a held Zentraedi must stand clear of (#786): the city's boxes and posts, not the hold's six slabs.
	const standSolids: readonly Box[] = standBoxes(world);
	// A fallen building's rubble (#454): the pilot's terraces up it, filled as buildings fall.
	const terraces = new Map<number, readonly Box[]>();
	const shells = new Set<Box>();
	const standing = (world: FootWorld) => {
		const up = breakables
			? standingPosts(
					world,
					posts,
					(p) => (breakKindOf(p.item) === 'car' ? gone.has(p) : breakables.isDown(p)),
					(x, z, reach) => breakables.lyingNear(x, z, reach)
				)
			: world;
		return ruinsOn ? ruinedWorld(up, terraces, shells) : up;
	};
	let foot: CityBiome['foot'] = null;
	// Every building's street doors from the Veritech (#923): standard, `?fardoors=off` the kill switch.
	const farDoors = pickFarDoors(search)
		? createFarDoorView(scene, layout, look, { lowPower })
		: null;
	const ruins =
		ruinsOn && shell.ruins
			? createRuinKit(scene, layout, look, {
					lowPower,
					city: shell.ruins,
					glass,
					boxes: [...new Set([proxies, solid, collider.proxies])],
					stream: () => foot?.world.interiors ?? null,
					terraces,
					shells,
					footBoxes: footProxies,
					shadows: rig,
					doors: farDoors,
					protoculture: () => foot?.protoculture ?? null,
					acUnits,
					relief
				})
			: null;
	// Ceiling dust (#806): only where the pilot can walk indoors.
	const ceilingDust =
		pickCeilingDust(search) && pickFoot(search)
			? createCeilingDustView(scene, layout, look, {
					lowPower,
					inside: (id) => foot?.world.interiors?.peek(id) ?? null
				})
			: null;
	// The paper lanterns (#1056): swung by every shake that reaches the street, gone with their building.
	const lanterns = props.placements.some(isLantern)
		? createLanternView(props, layout, {
				on: pickLanterns(search, prefersReducedMotion()),
				fallen: ruins ? (id) => ruins.health(id).stage === 'fallen' : undefined
			})
		: null;
	const view: CityView = {
		...shell,
		meshes: [
			...shell.meshes,
			props.root,
			...signs.meshes,
			...(billboard?.meshes ?? []),
			...(rig?.meshes ?? []),
			...(glass?.meshes ?? []),
			...(carFires?.meshes ?? []),
			...(ruins?.meshes ?? []),
			...(acUnits ? [acUnits.root] : []),
			...(relief ? [relief.root] : []),
			...(farDoors ? [farDoors.mesh] : []),
			...(ceilingDust?.meshes ?? [])
		]
	};
	console.info(
		`Macross City, seed ${seed}: ${layout.buildings.length} buildings, ${Math.round(view.stats.triangles / 1000)}k triangles in ${view.stats.meshes} meshes`
	);
	const loot = lootKit(scene, look, search, lowPower);
	foot = pickFoot(search)
		? footKit(
				scene,
				layout,
				footProxies,
				groundBoxes(world),
				view,
				search,
				standing,
				lowPower,
				cassette.targets,
				ruinsOn,
				loot.radar,
				// Ceiling lights out with the harm (#626): standard, `?lightsout=off` the kill switch.
				ruins && pickLightsOut(search) ? new CeilingLights(layout.seed, ruins.ruins) : null,
				farDoors
			)
		: null;
	return {
		seed,
		layout,
		spawn: citySpawn(layout, search),
		graze: collider.graze,
		world,
		floor: tunnel ? (x, z, y) => tunnelFloor(tunnel, x, z, y) : CITY_FLOOR,
		// And the depots' bunkers' rooms (#1074).
		holdVolume: cityVolume(layout),
		proxies,
		solid,
		view,
		interior: wantsInterior(search) ? interiorHandle(scene, search, layout, shell.seeInto) : null,
		kitViewer: kitViewerHandle(scene, pickKitViewer(search), layout),
		foot,
		glass,
		breakables,
		ruins,
		acUnits,
		relief,
		ceilingDust,
		lanterns,
		supplies: suppliesKit(scene, layout, footProxies, look, search, cassette.sites, depots.list),
		cassette,
		depots,
		loot: { show: loot.show, beams: loot.beams },
		spare: spareKit(
			scene,
			layout,
			[
				...evacuation.cars,
				...evacuation.things,
				...evacuation.debris,
				...evacuation.smokes,
				...props.placements
			],
			look
		)
	};
}

/**
 * Every pickup still to take (#556): what the run hands in, what the radar
 * reads of it (the kinds it does not find itself: the supplies and the
 * toolkits; none with `?radarloot=off`), and the beams.
 */
function lootKit(scene: Scene, look: CityLook, search: string, lowPower: boolean) {
	const marked = pickRadarLoot(search);
	const beamsOn = pickLootBeams(search);
	const sharpBeam = pickSharpBeam(search);
	let points: readonly LootPoint[] = [];
	let forRadar: readonly LootPoint[] = [];
	let beams: LootBeams | null = null;
	return {
		show(now: readonly LootPoint[]) {
			if (now === points) return;
			points = now;
			// With the kinds' colours off (`?radarloot=off`), still the kinds always shown (#998).
			forRadar = now.filter(
				(p) =>
					p.kind !== 'protoculture' && p.kind !== 'cassette' && (marked || ALWAYS_SHOWN[p.kind])
			);
		},
		radar: () => forRadar,
		beams: () => (beamsOn ? (beams ??= createLootBeams(scene, look, lowPower, sharpBeam)) : null)
	};
}

/** The spare's bays and their doors (#451): nothing is worked out until a run asks. */
function spareKit(
	scene: Scene,
	layout: CityLayout,
	clutter: readonly { readonly x: number; readonly z: number }[],
	look: CityLook
): CityBiome['spare'] {
	let bays: readonly Vec3[] | null = null;
	let view: BayView | null = null;
	return {
		bays: () => (bays ??= bayCandidates(layout, clutter)),
		view: () => (view ??= createBayView(scene, look))
	};
}

/** The depots (#446): where they stand, and their fittings, built the first time a run asks. */
function depotKit(
	scene: Scene,
	layout: CityLayout,
	look: CityLook,
	/** The repair kit's look (#756): David's model, or `?repairkit=old` the code box. */
	kitLook: 'model' | 'old'
): CityBiome['depots'] {
	const list = depotsOf(layout);
	let view: DepotView | null | undefined;
	const tops = list.map((d) => Math.max(...layout.buildings[d.building]!.parts.map((p) => p.y1)));
	return {
		list,
		view: () =>
			view === undefined
				? (view = list.length ? createDepotView(scene, list, tops, look, kitLook) : null)
				: view
	};
}

/** Minmei's cassette (#450): nothing is placed or built until a run asks. */
function cassetteKit(
	scene: Scene,
	layout: CityLayout,
	look: CityLook,
	/** The shops' rooftop billboards (#690). */
	boardsOn: boolean,
	/** The dead radio (#787): false is `?deadradio=off`. */
	deadRadio: boolean,
	/** The city's solid boxes, the hold's slabs left out: what held Zentraedi stand clear of (#786). */
	solids: () => readonly Box[]
): CityBiome['cassette'] {
	let sites: CassetteSites | null | undefined;
	let spots: readonly Vec3[] | undefined;
	let view: CassetteView | null | undefined;
	let boards: readonly ShopBoard[] | undefined;
	let boardView: ShopBoardsView | null | undefined;
	const standing = (): readonly ShopBoard[] => {
		if (boards === undefined) {
			const s = boardsOn ? placed() : null;
			boards = s ? shopBoards(layout, s) : [];
		}
		return boards;
	};
	let phase: CassettePhase | null = null;
	let roofs: Tops | undefined;
	const placed = () => (sites === undefined ? (sites = cassetteSites(layout)) : sites);
	const target = (id: string, shop: Shop, kind: RadarKind = 'cassette'): RadarTarget => ({
		id,
		building: shop.building,
		x: shop.at.x,
		y: shop.at.y,
		z: shop.at.z,
		guess: false,
		kind
	});
	return {
		sites: placed,
		spots() {
			if (spots === undefined) {
				const s = placed();
				spots = s ? holdSpots(s, solids()) : [];
			}
			return spots;
		},
		show(now) {
			phase = now;
		},
		targets() {
			const s = phase === 'shelf' || phase === 'carried' || phase === 'dropped' ? placed() : null;
			if (!s) return [];
			// The near radar (#690): the disc till it is taken, the stereo till it plays or falls.
			const stereo = target('cassette.stereo', s.stereo, 'stereo');
			return phase === 'shelf' ? [target('cassette.tape', s.store), stereo] : [stereo];
		},
		tops(x, z) {
			// Looked up by cell (#892): a song run's route asks it hundreds of times.
			roofs ??= roofTops(layout.buildings);
			return roofs(x, z);
		},
		view() {
			if (view === undefined) {
				const s = placed();
				view = s
					? createCassetteView(scene, s, look, true, storeSigns(layout, s.store), deadRadio)
					: null;
			}
			return view;
		},
		boards: standing,
		boardView() {
			if (boardView === undefined) boardView = createShopBoards(scene, standing(), look);
			return boardView;
		}
	};
}

/** The supplies' placement and view (#443): nothing is built until a run asks. */
function suppliesKit(
	scene: Scene,
	layout: CityLayout,
	proxies: readonly Box[],
	look: CityLook,
	search: string,
	sites: () => CassetteSites | null,
	depots: readonly Depot[] = []
): CityBiome['supplies'] {
	let blocked: Blocked | null = null;
	let view: SupplyView | null = null;
	// `?supplies=lineup` (capture only): one of each ahead of the spawn.
	const lined = wantsLineUp(search) ? lineUp(layout, citySpawn(layout, search)) : null;
	return {
		place: (seed) =>
			lined ??
			placeSupplies(layout, (blocked ??= clearOf(proxies)), seed, SUPPLIES, {
				// #439 rule 5: some by the breach the waves drop through, and by the cassette's shops.
				fights: likelyFights(
					layout,
					cassetteEnabled(search) ? sites() : null,
					cityEntry(layout, pickEntry(search))
				),
				// ...and a missile crate by each UN Spacy depot's rack (#446), with Repair on.
				caches: depots.map((d) => ({ x: d.rack.x, z: d.rack.z }))
			}),
		view: () => (view ??= createSupplyView(scene, look))
	};
}

/** On foot's city (#222): built once the toggle is on, never otherwise. */
function footKit(
	scene: Scene,
	layout: CityLayout,
	proxies: readonly Box[],
	/** The raised ground (#592): the world's GROUND layer. */
	ground: readonly Box[],
	view: CityView,
	search: string,
	standing: (world: FootWorld) => FootWorld,
	lowPower: boolean,
	cassette: () => readonly RadarTarget[] = () => [],
	/** Building destruction (#454): a badly hurt building's offices are wrecked (#531). */
	wrecks = false,
	/** The other pickups on the radar (#556): the supplies and the toolkits. */
	loot: () => readonly LootPoint[] = () => [],
	/** A hurt building's ceiling lights going out (#626): null with it or destruction off. */
	lights: CeilingLights | null = null,
	/** Every building's street doors from afar (#923): the near shutters take theirs over. */
	farDoors: FarDoorView | null = null
): NonNullable<CityBiome['foot']> {
	// Office interiors (#374) are furniture to run into as well as to see.
	// The insides streamed round the pilot (#410), unless `?interiors=off`.
	const stream = pickInteriors(search);
	// Every building inside (#629): streamed far wider, and drawn whole round the Veritech too.
	const allOn = stream && pickAllInteriors(search);
	const tuning = allOn ? allInteriors(lowPower) : stream ? INTERIOR_STREAM : NO_STREAM;
	const world = standing(
		createFootWorld(layout, proxies, {
			ground,
			offices: pickOffices(search),
			stream: tuning
		})
	);
	const all = allOn
		? createAllInsides(scene, world, view, CITY_LOOK, tuning, {
				offices: pickOffices(search),
				wrecks,
				lights,
				lowPower
			})
		: null;
	const budget = lowPower ? FRAME_MS.lowPower : FRAME_MS.desktop;
	// The pilot's model (#421), fetched with the city so it is in before anyone gets out.
	const pilot = pickPilotModel(search);
	preloadPilot(scene, pilot);
	const protoculture = pickProtoculture(search)
		? createProtoculture(world, { offices: pickOffices(search) })
		: null;
	return {
		world,
		protoculture,
		radar: () =>
			protoculture
				? createRadar(protoculture, world, (id) => pickupGuess(layout, id), cassette, loot)
				: null,
		reach: (fallen) =>
			protoculture ? createReachFinder(layout, () => protoculture, fallen) : null,
		stage: (tuning) =>
			createFootStage(scene, world, view, CITY_LOOK, tuning, protoculture, {
				offices: pickOffices(search),
				pilot,
				stream,
				shutters: pickShutters(search),
				lifts: pickLifts(search),
				liftRide: pickLiftRide(search),
				pilotLean: pickPilotLean(search),
				breath: pickBreath(search),
				radarZoom: pickRadarZoom(search),
				pilotShadow: pickPilotShadow(search),
				lowPower,
				// Minmei's cassette (#450) draws near the pilot: its triangles come out of the lobbies'.
				// So do the depots' fittings and the toolkit (#446), with Repair on.
				reserve:
					(cassetteEnabled(search) ? CASSETTE_TRIANGLES : 0) +
					(pickRepair(search) ? DEPOT_TRIANGLES : 0),
				wrecks,
				lights,
				all,
				farDoors
			}),
		...(all
			? {
					around: {
						frame: (x: number, y: number, z: number) => all.frame(x, y, z, budget),
						clear: () => all.clear(),
						said: () => all.said()
					}
				}
			: {})
	};
}

function kitViewerHandle(
	scene: Scene,
	kit: KitId | null,
	layout: CityLayout
): KitViewerHandle | null {
	if (!kit) return null;
	let viewer: KitViewer | null = null;
	let disposed = false;
	const ready = import('./kitViewer').then(({ startKitViewer }) => {
		if (disposed) return null;
		viewer = startKitViewer(scene, layout, CITY_LOOK, kit);
		return viewer;
	});
	return {
		ready,
		view: (dtMs) => viewer?.view(dtMs) ?? null,
		dispose() {
			disposed = true;
			viewer?.dispose();
			viewer = null;
		}
	};
}

function interiorHandle(
	scene: Scene,
	search: string,
	layout: CityLayout,
	/** With Every building inside (#629): its windows left clear, as that leaves a drawn one's. */
	seeInto?: (ids: ReadonlySet<number>) => void
): InteriorHandle {
	let debug: InteriorDebug | null = null;
	let disposed = false;
	const ready = import('./interiorDebug').then(({ startInteriorFromSearch }) => {
		if (disposed) return null;
		debug = startInteriorFromSearch(scene, search, layout, CITY_LOOK, !!seeInto);
		if (debug) seeInto?.(new Set([debug.building]));
		return debug;
	});
	return {
		ready,
		view: (dtMs) => debug?.view(dtMs) ?? null,
		get building() {
			return debug?.building ?? -1;
		},
		dispose() {
			disposed = true;
			debug?.dispose();
			debug = null;
		}
	};
}
