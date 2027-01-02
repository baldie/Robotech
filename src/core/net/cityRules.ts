/**
 * The city's rules built from data (#835 slice 4, the plan's 2c): its boxes,
 * graze, floor and occluders from the seed (core/city/simCity), and every city
 * rule that is the query's alone, and (#835 slice 5) the roam brain, the raids,
 * the supplies and the spare, from the run's supply seed and the city
 * intruder's table in the data, and (#835 slice 6) on foot with the cassette,
 * repair, the hand and the beacon, and (#835 slice 7) reach and the learned
 * minds with their alarm list. The page adds only the AI editor's live table
 * on top.
 *
 * Its own module, never imported by the boot: the page reaches it through the
 * city's chunk (render/city/biome `rules`), the server is handed it
 * (core/net/server `city`), as Guardian's code is.
 */
import { BOOST_WAKE, pickBoostWake } from '../city/boostWake';
import { groundTop } from '../city/ground';
import { pickAlphaHives } from '../earth/alphaHives';
import { atHive } from '../earth/hive';
import { guardWorld, HIVE_CODE, type HiveRules } from '../earth/hiveStep';
import { ALPHA_HANGAR, atHangar } from '../earth/alphaHangar';
import { AIR_CODE } from '../earth/airHunt';
import { ALPHA_FLIGHT_CODE } from '../earth/alphaFlightStep';
import { ALPHA_HANGAR_CODE } from '../earth/alphaHangarStep';
import { GAS_PUMPS, pickGasPumps } from '../earth/gasPumps';
import { GAS_PUMP_CODE, gasStations } from '../earth/gasPumpStep';
import { MINE, mineSpots, pickShotMines } from '../earth/mines';
import { pickMineRide } from '../earth/mineSaddle';
import {
	INVID_WAVE_CODE,
	INVID_WAVES,
	pickEarthEndless,
	pickEarthWaves,
	pickOpening,
	wavesOnEarth,
	type InvidWaveRules
} from '../earth/invidWaves';
import { outwards, RINGS } from '../earth/land';
import { pickBigger } from '../earth/soldier';
import { SOLDIER_CODE } from '../earth/soldierStep';
import { colonised } from '../earth/colonyOption';
import { swarmed } from '../earth/swarmOption';
import { ROYAL_CODE } from '../earth/royalStep';
import { TROOPER_CODE } from '../earth/trooperStep';
import { CRUSH_CODE, pickCrush } from '../earth/enforcerCrush';
import { ENFORCER_CODE } from '../earth/enforcerStep';
import { pickInvidBleed } from '../earth/bleed';
import { REGIS_CODE } from '../earth/regis';
import { ARM_BLADE } from '../drive/armBlade';
import { pickSaddleDrop, SADDLE_DROP } from '../drive/saddleDrop';
import { BOOT_DROP, pickBootDrop } from '../drive/bootDrop';
import { BRAKE_SLIDE, pickBrakeSlide } from '../drive/brakeSlide';
import { pickSkid, SKID } from '../drive/skid';
import { pickThrown, THROWN } from '../drive/thrown';
import { pickWheelie, WHEELIE } from '../drive/wheelie';
import { homeDoorGaps, homeGaps, homeRoofGaps } from '../earth/homeInterior';
import type { HomeId } from '../earth/homePlans';
import { isHomeId } from '../earth/homePrefabs';
import { houseIndoors, type Indoors } from '../earth/indoors';
import { peekInsides, pickSearchEye, type PeekInsides } from '../earth/peek';
import { boxOf, furnitureBoxes, planFurniture } from '../onfoot/furniture';
import { pickShelves, shelvesOf } from '../onfoot/shelfGoods';
import { pickLeadClaw, pickScout, scoutWorld, startScouts } from '../earth/scout';
import { SCRAP } from '../earth/scrap';
import { clearGround, wreckPlace } from '../earth/lastWreck';
import { houseParts, scrapPlaces } from '../earth/scrapPlaces';
import { SCRAP_CODE } from '../earth/scrapStep';
import { STANDS } from '../earth/openGround';
import { placeWorld } from '../place/place';
import { BEACON, beaconEnabled, destroidPost } from '../beacon/beacon';
import { barrageWarn } from '../beacon/barrage';
import { DESTROID_CUT, destroidCutOn } from '../beacon/cutscene';
import { pickHatch } from '../beacon/hatch';
import { beaconSite, roofParts } from '../beacon/site';
import { cassetteEnabled, cassetteTuning } from '../cassette/cassette';
import { allShops, cassetteSites } from '../cassette/sites';
import { clearLine, songRunEnabled } from '../cassette/songRun';
import {
	pickCarAir,
	pickDeadBrake,
	pickGasButton,
	pickFoldGas,
	pickDrive,
	pickFoot,
	pickLifts,
	pickProtoculture,
	pickTramRide
} from '../city/pick';
import { pickUseKey } from '../input/bindings';
import * as driveCode from '../drive';
import type { ParkedCar } from '../drive';
import { pickStorm, STORM_CODE } from '../earth/storm';
import { CELLS, cellSpots } from '../earth/cells';
import { DECOY } from '../earth/decoy';
import { DECOY_CODE } from '../earth/decoyStep';
import { birdPerches, BIRDS, pickBirds } from '../earth/birds';
import { BIRD_CODE, type BirdRules } from '../earth/birdStep';
import { atFlowers, FLOWERS, pickFlowerShelter } from '../earth/flowers';
import { FLOWER_CODE } from '../earth/flowerStep';
import { atGarage, GARAGE, garageDoors, garageRacks } from '../earth/garage';
import { GARAGE_CODE, type GarageRules } from '../earth/garageStep';
import { SWING_DOOR_CODE, townDoors } from '../earth/swingDoorStep';
import { atTruck, TRUCK } from '../earth/trucks';
import { TRUCK_CODE } from '../earth/truckStep';
import { pickMesaStart } from '../earth/mesa';
import { MESA_CODE, standRocks } from '../earth/mesaStep';
import { openingBike } from '../earth/opening';
import { OPENING_CODE } from '../earth/openingStep';
import { cycloneSpot } from '../earth/town';
import { heapsOf, postsOf, standBoxes } from '../world/city';
import { LAYER } from '../world/layers';
import { view } from '../world/world';
import { simFootWorld, simHatches, simHoldSpots, simProtoculture, simTops } from '../city/simFoot';
import { depotsOf, pickRepair } from '../depot/depots';
import { REPAIR } from '../depot/repair';
import { storeConsoles } from '../depot/console';
import { nearColumns } from '../collision/near';
import { CITY_FLOOR } from '../guardian/floor';
import { createReachFinder, type ReachFinder } from '../guardian/reachTargets';
import { cityLearned, type LearnedCode } from '../mind/cityLearned';
import type { PickupSource, Protoculture } from '../onfoot/protoculture';
import { ECONOMY, pickStorePause } from '../economy/economy';
import { dollOrder } from '../economy/dolls';
import { HAND, handEnabled } from '../hand/hand';
import { pickStrafe } from '../input/strafe';
import { pickStepRound } from '../onfoot/footPoses';
import type { Vec3 } from '../math';
import { BLASTER } from '../onfoot/blaster';
import { lazyPaneIndex, paneIndex, type PaneIndex } from '../onfoot/openWindows';
import type { FootWorld } from '../onfoot/world';
import { pickKitViewer } from '../city/kitViewer';
import { spareBays, supplyPlacer } from '../city/simSupplies';
import { supplyIndex } from '../city/supplies';
import { cityRoam } from '../guide/cityRoam';
import { pickSpare } from '../spare/spare';
import { LIFT } from '../spacy/lift';
import { pickRaids, pickTouchdown } from '../waves/raid';
import { pickRaidFlight } from '../waves/flight';
import {
	gearRules,
	missionRules,
	pickBiome,
	pickOffices,
	wantsDoors,
	wantsInterior,
	wantsSong
} from '../city/pick';
import { citySim, type CitySim } from '../city/simCity';
import { fallenBox } from '../worldStep';
import { cityStreet, type StreetSim } from '../city/street';
import { cityRuins, type RuinSim } from '../city/ruinSim';
import { Panes } from '../city/glass';
import { cityGlass, type GlassSim } from '../city/glassSim';
import type { Building } from '../city/layout';
import { footprintOf } from '../city/ruin';
import { pickFoeShields } from '../combat/foeShield';
import { pickDeath } from '../death/death';
import { pickLookAround } from '../foes/lookAround';
import { MIEN } from '../foes/mien';
import { pickPods } from '../foes/pods';
import { pickUnstick } from '../foes/unstick';
import { pickBossMoves } from '../foes/bossMoves';
import { pickCrossfire } from '../foes/crossfire';
import { pickDollStare } from '../foes/dollStare';
import { pickFootStomp } from '../foes/footStomp';
import { LOOK, pickLookTilt } from '../guardian/look';
import { fighterAim } from '../gun/gun';
import { pickMeters } from '../meters/meters';
import type { RunRules } from '../run';
import { pickWaves, withRauSwitch } from '../waves/waves';
import {
	buildSpaceRules,
	type CityRulesData,
	type GuardianCode,
	type SpaceRulesData
} from './rules';

/** The space rules' data inside the city's: what the city's rules start from. */
function spaceOf(data: CityRulesData): SpaceRulesData {
	const { search, flight, graze, shield, intruderAi } = data;
	return { world: 'space', search, flight, graze, shield, intruderAi };
}

/** What the page has built already, handed in so nothing is built twice. */
export interface CityBuilt {
	/** The city's sim side, the page's city's own (render/city/biome `sim`). */
	readonly sim?: CitySim;
	/** The space run's rules the city's start from. */
	readonly base?: RunRules;
	/**
	 * The page's foot world (#222): the same city, with what the street's
	 * breakables and its ruins do to it on top (`standingCity`).
	 * Absent, the rules build their own as the city stands (core/city/simFoot).
	 */
	readonly foot?: FootWorld | null;
	/**
	 * The street's breakables (#2425, core/city/street), the page's city's own,
	 * so what it draws and what the step breaks are one. Absent, the rules make
	 * theirs; null, nothing breaks.
	 */
	readonly street?: StreetSim | null;
	/**
	 * The buildings that come down (#2425, core/city/ruinSim), the page's city's
	 * own: the ones its foot world stands on, whatever query it was built with (a
	 * join's is not the page's). Absent, the rules make theirs; null, none fall.
	 */
	readonly ruins?: RuinSim | null;
	/**
	 * The page's protoculture (#361), the one the pilot collects
	 * (render/city/biome `foot.protoculture`), which reach (#701) reads; null
	 * with none. Absent, the rules make their own (core/city/simFoot).
	 */
	readonly protoculture?: Protoculture | null;
	/**
	 * The learned minds' code (#627), once its chunk is in; only with
	 * `?regultai=off`. Absent or null, the rules roam alone.
	 */
	readonly learned?: LearnedCode | null;
}

/**
 * The city's rules from their data alone (and Guardian's code, where it is
 * loaded): the city's ground, its graze and its occluders, the arrival and
 * the lead, the waves, the pods and Guardian on the city's boxes.
 *
 * The roam brain from the data's table (the page swaps in the AI editor's
 * live one and adds the learned minds, #627, whose net is a chunk), and the
 * raids, the supplies and the spare from the data's supply seed, drawn in
 * the page's order: the spare's bay pick at the build, then each run's
 * supplies and each raid's holes as the run asks.
 *
 * On foot and what hangs off it (#835 slice 6): the pilot's world, the
 * cassette, repair, the hand and the beacon, from the city's layout and the
 * query, with Guardian's on-foot code. The page hands in its own foot world
 * and the street's breakables (#2425); a server makes both. What the street
 * and the buildings do to either is core's.
 *
 * Reach (#701) and the learned minds (#627) with their alarm list (#835
 * slice 7): the page hands in its protoculture and the minds' code; a server
 * built from the data reads its own protoculture, and roams by the rules (it does not load the minds'
 * chunk). The alarms are the street's own.
 */
function cityRulesOf(data: CityRulesData, code: GuardianCode | null, built: CityBuilt): RunRules {
	const { search } = data;
	const sim =
		built.sim ?? citySim(search, data.seed, { lowPower: data.lowPower, graze: data.graze });
	const base = built.base ?? buildSpaceRules(spaceOf(data), code);
	// Looking round a building's inside (#217), the kit viewer (#436) and `?at=doors` (#594):
	// the fighter waits where it spawned, and must not sink while the eye looks round.
	const still =
		wantsInterior(search) || !!pickKitViewer(search) || wantsDoors(search) || wantsSong(search);
	const breach = data.arrival ? sim.breach : null;
	// The run's supply seeds (#443): the spare's bay pick first, at the build, as the page always drew
	// it; then each run's raid and supplies from the run's own place in the sequence (#1980, `Run.draw`).
	const seeds = supplyIndex(data.supplySeed);
	// The street's breakables (#2425): cars, poles, trees and crates, stepped with the run.
	const street = built.street === undefined ? streetOf(sim, search, data.lowPower) : built.street;
	// The buildings that come down (#454, #2425).
	const ruins = built.ruins === undefined ? ruinsOf(sim, search) : built.ruins;
	const place = supplyPlacer(sim, search);
	const death = pickDeath(search);
	// The parked Veritech and its spare (#451): with death on only.
	const spare = death ? pickSpare(search) : null;
	const spareSeed = spare ? seeds(0) : 0;
	const draw = (n: number) => seeds(spare ? n + 1 : n);
	const rules: RunRules = {
		...base,
		fly: still ? (state) => state : base.fly,
		hull: { sealed: sim.collider.graze, open: sim.collider.graze },
		intro: null,
		// Mission text (#4103) is the chase's in space, and Earth's opening's below.
		nudge: false,
		spawn: sim.spawn,
		...missionRules('city', search),
		...(still ? { gravity: null } : {}),
		gear: gearRules(search, sim.solid),
		// The missiles (#221) burst on the city's boxes, and every round, blast,
		// lock and look stops on them (#971 S2): the one index the roam brain reads too.
		missiles: true,
		occluders: sim.roam.occluders,
		// The city's gun is Guardian's (#220), which knows its boxes; never space's (#855).
		spaceGun: null,
		arrival: breach,
		// The intruder leading the arrival on through the city (#226), every run.
		lead: breach ? sim.route : null,
		// ...and loose in it once the lead is over (#411); ?roam=off keeps it on its route.
		// The learned minds (#627) on top, once their chunk is in, hearing the street's alarms.
		roam: breach
			? cityRoam(
					sim.roam,
					data.cityBehaviour,
					search,
					cityLearned(sim, built.learned ?? null, search, street?.sounding),
					street?.sounding
				)
			: null,
		// The waves (#447): the intruder you followed in is the first.
		// The green Queadluun-Rau among them from wave 3 (#1834), `?rau=off` (`sim`) the kill switch.
		waves: withRauSwitch(pickWaves(search), search),
		// The endless-waves economy (#1616), on for everyone (#1777 A): dolls to spend at the depots.
		// Only with the waves: the store opens in their countdown, so without them dolls would
		// fill a wallet nothing can spend (#1819).
		economy: pickWaves(search)
			? pickStorePause(search)
				? ECONOMY
				: { ...ECONOMY, pauseInStore: false }
			: null,
		// ...spent at the depots' consoles (#2176), in their rooms and their bunkers.
		consoles: pickWaves(search) ? storeConsoles(sim.layout) : null,
		// ...whose dolls come over time (#1822): a third at the start, more each cleared wave.
		dolls: pickWaves(search) && pickProtoculture(search) ? dollOrder(sim.layout) : null,
		// Raids (#834, `?raids=off`): a fresh seed every raid; touchdown (#1033), `?landing=off` hovers;
		// their smooth flight in (#1471, standard; `?raidflight=rigid` the straight legs, `sim`).
		raid:
			breach && sim.hall && pickRaids(search)
				? {
						hall: sim.hall,
						seed: draw,
						landing: pickTouchdown(search),
						flight: pickRaidFlight(search)
					}
				: null,
		pods: pickPods(search),
		lookAround: pickLookAround(search),
		// Intruder body language (#1394, decided #1485): always on.
		mien: MIEN,
		// The foes' shields (#796).
		foeShields: pickFoeShields(search),
		// ...and they get themselves unstuck from the city (#1104, standard): `?unstick=off` the kill switch.
		unstick: pickUnstick(search),
		// The boss lands and walks, and once hurt fires its swarm in retreat (#1395, standard):
		// `?bossmoves=off` the kill switch (sim).
		bossMoves: pickBossMoves(search),
		// The foes' rounds hurt each other (#2742, standard): `?crossfire=off` the kill switch (sim).
		crossfire: pickCrossfire(search),
		// Battle pods stop and stare at window dolls (#2582, standard): `?dollstare=off` the kill switch (sim).
		dollStare: pickDollStare(search),
		// An Intruder stomps the pilot at its feet (#3017): `?footstomp=off` the kill switch (sim).
		footStomp: pickFootStomp(search),
		// Guardian mode (#218) stands on the city's boxes. The gun pod (#220) fires
		// down the street seat's line; in Fighter (#547) down the nose, unless `?fightergun=off`.
		guardian:
			data.guardian && code
				? {
						tuning: data.guardian,
						ground: sim.solid,
						near: nearColumns(sim.solid),
						// The street (#902): nothing that stands ends up under it; the tunnel's road and ramps (#671).
						floor: sim.floor,
						step: code.core.stepGuardian,
						aim: code.view.gunAim,
						// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
						fighterAim: new URLSearchParams(search).get('fightergun') !== 'off' ? fighterAim : null,
						// Looking up and down (#546): the view and the gun's line tilt.
						look: pickLookTilt(search) ? LOOK : null
					}
				: null,
		// The run's meters (#442), the space chase's too (#2611).
		meters: pickMeters(search),
		// The supplies that fill them (#443), new spots every run.
		supplies: pickMeters(search) ? { place: (n: number) => place(draw(n)) } : null,
		...footRules(data, code, sim, built, street, ruins),
		useAtOnce: pickUseKey(search) === 'old',
		street,
		ruins,
		// The windows and shopfronts that shatter (#363, #2425).
		glass: glassOf(sim, search, data.lowPower),
		// ...and, broken, are ways in and out for the pilot (#3389).
		windows: cityPanes(sim),
		death,
		// Battloid reaches in (#701): the city's protoculture, through its windows
		// and doors and off its rubble. Minmei's tape is the run's own.
		reach: reachRules(data, sim, built, ruins),
		// Protoculture (#361, #2425): what the pilot walks into, picked up on the step.
		pickups: pickupRules(data, sim, built),
		// The U.N. Spacy hangars (#1258, #1771: one under every depot): the player's own lift at
		// each, with Guardian to ride it.
		spacy:
			sim.layout.spacyHangars?.length && data.guardian
				? { hangars: sim.layout.spacyHangars, tuning: LIFT }
				: null,
		// Where each pilot is (#1763, core/place), and its rules: no shooting in the hangar (#1731).
		places: placeWorld(sim.layout),
		// The boost wake (#2403): a low afterburner pass blows the glass out behind the fighter.
		// Standard since #2476, `?boostwake=off` (city/boostWake pickBoostWake) the kill switch: `sim`.
		boostWake: pickBoostWake(search)
			? { tuning: BOOST_WAKE, street: (x: number, z: number) => groundTop(sim.layout, x, z) }
			: null,
		// The bays are worked out the first time one is lost.
		spare: spare
			? {
					tuning: spare,
					get bays() {
						return spareBays(sim, data.lowPower);
					},
					seed: spareSeed
				}
			: null
	};
	const invid = invidRules(search, draw);
	const insides = pickBiome(search) === 'earth' ? townInsides(sim, search) : null;
	const scouts = insides && scoutRules(sim, search, insides);
	// The opening on Earth (#2913): none with no Cyclone to start, or nobody to hear it.
	const opening =
		pickMesaStart(search) === 'opening' && pickDrive(search) && invid.invid
			? { code: OPENING_CODE }
			: null;
	/** The Cyclone of the run before this one, which stands nowhere of its own. */
	const lost = insides && pickDrive(search) ? cyclonesOf(sim, search).at(-1) : null;
	return insides
		? {
				...rules,
				...ON_EARTH,
				brokenPanes: sim.brokenPanes.map((p) => p.id),
				windows: housePanes(sim),
				scouts,
				...invid,
				hive: hiveRules(sim, search, scouts),
				storm: pickStorm(search) ? STORM_CODE : null,
				garages: garageRules(sim, search),
				// Repair kits at each roadside stop (#3435): there all run, in a wave too.
				repair:
					pickRepair(search) && pickDrive(search) && sim.layout.garages?.length
						? { racks: garageRacks(sim.layout.garages), tuning: REPAIR }
						: null,
				// Where what is in its tank is spent (#2903): none with no Cyclone to pull up on.
				trucks: pickDrive(search)
					? { tuning: TRUCK, code: TRUCK_CODE, at: sim.layout.trucks ?? [] }
					: null,
				// ...and what is spent there (#3438), found on foot.
				scrap: {
					tuning: SCRAP,
					code: SCRAP_CODE,
					places: [
						...scrapPlaces(sim.layout, sim.dressing, rules.drive?.cars ?? []),
						...(lost ? [wreckPlace(lost)] : [])
					],
					houses: houseParts(sim.layout, insides.indoors, (id) => standingBut(sim, id)),
					// Your last wreck (#4018, standard since #4343).
					...(lost
						? {
								wreck: {
									id: lost.id,
									clear: clearGround(sim.layout, () => solidOf(sim))
								}
							}
						: {})
				},
				// The way in (#2905): open for a run that starts beyond it, else shut long ago.
				mesa: {
					code: MESA_CODE,
					open: !!sim.layout.mesa?.yard,
					stand: standRocks(sim.world.boxes)
				},
				opening,
				// Mission text (#3830) is the opening's: none in town.
				nudge: !!opening && !!base.nudge,
				// What the Cyclone runs on (#2897), found on foot.
				cells: {
					tuning: CELLS,
					spots: cellSpots(
						sim.layout,
						solidOf(sim),
						(x, z) =>
							atGarage(sim.layout.garages, x, z) ||
							atTruck(sim.layout.trucks, x, z) ||
							atHangar(sim.layout.hangar, x, z) ||
							atFlowers(sim.layout.flowers, x, z, 1) ||
							atHive(sim.layout.hive, x, z)
					),
					seed: draw
				},
				// ...and thrown, to draw the Invid (#2900).
				decoy: { tuning: DECOY, code: DECOY_CODE },
				// ...or pulled off a Flower of Life, which brings them all (#3227).
				flowers: sim.layout.flowers?.length
					? {
							tuning: FLOWERS,
							code: FLOWER_CODE,
							at: sim.layout.flowers,
							// Hiding you from the Invid's guns (#3586, Experimental): off, they shoot through them.
							...(pickFlowerShelter(search) ? { shelter: true as const } : {})
						}
					: null,
				// The birds on its roofs (#3239), behind their switch.
				birds: pickBirds(search) ? birdRules(sim) : null,
				// The houses' own doors (#3366), pushed open on foot.
				swingDoors: { code: SWING_DOOR_CODE, at: townDoors(sim.layout) },
				// The gas stations' pumps (#4019, #4345): `?gaspumps=off`, nothing sets one off.
				pumps: pickGasPumps(search)
					? { tuning: GAS_PUMPS, code: GAS_PUMP_CODE, at: gasStations(sim) }
					: null,
				// The hangar with the Alpha Fighter in it (#4362, Experimental `?alphahives=on`): off, there is none.
				alphaHangar: sim.layout.hangar
					? {
							tuning: ALPHA_HANGAR,
							code: ALPHA_HANGAR_CODE,
							at: sim.layout.hangar,
							flight: ALPHA_FLIGHT_CODE,
							air: AIR_CODE
						}
					: null,
				mines: {
					tuning: MINE,
					// Bought at the trucks (#2903): only a capture's lie at the start.
					start: pickShotMines(search) ? mineSpots(sim.spawn) : [],
					house: (id: number) => fallenBox(sim.layout, id),
					// Dropped off the back of the Cyclone (#4017, Experimental `?ridemine=on`): off, only planted on foot.
					...(pickMineRide(search) ? { saddle: true as const } : {})
				}
			}
		: rules;
}

/** The city's rules, or the Earth town's, with the Invid's swarm (#3511) and, where the query asks for it, their colony (#4065) in them. */
export function buildCityRules(
	data: CityRulesData,
	code: GuardianCode | null,
	built: CityBuilt = {}
): RunRules {
	return colonised(swarmed(cityRulesOf(data, code, built), data.search), data.search);
}

/**
 * The Earth town's rules are the city's less these (#2889): no Veritech, so
 * nothing that arms, mends, parks or replaces one, and none of the city's foes,
 * waves, store, dolls, discs or beacon. Its own foe is `scoutRules`', and its waves `invidRules`'.
 */
const ON_EARTH = {
	noMachine: true,
	gear: null,
	missiles: false,
	meters: null,
	supplies: null,
	repair: null,
	reach: null,
	boostWake: null,
	spacy: null,
	spare: null,
	lead: null,
	roam: null,
	raid: null,
	waves: null,
	economy: null,
	consoles: null,
	dolls: null,
	pickups: null,
	cassette: null,
	beacon: null,
	// The pilot is armed on foot here, and nowhere else (#2896).
	blaster: BLASTER
} satisfies Partial<RunRules>;

const paned = new WeakMap<CitySim, PaneIndex>();

/**
 * Every window of `sim`'s houses (#2896): what the hand blaster breaks and the pilot climbs through.
 * The homes' too (#3493), which no facade has: their broken ones, open already, and their
 * doorways and the holes in their roofs, for what is fired in from the street (#3498, #3544). Made once.
 */
function housePanes(sim: CitySim): PaneIndex {
	let index = paned.get(sim);
	if (!index) {
		const panes = sim.roam.panes ?? new Panes(sim.layout);
		const { buildings } = sim.layout;
		const ofHomes = <T>(gaps: (b: Building, id: HomeId, building: number) => T[]) =>
			buildings.flatMap((b, id) =>
				b.prefab && isHomeId(b.prefab.id) ? gaps(b, b.prefab.id, id) : []
			);
		index = {
			...paneIndex([...buildings.flatMap((_, id) => panes.ofBuilding(id)), ...ofHomes(homeGaps)]),
			doors: ofHomes(homeDoorGaps),
			roofs: ofHomes(homeRoofGaps)
		};
		paned.set(sim, index);
	}
	return index;
}

const cityPaned = new WeakMap<CitySim, PaneIndex>();

/** Every window of `sim`'s buildings (#3389), a building's found as somebody comes near it. Made once. */
function cityPanes(sim: CitySim): PaneIndex {
	let index = cityPaned.get(sim);
	if (!index) {
		const panes = sim.roam.panes ?? new Panes(sim.layout);
		const footprints = sim.layout.buildings.map(footprintOf);
		cityPaned.set(sim, (index = lazyPaneIndex(footprints, (id) => panes.ofBuilding(id))));
	}
	return index;
}

/** The Earth town's one Invid Scout (#2895), away from where the pilot starts; null with `?scout=off`. */
function scoutRules(
	sim: CitySim,
	search: string,
	{ insides, indoors: rooms }: TownInsides
): NonNullable<RunRules['scouts']> | null {
	if (!pickScout(search)) return null;
	const world = scoutWorld(
		sim.layout,
		sim.world,
		sim.roam,
		(p) => outwards(p.x, p.z) > RINGS.sand[1]
	);
	const start = startScouts(world, sim.spawn.position);
	// Peeking in with a searching eye (#3237, Experimental): off, each looks in as it always did.
	const peek = pickSearchEye(search) ? { peek: insides } : {};
	// Bleeding, and limping once badly hurt (#3236, Experimental): off, none do either.
	const bleeds = pickInvidBleed(search) ? { bleeds: true as const } : {};
	// Early lead claw at a speeding quarry (#4574, standard): `?leadclaw=off` brings back today's claw.
	const leadClaw = pickLeadClaw(search) ? {} : { leadClaw: false as const };
	// Soldiers among them (#3424, Experimental): off, none come.
	const some = pickBigger(search) !== 'off';
	// ...and the Shock Troopers (#3425), the Enforcer (#3426) and the Royal Command Battloid (#3432).
	const soldiers = some
		? {
				soldiers: SOLDIER_CODE,
				troopers: TROOPER_CODE,
				enforcers: ENFORCER_CODE,
				// A killed one crushes what it falls on (#4461, Experimental `?enforcercrush=on`): off, nothing.
				...(pickCrush(search) ? { crush: CRUSH_CODE } : {}),
				royals: ROYAL_CODE
			}
		: {};
	// ...and the houses' insides, as the pilot meets them, for those to go in by.
	const indoors = some ? { indoors: rooms } : {};
	// The Regis (#3916) speaks through one of them at a time.
	const regis = REGIS_CODE;
	return {
		world: { ...world, ...peek, ...bleeds, ...leadClaw, ...indoors },
		start,
		...soldiers,
		regis
	};
}

/** The Invid hive (#4365, Experimental `?alphahives=on`), where the town has one and there are Invid to guard it. */
function hiveRules(sim: CitySim, search: string, scouts: RunRules['scouts']): HiveRules | null {
	const { hive } = sim.layout;
	if (!hive || !scouts || !pickAlphaHives(search)) return null;
	return { code: HIVE_CODE, at: hive, world: guardWorld(scouts.world, hive) };
}

/** The insides of the Earth town's houses: as an Invid peeks in at them (#3237), and as somebody walks about in them (#3424, #3438). */
interface TownInsides {
	readonly insides: PeekInsides;
	readonly indoors: Indoors;
}
function townInsides(sim: CitySim, search: string): TownInsides {
	const insides = peekInsides(sim.layout);
	return { insides, indoors: soldierIndoors(sim, search, insides) };
}

/** What stands in `sim`'s town but for building `id`. */
const standingBut = (sim: CitySim, id: number) =>
	sim.world.boxes
		.filter((e) => e.layers & STANDS && e.building !== id && !(e.box.half.x > 100))
		.map((e) => e.box);

/** The insides of `sim`'s houses for a Soldier (#3424): the pilot's own walls, furniture and shop shelves (city/simFoot). */
function soldierIndoors(sim: CitySim, search: string, insides: PeekInsides): Indoors {
	const offices = pickOffices(search);
	const shelves = pickShelves(search);
	return houseIndoors(
		sim.layout,
		sim.world,
		(id) => insides.inside(id),
		(inside, k, wrecked) => [
			...(offices ? furnitureBoxes(inside, k, wrecked) : []),
			...(shelves ? shelvesOf(inside, k).flatMap((p) => boxOf(p, inside.floors[k]!) ?? []) : [])
		],
		planFurniture
	);
}

/** The Invid's waves (#2906) with the city's tuning, whose record, score and end screens they use; none on a visit, or with none to come. */
function invidRules(
	search: string,
	seed: InvidWaveRules['seed']
): Pick<RunRules, 'waves' | 'invid'> {
	const waves = pickWaves(search);
	if (!waves || !pickScout(search) || !wavesOnEarth(search)) return { waves: null, invid: null };
	const chase = new URLSearchParams(search).get('at')?.trim().toLowerCase() === 'chase';
	return {
		waves,
		invid: {
			tuning: INVID_WAVES,
			code: INVID_WAVE_CODE,
			chase,
			last: pickEarthWaves(search),
			endless: pickEarthEndless(search),
			opening: pickOpening(search),
			bigger: pickBigger(search),
			seed
		}
	};
}

/** Everything that stands in the town, the crates by the houses too (#3317), which `standBoxes` leaves out. */
const solidOf = (sim: CitySim) => [...standBoxes(sim.world), ...view(sim.world, LAYER.DRESSING)];

/** The town's birds (#3239): where they may sit, and where a house that comes down stood. */
const birdRules = (sim: CitySim): BirdRules => ({
	tuning: BIRDS,
	code: BIRD_CODE,
	at: birdPerches(sim),
	house: (id) => {
		const { x0, x1, z0, z1 } = sim.layout.buildings[id]!.lot;
		return { x: (x0 + x1) / 2, z: (z0 + z1) / 2 };
	}
});

/** The town's garages (#2902), the spares the drive's rules count among their cars; null with no Cyclone to lose. */
function garageRules(sim: CitySim, search: string): GarageRules | null {
	const { layout, world } = sim;
	const spares = pickDrive(search) ? cyclonesOf(sim, search).slice(1, 1 + GARAGE.spares) : [];
	if (!spares.length) return null;
	return {
		tuning: GARAGE,
		code: GARAGE_CODE,
		at: layout.garages ?? [],
		spares,
		house: (id) => fallenBox(layout, id),
		stand: garageDoors(world.boxes)
	};
}

type CityReach = NonNullable<RunRules['reach']> | null;

/** One finder a protoculture and its city's ruins: null for a city whose buildings stand. */
const finders = new WeakMap<Protoculture, Map<RuinSim | null, ReachFinder>>();

/**
 * The protoculture's pickups in `sim` (#361, #2425): the page's, or the
 * sim's own. Null on foot's or protoculture's kill switch.
 */
function pickupRules(
	data: CityRulesData,
	sim: CitySim,
	built: CityBuilt
): { readonly source: PickupSource } | null {
	const { search } = data;
	if (!data.guardian || !pickFoot(search) || !pickProtoculture(search)) return null;
	const source =
		built.protoculture !== undefined
			? built.protoculture
			: simProtoculture(sim, search, data.lowPower);
	return source ? { source } : null;
}

/**
 * Reaching in (#701), in `sim`: a finder over the protoculture, one a
 * protoculture, kept. Null without Guardian's reach, on foot (no buildings
 * to walk into, no protoculture) or protoculture (`?protoculture=off`).
 */
function reachRules(
	data: CityRulesData,
	sim: CitySim,
	built: CityBuilt,
	ruins: RuinSim | null
): CityReach {
	const { search } = data;
	if (!data.guardian?.reach || !pickFoot(search) || !pickProtoculture(search)) return null;
	const source =
		built.protoculture !== undefined
			? built.protoculture
			: simProtoculture(sim, search, data.lowPower);
	if (!source) return null;
	// Nothing to reach in for in a building the run felled: it is on the rubble or buried.
	const fallen = ruins?.fallen ?? (() => false);
	let made = finders.get(source);
	if (!made) finders.set(source, (made = new Map()));
	let targets = made.get(ruins);
	if (!targets) made.set(ruins, (targets = createReachFinder(sim.layout, () => source, fallen)));
	// Window dolls (#1483, on for all since #1778): the ones still behind their glass, by the
	// run's word (#2425), in a building still standing (#1619): a fallen one's doll is on its rubble.
	return {
		targets,
		windows: (open) => source.windows().filter((d) => open(d) && !fallen(d.building))
	};
}

type FootRules = Pick<RunRules, 'foot' | 'cassette' | 'repair' | 'hand' | 'beacon' | 'drive'>;

/**
 * On foot (#222) and what hangs off it, in `sim`: the pilot out of Guardian
 * or Battloid at human scale, Minmei's cassette (#450), repair (#446), the
 * pilot's hand (#918) and the targeting beacon (#927). All null without
 * Guardian, its on-foot code, or with `?foot=off`.
 */
function footRules(
	data: CityRulesData,
	code: GuardianCode | null,
	sim: CitySim,
	built: CityBuilt,
	street: StreetSim | null,
	ruins: RuinSim | null
): FootRules {
	const { search } = data;
	const pilot = data.guardian && pickFoot(search) ? (code?.foot ?? null) : null;
	if (!pilot)
		return { foot: null, cassette: null, repair: null, hand: null, beacon: null, drive: null };
	const whole = built.foot ? null : simFootWorld(sim, search, data.lowPower);
	const world = built.foot ?? standingCity(whole!, street, ruins);
	const tramRide = pickTramRide(search);
	const hand = handEnabled(search);
	const shops = cassetteSites(sim.layout);
	const tops = simTops(sim);
	const racks = depotsOf(sim.layout);
	const cars = driveCode.drivableCars(drivingStock(sim));
	const bikes = cyclonesOf(sim, search);
	const [bike] = bikes;
	const parkedCars = street?.condition ?? (() => 'gone' as const);
	return {
		foot: {
			// The feel (#1008, standard since #1082): Quake III's.
			tuning: { ...pilot.PILOT, faceLook: pickStrafe(search), stepRound: pickStepRound(search) },
			world,
			code: pilot,
			// The tram (#932, #1016): its cars walked into and out of; `classic`, ridden on the Use key.
			tram: tramRide !== 'off' ? (sim.layout.levels?.tram ?? null) : null,
			tramRide: tramRide === 'classic' ? 'classic' : 'walk',
			// Fall damage (#1127, David's verdict on #1385): more than three storeys is MIA.
			fall: pilot.FALL_DEATH,
			// Facing what you use (#1175): the Use's cone, standard (David's verdict on #1252).
			facing: pilot.USE_FACING,
			// The tall buildings' lifts (#465, #2430), ridden in the step.
			lifts: pickLifts(search) ? pilot.createLifts(world) : null
		},
		// Minmei's cassette (#450, `?cassette=off`): null with no two shops far enough apart.
		cassette:
			cassetteEnabled(search) && shops
				? {
						sites: shops,
						tops,
						spots: simHoldSpots(sim),
						tuning: cassetteTuning(search),
						// Pods run down the streets to it (#892, standard, `?songrun=off` the kill switch).
						streets: songRunEnabled(search) ? sim.roam : null
					}
				: null,
		// Repair (#446, `?repair=off`): a depot's toolkit, taken on foot, held to mend the hull.
		repair:
			pickRepair(search) && racks.length
				? { racks: racks.map((d) => ({ building: d.building, at: d.rack })), tuning: REPAIR }
				: null,
		// The pilot's hand (#918, standard, `?hand=off`): one item held, dropped and picked up.
		hand: hand ? { tuning: HAND } : null,
		// The targeting beacon (#927, `?beacon=off`): in hand only.
		beacon: hand && beaconEnabled(search) ? beaconRules(data, sim) : null,
		// Drivable cars (#810, standard since #1385, `?drive=off`): the street's cars and the jams', by id.
		drive: pickDrive(search)
			? {
					cars: bike ? [...cars, ...bikes] : cars,
					...(bike ? { standing: [driveCode.standing(bike)] } : {}),
					// With `?breakables=off` a parked car is a box nothing takes off the street.
					// A spare Cyclone (#2902) is nowhere until it is called up.
					condition: (id) => (id > cars.length ? 'gone' : parkedCars(id)),
					...(street ? { fuse: street.fuse } : {}),
					// Streets and sidewalks only: off the lawns, the stairs and the buildings. The
					// Cyclone goes anywhere outdoors (#2894), and over what is left of a fallen house.
					fence: bike
						? driveCode.fenceWorld(driveCode.rideFence(sim.layout), ruins?.fallen)
						: driveCode.fenceWorld(driveCode.driveFence(sim.layout)),
					// What it breaks running into it (#1343): bins, signs, crates; not lamps or trees.
					props: driveCode.driveProps([...postsOf(sim.world), ...heapsOf(sim.world)]),
					// Off the end of a slope at speed (#3267): `?carair=off` (sim) keeps every car on the ground.
					// A held button accelerates (#3294): `?gasbutton=off` (sim) has the stick forward do it.
					// A dead car keeps its steering and brake while it rolls (#4575): `?deadbrake=off` (sim) coasts straight.
					// The four Cyclone moves (#3235, #3372, #3378, #3585, #3587) are standard on Earth since #3731.
					tuning: (() => {
						const air = pickCarAir(search);
						const gasButton = pickGasButton(search);
						const foldGas = pickFoldGas(search);
						const deadBrake = pickDeadBrake(search);
						const wheelie = !!bike && pickWheelie(search);
						const skid = !!bike && pickSkid(search);
						const bootDrop = !!bike && pickBootDrop(search);
						const slide = !!bike && pickBrakeSlide(search);
						const thrown = !!bike && pickThrown(search);
						const saddleDrop = !!bike && pickSaddleDrop(search);
						const armourHop = !bike || driveCode.pickArmourHop(search);
						const moves = wheelie || skid || bootDrop || slide || thrown || saddleDrop;
						return air && gasButton && foldGas && deadBrake && !moves && !bike
							? driveCode.DRIVE
							: {
									...driveCode.DRIVE,
									air,
									gasButton,
									foldGas,
									deadBrake,
									// Cyclone armour immediate landing jumps & air speed cap (#4573; `?armourhop=off`): off, 10 m/s knee bend and uncapped air strafe-jumping.
									...(armourHop
										? {}
										: {
												classes: {
													...driveCode.DRIVE.classes,
													cyclone: {
														...driveCode.DRIVE.classes.cyclone,
														armour: driveCode.oldArmourJump(driveCode.ARMOUR)
													}
												}
											}),
									// The Cyclone's wheelie (#3235, #3378; `?wheelie=off`): off, both its wheels stay down.
									...(wheelie ? { wheelie: WHEELIE } : {}),
									// Skid into armour (#3372; `?skid=off`): off, it brakes before it stands up.
									...(skid ? { skid: SKID } : {}),
									// Boot drop (#3585; `?bootdrop=off`): off, a hard landing in armour does nothing to an Invid.
									...(bootDrop ? { bootDrop: BOOT_DROP } : {}),
									// The Cyclone's brake slide (#3587; `?brakeslide=off`): off, it only brakes and steers.
									...(slide ? { slide: BRAKE_SLIDE } : {}),
									// Thrown off it by a claw or a hard crash, into a roll (#4093; `?thrown=off`): off, only a wheelie gone over does.
									...(thrown ? { thrown: THROWN } : {}),
									// The armour's arm blade (#3817), on for everyone since #4298.
									...(bike ? { blade: ARM_BLADE } : {}),
									// A fall onto the parked Cyclone ends in its saddle (#4263, Experimental: `?saddlejump=on`): off, on their feet.
									...(saddleDrop ? { saddleDrop: SADDLE_DROP } : {})
								};
					})(),
					code: driveCode
				}
			: null
	};
}

/** The placements drivable cars are drawn from (#810), in the order their ids count: the dressing, then the jams. */
export function drivingStock(sim: CitySim) {
	return [...sim.dressing, ...sim.evacuation.cars];
}

/**
 * The Earth town's Cyclones, their ids after every street car's: the one that
 * stands where a run starts (#2894), then its spares (#2902), which are nowhere
 * until a garage opens on them, and the one the last run left (#4018, #4343),
 * nowhere until a run starts with it. None elsewhere.
 */
export function cyclonesOf(sim: CitySim, search: string): ParkedCar[] {
	if (pickBiome(search) !== 'earth') return [];
	const { heading, ...at } =
		pickMesaStart(search) === 'opening' ? openingBike() : cycloneSpot(sim.spawn);
	const first = driveCode.drivableCars(drivingStock(sim)).length;
	return Array.from({ length: 1 + GARAGE.spares + 1 }, (_, k) =>
		driveCode.cycloneAt(first + k, at, heading)
	);
}

const streets = new WeakMap<CitySim, Map<string, StreetSim | null>>();

/** `sim`'s street (#2425), its drivable cars counted as the drive counts them: made once a city and query. */
export function streetOf(sim: CitySim, search: string, lowPower: boolean): StreetSim | null {
	let made = streets.get(sim);
	if (!made) streets.set(sim, (made = new Map()));
	const key = `${lowPower}${search}`;
	let street = made.get(key);
	if (street === undefined) {
		const drivable = driveCode.drivablePlacements(drivingStock(sim));
		made.set(key, (street = cityStreet(sim, search, lowPower, drivable)));
	}
	return street;
}

const ruinSims = new WeakMap<CitySim, Map<string, RuinSim | null>>();

/**
 * `world` with what the run's street and buildings have done to it (#2425): the
 * page's foot world and a server's, the same way.
 */
export function standingCity(
	world: FootWorld,
	street: StreetSim | null,
	ruins: RuinSim | null
): FootWorld {
	const broken = (w: FootWorld) => street?.standing(w) ?? w;
	return ruins?.standing(world, broken) ?? broken(world);
}

/** `sim`'s buildings that come down (#2425): made once a city and query. */
export function ruinsOf(sim: CitySim, search: string): RuinSim | null {
	let made = ruinSims.get(sim);
	if (!made) ruinSims.set(sim, (made = new Map()));
	let ruins = made.get(search);
	if (ruins === undefined) made.set(search, (ruins = cityRuins(sim, search)));
	return ruins;
}

const glasses = new WeakMap<CitySim, Map<string, GlassSim | null>>();

/** `sim`'s glass (#2425): made once a city and query. */
function glassOf(sim: CitySim, search: string, lowPower: boolean): GlassSim | null {
	let made = glasses.get(sim);
	if (!made) glasses.set(sim, (made = new Map()));
	const key = `${lowPower}${search}`;
	let glass = made.get(key);
	if (glass === undefined) made.set(key, (glass = cityGlass(sim, search, lowPower)));
	return glass;
}

/**
 * The targeting beacon's rules in `sim` (#927): its shelf in a shop away from
 * Minmei's two, the roofs it plants on, and where the Destroid walks out to,
 * a few blocks off with a building between. Null with no shop for it.
 */
function beaconRules(data: CityRulesData, sim: CitySim): NonNullable<RunRules['beacon']> | null {
	const shops = cassetteSites(sim.layout);
	const site = beaconSite(sim.layout, shops ? allShops(shops).map((s) => s.at) : []);
	if (!site) return null;
	const tops = simTops(sim);
	// A building between where it steps out and the beacon, short of the beacon's own block.
	const hidden = (a: Vec3, b: Vec3) => {
		const d = Math.hypot(b.x - a.x, b.z - a.z);
		const k = Math.max(0, (d - 40) / Math.max(d, 1e-6));
		return !clearLine(a, { x: a.x + (b.x - a.x) * k, y: b.y, z: a.z + (b.z - a.z) * k }, tops);
	};
	return {
		site,
		roofs: roofParts(sim.layout),
		post: (at) => destroidPost(sim.roam, at, hidden, CITY_FLOOR),
		tuning: BEACON,
		// The strike as a cutscene (#1030), up through a floor hatch far off; `?destroidcut=off` the walk-out.
		cut: destroidCutOn(data.search)
			? {
					// No car on its doors or down its shaft (#1129): core/city/street takes them away.
					hatch: (at, foes) => pickHatch(simHatches(sim), at, foes),
					tuning: DESTROID_CUT
				}
			: null,
		// The barrage's warning (#1618, Options > Experimental > Barrage warning): the ring, the siren, the alert.
		warn: barrageWarn(data.search)
	};
}
