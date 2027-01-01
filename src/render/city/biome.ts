// The city biome's one entry point (#216): main.ts imports this module only for
// `?biome=city`, so its code (layout, collision, geometry, shaders) is a
// separate chunk the space boot never downloads.
import type { Scene } from '@babylonjs/core/scene';
import { footStream, footWorldOf, simHoldSpots, simTops } from '../../core/city/simFoot';
import type { Livery } from '../../core/livery/livery';
import { floorIndex } from '../../core/collision/floor';
import type { Graze, GrazeTuning } from '../../core/collision/graze';
import { citySim, type CitySim } from '../../core/city/simCity';
import { spareBays, supplyPlacer } from '../../core/city/simSupplies';
import {
	buildCityRules,
	cyclonesOf,
	drivingStock,
	ruinsOf,
	standingCity,
	streetOf
} from '../../core/net/cityRules';
import { drivablePlacements, pickBrakeSlide } from '../../core/drive';
import { pickDrive } from '../../core/city/pick';
import { createGarageView, type GarageView } from './garageView';
import { createHangarView, type HangarView } from './hangarView';
import { landTop } from '../../core/earth/land';
import { officeOwners } from '../../core/earth/officeStair';
import { createOfficeStairView, type OfficeStairView } from './officeStairView';
import { createBirdView, type BirdView } from './birdView';
import { createFlowerView, type FlowerView } from './flowerView';
import { createTruckView, type TruckView } from './truckView';
import { createCycloneShow, pickCycloneShow, type CycloneShow } from './cycloneShow';
import { createModelPreview, pickPreview, type ModelPreview } from './modelPreview';
import { pickSearchEye } from '../../core/earth/peek';
import { createSearchLight, type SearchLight } from './searchLight';
import { createThrustView, type ThrustView } from './thrustView';
import { createScoutShow, pickScoutShow, type ScoutShow } from './scoutShow';
import { createHiveView, type HiveView } from './hiveView';
import { createMesaView, type MesaView } from './mesaView';
import { pickArmourFall } from './armourFall';
import { pickArmourMoves } from './armourMoves';
import { pickArmourSalvo } from './armourSalvo';
import { pickNewPipes } from './cyclonePipes';
import { pickNewArmour } from './cycloneSwapModel';
import { pickPushOff, pickRidePose } from './rideLook';
import { createDriveView, type DriveView } from './driveView';
import type { CityRulesData, GuardianCode } from '../../core/net/rules';
import type { RunRules } from '../../core/run';
import { footBoxes, groundBoxes, landBoxes, type CityWorld } from '../../core/world/city';
import {
	pickInsideSmoke,
	pickRuinFloor,
	pickDepotFall,
	pickRuins,
	pickRuinStages
} from '../../core/city/ruin';
import { createRuinStageView, type RuinStageView } from './ruinStageView';
import { createRuinInsideView, type RuinInsideView } from './ruinInsideView';
import { createRuinKit, type RuinKit } from './ruinView';
import { createFarDoorView, type FarDoorView } from './farDoorView';
import { createSwingDoorView, type SwingDoorView } from './swingDoorView';
import { CeilingLights, pickLightsOut } from '../../core/city/ceilingLights';
import { holdDress, pickHoldDress } from '../../core/city/holdDress';
import { holdJoin, holdJoinPlacements } from '../../core/city/holdJoin';
import { pickBridgeDoors } from '../../core/city/bridgeDoor';
import { pickEndDoors } from '../../core/city/endDoors';
import type { Box } from '../../core/collision/proxy';
import { type CityLayout } from '../../core/city/layout';
import { localeOf } from '../../core/world/locale';
import {
	pickTreeFire,
	pickCitySeed,
	pickCityInk,
	pickCityShadows,
	pickGlints,
	pickShafts,
	pickFoot,
	pickGlass,
	pickPanes,
	pickAllInteriors,
	pickInteriors,
	pickLifts,
	pickShutters,
	pickFarDoors,
	pickOffices,
	pickProtoculture,
	pickBillboard,
	wantsInterior
} from '../../core/city/pick';
import type { ChaseView } from '../../core/camera/chase';
import type { SpawnPose } from '../../core/sdf1';
import { shellLayout } from '../../core/city/dressing';
import { roofPlant, withoutReplaced } from '../../core/city/roofPlant';
import type { Evacuation } from '../../core/city/evacuation';
import { glassCede } from '../../core/city/glassSim';
import { streetProps, type StreetSim } from '../../core/city/street';
import { birdPerches, pickBirds } from '../../core/earth/birds';
import { townDoors } from '../../core/earth/swingDoorStep';
import { alleyOwners, alleyPlacements, alleysIn } from '../../core/city/alleys';
import { createCity, type CityView } from './index';
import { createGrassView } from './grassView';
import { createEvacuationView } from './evacuationView';
import { createBillboardView } from './billboardView';
import { missMacross } from '../../core/city/billboard';
import { warmTownFurniture } from './officeView';
import { createCityProps } from './props';
import { pickSignalsRunning } from '../../core/city/signals';
import { createShadowRig } from './shadowRig';
import { dimUnderCover, setCover } from './cover';
import { coveredSpaces } from '../../core/city/covered';
import type { InteriorDebug } from './interiorDebug';
import type { KitViewer } from './kitViewer';
import { pickKitViewer } from '../../core/city/kitViewer';
import type { KitId } from '../../core/city/kits';
import { cityLookOf } from './haze';
import { pickCityRough } from './roughness';
import type { CityLook } from './looks';
import { createLightShaftsView, SHAFT_AIR } from './lightShafts';
import type { ShipHit } from '../../core/city/shipHits';
import type { FootWorld } from '../../core/onfoot/world';
import { createProtoculture, type Protoculture } from '../../core/onfoot/protoculture';
import { pickupGuess } from '../../core/city/protoculture';
import { pickWaves } from '../../core/waves/waves';
import { createRadar, type Radar, type Target as RadarTarget } from '../../core/onfoot/radar';
import { createRadarPlanner, pickRadarMap } from '../../core/onfoot/radarPlan';
import type { PilotTuning } from '../../core/onfoot/pilot';
import { createFootStage, FRAME_MS, type FootStage, type FootStageOptions } from './footStage';
import { createAllInsides } from './allInsides';
import { preloadPilot } from './pilotView';
import { pickPilotModel } from '../../core/onfoot/pilotModel';
import { pickCeilingDust } from '../../core/onfoot/ceilingDust';
import { createCeilingDustView, type CeilingDustView } from './ceilingDustView';
import { isLantern, pickLanterns } from '../../core/city/lanterns';
import { createLanternView, type LanternView } from './lanternView';
import { createCarHopView, type CarHopView } from './carHopView';
import { pickCarHop } from '../../core/city/carHop';
import { createDustView, type DustView } from './dustView';
import { pickDustTrails } from '../../core/smoke/dustTrails';
import { pickShelves } from '../../core/onfoot/shelfGoods';
import { createShelfGoodsView, type ShelfGoodsView } from './shelfGoodsView';
import { prefersReducedMotion } from '../motes';
import { createGlassKit, type GlassKit } from './glassView';
import { createBreakablesKit, type BreakablesKit } from './breakablesView';
import { createAcUnitView, type AcUnitView } from './acUnitView';
import { createReliefView, type ReliefView } from './reliefView';
import { createPrefabView } from './prefabView';
import { bothFall, createGasStationView, type GasStationView } from './gasStationView';
import { createDepotStoresView } from './depotStoresView';
import { createHoldJoinView } from './holdJoinView';
import { createRoofPlantView, type RoofPlantView } from './roofPlantView';
import { pickAcUnits } from '../../core/city/acUnits';
import { CITY_SMOKE_LOOK } from '../smokeView';
import type { Supply } from '../../core/meters/supplies';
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
import { pickFootPoses } from '../../core/onfoot/footPoses';
import { pickHandJobs } from '../../core/onfoot/handJobs';
import { pickReactions } from '../../core/onfoot/reactions';
import { pickBreath, pickGunStance, pickPilotLean } from '../../core/onfoot/pilotRig';
import type { Floor } from '../../core/guardian/floor';
import { cityVolume, type HullVolume } from '../../core/camera/hull';
import { pickPilotShadow } from '../../core/onfoot/shadow';
import { createBayView, type BayView } from './bayView';
import { createSpacyHangarsView, type SpacyHangarView } from './spacyHangarView';
import type { Vec3 } from '../../core/math';
import { pickCarBlast } from '../../core/city/carBlast';
import { createCarFireView } from './carFireView';
import { storeSigns } from '../../core/cassette/signs';
import { cassetteSites, type CassetteSites, type Shop } from '../../core/cassette/sites';
import type { Cassette } from '../../core/cassette/cassette';
import { CASSETTE_TRIANGLES, createCassetteView, type CassetteView } from './cassetteView';
import { pickDeadRadio } from '../../core/cassette/deadRadio';
import { boomboxesMarked, cassetteEnabled } from '../../core/cassette/cassette';
import { pickShopBoards, shopBoards, type ShopBoard } from '../../core/cassette/boards';
import { createShopBoards, type ShopBoardsView } from './shopBoards';
import { depotsOf, pickRepair, type Depot } from '../../core/depot/depots';
import { pickRepairKit } from '../../core/depot/kitModel';
import { createDepotView, DEPOT_TRIANGLES, type DepotView } from './depotView';
import { pickDepotMast } from '../../core/depot/mast';
import { cityLearned, type LearnedCode } from '../../core/mind/cityLearned';
import type { LearnedRules } from '../../core/guide/roam';

export interface CityBiome {
	readonly seed: number;
	/** What the sim stands on (#835 slice 4): the rules are built from it, the page's and a server's alike. */
	readonly sim: CitySim;
	/**
	 * The city's rules from their data (#835 slice 4, core/net/cityRules), on
	 * this city's own sim and the space rules `base`: here, in the city's
	 * chunk, so the space boot never loads them. `learned`: the learned minds'
	 * code (#627), if its chunk is in yet.
	 */
	rules(
		data: CityRulesData,
		code: GuardianCode | null,
		base: RunRules,
		learned?: LearnedCode | null
	): RunRules;
	/**
	 * The learned minds in this city (#627, core/mind/cityLearned), hearing
	 * its street's car alarms: the same ones its rules carry. Null without
	 * `code`, or unless `?regultai=off`.
	 */
	learned(code: LearnedCode | null): LearnedRules | null;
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
		/** The Earth town (#2897): its Protoculture is the run's cells, which the radar marks. */
		readonly cells: boolean;
		/** The protoculture radar (#415), with the pickups: a scope that pings a ring going out. */
		radar(): Radar | null;
		/** The foot stage; `livery` is the local pilot's helmet stripe (#2343): red when not given. */
		stage(tuning: PilotTuning, livery?: Livery): FootStage;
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
	/** The street core steps (#2425), which `breakables` draws; null with it. */
	readonly street: StreetSim | null;
	/**
	 * Building destruction (#454, standard since #619): what each building has
	 * left, its fall, its rubble. Null with `?buildings=off`: the city is built and drawn exactly as without it.
	 */
	readonly ruins: RuinKit | null;
	/**
	 * A hurt building's four damage stages, seen (#1632): smoke and fire from
	 * its windows, its rubble's long column. Null with `?ruinstages=off` (view)
	 * or the buildings' destruction off.
	 */
	readonly ruinStages: RuinStageView | null;
	/**
	 * Inside a hurt building, seen (#1709): smoke and dust under the ceiling
	 * round the pilot from its heavy stage, fire on the floor in its last leg.
	 * Null with `?insidesmoke=off` or `?ruinstages=off` (view), on foot off,
	 * or the buildings' destruction off.
	 */
	readonly ruinInside: RuinInsideView | null;
	/**
	 * Air conditioners on the walls (#1060, standard): a badly hurt building's
	 * come loose and smash on the sidewalk. Null with `?acunits=off`, or with
	 * the buildings' destruction off.
	 */
	readonly acUnits: AcUnitView | null;
	/**
	 * Drivable cars (#810, standard since #1385): the car driven and every
	 * car moved, drawn where core says. Null with the toggle off, or with
	 * `?breakables=off` (a parked car is then a box nothing takes off the street).
	 */
	readonly drive: DriveView | null;
	/** The Earth town's garages (#2902); null elsewhere. */
	readonly garages: GarageView | null;
	/** The Earth town's hangar with the Alpha Fighter in it (#4362, Experimental); null without one. */
	readonly alphaHangar: HangarView | null;
	/** The Earth town's corporate office exterior metal stair (#3444); null elsewhere. */
	readonly officeStair: OfficeStairView | null;
	/** The Earth town's gas stations that still stand whole (#4019). */
	readonly gasStations: GasStationView | null;
	/** ...and its trucks (#2903). */
	readonly trucks: TruckView | null;
	/** ...and its Flowers of Life (#3227). */
	readonly flowers: FlowerView | null;
	/** ...and the birds on its roofs (#3239, standard since #3598; `?birds=off` is a debug kill switch). */
	readonly birds: BirdView | null;
	/** ...and its houses' own doors (#3366); null elsewhere, where the shutters are drawn. */
	readonly swingDoors: SwingDoorView | null;
	/** The Cyclone's model on show at the Earth town's start (#3068, Experimental); null elsewhere. */
	readonly cycloneShow: CycloneShow | null;
	/** The Invid Scout's model on show there (#3119, Experimental); null elsewhere. */
	readonly scoutShow: ScoutShow | null;
	/** The Invid Scouts' balls of thrust (#3301); null elsewhere. */
	readonly thrust: ThrustView | null;
	/** The Invid's searching eye on the rooms' walls (#3237, Experimental); null elsewhere. */
	readonly searchLight: SearchLight | null;
	/** A new model on show there (#3246, Experimental "Model preview"); null elsewhere. */
	readonly modelPreview: ModelPreview | null;
	/** The mesa on the way into the Earth town (#2905); null elsewhere. */
	readonly mesa: MesaView | null;
	/** The Invid hive in its crater (#4365, Experimental `?alphahives=on`); null without. */
	readonly hive: HiveView | null;
	/**
	 * Kit relief on the low-rise streets' walls (#1051, standard): heads, sills,
	 * ledges, balconies and shopfronts; and on the towers (#1052): fins, bands,
	 * canopies and crowns. Standard (David's verdicts on #1252).
	 */
	readonly relief: ReliefView;
	/** The rooftop plant (#1215, standard since #1252): ducts, turbines and cabinets on the roofs. */
	readonly roofPlant: RoofPlantView;
	/**
	 * Ceiling dust (#806, standard since #986): trickles from the ceiling round
	 * the pilot indoors when the building shakes. Null with `?ceilingdust=off`
	 * or when the pilot cannot walk.
	 */
	readonly ceilingDust: CeilingDustView | null;
	/**
	 * The hurt buildings' ceiling lights (#626): the panels going dark, for
	 * the metal sparks' burst (#2175). Null with the lights' kill switch,
	 * destruction off or no pilot on foot.
	 */
	readonly ceilingLights: CeilingLights | null;
	/**
	 * The shotengai's paper lanterns (#1056, standard): every shake that
	 * reaches the street swings them. Null on low power, where none hang;
	 * with `?lanterns=off` or reduced motion they hang still.
	 */
	readonly lanterns: LanternView | null;
	/**
	 * Car hop (#2404, standard since #3289): every mecha footfall makes the
	 * parked cars near it hop on their springs. Null with `?carhop=off`.
	 */
	readonly carHop: CarHopView | null;
	/**
	 * Dust trails (#3238, always on; `?dusttrails=off` is a debug kill switch): the tails
	 * behind the Cyclone and the Invid on Earth's sand. Null when off, and in Macross City.
	 */
	readonly dust: DustView | null;
	/**
	 * Shelves that shake (#1061, standard since #1305): the shop units'
	 * stocked shelves, whose goods every shake knocks off. Null with
	 * `?shelves=off` or when the pilot cannot walk.
	 */
	readonly shelfGoods: ShelfGoodsView | null;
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
	 * The U.N. Spacy hangar (#1258, `?unhangar=off` kills it):
	 * its door, lamps, lift and hall, built the first time a run asks. Null
	 * without it.
	 */
	readonly spacy: { view(): SpacyHangarView; release(): void } | null;
	/**
	 * Minmei's cassette (#450, standard since #623, `?cassette=off`):
	 * where the record stores and the radio shops are (#1482), the roof height at
	 * a point on plan (0 over the street), and what draws them, each worked
	 * out the first time it is asked for.
	 */
	readonly cassette: {
		sites(): CassetteSites | null;
		/** Where the song's held Zentraedi stand on the street before each radio shop, best first (#786, #1482): their soles. */
		spots(): readonly (readonly Vec3[])[];
		/** The run's discs and boomboxes this frame (main.ts): the radar finds each disc on its shelf, each standing boombox. */
		show(now: Cassette | null): void;
		/** What the radar has to find of it now. */
		targets(): readonly RadarTarget[];
		tops(x: number, z: number): number;
		view(): CassetteView | null;
		/** Every shop's rooftop billboard (#690, #1482): where they stand; none with `?shopboards=off`. */
		boards(): readonly ShopBoard[];
		/** What draws them, built the first time it is asked for. */
		boardView(): ShopBoardsView | null;
		/** Drops the shops' and the billboards' views, meshes and all (#3194): the next `view()` builds them again. */
		release(): void;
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
		/** Drops the depots' view, meshes and all (#3194): the next `view()` builds it again. */
		release(): void;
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

/** The scene's city look without the glints (Options > Graphics, #2445) or the outlines (`?cityink=off`, debug only, #2769) when off. */
function playerLook(scene: Scene, search: string): CityLook {
	return {
		...cityLookOf(scene),
		...(pickCityInk(search) ? {} : { ink: 0 }),
		...(pickGlints(search) ? {} : { glints: false as const })
	};
}

export function loadCityBiome(
	scene: Scene,
	search: string,
	{
		lowPower,
		graze,
		seed: again
	}: {
		lowPower: boolean;
		graze: GrazeTuning;
		/** The town to come back to (#4018, core/earth/lastWreck). */
		seed?: number | undefined;
	}
): CityBiome {
	// A new city every visit unless `?cityseed=` pins one.
	const seed = pickCitySeed(search, () => again ?? Math.floor(Math.random() * 1e6));
	// What the sim stands on (#835 slice 4, core/city/simCity): the layout, its one box set
	// and the views of it, from the query and the seed, as a server builds it from the same data.
	const sim = citySim(search, seed, { lowPower, graze });
	const layout = sim.layout;
	// The SDF-1's own (its hold, its air, its dolls) is drawn only aboard it (#2889).
	const { shell: aboard } = localeOf(layout);
	// Before any room's shader is made (#3237): each has its light from the start, or never.
	const searchLight =
		localeOf(layout).abandoned && pickSearchEye(search) ? createSearchLight(scene) : null;
	// The shell leaves out what David's prop kits draw (#318), and the kits load after it.
	// Building facades (#419, kept by David on #432): framed panes, tinted glass, cornices.
	// `?glassfix=off` (#933): the city's own glass ends (#1980), on every material made with its look.
	// Ceiling light shafts (#2248, standard): the height fog and the lights' glow on every
	// material made with its look; the shafts themselves further down, not on low power.
	// City outlines (#2249, sheen.ts): standard since #2414. Glints (#2415) are standard too.
	// Rough and smooth patches on its asphalt and concrete (#2444, roughness.ts): standard since #2625.
	const rough = pickCityRough(search, lowPower);
	const air = aboard && pickShafts(search);
	const look: CityLook = {
		...playerLook(scene, search),
		...(layout.openEnds ? { openEnds: true as const } : {}),
		...(air ? { atmosphere: SHAFT_AIR } : {}),
		inkDepth: true,
		// The glints are the hold's ceiling lights in the glass: no ceiling, none.
		...(aboard ? {} : { glints: false as const }),
		...(rough ? { rough } : {})
	};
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
		// Where held Zentraedi may stand (#786) and the roofs, from the sim side (core/city/simFoot).
		sim
	);
	// The UN Spacy depots (#446): where they stand; their fittings built when a run asks.
	const masts = pickDepotMast(search);
	const depots = depotKit(scene, layout, look, pickRepairKit(search), masts);
	const rig = pickCityShadows(search)
		? createShadowRig(scene, layout, {
				lowPower,
				look,
				masts
			})
		: null;
	// The street's breakables (#224, `?breakables=off` null), stepped by core with the run
	// (#2425, core/city/street): what breaks, its alarms (#430), blasts (#479) and burning
	// trees (#480), and the cars the player moves. Its props are instances either way (#412): the shell never bakes a street object a kit draws.
	const street = streetOf(sim, search, lowPower);
	// Building destruction (#454): standard since #619; `?buildings=off` is the kill switch.
	const ruinsOn = pickRuins(search);
	// The hold dressed as a ship's inside (#670): standard, `?holddress=off` the kill switch.
	const holdDressOn = aboard && pickHoldDress(search);
	const dress = holdDressOn ? holdDress(layout, { endDoors: pickEndDoors(search) }) : null;
	// Closed doors where the roads meet the hold's walls (#863): standard, `?enddoors=off` the kill switch.
	const endDoorsOn = aboard && pickEndDoors(search);
	// The rooftop plant (#1215, the city upgrade's slice N6): standard (David's verdict on #1252).
	// Its pieces stand in for roof props the shell then leaves out; the world's boxes stay.
	const plant = roofPlant(layout);
	const shell = createCity(scene, withoutReplaced(shellLayout(layout), plant), {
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
	// The town's long grass (#2891): only a place with land of its own has any.
	const grass = createGrassView(scene, layout, look, lowPower);
	// Signs of the evacuation (#336, David's verdict #376): smoke, jams, things left behind.
	const evacuation: Evacuation = sim.evacuation;
	// Alleys and building backs (#1216): standard (David's verdict on #1252). Drawn only,
	// walked through, so the sim holds none of it. Each piece keeps its building (#3775)
	// so a fallen building takes its pipes, boxes and wall clutter with it.
	const cityAlleys = alleysIn(sim.world, { lowPower });
	const alleyProps = alleyPlacements(cityAlleys);
	// Signals still running (#2406, standard since #2669): drawn by the breakables' clock.
	const signalsOn = pickSignalsRunning(search);
	const props = createCityProps(scene, layout, {
		lowPower,
		look,
		signals: signalsOn,
		// The evacuation's jam cars (#336), what the shops left on the pavements (#1212), and
		// the UN Spacy's checkpoints at the road exits (#1211): drawn (and broken) as props.
		// And the alleys' bins, bags, meters and stains (#1216): drawn only, laid round the world.
		extra: [
			// First, and in core's order, what the street breaks: a prop's id is its place here (#2425).
			...(street?.placements ?? streetProps(sim)).slice(sim.dressing.length),
			...alleyProps
		],
		// The same props the world's boxes were made from (core/city/simCity): one object each.
		dressing: sim.dressing,
		// And the office's rooftop AC cluster (#3444), which goes with the office.
		owners: new Map([...alleyOwners(cityAlleys), ...officeOwners(layout, sim.dressing)])
	});
	// `?smoketime=<s>` (capture only, #402): the smoke's clock starts that far on, so two
	// shots from the same pose show how far it moves.
	const smokeTime = Number(new URLSearchParams(search).get('smoketime')) || 0;
	const signs = createEvacuationView(scene, evacuation, { look, lowPower, smokeTime });
	console.info(
		`${aboard ? 'Macross City' : 'Earth'} evacuation: ${evacuation.smokes.length} smoke columns at ${evacuation.smokes.map((s) => `${Math.round(s.x)},${Math.round(s.z)}`).join(' / ')}, ${evacuation.cars.length} jam cars, ${evacuation.things.length} things left, ${signs.triangles} triangles of its own`
	);
	// The street's contact bands go round the props too; the kits themselves load after this returns.
	// Not the lanterns (#1056): they hang over the pavement, touching nothing.
	rig?.setPlacements(props.placements.filter((p) => !isLantern(p)));
	// The city's one box set (#971 S1): every list below is a view of it.
	const world = sim.world;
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
	// towers and downtown (#1052, slice 5): standard (David's verdicts on #1252). A fallen
	// building's goes with it.
	const relief = createReliefView(scene, layout, look, {
		lowPower,
		// It reacts to damage (#1291): standard since David's verdict (#1385), with the ruins.
		damage: ruinsOn
	});
	props.holdSettle?.(relief.ready);
	// The UN Spacy stores on the depots' aprons (#1213, the city upgrade's N4): standard
	// (core/city/simCity, #1252). A fallen depot's go with it.
	const stores = sim.stores.length
		? createDepotStoresView(scene, sim.stores, look, { lowPower })
		: null;
	if (stores) props.holdSettle?.(stores.ready);
	// Pre-built buildings (#1295): the models over their stand-ins, standard.
	// A fallen one's goes with it.
	const prefabs = layout.buildings.some((b) => b.prefab)
		? createPrefabView(scene, layout, look, { lowPower })
		: null;
	if (prefabs) props.holdSettle?.(prefabs.ready);
	// ...and the gas stations that stand whole (#4019), which are no kit's.
	const gasStations = createGasStationView(scene, layout, look);
	// The furniture in the Earth town's houses (#3095), behind the biome card, not mid-run.
	// Macross City's still loads as the first building is neared.
	if (localeOf(layout).abandoned && pickInteriors(search) && pickOffices(search))
		props.holdSettle?.(warmTownFurniture(scene, playerLook(scene, search)));
	// The hold's wall base and end doors plated, vented and piped (#1217, the city upgrade's N8):
	// standard since David's verdict (#1385). Nothing of it is solid. Round #670's
	// dressing as the shell drew it, so nothing stands in it.
	const join =
		aboard &&
		createHoldJoinView(
			scene,
			holdJoinPlacements(
				holdJoin(layout, dress, {
					lowPower,
					endDoors: endDoorsOn
				})
			),
			look,
			{ lowPower }
		);
	if (join) props.holdSettle?.(join.ready);
	// A fallen building's plant goes with it.
	const plantView = createRoofPlantView(scene, plant.pieces, look, { lowPower });
	props.holdSettle?.(plantView.ready);
	// The ruins' smoke is carved out of the glass's cap (#454, #519): the line holds.
	const glass = pickGlass(search)
		? createGlassKit(scene, layout, look, {
				lowPower,
				cede: glassCede(search, lowPower),
				// Cracked into shards (#565); `?panes=round` is #363's star-shaped hole.
				panes: pickPanes(search),
				// Every building inside (#629): a hole opens onto the rooms drawn behind it (#651).
				see: shell.seen ?? null,
				// Its shards land on the real floor under them: steps, ramps, kerbs (#1039).
				floor: land,
				// The windows gone before the run (#2892).
				gone: sim.brokenPanes
			})
		: null;
	// Cars blow up under fire (#479): standard, `?carblast=off` the kill switch.
	const carFires =
		street && pickCarBlast(search) ? createCarFireView(scene, look, { lowPower }) : null;
	// What of it is drawn, from the run's record. Shot trees fall and burn (#480; `?treefire=off`,
	// debug): their smoke in the evacuation's look.
	const breakables = street
		? createBreakablesKit(props, {
				lowPower,
				signals: signalsOn,
				blast: carFires,
				start: street.start,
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
	const { proxies, solid, collider } = sim;
	const footProxies = footBoxes(world);
	// The buildings that come down (#454, #2425): core's, the ones the rules step.
	const ruinSim = ruinsOf(sim, search);
	const standing = (world: FootWorld) => standingCity(world, street, ruinSim);
	let foot: CityBiome['foot'] = null;
	// Every building's street doors from the Veritech (#923): standard, `?fardoors=off` the kill switch.
	// Earth's are hung on hinges and pushed (#3366): the city's sliding ones are not drawn there.
	const swingDoors = aboard ? null : createSwingDoorView(scene, layout, townDoors(layout), look);
	const farDoors =
		aboard && pickFarDoors(search) ? createFarDoorView(scene, layout, look, { lowPower }) : null;
	// Smoke and fire inside a hurt building (#1709): only where the pilot can walk indoors.
	const insideSmokeOn = ruinsOn && !!shell.ruins && pickInsideSmoke(search) && pickFoot(search);
	const ruins =
		ruinsOn && shell.ruins
			? createRuinKit(scene, layout, look, {
					lowPower,
					city: shell.ruins,
					glass,
					shadows: rig,
					doors: swingDoors ?? farDoors,
					acUnits,
					relief,
					stores,
					roofPlant: plantView,
					prefabs: gasStations ? bothFall(prefabs, gasStations) : prefabs,
					hung: props.hung,
					props,
					// As core/city/ruinSim reads them, so a building's toughness reads the same;
					// the rubble's long smoke goes with the stages' look (`?ruinstages=off`, view).
					options: {
						floor: pickRuinFloor(search),
						longSmoke: pickRuinStages(search),
						depotFall: pickDepotFall(search)
					},
					// #531's haze gives way to the inside's own smoke (#1709).
					haze: !insideSmokeOn
				})
			: null;
	// The Miss Macross billboard (#271): standard; `?billboard=off` drops it. Each piece
	// goes with its building (#2542).
	const billboard = pickBillboard(search)
		? createBillboardView(
				scene,
				missMacross(layout),
				look,
				ruins ? (id) => ruins.health(id).stage === 'fallen' : undefined
			)
		: null;
	const ruinStages =
		ruins && pickRuinStages(search) ? createRuinStageView(scene, layout, look, { lowPower }) : null;
	const ruinInside =
		ruins && insideSmokeOn ? createRuinInsideView(scene, layout, look, { lowPower }) : null;
	// Ceiling dust (#806): only where the pilot can walk indoors.
	const ceilingDust =
		pickCeilingDust(search) && pickFoot(search)
			? createCeilingDustView(scene, layout, look, {
					lowPower,
					inside: (id) => foot?.world.interiors?.peek(id) ?? null
				})
			: null;
	// The shop shelves (#1061): only where the pilot can walk indoors; `?shelves=off` drops them.
	const shelfGoods =
		pickShelves(search) && pickFoot(search)
			? createShelfGoodsView(scene, layout, look, {
					lowPower,
					inside: (id) => foot?.world.interiors?.peek(id) ?? null,
					gone: ruins ? (id) => ruins.health(id).stage === 'fallen' : undefined
				})
			: null;
	// The paper lanterns (#1056): swung by every shake that reaches the street, gone with their building.
	const lanterns = props.placements.some(isLantern)
		? createLanternView(props, layout, {
				on: pickLanterns(search, prefersReducedMotion()),
				fallen: ruins ? (id) => ruins.health(id).stage === 'fallen' : undefined
			})
		: null;
	// Car hop (#2404, standard since #3289): whole parked cars hop under a mecha's feet; a dented,
	// burning, blown, driven or carried one (a moved car is off the street) stays put.
	const carHop = pickCarHop(search)
		? createCarHopView(props, {
				still: (p) => street?.isWhole(p) ?? true
			})
		: null;
	// Drivable cars (#810, standard since #1385; `?drive=off` the kill switch): by id, as the
	// rules count them; each one's state is the street's.
	const drivable = pickDrive(search) && street ? drivablePlacements(drivingStock(sim)) : [];
	const cyclones = pickDrive(search) ? cyclonesOf(sim, search) : [];
	const drive =
		drivable.length || cyclones.length
			? createDriveView(scene, look, drivable, {
					lowPower,
					// A street car a hit crushed smokes as a dead one (#1497).
					wrecked: (id) => ['dented', 'burning'].includes(street!.condition(id)),
					fires: carFires,
					tunnel: layout.tunnel ?? null,
					cyclones,
					newArmour: pickNewArmour(search),
					newPipes: pickNewPipes(search),
					armourMoves: pickArmourMoves(search),
					armourSalvo: pickArmourSalvo(search),
					armourFall: pickArmourFall(search),
					ridePose: pickRidePose(search),
					pushOff: pickPushOff(search),
					ground: layout.land ? (x, z) => landTop(layout, x, z) : null
				})
			: null;
	// The Cyclone's model (#2910), behind the biome card.
	if (drive?.ready) props.holdSettle?.(drive.ready);
	const dust =
		!aboard && (pickDustTrails(search) || !!cyclones.length)
			? createDustView(scene, layout, look, {
					lowPower,
					trails: pickDustTrails(search),
					marks: pickBrakeSlide(search) && !!cyclones.length,
					knee: () => drive?.knee() ?? null
				})
			: null;
	const garages = createGarageView(scene, layout.garages ?? [], look, pickRepairKit(search));
	const alphaHangar = createHangarView(scene, layout.hangar, look);
	const officeStair = createOfficeStairView(scene, layout.officeStair, look);
	const trucks = createTruckView(scene, layout.trucks ?? [], look);
	if (garages) props.holdSettle?.(garages.ready);
	if (trucks) props.holdSettle?.(trucks.ready);
	// The hive's own flowers (#4365) are drawn with it, many at once.
	const pods = (layout.flowers ?? []).filter((p) => p.kind !== 'hive');
	const flowers = createFlowerView(scene, pods, look, lowPower);
	const birds =
		!aboard && pickBirds(search) ? createBirdView(scene, birdPerches(sim), look, lowPower) : null;
	// Before the biome card lifts, though the Scouts' own view comes later: the load builds its shaders.
	const thrust = localeOf(layout).abandoned ? createThrustView(scene) : null;
	const start = sim.spawn.position;
	const cycloneShow =
		!aboard && pickCycloneShow(search)
			? createCycloneShow(scene, { x: start.x, z: start.z, heading: Math.PI / 2 }, search)
			: null;
	const scoutShow =
		!aboard && pickScoutShow(search)
			? createScoutShow(scene, { x: start.x, z: start.z, heading: Math.PI / 2 }, search)
			: null;
	const previewed = aboard ? null : pickPreview(search);
	const modelPreview = previewed
		? createModelPreview(scene, previewed, { x: start.x, z: start.z, heading: Math.PI / 2 }, search)
		: null;
	const mesa = createMesaView(scene, layout.mesa, look);
	const hive = createHiveView(scene, layout, look, lowPower);
	// The shafts from the dressed ceiling's lights (#2248): a desktop's only (lightShafts.ts says why).
	const shafts = dress && air && !lowPower ? createLightShaftsView(scene, dress, look) : null;
	const view: CityView = {
		...shell,
		...(shafts
			? {
					shipHit(hit: ShipHit | null) {
						shell.shipHit?.(hit);
						shafts.shipHit(hit);
					}
				}
			: {}),
		meshes: [
			...(shafts ? [shafts.mesh] : []),
			...shell.meshes,
			...(grass?.meshes ?? []),
			props.root,
			...signs.meshes,
			...(billboard?.meshes ?? []),
			...(rig?.meshes ?? []),
			...(glass?.meshes ?? []),
			...(carFires?.meshes ?? []),
			// The driven car's tailpipe (#1334).
			...(drive?.meshes ?? []),
			...(dust?.meshes ?? []),
			...(thrust?.meshes ?? []),
			...(garages?.meshes ?? []),
			...(alphaHangar?.meshes ?? []),
			...(officeStair ? [officeStair.mesh] : []),
			...(gasStations?.meshes ?? []),
			...(trucks?.meshes ?? []),
			...(flowers?.meshes ?? []),
			...(birds ? [birds.mesh] : []),
			...(swingDoors?.meshes ?? []),
			...(mesa?.meshes ?? []),
			...(hive?.meshes ?? []),
			...(ruins?.meshes ?? []),
			...(ruinStages?.meshes ?? []),
			...(ruinInside?.meshes ?? []),
			...(acUnits ? [acUnits.root] : []),
			relief.root,
			...(stores ? [stores.root] : []),
			...(prefabs ? [prefabs.root] : []),
			...(join ? [join.root] : []),
			plantView.root,
			...(farDoors ? [farDoors.mesh] : []),
			...(ceilingDust?.meshes ?? [])
		]
	};
	console.info(
		`${aboard ? 'Macross City' : 'Earth'}, seed ${seed}: ${layout.buildings.length} buildings, ${Math.round(view.stats.triangles / 1000)}k triangles in ${view.stats.meshes} meshes`
	);
	const loot = lootKit(scene, look, search, lowPower);
	// Ceiling lights out with the harm (#626): standard, `?lightsout=off` the kill switch.
	const ceilingLights =
		pickFoot(search) && ruins && pickLightsOut(search)
			? new CeilingLights(layout.seed, ruins.ruins)
			: null;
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
				ceilingLights,
				farDoors,
				ruinSim ? (world, feet) => ruinSim.open(world, feet) : null
			)
		: null;
	return {
		seed,
		layout,
		sim,
		// On foot (#835 slice 6): its rules stand on the page's foot world, and step the street
		// and the buildings this draws (#2425). Reach (#835 slice 7) reads the protoculture the
		// pilot collects; the learned minds hear the street's car alarms.
		rules: (data, code, base, learned) =>
			buildCityRules(data, code, {
				sim,
				base,
				foot: foot?.world ?? null,
				street,
				ruins: ruinSim,
				protoculture: foot?.protoculture ?? null,
				learned: learned ?? null
			}),
		learned: (code) => cityLearned(sim, code, search, street?.sounding),
		spawn: sim.spawn,
		graze: collider.graze,
		world,
		floor: sim.floor,
		// And the depots' bunkers' rooms (#1074).
		holdVolume: cityVolume(layout),
		proxies,
		solid,
		view,
		interior: wantsInterior(search) ? interiorHandle(scene, search, layout, shell.seeInto) : null,
		kitViewer: kitViewerHandle(scene, pickKitViewer(search), layout),
		foot,
		glass,
		street,
		breakables,
		ruins,
		ruinStages,
		ruinInside,
		acUnits,
		drive,
		garages,
		alphaHangar,
		officeStair,
		gasStations,
		trucks,
		flowers,
		birds,
		swingDoors,
		cycloneShow,
		scoutShow,
		thrust,
		searchLight,
		modelPreview,
		mesa,
		hive,
		relief,
		roofPlant: plantView,
		ceilingDust,
		ceilingLights,
		lanterns,
		carHop,
		dust,
		shelfGoods,
		// Where each run's supplies lie and the spare's bays (#835 slice 5, core/city/simSupplies):
		// asked of the sim side, as a server's rules ask it.
		supplies: suppliesKit(scene, look, supplyPlacer(sim, search)),
		cassette,
		depots,
		loot: { show: loot.show, beams: loot.beams },
		spare: spareKit(scene, () => spareBays(sim, lowPower), look),
		spacy: spacyKit(scene, layout, look, lowPower)
	};
}

/** The U.N. Spacy hangars (#1258, #1771: under every depot): drawn the first time a run asks; null without one. */
function spacyKit(
	scene: Scene,
	layout: CityLayout,
	look: CityLook,
	lowPower: boolean
): CityBiome['spacy'] {
	const hangars = layout.spacyHangars ?? [];
	if (!hangars.length) return null;
	let view: SpacyHangarView | null = null;
	return {
		view: () => (view ??= createSpacyHangarsView(scene, hangars, look, { lowPower, layout })),
		// Back in space (#3194): its door, lamps and hall would hang there.
		release() {
			view?.dispose();
			view = null;
		}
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
			// The radar finds the city's Protoculture itself, the rubble's too (#3328); Earth's cells (#2897) are items lying about.
			// The tape on its shelf and the stereo are the cassette's own targets; a dropped tape is loot (#1247).
			forRadar = now.filter(
				(p) =>
					(p.kind !== 'protoculture' || p.id.startsWith('dropped.')) &&
					!p.id.startsWith('cassette.') &&
					(marked || ALWAYS_SHOWN[p.kind])
			);
		},
		radar: () => forRadar,
		beams: () => (beamsOn ? (beams ??= createLootBeams(scene, look, lowPower, sharpBeam)) : null)
	};
}

/** The dolls of a place with none (#2897, the Earth town), for its radar. */
const NO_DOLLS: Pick<Protoculture, 'known' | 'collected'> = {
	known: () => [],
	collected: new Set<string>()
};

/** The spare's bays and their doors (#451): nothing is worked out until a run asks. */
function spareKit(scene: Scene, bays: () => readonly Vec3[], look: CityLook): CityBiome['spare'] {
	let view: BayView | null = null;
	return {
		bays,
		view: () => (view ??= createBayView(scene, look))
	};
}

/** The depots (#446): where they stand, and their fittings, built the first time a run asks. */
function depotKit(
	scene: Scene,
	layout: CityLayout,
	look: CityLook,
	/** The repair kit's look (#756): David's model, or `?repairkit=old` the code box. */
	kitLook: 'model' | 'old',
	/** The depots' comms masts (#1617): false is `?depotmast=off`. */
	masts: boolean
): CityBiome['depots'] {
	const list = depotsOf(layout);
	let view: DepotView | null | undefined;
	const tops = list.map((d) => Math.max(...layout.buildings[d.building]!.parts.map((p) => p.y1)));
	return {
		list,
		view: () =>
			view === undefined
				? (view = list.length ? createDepotView(scene, list, tops, look, kitLook, masts) : null)
				: view,
		// Back in space (#3194): its masts and racks would hang there.
		release() {
			if (view) view.dispose();
			view = undefined;
		}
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
	/** The city's sim side: its roofs and where held Zentraedi stand (#786), core/city/simFoot. */
	sim: CitySim
): CityBiome['cassette'] {
	let sites: CassetteSites | null | undefined;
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
	let now: Cassette | null = null;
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
		spots: () => simHoldSpots(sim),
		show(c) {
			now = c;
		},
		targets() {
			const c = now;
			const live = c && (c.phase === 'shelf' || c.phase === 'carried' || c.phase === 'dropped');
			const s = live ? placed() : null;
			if (!c || !s) return [];
			// The near radar (#690, #1482): every disc till it is taken, every boombox till it plays or falls.
			const discs = s.stores.flatMap((shop, i) =>
				c.phase === 'shelf' && c.stores[i]?.disc ? [target(`cassette.tape.${i}`, shop)] : []
			);
			// The boomboxes only once a disc is in hand (#2312): one errand at a time.
			const stereos = boomboxesMarked(c.phase)
				? s.stereos.flatMap((shop, j) =>
						c.stereos[j]?.standing ? [target(`cassette.stereo.${j}`, shop, 'stereo')] : []
					)
				: [];
			return [...discs, ...stereos];
		},
		// Looked up by cell (#892), the one table the rules' song run reads (core/city/simFoot).
		tops: (x, z) => simTops(sim)(x, z),
		view() {
			if (view === undefined) {
				const s = placed();
				view = s
					? createCassetteView(
							scene,
							s,
							look,
							true,
							s.stores.map((store) => storeSigns(layout, store)),
							deadRadio
						)
					: null;
			}
			return view;
		},
		boards: standing,
		boardView() {
			if (boardView === undefined) boardView = createShopBoards(scene, standing(), look);
			return boardView;
		},
		// Back in space (#3194): the desks, signs and billboards would hang there.
		release() {
			view?.dispose();
			view = undefined;
			boardView?.dispose();
			boardView = undefined;
		}
	};
}

/** The supplies' placement and view (#443): nothing is built until a run asks. */
function suppliesKit(
	scene: Scene,
	look: CityLook,
	place: (seed: number) => readonly Supply[]
): CityBiome['supplies'] {
	let view: SupplyView | null = null;
	return {
		place,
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
	farDoors: FarDoorView | null = null,
	/** The world as the pilot meets it from their feet (core/city/ruinSim `open`). */
	open: FootStageOptions['open'] = null
): NonNullable<CityBiome['foot']> {
	// Office interiors (#374) are furniture to run into as well as to see.
	// The insides streamed round the pilot (#410), unless `?interiors=off`.
	const stream = pickInteriors(search);
	// Every building inside (#629): streamed far wider, and drawn whole round the Veritech too.
	const allOn = stream && pickAllInteriors(search);
	const tuning = footStream(search, lowPower);
	// The city at human scale as a server builds it (core/city/simFoot), the street's breakables and ruins on top.
	const world = standing(footWorldOf(layout, proxies, ground, search, lowPower));
	const all = allOn
		? createAllInsides(scene, world, view, playerLook(scene, search), tuning, {
				offices: pickOffices(search),
				wrecks,
				lights,
				lowPower
			})
		: null;
	const budget = lowPower ? FRAME_MS.lowPower : FRAME_MS.desktop;
	// The pilot's model (#421), in CVR-3 armour on Earth (#2911), fetched with the city so it is in before anyone gets out.
	const pilot = pickPilotModel(search, localeOf(layout).shell);
	preloadPilot(scene, pilot);
	// Minmei's dolls are the ship's (#2889): none on Earth, whose cells (#2897) are the run's own and reach the radar as loot.
	const protoculture =
		localeOf(layout).shell && pickProtoculture(search)
			? createProtoculture(world, {
					offices: pickOffices(search),
					// Window dolls (#1483, on for all since #1778): one or two behind third-floor windows (#2008).
					windows: true,
					// Rooftop dolls (#1822): with the economy (on with the waves, #1819, #1777 A), on roofs a stair comes out on.
					roofs: pickWaves(search) !== null
				})
			: null;
	return {
		world,
		protoculture,
		cells: !localeOf(layout).shell,
		radar: () =>
			protoculture || !localeOf(layout).shell
				? createRadar(
						protoculture ?? NO_DOLLS,
						world,
						protoculture ? (id) => pickupGuess(layout, id) : () => [],
						cassette,
						loot,
						// The enlarged radar's map (#1236); `?radarmap=off` takes it away.
						pickRadarMap(search) ? createRadarPlanner(layout, world.at) : null
					)
				: null,
		stage: (tuning, livery) =>
			createFootStage(scene, world, view, playerLook(scene, search), tuning, protoculture, {
				offices: pickOffices(search),
				...(livery ? { livery } : {}),
				pilot,
				stream,
				// Earth's street doors are the run's, and drawn by their own view (#3366).
				shutters: !!localeOf(layout).shell && pickShutters(search),
				lifts: pickLifts(search),
				pilotLean: pickPilotLean(search),
				footPoses: pickFootPoses(search),
				gunStance: pickGunStance(search),
				reactions: pickReactions(search),
				handJobs: pickHandJobs(search),
				breath: pickBreath(search),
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
				farDoors,
				open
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
		viewer = startKitViewer(scene, layout, cityLookOf(scene), kit);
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
		debug = startInteriorFromSearch(scene, search, layout, cityLookOf(scene), !!seeInto);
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
