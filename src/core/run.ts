/**
 * One pass, from the title to the replay prompt: the rules above the intro
 * (core/intro/launch, beats 1-3) and the mission (core/mission/sequencer,
 * beats 4-7) that decide, step by step, which of them runs and whether the
 * craft flies and collides.
 *
 *   intro: title -> deck -> launch -> (flight)   on rails, no flight model
 *   mission: free-flight -> contact -> chase -> entry -> ended
 *
 * In the city (#218, #251) a press transforms the craft into
 * Guardian and back (guardian/guardian): from the press until it is a fighter
 * at rest again, that steps the craft instead of the flight model.
 *
 * With the autopilot (#200, on by default since #302) the entry phase can take control back: in the
 * cone in front of the open breach the craft flies itself in
 * (mission/autopilot), and once it is through the doors close behind it
 * (mission/doors) before the cut to black.
 *
 * With the arrival on (#215) the black after the doors is held while the city
 * loads, and main.ts starts a run `from: 'arrival'` in it with the city's
 * rules: the craft comes down through the ceiling on rails (arrival/arrival),
 * then gravity (flight/gravity) and the stick are handed over.
 *
 * Engine-free and stepped on fixed simulation steps. main.ts steps it and
 * draws it; a rule that depends on the phase lives here, not in the render loop.
 */
import { fnv } from './world/fingerprint';
import type { CameraZoom } from './camera/zoom';
import { alarmCause, alarmDue } from './death/alarm';
import { cardHolds, stepRunCard, type BiomeCard } from './biomeCard/card';
import {
	dollFresh,
	dollOut,
	dollsDown,
	dollWorth,
	startDolls,
	waveDolls,
	type DollOrder,
	type RunDolls
} from './economy/dolls';
import {
	armourHits,
	createWallet,
	podTicks,
	earnDoll,
	priceOf,
	rateScale,
	pay,
	loadBought,
	loadKept,
	secondsLeft,
	STORE_ITEMS,
	TRUCK_ITEMS,
	type Goods,
	type EconomyTuning,
	type StoreItem,
	type Wallet
} from './economy/economy';
import { bodyAt, capsOf, playerModeOf } from './playerMode';
import {
	ARRIVAL,
	controlWeight,
	createArrival,
	finishArrival,
	onRoute,
	stepArrival,
	throughWall,
	type Arrival,
	type CeilingBreach
} from './arrival/arrival';
import type { Contact, Graze, GrazeTuning } from './collision/graze';
import { withWreck } from './spaceWreck';
import {
	createShield,
	knockNose,
	shieldFraction,
	strikeShield,
	holdShield,
	hitStrength,
	watched,
	touchShield,
	raiseShield,
	shieldHitsLeft,
	shieldCapacity,
	lowerShield,
	type ShieldHit,
	type ShieldState,
	type ShieldTuning
} from './collision/shield';
import { stepGravity, type GravityTuning } from './flight/gravity';
import { FLYBY, FLYBY_IDLE, stepFlyby, type Flyby, type FlybyState } from './flight/flyby';
import { nearBoxes } from './collision/near';
import { driftOn, ramDamage, type RamTuning } from './collision/ram';
import type { Box, Shape } from './collision/proxy';
import { floorBelow, type FloorIndex } from './collision/floor';
import type { NearColumns } from './collision/near';
import {
	createGear,
	heightAbove,
	stepGear,
	stowedOutOfFighter,
	type GearState,
	type GearTuning
} from './gear/gear';
import { BOOST_THRUST, thrustTarget } from './exhaust/plume';
import type { stepGuardian } from './guardian/guardian';
import {
	createMode,
	foldStep,
	grounded,
	battloidForm,
	holdForm,
	tapForm,
	tuningAt,
	type GuardianTuning,
	type ModeState
} from './guardian/mode';
import type { FlightModel, FlightState, FlightTuning } from './flight/model';
import type { InputIntent } from './input/intent';
import { timedInput, type PressTimers } from './input/tapHold';
import type { LiftTrip } from './city/lifts';
import {
	createIntro,
	handingOver,
	handoverThrottle,
	stepIntro,
	type IntroState,
	type IntroTuning
} from './intro/launch';
import { STEP_MS } from './loop';
import {
	carryInside,
	coast,
	engageAutopilot,
	engageMachine,
	inBreachCone,
	machineComing,
	stepAutopilot,
	type Autopilot,
	type AutopilotTuning
} from './mission/autopilot';
import type { Sdf1Layout } from './mission/breach';
import { doorsSealed } from './mission/doors';
import {
	createMission,
	lookRotation,
	endingVisual,
	stepMission,
	type MissionStart,
	type MissionState,
	type MissionTuning
} from './mission/sequencer';
import {
	inWake,
	speedBonus,
	stepWake,
	SLIPSTREAM,
	type SlipstreamTuning
} from './mission/slipstream';
import { createNudge, stepNudge, type Nudge } from './nudge/space';
import type { YardNudge } from './nudge/yard';
import type { IntruderAi } from './mission/tactics';
import { pointAt, type Path } from './mission/path';
import { GRAVITY_SCALE } from './gravityScale';
import { ENTRY, entryLead } from './guide/entry';
import {
	createLead,
	LEAD_TIER,
	leadAlive,
	settleFoe,
	stepLead,
	tellOf,
	type Lead
} from './guide/lead';
import { edgeTurn, type AimPoint, type Sight } from './gun/aim';
import { edgeTilt, relaxLook, stepLook, type LookTuning } from './guardian/look';
import { canKneel, inCover, stepCover } from './guardian/cover';
import { scoreOf } from './score/score';
import { REACH_AT, reachOffer, stepReach, type ReachTarget } from './guardian/reach';
import {
	bowledInto,
	brokeApart,
	grabOffer,
	newGrip,
	groundAt,
	heldAt,
	shovedBack,
	slamDamage,
	stepGrappled,
	stepGrip,
	throwFrom,
	type GrabOffer,
	type GrappleTuning
} from './guardian/grapple';
import {
	burdened,
	hurl,
	hurledCar,
	hurledDown,
	liftCar,
	setDownAt,
	soaks,
	stepHurled,
	strikeDamage,
	struckBy,
	type CarryTuning,
	type Hurled,
	type LiftCandidate
} from './guardian/carry';
import {
	CAR_THROW,
	carriedCar,
	recoilStep,
	releaseMs,
	stepThrew,
	stoodAt
} from './guardian/carThrow';
import {
	alignWindowReach,
	playsCutScenes,
	startWindowCut,
	windowCutOn,
	type WindowCut
} from './guardian/windowCut';
import type { WindowDoll } from './city/windowDolls';
import type { Pickup, PickupKind } from './city/protoculture';
import type { DollOpen, PickupSource } from './onfoot/protoculture';
import { inReach } from './onfoot/pickupReach';
import type { SpaceThrustTuning } from './guardian/space';
import { floorAt, floorSpot, LEG_REACH, underFloor, type Floor } from './guardian/floor';
import { clearLine, createAlert, noises, shotFrom, type Noise } from './guide/alert';
import { notOwn, worldNoises } from './guide/worldNoise';
import { flankOrders } from './guide/flank';
import { spacingOrders } from './guide/spacing';
import {
	beatEnds,
	beatOver,
	createCassette,
	cassetteSpot,
	cutsceneOn,
	discOnShelf,
	freeSpot,
	hearsSong,
	holdPoint,
	playDisc,
	playingStereo,
	discTick,
	putDownDisc,
	shelveDisc,
	standAt,
	shotEye,
	spellbound,
	stepHeld,
	songDone,
	songEnded,
	caughtBefore,
	stereoBlown,
	stereoLost,
	takeDisc,
	transfix,
	wake,
	wreckBuilding,
	type Cassette,
	type CassetteOffer,
	type CassetteSpot,
	type CassetteTuning
} from './cassette/cassette';
import type { CassetteSites } from './cassette/sites';
import { songRoute, songStart, type StreetGraph } from './cassette/songRun';
import {
	createRepair,
	emptyRacks,
	holdRepair,
	rackAt,
	repairHold,
	repairOffer,
	spareRepair,
	takeToolkit,
	type Rack,
	type Repair,
	type RepairOffer,
	type RepairTuning
} from './depot/repair';
import type { StoreConsole } from './depot/console';
import { consoleGap } from './city/storeConsole';
import type { Hold } from './hold/hold';
import {
	createHand,
	drop,
	dropSpot,
	type Dropper,
	settled,
	droppedKitRacks,
	forget,
	carriedHere,
	heldOf,
	itemsHome,
	nearestDropped,
	pickUp,
	type Dropped,
	type Hand,
	type HandOffer,
	type HandTuning,
	type Item,
	type HeldKind
} from './hand/hand';
import type { Garages } from './earth/garage';
import type { GarageDoorEvent, GarageRules } from './earth/garageStep';
import { blasterDamageOf, type Trucks } from './earth/trucks';
import type { TailgateEvent, TruckRules } from './earth/truckStep';
import type { DecoyRules } from './earth/decoyStep';
import type { Scrap } from './earth/scrap';
import type { ScrapRules, ScrapTold } from './earth/scrapStep';
import type { Flowers } from './earth/flowers';
import type { FlowerRules } from './earth/flowerStep';
import {
	hallucinationDisarms,
	type HallucinationEvent,
	type HallucinationState
} from './earth/hallucination';
import type { Flock } from './earth/birds';
import type { BirdRules } from './earth/birdStep';
import type { DoorSwing, SwingDoor } from './earth/swingDoors';
import type { SwingDoorRules } from './earth/swingDoorStep';
import type { FallenBox } from './worldStep';
import type { Pumps, PumpsTold } from './earth/gasPumps';
import type { HiveRun } from './earth/hive';
import type { PodsTold } from './earth/hivePods';
import type { HiveRules } from './earth/hiveStep';
import type { GasPumpRules } from './earth/gasPumpStep';
import type { AlphaHangar, HangarTold } from './earth/alphaHangar';
import type { AlphaHangarRules, HangarHold } from './earth/alphaHangarStep';
import type { InvidBlow } from './earth/airHunt';
import type { AlphaFlight, AlphaFlightTold } from './earth/alphaFlight';
import { type Mines, type MineTuning } from './earth/mines';
import {
	mineHold,
	mineHoldNow,
	minesAtStart,
	minesGo,
	minesShaken,
	setMine,
	settingMine
} from './earth/mineStep';
import { dropMine, mineRideNow, rideHold } from './earth/mineSaddle';
import {
	burn,
	createTank,
	emptied,
	firstCells,
	stepCells,
	tankFull,
	type Cells,
	type CellSpot,
	type CellTuning
} from './earth/cells';
import { keptFull } from './earth/fullTank';
import { caught, fillHold, fillNow, gather, holdFill, type Filling } from './earth/pickupStep';
import { cutWatching, strikeDelayed, type CutTuning } from './beacon/cutscene';
import type { HatchSite } from './beacon/hatch';
import type { GlassStep } from './city/glassSim';
import type { Street, StreetStep } from './city/street';
import type { Ruined, RuinStep } from './city/ruinSim';
import { type BarrageTuning, type BarrageView } from './beacon/barrage';
import {
	createBeacon,
	type Beacon,
	type BeaconSite,
	type BeaconTuning,
	type RoofPart
} from './beacon/beacon';
import { asWalker, FOE_LOOKS, foeModel, INTRUDER_ROLE, type PodTuning } from './foes/pods';
import {
	allFoes,
	foeVictim,
	idOf,
	mapFoes,
	saltOf,
	slotOf,
	stampFoes,
	withFoe,
	withFoes
} from './body/foes';
import { HEAL, healed, pilotHarm, type PilotHurt } from './onfoot/pilotHealth';
import { hurt } from './body/hurt';
import { callOf, fireEvent, reportBodies, type BodyEvent } from './body/report';
import {
	SCOUT,
	scoutBodiesNear,
	scoutTargets,
	scoutHeld,
	scoutsApart,
	scoutUp,
	stepScout,
	type ScoutQuarry,
	type ScoutStep,
	type Scout,
	type ScoutWorld
} from './earth/scout';
import type { Disc } from './earth/invidDiscs';
import type { SoldierStep } from './earth/soldier';
import type { Colony } from './earth/colony';
import type { CuriousTold } from './earth/colony/attend';
import type { ColonyRun } from './earth/colony/evidence';
import type { Regis, REGIS_CODE, RegisSaid } from './earth/regis';
import type { SOLDIER_CODE } from './earth/soldierStep';
import type { TrooperStep } from './earth/trooper';
import type { TROOPER_CODE } from './earth/trooperStep';
import type { EnforcerStep } from './earth/enforcer';
import { enforcerTakes, type Fell } from './earth/enforcerBody';
import type { CRUSH_CODE } from './earth/enforcerCrush';
import type { ENFORCER_CODE, HeavyStep } from './earth/enforcerStep';
import type { OrderEvent, ScoutTold, Swarm } from './earth/swarm';
import type { InvidCue } from './earth/colony/cues';
import { acted, type InvidAct } from './earth/invidActs';
import {
	invidShotsOf,
	invidWeaponEvents,
	type InvidWeaponEvent,
	type InvidWeaponFire
} from './earth/invidWeaponEvents';
import { noticing } from './earth/noticed';
import type { Bled } from './earth/bleed';
import { bodiesFall, type InvidCrash } from './earth/bodyFall';
import { chipOf, struckTold, type InvidStruck } from './earth/invidStruck';
import type { RoyalStep } from './earth/royal';
import type { ROYAL_CODE } from './earth/royalStep';
import type { SwarmMissile } from './earth/royalSwarm';
import type { InvidKind, Tremor } from './earth/tremors';
import { INVID_HARM, type InvidHit, type Rumble } from './earth/houseHarm';
import type { InvidWaveRules } from './earth/invidWaves';
import type { MesaRules, MesaRun } from './earth/mesaStep';
import type { Opening } from './earth/opening';
import type { OpeningRules, OpeningStep } from './earth/openingStep';
import { FEEL, type Pulse } from './earth/feel';
import type { StormCode, StormTurn } from './earth/storm';
import { foeBodiesNear, foeBody, standOf } from './foes/bodies';
import { boxesNear, ray, type Occluders } from './world/occlusion';
import {
	BODY_KINDS,
	CONTACT,
	KINDS,
	owned,
	resolve,
	shapeOf,
	type Body,
	type BodyKind,
	type ContactEvent,
	type ContactTable
} from './world/contact';
import { supplyAsBody } from './world/pickups';
import { LAYER } from './world/layers';
import type { MoverFrame } from './world/movers';
import { faces, spot, type Footprint } from './onfoot/facing';
import { headingOf, machineBox, machineFeet, machineSolids, type Standing } from './onfoot/shape';
import { stepGaze, type LookAround } from './foes/lookAround';
import { stepCuriosity } from './foes/curiosity';
import { RAU_MOTION, stepRauPose } from './foes/rauRig';
import {
	converse,
	createMien,
	gazeTarget,
	gestureOf,
	holding,
	holdStep,
	interruptTalk,
	facing,
	legStruck,
	stepMien,
	type MienTuning,
	type MienWorld
} from './foes/mien';
import { nudged, watchStuck, type UnstickTuning } from './foes/unstick';
import { bossDriving, stepBoss, type BossTuning } from './foes/bossMoves';
import { crossfired, type CrossfireTuning } from './foes/crossfire';
import { chosen, harmedBy, type Prey } from './foes/targets';
import { stepFootStomp, stompedBy, stompless, type Underfoot } from './foes/footStomp';
import type { FootStompTuning } from './foes/footStompPose';
import {
	dollSense,
	raptAlert,
	staring,
	type DollsOut,
	type DollStareTuning
} from './foes/dollStare';
import {
	awareOf,
	buildingsNear,
	startRoam,
	stepRoam,
	type Quarry,
	type RoamRules,
	type RoamShot,
	type RoamStep
} from './guide/roam';
import { command } from './guide/tactics';
import { paneAt, type Windows } from './guide/glassRounds';
import { NO_WAKE, stepBoostWake, type BoostWakeRules, type BoostWakeState } from './city/boostWake';
import {
	createGun,
	GUN,
	gunReady,
	type Aim,
	type GunState,
	type GunTuning,
	type Shot
} from './gun/gun';
import {
	TIERS,
	createHealth,
	healthFraction,
	hitMany,
	INCOMING,
	VERITECH,
	type Health,
	type HitEvent,
	type Tier
} from './combat/damage';
import { armFoe, type FoeShieldTuning } from './combat/foeShield';
import { flyingHeld } from './heldFlying';
import {
	AIM_UNNAMED,
	createMissiles,
	missilesReady,
	type Burst,
	type MissileState
} from './missile/missile';
import {
	baseMeters,
	fillGun,
	loadBay,
	FRESH_TICK,
	PROTOCULTURE_TICKS,
	raiseBars,
	type TickFill,
	lowerBars,
	type Bay,
	type Meters,
	type MeterTuning
} from './meters/meters';
import { type Supply, type SupplyTuning } from './meters/supplies';
import type { Bar } from './meters/meters';
import { SPAWN_POSITION, type SpawnPose } from './sdf1';
import type * as OnFootCode from './onfoot';
import type { Blaster, BlasterShot, BlasterTuning } from './onfoot/blaster';
import type { Placement } from './city/dressing';
import type { PaneIndex } from './onfoot/openWindows';
import type * as DriveCode from './drive';
import type {
	CarBlew,
	CarBurst,
	CarCondition,
	CarOffer,
	CarRound,
	CarSeat,
	CarStrike,
	CarStruck,
	Drive,
	DriveEvent,
	DriveTuning,
	Fuse,
	MovedCar,
	ParkedCar,
	SolidBody,
	StreetProp
} from './drive';
import type { DriveFence } from './drive/fence';
import type { Throw } from './drive/thrown';
import { pressless } from './onfoot/tossed';
import { fuseDelayed, type CarFire } from './drive/fuse';
import { ruinsDelayed } from './city/ruin';
import type { Aloft, ArmourEvent } from './drive/armourStep';
import type { FootIntent, FootSurroundings, Lifts, Pilot, PilotTuning, TramRide } from './onfoot';
import type { Tram } from './city/levels';
import type { PilotDownEvent } from './audio/pilotDown';
import {
	createDeath,
	fireOnMachine,
	pilotKiller,
	segmentDistance,
	type Kneeling,
	hullStruck,
	pilotKilled,
	type DeathState,
	type DeathTuning
} from './death/death';
import {
	createHangar,
	bayWithRunway,
	furthestHangar,
	riseOf,
	rising,
	spareMeters,
	untouched,
	type Hangar,
	type SpareTuning
} from './spare/spare';
import {
	levelAt,
	parkedWheels,
	blockedOver,
	NOSE,
	noseBlocked,
	runwayHeading,
	heldOnWheels,
	hullUnderWheels,
	stepRoll,
	wheelHeight,
	climbOut,
	TAKEOFF,
	type Wheels
} from './spare/takeoff';
import { seeded } from './breach/random';
import {
	LANDING,
	landedCraft,
	landedWheels,
	onGear,
	onGround,
	stepTaxi,
	touchesDown
} from './gear/landing';
import type { SpacyHangar } from './city/spacyHangar';
import {
	canShootNow,
	placeAt,
	SOLO_PILOT,
	stepPilotPlace,
	type PilotId,
	type PilotPlace,
	type PlaceWorld
} from './place/place';
import {
	createLift,
	deckTop,
	liftLive,
	liftOffer,
	machineBelow,
	liftUseHold,
	type LiftTuning,
	type SpacyLift
} from './spacy/lift';
import {
	createWaves,
	goEndless,
	waveFoes,
	engaged,
	firstTier,
	NO_EVENTS,
	stepDrop,
	stepWaves,
	victorious,
	type RaidBreak,
	type RaidEntry,
	type Slot,
	type WaveEvents,
	type Waves,
	type WaveTuning
} from './waves/waves';
import { crowded } from './waves/crowd';
import { add, clamp, decay, dot, length, rotateVector, scale, sub, type Vec3 } from './math';
import { SOLO, type PlayerId } from './players/id';
import {
	createRaid,
	landingGround,
	pickHole,
	pickLanding,
	raidBlast,
	raidEntrySpot,
	raidCut,
	raidWatching,
	stepRaid,
	RAID,
	type Raid,
	type RaidRules
} from './waves/raid';
import { flightSeed } from './waves/flight';
import {
	barraged,
	beaconHold,
	beaconNow,
	boughtGoesHome,
	plantHold,
	planting,
	strike,
	useBeacon
} from './beacon/step';
import { fire } from './gun/step';
import type { Intercept } from './missile/intercept';
import { backblast, launch } from './missile/step';
import { scavenge } from './meters/step';
import { spacyParked, spacyStep, spacyUse, onSpacyLift } from './spacy/step';
import { passageDoorBoxes } from './spacy/passage';
export { beaconNow, planting } from './beacon/step';

export interface RunRules {
	/**
	 * The Earth town's Protoculture (#2897, earth/cells): where a cell may turn
	 * up, and each run's own seed, from its place in the sequence `supplies`
	 * draws on. Absent or null: the Cyclone never runs dry.
	 */
	readonly cells?: {
		readonly tuning: CellTuning;
		readonly spots: readonly CellSpot[];
		readonly seed: (draw: number) => number;
	} | null;
	/** Throwing one of those cells to draw the Invid (#2900, earth/decoyStep). Absent or null: none can be. */
	readonly decoy?: DecoyRules | null;
	/** The Earth town's Flowers of Life (#3227, earth/flowerStep), whose pods are Protoculture too. Absent or null: none grow. */
	readonly flowers?: FlowerRules | null;
	/** The birds on the Earth town's roofs (#3239, standard since #3598, earth/birdStep). Absent or null: none. */
	readonly birds?: BirdRules | null;
	/** The Earth town's swing doors (#3366, earth/swingDoorStep). Absent or null: none, and the city's shutters are drawn. */
	readonly swingDoors?: SwingDoorRules | null;
	/** The Earth town's garages (#2902, earth/garageStep), one with a spare Cyclone. Absent or null: none. */
	readonly garages?: GarageRules | null;
	/** The Earth town's trucks (#2903, earth/truckStep), where scrap is spent (#3438). Absent or null: none. */
	readonly trucks?: TruckRules | null;
	/** Scrap (#3438, earth/scrapStep), Earth's money. Absent or null: there is none. */
	readonly scrap?: ScrapRules | null;
	/** The Invid Scouts (#2895, core/earth/scout): where they live, and where each run starts them. Absent or null: none. */
	readonly scouts?: {
		readonly world: ScoutWorld;
		readonly start: readonly Scout[];
		/** The Soldiers' code (#3424, earth/soldierStep), where any may come. Absent: none do. */
		readonly soldiers?: typeof SOLDIER_CODE;
		/** The Shock Troopers' (#3425, earth/trooperStep). Absent: none come. */
		readonly troopers?: typeof TROOPER_CODE;
		/** The Enforcers' (#3426, earth/enforcerStep). Absent: none come. */
		readonly enforcers?: typeof ENFORCER_CODE;
		/** A killed one hurts whatever it falls on (#4461, Experimental `?enforcercrush=on`, earth/enforcerCrush). Absent: none does. */
		readonly crush?: typeof CRUSH_CODE;
		/** The Royal Command Battloids' (#3432, earth/royalStep). Absent: none come. */
		readonly royals?: typeof ROYAL_CODE;
		/** The Regis, who speaks through one of them at a time (#3916, earth/regis). Absent: she never does. */
		readonly regis?: typeof REGIS_CODE;
		/** The swarm mind (#3507, earth/swarm), Directed by default on Earth (#3734), or set by `?swarm=` / tools. Absent: the pre-swarm Scouts (`?swarm=current`). */
		readonly swarm?: Swarm;
		/** What happens in the town, written down for them to sense (#4052, earth/colony). Absent but by `?colony=reference` (#4065) and in tools. */
		readonly colony?: Colony;
	} | null;
	/**
	 * The Earth town's mines (#2901, earth/mines): where those a run starts with
	 * lie, and a house's plan, for one that comes down on a mine. Absent or null: none.
	 */
	readonly mines?: {
		readonly tuning: MineTuning;
		readonly start: readonly Vec3[];
		readonly house: (building: number) => FallenBox | null;
		/** One in hand drops off the back of the Cyclone (#4017, Experimental `?ridemine=on`, earth/mineSaddle). Absent: none does. */
		readonly saddle?: true;
	} | null;
	/** The gas stations' pumps, which blow and bring them down (#4019, #4345, earth/gasPumpStep). Absent or null: none do. */
	readonly pumps?: GasPumpRules | null;
	/** The Invid hive in its crater (#4365, earth/hiveStep; Experimental `?alphahives=on`). Absent or null: none. */
	readonly hive?: HiveRules | null;
	/** The hangar with the Alpha Fighter in it (#4362, earth/alphaHangarStep; Experimental `?alphahives=on`). Absent or null: there is none. */
	readonly alphaHangar?: AlphaHangarRules | null;
	/**
	 * The sandstorm that ends the world (#2899, core/earth/storm): its own code, as `drive`'s
	 * is, so only a run on Earth loads it. Absent or null: none.
	 */
	readonly storm?: StormCode | null;
	/** The Invid's waves (#2906, earth/invidWaves), beside `waves`, whose record and screens they use. Absent or null: none come. */
	readonly invid?: InvidWaveRules | null;
	/** The mesa on the way into the Earth town (#2905, earth/mesaStep). Absent or null: none. */
	readonly mesa?: MesaRules | null;
	/** The opening behind that mesa (#2913, earth/openingStep), for a run that starts with it. Absent or null: none. */
	readonly opening?: OpeningRules | null;
	/** The run has no Veritech (#2889, the Earth town): the pilot starts on foot at `spawn` (`Run.noMachine`). */
	readonly noMachine?: true;
	/** The pilot's hand blaster (#2896, onfoot/blaster), on Earth. Absent or null: on foot they are unarmed. */
	readonly blaster?: BlasterTuning | null;
	/**
	 * The windows the pilot, and the blaster's round, go through once they are
	 * broken (#2896, #3389, onfoot/openWindows). Absent or null: broken or not, a window is wall to them.
	 */
	readonly windows?: PaneIndex | null;
	/** The panes already broken as a run starts (#2892), by id: `Run.broken` from its first tick. Absent: none. */
	readonly brokenPanes?: readonly string[];
	readonly fly: FlightModel;
	/**
	 * Hull collision with the breach sealed, and with it open. The notch is solid
	 * until the intruder has gone in (#57 review).
	 */
	readonly hull: { readonly sealed: Graze; readonly open: Graze };
	/** The wreckage out of the breach is solid (#2456, core/spaceWreck): the space run's. Absent: none is. */
	readonly wreck?: boolean;
	/** The tunings are read live: the dev panel edits them in place. */
	readonly flight: FlightTuning;
	readonly graze: GrazeTuning;
	/**
	 * The fighter's collision shape (#721, core/collision/fighterShape). Absent
	 * or null (`?fighterbox=old`), it collides in `graze`'s sphere like the other forms.
	 */
	readonly fighterShape?: Shape | null;
	/**
	 * The shield (#190), which is the player's health (#227, #235 verdict B).
	 * Absent or null with `?shield=off`: no drain, no hits, no knock.
	 */
	readonly shield?: ShieldTuning | null;
	readonly mission: MissionTuning;
	/** Beats 1-3 (#65); null when `?intro=0` skips them. */
	readonly intro: IntroTuning | null;
	/** Where a run without the intro starts (`?at=`, core/sdf1 pickSpawn); the spawn point if absent. */
	readonly spawn?: SpawnPose;
	/**
	 * The landing gear (#229): its tuning, and the surfaces it measures height
	 * over: the same hull the run collides with, sealed and then open (#239
	 * review). Absent or null with `?gear=off`, which leaves the model as authored.
	 */
	readonly gear?: {
		readonly tuning: GearTuning;
		readonly ground: { readonly sealed: readonly Box[]; readonly open: readonly Box[] };
		/** `ground` on a grid (the city's solids, #2138; the SDF-1's plates, #2878), the same sealed and open or one of each. */
		readonly index?: FloorIndex | { readonly sealed: FloorIndex; readonly open: FloorIndex };
	} | null;
	/** The handoff into the hull and the doors (#200, on by default since #302); absent or null for #200's old ending. */
	readonly autopilot?: AutopilotTuning | null;
	/** `?mission=entry` starts with the breach open (sequencer pickMissionStart); free flight if absent. */
	readonly missionStart?: MissionStart;
	/**
	 * The SDF-1 the mission plays on (#589, mission/breach.ts NEW_SDF1_LAYOUT): its
	 * breach, the way in and the hull's box, matching `hull`. The standard
	 * ship's if absent.
	 */
	readonly ship?: Sdf1Layout;
	/** The tactical intruder (#192, mission/tactics; the default since #302); absent or null for the old route-running chase. */
	readonly intruderAi?: IntruderAi | null;
	/** Riding the intruder's thruster wake in the chase (#267, Options > Experimental > Slipstream). Absent or null: off. */
	readonly slipstream?: SlipstreamTuning | null;
	/** Mission text (#3829, core/nudge): on every run (#4103), in space and in Earth's opening (#3830). Off or absent: none. */
	readonly nudge?: boolean;
	/**
	 * The craft and the space intruder hit and bounce off each other (#903,
	 * collision/ram). Absent or null: they pass through, as before.
	 */
	readonly ram?: RamTuning | null;
	/**
	 * What every body does on meeting the world and every other body (#971 S3,
	 * core/world/contact): `CONTACT`, or `LEGACY_CONTACT` with `?contact=off`.
	 * Absent: CONTACT.
	 */
	readonly contact?: ContactTable | null;
	/**
	 * Guardian mode (#218, #251, in the city): its tuning and what it
	 * stands on, and its step (guardian/guardian, loaded only when it is on).
	 * Absent or null: the craft is a fighter only, and the press does nothing.
	 */
	readonly guardian?: {
		readonly tuning: GuardianTuning;
		readonly ground: readonly Box[];
		/** `ground` on a grid (#2999, collision/near); absent: every box, each step. */
		readonly near?: NearColumns;
		readonly step: typeof stepGuardian;
		/**
		 * The street's top (#902, guardian/floor): Guardian's probe never starts
		 * under it, and a machine found under it is put back on top. Absent: no floor.
		 */
		readonly floor?: Floor;
		/**
		 * The gun pod's line (#220, guardian/view gunAim): from the street
		 * seat's eye, level, down the street; with the mouse's aim (#397), through
		 * the reticle. Tilted `tilt` radians up as the view is (#546). Absent: no gun.
		 */
		readonly aim?:
			| ((
					craft: FlightState,
					stand: number,
					point: AimPoint | null,
					tilt?: number,
					zoom?: CameraZoom
			  ) => Aim)
			| null;
		/**
		 * The same pod in Fighter (#547, core/gun fighterAim): from its muzzle
		 * straight down the nose, never tilted (#546 is the walker's view).
		 * Absent or null (`?fightergun=off`): Fighter holds its fire, as before.
		 */
		readonly fighterAim?: ((craft: FlightState) => Aim) | null;
		/**
		 * Looking up and down (#546, guardian/look): the street seat's tilt.
		 * Absent or null (`?looktilt=off`): the view stays level.
		 */
		readonly look?: LookTuning | null;
		/**
		 * Space (#905, guardian/space): Guardian and Battloid drift on their
		 * thrusters with no gravity and no ground, fire at the space intruder,
		 * and fold back to Fighter in the breach's cone. Absent or null: the city's.
		 */
		readonly space?: SpaceThrustTuning | null;
	} | null;
	/**
	 * The gun pod in space (#855, core/gun fighterAim): with no Guardian, the
	 * Fighter's pod fires straight down the nose, and its rounds wear the
	 * space intruder down as the missiles do, never below 1. Only where
	 * `guardian` is absent or in space (#905); the city's gun is Guardian's. Absent or null
	 * (`?mousefire=off`): no gun in space, as before.
	 */
	readonly spaceGun?: ((craft: FlightState) => Aim) | null;
	/**
	 * The gun pod's tuning (#1032): absent, GUN, with no aim help, so a round
	 * hits only what its line passes through. `?aimhelp=on` passes
	 * `withAimHelp(GUN)`, the old cones (debug only).
	 */
	readonly gun?: GunTuning;
	/** Weight (#215): the city's, unless `?gravity=off`. Absent or null in space. */
	readonly gravity?: GravityTuning | null;
	/**
	 * The city's way in, which a run `from: 'arrival'` comes down through: the
	 * doors high on the end wall (#594), or the torn ceiling (#215, `?entry=ceiling`).
	 */
	readonly arrival?: CeilingBreach | null;
	/**
	 * The space run goes on into the city (#215; the default since #302, `?arrival=off` for none):
	 * after the doors the black holds for it instead of offering the replay.
	 */
	readonly arrives?: boolean;
	/**
	 * The scent into the city (#226, every run that arrives): the route the
	 * intruder leads the arrival down (guide/route). Absent or null: no intruder in the city.
	 */
	readonly lead?: Path | null;
	/**
	 * The intruder loose in the city once its lead-in is over (#411,
	 * guide/roam): the street grid, its table and tuning. Absent or null
	 * (`?roam=off`): it stays on its route, as before.
	 */
	readonly roam?: RoamRules | null;
	/**
	 * The fighter's missiles (#221): true to carry them; what stops them is
	 * `occluders`. Absent, null or false: no missiles.
	 */
	readonly missiles?: boolean | null;
	/**
	 * The biome's one box set, indexed for fire and sight (#971 S2,
	 * core/world/occlusion): what every round, missile, blast, lock and look
	 * of the run stops on. Absent or null: nothing stops them (and, in the
	 * city, the roam world's own, `roam.world.occluders`, is read instead).
	 */
	readonly occluders?: Occluders | null;
	/**
	 * On foot (#222, in the city, with Guardian): the pilot gets out of
	 * Guardian or Battloid standing still and walks. Its tuning, what it walks
	 * on and into, and its code (core/onfoot, loaded with Guardian's). Absent
	 * or null: the pilot stays in.
	 */
	/**
	 * Drivable cars (#810, standard since #1385, `?drive=off`): the street's
	 * cars the pilot can get into, by id (drive/drive `drivableCars`), what the
	 * street's breakables hold of each nobody has moved yet (`condition`,
	 * core/city/street, #2425), the handling and the code.
	 * Absent or null: no car opens.
	 */
	readonly drive?: {
		readonly cars: readonly ParkedCar[];
		/** What stands about from a run's first step, by its own record (#2894, the Earth town's Cyclone). Absent: nothing. */
		readonly standing?: readonly MovedCar[];
		readonly condition: (id: number) => CarCondition;
		/** The fuse a parked car burns on (#2880), which a ram hands to its moved record. Absent: none is known. */
		readonly fuse?: (id: number) => Fuse | undefined;
		/**
		 * Streets and sidewalks only (drive/fence): the lawns, stairs and
		 * buildings a car is kept off. Absent or null: anything under the kerb
		 * step drives.
		 */
		readonly fence?: DriveFence | null;
		/**
		 * The street props a driven car breaks (#1343, drive/impact
		 * `driveProps`), by their boxes in the foot world. Absent or null: it
		 * bumps them all as walls.
		 */
		readonly props?: ReadonlyMap<Box, StreetProp> | null;
		readonly tuning: DriveTuning;
		readonly code: typeof DriveCode;
	} | null;
	readonly foot?: {
		readonly tuning: PilotTuning;
		readonly world: FootSurroundings;
		readonly code: typeof OnFootCode;
		/**
		 * The tram (#932, #1016): its trains' cars are moving solids, walked
		 * into and out of (core/city/trams). Absent or null (`?tramride=off`,
		 * no tram): the trains run, nothing meets them.
		 */
		readonly tram?: Tram | null;
		/**
		 * `classic` (`?tramride=classic`): the #932 ride instead, boarded and
		 * left on the Use key (onfoot/tram). Absent: walked, as standard.
		 */
		readonly tramRide?: 'walk' | 'classic';
		/**
		 * Fall damage (#1127, standard since #1385): a fall further than
		 * this (m, onfoot/fall FALL_DEATH: three storeys) is MIA, with `death`'s
		 * rules on. Absent or null: no fall hurts.
		 */
		readonly fall?: number | null;
		/**
		 * Facing what you use (#1175, standard since #1252): the cone's
		 * half-angle (radians, onfoot/facing USE_FACING) on the look's heading
		 * that a thing must lie in for the Use to act on it, prompt and press
		 * alike. Absent or null: reach alone decides, as before.
		 */
		readonly facing?: number | null;
		/**
		 * The tall buildings' lifts (#465, #2430, onfoot/lift): the use press on a
		 * button in the car rides there. Absent or null (`?elevators=off`): none.
		 */
		readonly lifts?: Lifts | null;
	} | null;
	/** `?usekey=old` (#920, #2430): the Use is held from the press on, and never taps. */
	readonly useAtOnce?: boolean;
	/**
	 * Death and the MIA stamp (#441, standard since #619, `?death=off`; the city's,
	 * and the space chase's, #2611): with the shield down the hull takes the hits, on foot one hit
	 * kills. Absent or null: nothing dies, as before.
	 */
	readonly death?: DeathTuning | null;
	/**
	 * The run's meters (#442, standard since #619, `?meters=off`): counted
	 * salvos and the gun pod's charge (core/meters). Absent or null: endless
	 * missiles, a gun that never runs dry.
	 */
	readonly meters?: MeterTuning | null;
	/**
	 * The waves (#447, standard since #545, `?waves=off`; the city, with the
	 * intruder leading the arrival): three waves, the next through the ceiling
	 * breach, a boss on the third, victory after it (core/waves). Absent or
	 * null: the one intruder, as before.
	 */
	readonly waves?: WaveTuning | null;
	/**
	 * Raids (#834, on since #1082, `?raids=off`, core/waves/raid),
	 * with the waves through the wall's doors: the first wave's intruder gone
	 * to a random spot, every later wave blasting a new hole in a wall and
	 * landing somewhere new, in a cutscene. Absent or null: as before.
	 */
	readonly raid?: RaidRules | null;
	/**
	 * The battle pods (#448, standard since #619, `?pods=off`, core/foes/pods):
	 * the intruder and the wave fodder are battlepods that walk the streets.
	 * Absent or null: every foe the flying power armour, as before.
	 */
	readonly pods?: PodTuning | null;
	/**
	 * The pods look around (#805, Options > Experimental, off by default, core/foes/lookAround):
	 * a walker's body turns on its hips, drawn only. Absent or null: in line.
	 */
	readonly lookAround?: LookAround | null;
	/**
	 * Intruder body language (#1394, Options > Experimental, off by default,
	 * core/foes/mien): a beat before acting, a look skyward at a far noise, a
	 * limp, talking to each other, peeking and prodding. `sim`: the beat delays
	 * what a foe does. Absent or null: none.
	 */
	readonly mien?: MienTuning | null;
	/**
	 * The foes' shields (#796, standard, `?foeshields=off`; core/combat/foeShield):
	 * each city foe's shield takes the player's hits before its hull, and
	 * refills once it is left alone. Absent or null: bare foes, as before.
	 */
	readonly foeShields?: FoeShieldTuning | null;
	/**
	 * The foes notice they are stuck on the city and get out (#1104, standard,
	 * `?unstick=off`; core/foes/unstick): re-plan, nudge, then snap to the
	 * nearest open street spot. Absent or null: they stay where they jam.
	 */
	readonly unstick?: UnstickTuning | null;
	/**
	 * The boss lands and walks with a reason, and once hurt fires one swarm
	 * salvo backing away and up (#1395, standard, `?bossmoves=off`;
	 * core/foes/bossMoves). Absent or null: it flies and fights as before.
	 */
	readonly bossMoves?: BossTuning | null;
	/**
	 * Zentraedi crossfire (#2742, standard, `?crossfire=off`;
	 * core/foes/crossfire): a foe's pulse round hurts the other foe
	 * it stops on. `sim`. Absent or null: it stops there and does nothing.
	 */
	readonly crossfire?: CrossfireTuning | null;
	/**
	 * An Intruder stomps the pilot on foot at its feet (#3017, `?footstomp=off`;
	 * core/foes/footStomp), in place of firing over their head. Null or absent:
	 * it only ever fires.
	 */
	readonly footStomp?: FootStompTuning | null;
	/**
	 * Battle pods stop and stare at window dolls (#2582, standard,
	 * `?dollstare=off`; core/foes/dollStare). `sim`: it
	 * holds a pod that is not fighting. Absent or null: they walk by.
	 */
	readonly dollStare?: DollStareTuning | null;
	/**
	 * The supplies lying about the city (#443), with the meters only: `place`
	 * lays out a run's from its `draw`th seed in the rules' sequence (#1980,
	 * `Run.draw`), new spots each run (core/meters/supplies). Absent or null: none.
	 */
	readonly supplies?: {
		readonly place: (draw: number) => readonly Supply[];
		readonly tuning?: SupplyTuning;
	} | null;
	/**
	 * The parked Veritech and its one spare (#451, standard since #619,
	 * `?spare=off`, with death): the intruder can find the parked machine and
	 * destroy it, and a spare rises from bay doors across the city. `bays` are
	 * where one can open (spare/bays bayCandidates), `seed` the run's pick.
	 * Absent or null: the parked machine takes nothing, as before.
	 */
	/**
	 * The U.N. Spacy hangar (#1258, `?unhangar=off` kills it):
	 * its lift on a depot's apron and the hall under it (core/city/spacyHangar),
	 * and the lift's tuning (core/spacy/lift). Absent or null: no hangar.
	 */
	readonly spacy?: { readonly hangars: readonly SpacyHangar[]; readonly tuning: LiftTuning } | null;
	/**
	 * The place lookup's world (#1763, core/place): the buildings and the
	 * hangar, so each pilot's place and its rules (#1731: no shooting in the
	 * hangar) are kept on the run. Absent or null: no places (space, the deck),
	 * and every rule as it always was.
	 */
	readonly places?: PlaceWorld | null;
	/**
	 * The boost wake (#2403, city/boostWake): a low afterburner pass blows the
	 * glass out behind the fighter. Null with `?boostwake=off`, absent in space.
	 */
	readonly boostWake?: BoostWakeRules | null;
	readonly spare?: {
		readonly tuning: SpareTuning;
		readonly bays: readonly Vec3[];
		readonly seed: number;
	} | null;
	/**
	 * Minmei's cassette (#450, standard since #623, `?cassette=off`; the
	 * city, on foot): where the record stores and the radio shops are (#1482), the roof
	 * height at a point on plan (the held cross over them), and the tuning.
	 * Absent or null: no cassette.
	 */
	readonly cassette?: {
		readonly sites: CassetteSites;
		readonly tops: (x: number, z: number) => number;
		/**
		 * Where held Zentraedi stand on the street before each radio shop, best
		 * first (#786, core/cassette/sites holdSpots), in `sites.stereos` order
		 * (#1482): their soles. Absent, along the street (cassette holdPoint).
		 */
		readonly spots?: readonly (readonly Vec3[])[];
		readonly tuning: CassetteTuning;
		/**
		 * The street grid a pod on its legs runs down to its spot (#892,
		 * core/cassette/songRun), its route worked out once when the song takes
		 * it. Absent or null (`?songrun=off`): it drifts over the roofs (#786).
		 */
		readonly streets?: StreetGraph | null;
	} | null;
	/**
	 * Repair (#446, standard since #605 A; the city, on foot): the
	 * depots' toolkit racks and the hold's tuning (core/depot/repair). Absent
	 * or null: hull damage stays for the run, as before.
	 */
	/**
	 * Battloid reaches in (#701, guardian/reach): what a machine at `at` could
	 * reach in for within `radius` m, the city's protoculture in its buildings
	 * and on its rubble (guardian/reachTargets createReachFinder). Minmei's
	 * tape is the run's own. Absent or null: only the tape.
	 */
	readonly reach?: {
		/**
		 * `open` says which dolls are still to take (#2425, core/run `dollShown`);
		 * `rubble`, what the run's falls threw out (`Run.ruins`).
		 */
		readonly targets: (
			at: Vec3,
			radius: number,
			open: DollOpen,
			rubble?: readonly Pickup[]
		) => readonly ReachTarget[];
		/**
		 * The window dolls still to take (#1483, city/windowDolls): what
		 * glints, and the cut's eye for each. Absent: none.
		 */
		readonly windows?: (open: DollOpen) => readonly WindowDoll[];
	} | null;
	/**
	 * Protoculture pickups (#361, #2425): where they lie, for the step to pick
	 * up what the pilot walks into (`pickedUp`). Placement only: what is
	 * taken is the run's (`Run.collected`). Absent or null: none.
	 */
	readonly pickups?: { readonly source: PickupSource } | null;
	/**
	 * Whether this world plays cut scenes (#1599; guardian/windowCut
	 * `playsCutScenes`, the one check). Absent or true: it does (single
	 * player). False: none, as multiplayer will.
	 */
	readonly cutScenes?: boolean;
	readonly repair?: {
		readonly racks: readonly Rack[];
		readonly tuning: RepairTuning;
	} | null;
	/**
	 * The pilot's hand (#918, standard, `?hand=off`; on foot): one item held,
	 * the kit or the tape, dropped with its own control and picked up again;
	 * kept when the Veritech is lost (core/hand). Absent or null: as before,
	 * with no drop, and a spare comes up without the kit.
	 */
	readonly hand?: { readonly tuning: HandTuning } | null;
	/**
	 * The targeting beacon (#927, on since #1082, `?beacon=off`;
	 * the city, on foot, with the hand): its shelf, the roofs it plants on,
	 * where the Destroid comes from for a beacon planted at a spot, and the
	 * tuning (core/beacon). Absent or null: no beacon.
	 */
	readonly beacon?: {
		readonly site: BeaconSite;
		readonly roofs: readonly RoofPart[];
		readonly post: (at: Vec3) => { from: Vec3; post: Vec3 } | null;
		readonly tuning: BeaconTuning;
		/**
		 * The strike as a cutscene (#1030, core/beacon/cutscene): the floor
		 * hatch it comes up through for a beacon planted at a spot, clear of
		 * the live foes standing at `foes` (#1181), and the cut's tuning.
		 * Absent or null (`?destroidcut=off`): the walk-out strike.
		 */
		readonly cut?: {
			readonly hatch: (at: Vec3, foes: readonly Vec3[]) => HatchSite | null;
			readonly tuning: CutTuning;
		} | null;
		/**
		 * The barrage's warning (#1618, core/beacon/barrage): the red ring, the
		 * siren and the alert for every pilot (#1727), and the volley held to
		 * them. Absent or null: no warning (`?barragewarn=off`).
		 */
		readonly warn?: BarrageTuning | null;
	} | null;
	/**
	 * The endless-waves economy (#1616, on for everyone, #1777 A): dolls are the
	 * wallet's, not the bars', the waves' quiet is a countdown, and the depots
	 * sell in it (core/economy). Absent or null (space): no wallet, no store.
	 */
	readonly economy?: EconomyTuning | null;
	/**
	 * Where the store opens (#2176, core/depot/console): the depots' consoles,
	 * in their rooms and their bunkers. Absent or null: nowhere.
	 */
	readonly consoles?: readonly StoreConsole[] | null;
	/**
	 * The order the city's dolls come in with the economy (#1822,
	 * core/economy/dolls `dollOrder`): a third at the start, more each
	 * cleared wave. Absent or null: every doll there from the start, as before.
	 */
	readonly dolls?: DollOrder | null;
	/**
	 * Active players (#1822): each cleared wave brings dolls for each. A
	 * relay room's pages each step their own world, so 1 there; a shared
	 * world (spec phase 4) gives its seats. Absent reads as 1.
	 */
	readonly players?: number;
	/**
	 * The street's breakables (#2425, core/city/street): `stand` puts the city
	 * where a run left it, `step` hits, breaks and burns it after the rest of
	 * the step. Absent or null (space, `?breakables=off`): nothing breaks.
	 */
	readonly street?: {
		/** Every new run's street: the evacuation's cars on fire (#2486), all else whole. */
		readonly start: Street;
		readonly stand: (street: Street | undefined, clock: number) => void;
		readonly step: (was: Run, step: RunStep, rules: RunRules) => RunStep;
		/** What still stands of the barricades (#3270), for the saddle gun. Absent or null: none here, and no gun. */
		readonly barricades?: () => readonly Placement[] | null;
	} | null;
	/**
	 * The buildings that come down (#454, #2425, core/city/ruinSim): `stand`
	 * puts the city's boxes, insides and rubble where a run left them, `step`
	 * harms, fells and settles buildings after the street's step. `open` is the
	 * foot world as one pilot meets it: no shell of a sinking building round
	 * whoever is inside it. Absent or null (space, `?buildings=off`): none fall.
	 */
	readonly ruins?: {
		readonly stand: (ruined: Ruined | undefined, clock: number) => void;
		readonly step: (was: Run, step: RunStep, rules: RunRules) => RunStep;
		readonly fallen: (building: number) => boolean;
		/** Those rumbling, about to fall (#3418). */
		readonly rumbles: () => readonly Rumble[];
		readonly open: (world: FootSurroundings, feet: Vec3) => FootSurroundings;
		/** Whether `who`, dropping at `at`, falls with a building a teammate brought down (#3033): it is no fatal fall. */
		readonly softens: (at: Vec3, who: PlayerId | undefined) => boolean;
		/** `run` with its planted beacon as far down as its falling roof is at the run's clock: a page's own, ahead of the room's word (#3169). */
		readonly beaconOn: (run: Run) => Run;
	} | null;
	/**
	 * The city's glass (#363, #2425, core/city/glassSim): `step` breaks what the
	 * step hit, last, after the street and the buildings. Absent or null (space,
	 * `?glass=off`): only the rounds core resolves break a pane.
	 */
	readonly glass?: {
		readonly step: (was: Run, step: RunStep, rules: RunRules) => RunStep;
	} | null;
}

export interface Run {
	/** Null with `?intro=0`. Rests at 'flight' once the craft clears the bow. */
	readonly intro: IntroState | null;
	readonly mission: MissionState;
	/** The mission a step back, to draw the intruder between steps. */
	readonly missionBefore: MissionState;
	readonly craft: FlightState;
	/** The craft a step back, to draw it between steps. */
	readonly craftBefore: FlightState;
	/** The roll held on the last step, which the model leans into. Zero once the run ends. */
	readonly roll: number;
	/** The yaw held on the last step: with the roll, how hard the craft turns (#228). Zero once the run ends. */
	readonly yaw: number;
	/** Boost held on the last step. False once the run ends. */
	readonly boost: boolean;
	/** The landing gear (#229); null with `?gear=off`. */
	readonly gear: GearState | null;
	/** Flying the craft in, once it has taken over (#200); null while the player flies. */
	readonly autopilot: Autopilot | null;
	/** Whether the ending is the doors closing (#200) rather than the flash. */
	readonly doors: boolean;
	/** Fighter or Guardian, and the transform between (#218); null outside the city. */
	readonly mode: ModeState | null;
	/** Whether the ending's black holds for the arrival in the city (#215). */
	readonly arrives: boolean;
	/** Coming down into the city (#215); null in any other run. Rests at 'flight'. */
	readonly arrival: Arrival | null;
	/** Gravity's sink, metres/second down (flight/gravity); 0 without gravity. */
	readonly fall: number;
	/** How deep in the intruder's wake the craft rides, 0 to 1 (#267). Absent while Slipstream is off. */
	readonly wake?: number;
	/** Mission text (#3829, core/nudge): the line up, and what says who is lost. Absent where there is none. */
	readonly nudge?: Nudge | YardNudge;
	/** The shield, the player's health (#227): read it with shieldFraction at `clock`. */
	readonly shield: ShieldState;
	/** Simulated time since the run began, ms: the shield's clock. Stops when the run is suspended. */
	readonly clock: number;
	/** The intruder leading the way in (#226); null in any run without it. */
	readonly lead: Lead | null;
	/**
	 * The last foe id given (#1540, body/foes `stampFoes`): each foe that joins
	 * the run takes the next. Absent: none given yet.
	 */
	readonly foeSerial?: number;
	/** The gun pod (#220): with Guardian and its aim; null in any other run. */
	readonly gun: GunState | null;
	/**
	 * The missiles (#221): the lock, the pods and the swarm in the air. A
	 * pool rewritten in place step by step (core/missile), so every Run of
	 * one pass shares it. Null without them.
	 */
	readonly missiles: MissileState | null;
	/**
	 * The space intruder's hidden hits-to-kill (#221): the missiles wear it
	 * down, never below one hit left, as it must lead the way in. The city's
	 * intruder has its own (`lead.health`).
	 */
	readonly intruderHealth: Health;
	/** The bounces off the space intruder (#903, collision/ram); absent until rules.ram first steps. */
	readonly ram?: RamState;
	/** The fly-by past a building's side (#1382, flight/flyby); absent reads as FLYBY_IDLE. */
	readonly flyby?: FlybyState;
	/**
	 * The pilot out of the machine (#222); null while they are in it. The
	 * machine stays parked in its form (`mode`) and is still the craft.
	 */
	readonly foot: Pilot | null;
	/**
	 * No Veritech in this run (#2889, `RunRules.noMachine`): the pilot is on foot from the
	 * first step to the last. `craft` and `mode` only hold their places: nothing stands there
	 * to meet, hear, see on the radar or climb into. Absent: there is one.
	 */
	readonly noMachine?: true;
	/** The hand blaster's heat and shots (#2896); absent until its first press. */
	readonly blaster?: Blaster;
	/** The pilot a step back, to draw them between steps. */
	readonly footBefore: Pilot | null;
	/** The pilot riding the tram (#932): where in the train they stand. Absent or null: not riding. */
	readonly tramRide?: TramRide | null;
	/**
	 * The pilot's ride in a building's lift (#634, #2430, onfoot/lift): which
	 * floors, and how far along. Absent or null: in none, or in a car standing still.
	 */
	readonly lift?: LiftTrip | null;
	/**
	 * The car the pilot drives (#810, drive/drive): where it is, its speed and
	 * health. The pilot (`foot`) sits in it. Absent or null: not driving.
	 */
	readonly drive?: Drive | null;
	/**
	 * Missiles its armour sent that were in the air as its rider got off a
	 * Cyclone (#3298): they fly on without it. Absent: none.
	 */
	readonly aloft?: Aloft;
	/** The cars the player has moved this run (#810), where each was left. Absent: none. */
	readonly cars?: readonly MovedCar[];
	/** Cars a Battloid hurled (#2356, guardian/carry), in the air. Absent: none. */
	readonly hurled?: readonly Hurled[];
	/**
	 * The street props a driven car has broken this run (#1343), by id
	 * (`rules.drive.props`): out of its way from then on. Absent: none.
	 */
	readonly smashed?: readonly number[];
	/**
	 * Fire on its way to a moved car (#810, drive/fire): booked when fired,
	 * landing on the step its `due` comes round. Absent: none.
	 */
	readonly carStrikes?: readonly CarStrike[];
	/**
	 * How long each train's doors have been held open (#1016, core/city/trams
	 * holdTrams), ms, one per track: the trains run that much later. Absent: none.
	 */
	readonly tramHolds?: readonly [number, number];
	/**
	 * What the player made heard on the last step (#449, guide/alert), for the
	 * city intruder's ears; absent unless its rules hear.
	 */
	readonly noise?: readonly Noise[];
	/**
	 * What the world made heard on the last step (#1150, guide/worldNoise): the
	 * foes' own guns and deaths, shells and the Destroid's rounds. One list for
	 * everybody (#3031); absent: nothing.
	 */
	readonly worldNoise?: readonly Noise[];
	/**
	 * When a reason for the machine's damage warning last came (#1173, #1269,
	 * core/death/alarm), ms of the run, sounded or not: one clock for every
	 * reason. Absent: never.
	 */
	readonly alarmAt?: number;
	/**
	 * Hull hits and MIA (#441, core/death). Once `death.mia` is set the run
	 * is frozen on the killing blow: only its clock moves, for the MIA screen.
	 */
	readonly death: DeathState;
	/**
	 * Earth pilot harm and post-hit invincibility (#3739): damage accumulated
	 * toward 1 (MIA) and sim clock ms until which attackers cannot deal damage
	 * or knockback. It mends on the tick (#4072, onfoot/pilotHealth). Absent: never hurt.
	 */
	readonly pilotHurt?: PilotHurt;
	/** Salvos and the gun pod's charge (#442); null with the meters off. */
	readonly meters: Meters | null;
	/**
	 * The waves (#447): which is on, the quiet between, and the wave's foes
	 * beyond `lead`. Null with them off, or in a run without the city's intruder.
	 */
	readonly waves: Waves | null;
	/** The raids this run (#834): its seed, the holes blasted, the cutscene. Absent or null without them. */
	readonly raid?: Raid | null;
	/**
	 * A Use press a frozen step dropped (#1564: the press that skipped a
	 * cutscene, or one under MIA), or the press that got in (#1490), got out,
	 * picked something up (#3201), or took an item off a rack or shelf (#3938),
	 * has its release still to come, as a tap (#920) on a later sample: true
	 * until that tap is read and spent with it, or the press turns into a hold
	 * (no tap then). Absent or false: none owed.
	 */
	readonly tapOwed?: boolean;
	/**
	 * Transform's button and the Use as this player holds them (#2430,
	 * core/input/tapHold): how long, and the tap or hold no step has read yet.
	 * Absent: neither is down.
	 */
	readonly presses?: PressTimers;
	/**
	 * Just after a grapple, won or not (#2475, #2680, guardian/grapple
	 * `exitQuietMs`): until the run's clock reaches this (ms), a Use never gets
	 * the pilot out, so the end of the mash can't. Absent: nothing grappled yet.
	 */
	readonly exitQuietUntil?: number;
	/**
	 * The punch-in cut (#1483, guardian/windowCut): a Battloid reaching in for
	 * a window doll, seen from inside the room. Absent or null: none playing.
	 */
	readonly windowCut?: WindowCut | null;
	/**
	 * The biome card (#1756), the player's (#2426): raised by the `card` act, it
	 * holds this run's clock while it is up (`stepRun`). Absent or null: none
	 * raised. Per player, as #1604 made hit-stop and MIA the screen's: phase 4a
	 * item 5 moves it onto the player's record with the rest of the hold.
	 */
	readonly card?: BiomeCard | null;
	/** The supplies still lying about the city this run (#443); null without them. */
	readonly supplies: readonly Supply[] | null;
	/**
	 * The next seed in the rules' supply sequence once this run took its own
	 * (#1980): its raid's and its supplies' (`RunRules.raid.seed`,
	 * `RunRules.supplies.place`). The run after it (a retry, a replay) starts
	 * there (`RunStart.draw`), so the same start under the same rules lays out
	 * the same run, whatever the rules started before. Absent: 0.
	 */
	readonly draw?: number;
	/** The spare and the bay it rose from (#451); null without the spare's rules. */
	readonly hangar: Hangar | null;
	/** Minmei's cassette this run (#450); absent or null without its rules. */
	readonly cassette?: Cassette | null;
	/**
	 * The street seat's look up or down (#546, guardian/look), radians, up
	 * positive; absent reads as level. The camera and the gun's line tilt by it.
	 */
	readonly look?: number;
	/** The toolkit and the hold this run (#446); absent or null without its rules. */
	readonly repair?: Repair | null;
	/** What the pilot has put down this run (#918); absent or null without the hand's rules. */
	readonly hand?: Hand | null;
	/** What is in the Cyclone's tank (#2897, earth/cells); absent without its rules. */
	readonly tank?: Bar;
	/** Keep Protoculture Full (#4044, earth/fullTank, debug): that tank never goes down. False: it was on, earlier this run. */
	readonly fullTank?: boolean;
	/** The Earth town's cells (#2897): what the pilot has of them, the loose droplets, and when the next turns up; absent without their rules. */
	readonly cells?: Cells;
	/** The targeting beacon and its strike this run (#927); absent or null without its rules. */
	readonly beacon?: Beacon | null;
	/** The U.N. Spacy hangar's lift this run (#1258); absent without its rules. */
	readonly spacy?: SpacyLift;
	/** Each pilot's place this tick (#1763, core/place), keyed by seat; absent without `RunRules.places`. */
	readonly places?: Readonly<Record<PilotId, PilotPlace>>;
	/**
	 * The spare on its wheels in the street (#674, spare/takeoff): a Fighter,
	 * gear down, until it lifts off or transforms. Absent or null otherwise.
	 */
	readonly wheels?: Wheels | null;
	/**
	 * Just off its wheels (#2279, spare/takeoff `climbOut`): the flight model's
	 * speed held to the roll's gain until it gains no faster. Absent or false otherwise.
	 */
	readonly climbOut?: boolean;
	/**
	 * The panes of glass broken this run (#1391, guide/glassRounds), by id
	 * (city/glass Pane), in the order they broke: a round flies in through
	 * them. The rounds add the panes they stopped on as they are resolved;
	 * everything that hit the city adds the rest at the step's end (#2425,
	 * city/glassSim). Absent: none.
	 */
	readonly broken?: readonly string[];
	/**
	 * Of `broken`, the panes with no glass left in the frame (#3389,
	 * city/glassClear), by id, in the order somebody went through them.
	 * Absent: none.
	 */
	readonly clearedPanes?: readonly string[];
	/** The boost wake's points laid and not yet due (#2403, city/boostWake). Absent: none yet. */
	readonly boostWake?: BoostWakeState;
	/** The dolls and what was bought (#1616, core/economy); absent or null without the economy. */
	readonly wallet?: Wallet | null;
	/**
	 * In a world of several, Ready said (#1688): the index of the wave whose
	 * countdown it was said in. That ends once everybody has (`stepWorld`).
	 */
	readonly ready?: number;
	/**
	 * Which of the city's dolls are out (#1822, core/economy/dolls), and the
	 * ids taken (each paid once); absent or null without the economy's order.
	 */
	readonly dolls?: (RunDolls & { readonly taken: readonly string[] }) | null;
	/**
	 * The protoculture picked up this run (#361, #2425), by id: walked into on
	 * foot, taken by a Battloid's hand or by setting down beside a rooftop
	 * doll. Each once (`pickedUp`). Absent: none yet.
	 */
	readonly collected?: readonly string[];
	/**
	 * What the street's cars, poles, trees and crates have been through (#2425,
	 * core/city/street), by prop id: from the start, the cars the evacuation left
	 * on fire (#2486). Absent wherever nothing breaks.
	 */
	readonly street?: Street;
	/**
	 * What the city's buildings have been through (#454, #2425,
	 * core/city/ruinSim), by building id: their harm and their falls, the torn
	 * shopfronts, and the protoculture out on the rubble. Absent: all whole.
	 */
	readonly ruins?: Ruined;
	/** The Earth town's garages (#2902, earth/garage): spares left, and those open. Absent without their rules. */
	readonly garages?: Garages;
	/** The Earth town's trucks (#2903, earth/trucks): how far down each tailgate is. Absent without their rules. */
	readonly trucks?: Trucks;
	/** Scrap (#3438, earth/scrap): what the pilot has, and the spots that have shone. Absent without its rules. */
	readonly scrap?: Scrap;
	/** The Earth town's Flowers of Life (#3227, earth/flowers): when each was last torn. Absent without their rules. */
	readonly flowers?: Flowers;
	/** The pilot is in among one's vines (#3371, earth/flowerStep `brushes`). Absent: clear of them. */
	readonly brushing?: true;
	/** The Flowers of Life hallucination spell (#3713, earth/hallucination). Absent: clear. */
	readonly hallucination?: HallucinationState;
	/** The flocks on the Earth town's roofs (#3239, earth/birds): where each sits, or flies to. Absent without their rules. */
	readonly birds?: readonly Flock[];
	/** The Earth town's street doors on the move (#3366, earth/swingDoors). Absent: every one is shut. */
	readonly swingDoors?: readonly SwingDoor[];
	/** The way into the Earth town (#2905, earth/mesaStep), open or shut. Absent without its rules. */
	readonly mesa?: MesaRun;
	/** Where a run on Earth has got to in its opening (#2913, earth/opening). Absent: it is over, or never was. */
	readonly opening?: Opening;
	/** The Earth town's mines (#2901, earth/mines): the one in hand and those planted. Absent without their rules. */
	readonly mines?: Mines;
	/** What the gas stations' pumps have been through (#4019, earth/gasPumps). Absent: nothing. */
	readonly pumps?: Pumps;
	/** The Invid hive (#4365, earth/hive): calm, or alarmed. Absent without its rules. */
	readonly hive?: HiveRun;
	/** The hangar with the Alpha Fighter in it (#4362, earth/alphaHangar). Absent without its rules. */
	readonly alphaHangar?: AlphaHangar;
	/** The pilot's own hold at the jet in there (#4362). Absent: none. */
	readonly hangarHold?: HangarHold;
	/** The pilot has been out of that hangar since what they carry last joined the pile there (#4368, earth/alphaPileStep). Absent: not yet. */
	readonly haul?: true;
	/** The Alpha Fighter with this pilot in it, or coming down out of it (#4473, earth/alphaFlight). Absent: neither. */
	readonly alphaFlight?: AlphaFlight;
	/** The Earth town's Invid Scouts (#2895, core/earth/scout), up or down. Absent: none. */
	readonly scouts?: readonly Scout[];
	/** What has happened that they could sense (#4052, earth/colony). Absent without its rules. The server's alone: no page is sent it. */
	readonly colony?: ColonyRun;
	/** The Regis (#3916, earth/regis): the one of them she is in, and what she says through it. Absent without her rules. */
	readonly regis?: Regis;
	/** The discs the armed Invid have in the air (#3425, earth/invidDiscs). Absent: none. */
	readonly discs?: readonly Disc[];
	/** The missiles a Royal Command Battloid has in the air (#3432, earth/royalSwarm). Absent: none. */
	readonly swarm?: readonly SwarmMissile[];
	/** The world's other players, as this one meets them (#2427, core/players); absent alone. */
	readonly others?: Others;
	/** Whose run this is (#2428, core/players), for what they do to be theirs (`youOf`); absent: a player alone. */
	readonly you?: PlayerId;
}

/** Another player, as the foes read them (#3031): where they are, and the noise they make. */
export interface Around {
	readonly id: PlayerId;
	readonly quarry: Quarry;
	/** Nothing goes for them or hurts them now: still arriving, or stepped by nobody. */
	readonly safe?: true;
	/** Up in the air in the Alpha Fighter (#4364, earth/airborne). */
	readonly flies?: true;
	/** In the Cyclone's armour (#4574): a Scout leads only wheels. */
	readonly armoured?: true;
}

/** What the foes fired this step: where it goes, whoever it reaches (#3031). To the players after the first, the barrage's rounds are in it (#3033). */
export interface FoeFire {
	readonly shots: readonly RoamShot[];
	readonly blasts: readonly Vec3[];
	/** The other players whose parked Veritech it was fired at. Absent: none. */
	readonly parked?: readonly PlayerId[];
	/** Where gas pumps went up as the world moved (#4345), for everybody else near one. Absent: none did. */
	readonly pumps?: readonly Vec3[];
	/** Where killed Enforcers came down as the world moved (#4461), for everybody else under one. Absent: none did. */
	readonly fell?: readonly Fell[];
	/** What the Invid did to the others with a jet up (#4364, earth/airHunt). Absent: nothing. */
	readonly blows?: readonly InvidBlow[];
}

/** A teammate's damaged Veritech (#3033), as somebody with a kit finds it. */
export interface HurtMachine extends Standing {
	readonly id: PlayerId;
}

/** What a step needs of the players it is not stepping (#2427). */
export interface Others {
	/** Everybody else who is not MIA (#3031). Only ever in a step of the world's: no page is sent it. */
	readonly around?: readonly Around[];
	/** The soles of each one on foot, in no car and on no classic tram ride: they hold a train's doors too. */
	readonly onFoot: readonly Vec3[];
	/** Which of `onFoot` (its indexes) nothing can hurt now (#3017): lost already, or stepped by nobody. Absent: none. */
	readonly spared?: readonly number[];
	/** How many of them play (#3034): a held seat's player does not. Only ever in a step of the world's. */
	readonly playing?: number;
	/** The racks (by building) whose kit is in one of their hands (#925). */
	readonly racks: readonly number[];
	/** The street bays a spare of theirs still waits at (#3032): no other comes up there. Absent: none. */
	readonly bays?: readonly Vec3[];
	/** Their damaged Veritechs, for one on foot with a kit in hand (#3033). Absent: none, or no kit. */
	readonly hurt?: readonly HurtMachine[];
	/** One of them is not MIA (#2429), or is due back at once (#3648): this one's death neither ends the run nor freezes it. */
	readonly up?: true;
	/**
	 * No other player's step moves the world before this clock (#2939, `stillTill`):
	 * null, not until the room says so. Absent: somebody's does. Only a view says it.
	 */
	readonly stillTill?: number | null;
	/**
	 * Another player's step has moved the world on this tick already (#2429,
	 * `stepPlayer`): the foes, the waves, the strike, the trams' doors (`holds`,
	 * as they are after the tick) and all that lies about. This one moves its
	 * own player only. Never outside a step.
	 */
	readonly worldMoved?: { readonly holds: Run['tramHolds']; readonly fire?: FoeFire };
}

/**
 * Whether the run is lost (#2424): everybody in it is MIA. A player alone who
 * is has lost it; with another still up, one player's death is theirs alone.
 * Nor is it lost where whoever was up has gone (#3648): they are on their way back.
 */
const runLost = (run: Run): boolean =>
	!!run.death.mia && !run.death.mia.deserted && !run.others?.up;

/** Whether the Destroid's cutscene (#1030) holds everybody now. */
function strikeCutOn(run: Run, rules: RunRules): boolean {
	const cut = rules.beacon?.cut;
	return !!cut && cutWatching(run.beacon, run.clock, cut.tuning, rules.beacon!.tuning);
}

/**
 * Whether the next step from `run` leaves the world standing still (#2870),
 * by the holds of `stepped`: a page that moves its own throws on ahead of the
 * room's word asks it. A MIA or a punch-in cut holds its own player alone where
 * `stepWorld` has somebody else's step move the world, and everything where
 * nobody else's does (#2939, `Others.stillTill`).
 */
export function worldHeld(run: Run, rules: RunRules): boolean {
	const { up, stillTill } = run.others ?? {};
	const nobodyElse =
		!up || (stillTill !== undefined && (stillTill === null || run.clock < stillTill));
	return (
		!!run.waves?.quit ||
		victorious(run.waves, rules.waves) ||
		(!!rules.raid && raidCut(run.raid, rules)) ||
		strikeCutOn(run, rules) ||
		(nobodyElse && (!!run.death.mia || windowCutOn(run.windowCut, run.clock)))
	);
}

/**
 * Whether the run's clock holds with its world: under the victory stamp (#447),
 * which "Go for high score" lifts, so no time spent there is play (#3204): not
 * in the score, nor to a lit fuse or an item left lying. End run's "Run over"
 * (#1590) holds it too, so no fuse, burning car or rumbling building goes off
 * under it (#4466). Both screens time themselves (`Waves.phaseMs`). MIA and the
 * cutscenes hold the world and run the clock on: their screens, and the trams,
 * go by it.
 */
export function clockHeld(run: Run, rules: RunRules): boolean {
	return !run.death.mia && (!!run.waves?.quit || victorious(run.waves, rules.waves));
}

/** Whether the world's part of this tick is done, so this step is its player's alone (#2429). */
const worldDone = (run: Run): boolean => !!run.others?.worldMoved;

/**
 * What a step reads from the player. Pulled rather than passed, because
 * reading consumes: the rails read only the launch press, flight only the stick.
 */
export interface RunInput {
	launch(): boolean;
	intent(): InputIntent;
	/** The transform's tap (#218, #315), consumed; absent reads as never pressed. */
	transform?(): boolean;
	/** The transform's hold (#315: on to Battloid), consumed; absent reads as never held. */
	hold?(): boolean;
	/**
	 * Transform's button down now (#2430): the step times it into the tap and the
	 * hold above (core/input/tapHold `timedInput`), all a record ever says of them.
	 */
	transformDown?(): boolean;
	/** ...and let go, consumed. Down no more without it is no release: the device was cleared. */
	transformUp?(): boolean;
	/** The Battloid button's tap (#324, touch): Guardian and Battloid, consumed; absent reads as never. */
	battloid?(): boolean;
	/** The gun's trigger (#220), held or not; absent reads as never held. */
	fire?(): boolean;
	/**
	 * The mouse's gun reticle (#397, core/gun/aim), clamped, or null: absent
	 * or null aims down today's level line and turns nothing. Read, not
	 * consumed; only Guardian or Battloid with the gun ready use it.
	 */
	aim?(): Sight | null;
	/**
	 * The player's camera zoom (#3396, core/camera/zoom): every gun's line is the
	 * line of the camera it is seen through, sight or none. Read, not consumed;
	 * absent is the default camera.
	 */
	zoom?(): CameraZoom | undefined;
	/**
	 * The look's tilt from a stick (#546, the pad's right stick in Guardian
	 * and Battloid), -1..1, up positive; held, not consumed. Absent reads as none.
	 */
	look?(): number;
	/** The missiles' press (#221), consumed; absent reads as never pressed. */
	missile?(): boolean;
	/** The hand blaster's press (#2896), on foot, consumed: one press, one shot. Absent reads as never. */
	shoot?(): boolean;
	/** Get out or back in (#222), consumed; absent reads as never pressed. */
	exit?(): boolean;
	/** The same button held (#446: hold to repair), past a tap, not consumed; absent reads as never held. */
	exitHeld?(): boolean;
	/** The Use down now, however long (#2430): timed as `transformDown` is, into `exitHeld` and `exitTap`. */
	exitDown?(): boolean;
	/** ...and let go, consumed. */
	exitUp?(): boolean;
	/** Drop what the pilot holds (#918), consumed; absent reads as never pressed. */
	drop?(): boolean;
	/**
	 * A tap of the same button (#920), consumed: let go before it became a
	 * hold. Beside the damaged Veritech with a kit it gets in, as the hold
	 * repairs. Absent (or `?usekey=old`) reads as never tapped.
	 */
	exitTap?(): boolean;
	/** The on-foot stick and look this step (#222), consumed; absent stands still. */
	foot?(): FootIntent;
	/**
	 * A press to skip a cutscene (#1030): a raid's or the Destroid's. Consumed;
	 * absent reads as never. The Use (`exit`) skips one too.
	 */
	skip?(): boolean;
	/** A press to buy `item` at a depot's store (#1616) or a truck (#2903), consumed; absent reads as never. */
	buy?(item: Goods): boolean;
	/** Ready (#1616): the countdown between waves ends now. Consumed; absent reads as never. */
	ready?(): boolean;
}

export interface RunStep {
	readonly run: Run;
	/** The biome card held the run this step (#2426): only the card moved. Absent: it did not. */
	readonly held?: 'card';
	/** The hull contact this step made, if any. */
	readonly contact: Contact | null;
	/**
	 * The shield hit that contact fired, if any (debounced: a scrape fires one
	 * every 250 ms). `down` means it landed with the shield down, hard.
	 */
	readonly hit: ShieldHit | null;
	/**
	 * The fighter's landing gear this step (#1513): it started down or up (the
	 * landing-gear sound), and it touched down on it (the tire screech), where
	 * and how fast. Absent: none of it.
	 */
	readonly landing?: {
		readonly gear?: 'down' | 'up';
		readonly touchdown?: { readonly at: Vec3; readonly speed: number };
	};
	/**
	 * The U.N. Spacy hangar's deck left a stop this step (#2419, core/spacy/step
	 * rideStart): which way, and where its top is. David's lift sound starts on it.
	 */
	readonly spacyRide?: { readonly dir: 'down' | 'up'; readonly at: Vec3 };
	/** What Guardian's feet did this step (#218), while it steps the craft. */
	readonly guardian?: {
		readonly footfall: boolean;
		readonly landed: number | null;
		/** Battloid pushed off on a thruster hop this step (#705). Absent: no. */
		readonly hopped?: true;
	};
	/**
	 * The gun pod this step (#220): the rounds it fired, for the tracers, and
	 * what the rounds that landed on the intruder did (core/combat/damage).
	 */
	readonly gun?: {
		readonly shots: readonly Shot[];
		/** Where this step's rounds left the gun's line (#810: the cars on it take them). Absent: none fired. */
		readonly from?: Vec3;
		/** The muzzle they left (#2425), where that is not `from`: Guardian's and Battloid's line starts at the seat's eye. */
		readonly muzzle?: Vec3;
		readonly events: readonly HitEvent[];
		/** Where a shielded foe's hull took rounds this step (#796): small explosions on its body. */
		readonly hull?: readonly Vec3[];
		/** The overheat lock's sound this step (#799): the pod ran out, or a press met it locked. */
		readonly cue?: 'overheat' | 'dry';
	};
	/**
	 * The pilot's hand blaster this step (#2896, onfoot/blaster): the shot it
	 * fired, for the eye, the ear, the glass and the crates; the small ping that
	 * gives the pilot away, `reach` metres round `at`, for whoever can feel it
	 * (#2898); and its heat's sound. Absent: none of it.
	 */
	readonly blaster?: {
		readonly shot?: BlasterShot;
		readonly ping?: { readonly at: Vec3; readonly reach: number };
		readonly cue?: 'overheat' | 'dry';
		/** The shot is the Cyclone's saddle gun's (#3270), which clears debris and hurts nothing. Absent: the hand's. */
		readonly saddle?: true;
	};
	/** What the Cyclone's armour did this step (#2915, drive/armourStep). Absent: nothing. */
	readonly armour?: ArmourEvent;
	/**
	 * The missiles this step (#221): how many left their rails, whether a
	 * salvo started, where each that burst did, and what those on the
	 * intruder did to it (core/combat/damage).
	 */
	readonly missiles?: {
		readonly launched: number;
		readonly salvo: boolean;
		/** What the press sent (#445): a salvo, or a dumbfire. */
		readonly load: Bay;
		readonly bursts: readonly Burst[];
		readonly events: readonly HitEvent[];
		/** Where a shielded foe's hull took missiles this step (#796): small explosions on its body. */
		readonly hull?: readonly Vec3[];
		/**
		 * A press met an empty bay (#989): the missiles could fire but none are
		 * left, so it fired nothing and the empty click sounds, once per press.
		 */
		readonly empty?: true;
	};
	/** Enemy missiles the player's own met in the air this step (#4532, missile/intercept), both gone. Absent: none. */
	readonly intercepts?: readonly Intercept[];
	/**
	 * The city intruder's fire this step (#411): its rounds and shells, for the
	 * tracers and the street hit, and the shells that burst.
	 */
	readonly intruderFire?: FoeFire;
	/** What the Invid did to players other than the one whose step this is, with a jet up (#4364, earth/airHunt). Absent: nothing. */
	readonly invidBlows?: readonly InvidBlow[];
	/**
	 * Where each city foe that started a sharp turn this step is (#482,
	 * guide/creak): the lead and the wave's escorts, for the actuator.
	 */
	readonly foeTurns?: readonly Vec3[];
	/** Where each walking pod pushed off into a jump this step (#728): for its thrusters. */
	readonly foeJumps?: readonly Vec3[];
	/**
	 * What every foe's body did this step (#971 S4, core/body/events): its
	 * footfalls and landings, hits, wounds, going down, alerts and fire. The
	 * one log audio, shake, decals and the HUD read; absent for nothing.
	 */
	readonly events?: readonly BodyEvent[];
	/** The supplies picked up this step (#443), each already in its bar. */
	readonly supplied?: readonly Supply[];
	/** The supplies in reach this step but left lying, their bars full (#868): for the "full" word. */
	readonly full?: readonly Supply[];
	/** On foot this step (#222): got out, got back in, a footfall. */
	/**
	 * The car this step (#810): got in (`in`, and whether it started), got out,
	 * and what driving did (a bump, the slide, dying). Absent: none of it.
	 * Getting in (#1333) says the seat taken, from the side they got in (from
	 * the passenger's no key is turned), and `shut` when its open door closed.
	 */
	readonly drive?: {
		readonly in?: {
			readonly runs: boolean;
			readonly seat?: CarSeat;
			readonly shut?: true;
			/** Onto a bike (#2894): no door. */
			readonly bike?: true;
			/** ...with nothing in its tank (#4095). */
			readonly dry?: true;
			/** ...out of the air, no Use pressed (#4263, drive/saddleDrop): how fast they came down (m/s). */
			readonly fell?: number;
		};
		/** The throttle tried on a dry bike (#4095): once a press, however long it is held. */
		readonly clicked?: true;
		readonly out?: true;
		/** Thrown off it (#3378, #4093): it went over backward, hit something hard, or a claw had them off. `out` with it; no Use was pressed. */
		readonly thrown?: true;
		/** What got out of or rolled this step is a bike (#2894): no door shuts, no tyre squeals. */
		readonly bike?: true;
		readonly step?: DriveEvent;
		/** It took a hit this step. */
		readonly hit?: true;
		/** It was destroyed with the pilot in it this step (#1404): MIA, `death.mia` with it. */
		readonly lost?: true;
	};
	/**
	 * Fire that landed on a car the player moved and left (#810, drive/fire)
	 * this step: where each hit struck, for the spark and the clang, and the
	 * one that killed it. Absent: none.
	 */
	readonly cars?: readonly CarStruck[];
	/**
	 * What a Cyclone rolling on with nobody on it (#3816, drive/bail) ran into
	 * this step, as `drive.step` says it of one ridden. Absent: nothing.
	 */
	readonly bolted?: DriveEvent;
	/**
	 * Cars whose fuse burnt down this step (#1853, drive/fuse): the driven car
	 * or a moved one, each where it blew, for the fireball, the boom and the
	 * knock on the street round it. Absent: none.
	 */
	readonly carBlasts?: readonly CarBlew[];
	readonly foot?: {
		readonly exited: boolean;
		readonly boarded: boolean;
		readonly footfall: boolean;
		/** It landed from a jump or a fall this fast (m/s down) (#416); absent for none. */
		readonly landed?: number;
		/** It ran into something this fast (m/s into its face, onfoot/pilot `BUMP` and over) (#3466); absent for none. */
		readonly bump?: number;
		/** It pushed off the ground this step (#757, #416): the jump's sound; absent for none. */
		readonly jumped?: true;
		/** It came down from a fall this far (m) (#1127); absent for none. */
		readonly fell?: number;
		/** That fall was further than three storeys: MIA, the heavy landing (#1127); absent for not. */
		readonly fatal?: true;
		/** Aboard a tram car (#1137) this step: the foot is on its metal floor (#1257); absent for not. */
		readonly aboard?: true;
	};
	/**
	 * The craft hit the space intruder this step (#903): where they touched,
	 * how hard (0-1, as a shield hit), and what it did to the intruder.
	 */
	readonly ram?: {
		readonly at: Vec3;
		readonly strength: number;
		readonly events: readonly HitEvent[];
	};
	/** What touched what in the contact step (#971 S3, core/world/contact); absent for nothing. */
	readonly contacts?: readonly ContactEvent[];
	/** Death this step (#441): a hit landed on the bare hull, a surviving pilot hit (#3739), and whether it was the killing blow. */
	readonly death?: { readonly hull: boolean; readonly mia: boolean; readonly pilot?: true };
	/**
	 * Killed on foot on Earth this step (#3461): David's pilot-down sound plays
	 * instead of the Zentraedi explosion, or under the blast when `blast` is true.
	 */
	readonly pilotDown?: PilotDownEvent;
	/**
	 * The parked Veritech this step (#451): the intruder fired on it, a round
	 * or shell hit it, or it was destroyed (`lost`: where; the spare's bay
	 * opens in `run.hangar` unless that was the last machine, and MIA).
	 */
	/**
	 * The machine's damage warning sounds this step (#1173, #1269,
	 * core/death/alarm): once per burst of shield-down hits, the hull falling
	 * to one hit from MIA and rounds at the parked Veritech, aboard or on foot.
	 */
	readonly alarm?: true;
	/**
	 * First contact this step (#266): the mission left free flight for contact,
	 * the moment the HUD's target brackets fly in to the intruder. Absent: not.
	 */
	readonly acquired?: true;
	readonly parked?: {
		readonly fired: boolean;
		readonly hit: boolean;
		readonly lost: Vec3 | null;
	};
	/** The waves this step (#447): the rumble, the breach, a wave cleared, the win. */
	readonly waves?: WaveEvents;
	/**
	 * The run is over this step (#1590): by death, or the ESC menu's End run
	 * in endless. Said once, with the score's inputs for the high scores (#1589).
	 */
	readonly over?: RunOver;
	/**
	 * Minmei's cassette this step (#450): taken from the shelf, put on, the
	 * stereo destroyed, or the song played out in full (#1969: the audio stops on it).
	 */
	readonly cassette?: {
		readonly taken: boolean;
		readonly played: boolean;
		readonly silenced: boolean;
		readonly ended?: boolean;
	};
	/** Repair this step (#446): a toolkit taken from a rack, or the hull repaired. */
	readonly repair?: {
		readonly taken: boolean;
		readonly repaired: boolean;
		/** Whose Veritech was mended, when it is a teammate's (#3033). */
		readonly whose?: PlayerId;
	};
	/** The pilot's hand this step (#918): what was put down, or picked up off the ground. */
	readonly hand?: { readonly dropped?: HeldKind; readonly picked?: HeldKind };
	/**
	 * The Cyclone's tank this step (#2897, earth/cells): a canister beginning to
	 * pour in, and one all in (#3436); run dry
	 * under its rider. A cell thrown (#2900), or cracked where it struck. What
	 * flew to the pilot and is theirs (#3436), and a canister lifting off the
	 * ground to come to them (#3457). Absent: none of it.
	 */
	readonly cells?: {
		readonly poured?: true;
		readonly filled?: true;
		readonly dry?: true;
		readonly thrown?: true;
		readonly cracked?: readonly Vec3[];
		readonly gathered?: { readonly cans: number; readonly beads: number };
		readonly lifted?: true;
	};
	/** What scrap did this step (#3438, earth/scrapStep). */
	readonly scrap?: ScrapTold;
	/** A pod came off a Flower of Life this step (#3227): where the plant tore. */
	readonly flowers?: { readonly torn: Vec3 };
	/** The pilot came up against a Flower of Life's foliage this step (#3371), on foot or riding: where they were. */
	readonly brushed?: Vec3;
	/** Flowers of Life hallucination transitions this step (#3713). */
	readonly hallucination?: HallucinationEvent;
	/**
	 * The targeting beacon this step (#927): taken off its shelf, planted, the
	 * Destroid's footfall and its volley leaving, the rounds that landed, and
	 * what they did (core/combat/damage), with where each foe they brought down was.
	 */
	readonly beacon?: {
		readonly taken?: true;
		readonly planted?: true;
		readonly footfall?: Vec3;
		readonly fired?: true;
		readonly launched?: readonly Vec3[];
		readonly landed?: readonly Vec3[];
		readonly events?: readonly HitEvent[];
	};
	/**
	 * The beacon's barrage this step (#1618, core/beacon/barrage), with its
	 * warning on: the red ring's zone, the siren's start, the pilot's indoor
	 * alert. Absent with the warning off, or no strike on.
	 */
	readonly barrage?: BarrageView;
	/**
	 * A Battloid's hand closed on a pickup this step (#701, guardian/reach):
	 * the tape is taken here (`cassette`); protoculture is picked up by the
	 * step's `pickedUp` (#2425).
	 */
	readonly reached?: ReachTarget;
	/**
	 * A Battloid's fist went through a window doll's pane this step (#1483):
	 * the pane (also in `run.broken`) and its middle, where the glass breaks.
	 */
	readonly punched?: { readonly pane: string; readonly at: Vec3 };
	/**
	 * The Battloid's grapple this step (#2313, guardian/grapple): it took hold
	 * of a foe (`grab`), threw it (`throw`), the foe broke free (`broke`), or
	 * one that can't be held shoved it off (`shoved`); where the foe was.
	 * Absent: none of it.
	 */
	readonly grapple?: GrappleEvent;
	/**
	 * Where thrown foes came down this step (#2313): the slam, for the thud and
	 * the shake; into a building, where its face takes the hit (#2355); and a
	 * foe a thrown one knocked down. Absent: none.
	 */
	readonly slammed?: readonly Slam[];
	/** What the Battloid did with a car this step (#2356, guardian/carry). Absent: nothing. */
	readonly carried?: CarryEvent;
	/**
	 * Where the boost wake breaks the glass this step (#2403, city/boostWake):
	 * points the fighter passed 0.25 to 0.4 s ago. Absent: none.
	 */
	readonly boostWake?: readonly Vec3[];
	/**
	 * The fighter went fast past a building's side this step (#1382,
	 * flight/flyby): once per pass, for the whoosh. Absent: no pass.
	 */
	readonly flyby?: Flyby;
	/**
	 * The depot's store this step (#1616): what was bought, a press that could
	 * not buy (`short` of dolls, or nothing it can take now), or Ready said.
	 */
	readonly store?: {
		readonly bought?: Goods;
		readonly refused?: { readonly item: Goods; readonly why: StoreRefusal };
		readonly ready?: true;
	};
	/**
	 * A Guardian or Battloid set down beside a rooftop doll this step (#1822):
	 * its id, which the step picks up (`pickedUp`, #2425).
	 */
	readonly roofDoll?: string;
	/**
	 * The protoculture picked up this step (#2425, `pickedUp`): what, and
	 * where, for the chime, the burst and the pickup word. Absent: none.
	 */
	readonly collected?: readonly PickedUp[];
	/** What the street's breakables did this step (#2425, core/city/street); absent for nothing. */
	readonly street?: StreetStep;
	/** What the city's buildings did this step (#2425, core/city/ruinSim); absent for nothing. */
	readonly ruins?: RuinStep;
	/** The panes of the city's glass this step broke (#2425, core/city/glassSim); absent for none. */
	readonly glass?: GlassStep;
	/**
	 * The Earth town's mines this step (#2901, #3458): one planted, where any
	 * finished arming (light coming on), and where any went off, which the
	 * street, the buildings and the glass take as a missile's burst.
	 */
	readonly mines?: {
		readonly planted?: true;
		readonly armed?: readonly Vec3[];
		readonly blew?: readonly Vec3[];
	};
	/** The gas stations' pumps this step (#4019, earth/gasPumps): each blast is among `mines.blew` too. Absent: nothing. */
	readonly pumps?: PumpsTold;
	/** The pods in the Invid hive's wall this step (#4502, earth/hivePods). Absent: nothing. */
	readonly pods?: PodsTold;
	/** What happened at the Alpha Fighter's hangar this step (#4362, earth/alphaHangar). Absent: nothing. */
	readonly alphaHangar?: HangarTold;
	/** What the Alpha Fighter this pilot flies did this step (#4473, earth/alphaFlight). Absent: nothing. */
	readonly alphaFlight?: AlphaFlightTold;
	/**
	 * What the Invid Scouts did this step (#2895): where feet came down, where
	 * any just found their quarry (#3692), and where any went down. Absent: nothing.
	 */
	readonly scouts?: {
		readonly steps?: readonly Vec3[];
		readonly spotted?: readonly Vec3[];
		readonly down?: readonly Vec3[];
		/** ...and which of `down` were an Enforcer or a Royal Command Battloid (#3956), for the ear. */
		readonly bigDown?: readonly Vec3[];
		/** ...and which of `down` were an Enforcer, whose blast keeps its full size (#4295). */
		readonly enforcerDown?: readonly Vec3[];
		/** Where any Scout began to swell its ball of thrust, to fly (#3301). */
		readonly lifts?: readonly Vec3[];
		/** Where any of a wave touched down out of the sky (#3431, earth/skyfall), or a big one from a flight of its own (#4393): its dust, and its thud. */
		readonly touched?: readonly Vec3[];
		/** Whose body hit the ground, and where (#4333, earth/bodyFall): once a fall. An Enforcer's is in `heavy`. */
		readonly crashes?: readonly InvidCrash[];
		/** What they bled, and where (#3236, earth/bleed). */
		readonly bled?: readonly Bled[];
		/** A Soldier's feet (#3424, earth/soldier): slow and even, heard and never felt. */
		readonly walks?: readonly Vec3[];
		/** Where one has just put its arm up, and calls. */
		readonly calls?: readonly Vec3[];
		/** ...and what its laser met, if it fired. */
		readonly beams?: readonly SoldierBeam[];
		/** A Shock Trooper (#3425, #3732, earth/trooper): its footfalls on foot, ridge, swell, breaking out, digging in. */
		readonly stomps?: readonly Vec3[];
		/** ...where it, a Soldier or an Enforcer (#4163) began to swell its ball of thrust, to fly: apart from `lifts`, which a Scouts' voice replaces (#3433). */
		readonly takeoffs?: readonly Vec3[];
		readonly ridges?: readonly Vec3[];
		readonly swells?: readonly Vec3[];
		readonly breaks?: readonly Vec3[];
		readonly digs?: readonly Vec3[];
		/** ...and where it let a pair of discs go from. */
		readonly fired?: readonly Vec3[];
		/** A Royal Command Battloid (#3432, earth/royal): its engine, heard from here; its pods opening (its gun's charge is in `invidWeapons`, #3747); and a missile leaving, and going off. */
		readonly hums?: readonly Vec3[];
		readonly warns?: readonly Vec3[];
		readonly launches?: readonly Vec3[];
		readonly bursts?: readonly Vec3[];
		/** What a disc of theirs met: a window's glass (`pane`) or the player (`hit`) among it. */
		readonly discs?: readonly DiscLanded[];
		/** What an Enforcer did (#3426, earth/enforcerStep). */
		readonly heavy?: HeavyStep;
		/** What `down` is worth over that many Scouts (#3426, core/score): an Enforcer is worth ten. */
		readonly worth?: number;
		/** How many of `down` were no Scouts, and how many the score takes no notice of. */
		readonly soldiers?: number;
		readonly guests?: number;
	};
	/** What each Scout went by this step (#3507, earth/swarm), where a tool asks for it: never in play. */
	readonly minds?: readonly ScoutTold[];
	/** What each Invid had its mind on this step (#4059, earth/colony/attend), where a tool asks for it: never in play. */
	readonly curious?: readonly CuriousTold[];
	/** Leader command events issued and received this step (#3509, earth/swarm), where a tool asks for it: never in play. */
	readonly orders?: readonly OrderEvent[];
	/** A line of the Regis's starting through one of the Invid (#3916, earth/regis), ending, or cut short. Absent: none did. */
	readonly regis?: readonly RegisSaid[];
	/** What each Scout did this step (#3433, earth/invidActs), for the ear. */
	readonly invidActs?: readonly InvidAct[];
	/** What any Invid showed of what it noticed, as that changed (#4064, earth/colony/cues), for the ear. */
	readonly invidCues?: readonly InvidCue[];
	/** What every armed Invid's weapons did this step (#3747, earth/invidWeaponEvents): charges, cancels and shots. */
	readonly invidWeapons?: readonly InvidWeaponEvent[];
	/**
	 * How far any live Invid is noticing the pilot on foot this step (#3468,
	 * earth/noticed), 0..1. Omitted when 0, riding, in Cyclone armour, MIA, or
	 * outside Earth.
	 */
	readonly noticed?: number;
	/** What came down on the ground of any Invid's this step (#3421, earth/tremors): who feels it is worked out from this. */
	readonly tremors?: readonly Tremor[];
	/** What of any Invid's landed this step, but on somebody (#3418, earth/houseHarm): what it hurts of a house is by which of them it was. */
	readonly invidHits?: readonly InvidHit[];
	/** Every blow that hurt an Invid this step, and where on it (#4333, earth/invidStruck), for the debris off it. */
	readonly invidStruck?: readonly InvidStruck[];
	/**
	 * The sandstorm turned the player round this step (#2899, core/earth/storm):
	 * where to, and by how much. They could see nothing, and are told nothing.
	 */
	readonly storm?: StormTurn;
	/** What the opening on Earth did this step (#2913, earth/openingStep). */
	readonly opening?: OpeningStep;
	/** The rocks came loose over the way into the Earth town this step (#2905, earth/mesaStep): where. */
	readonly rocks?: Vec3;
	/** What the town's swing doors did this step (#3366, earth/swingDoors): shoved open, clapped shut, hit a stop. */
	readonly swings?: readonly DoorSwing[];
	/** Flocks of rooftop birds startled off their perches this step (#3467, earth/birdStep): where each took off from. */
	readonly birds?: { readonly startled: readonly Vec3[] };
	/** Earth garages whose doors began rolling up this step (#3460), on the sim clock. Absent: none. */
	readonly garageDoors?: readonly GarageDoorEvent[];
	/** Lunk's truck tailgates that began dropping or closing this step (#3460). Absent: none. */
	readonly tailgates?: readonly TailgateEvent[];
}

/** A Soldier's laser as it fires (#3424): from its forearm to what it met, a window's glass (`pane`) or the player (`hit`) among it. */
export interface SoldierBeam {
	readonly from: Vec3;
	readonly to: Vec3;
	readonly pane?: string;
	readonly hit?: true;
}

/** Where one of an Invid's discs landed (#3425). */
export interface DiscLanded {
	readonly at: Vec3;
	readonly pane?: string;
	readonly hit?: true;
}

/** A pickup taken this step (#2425): its id, its kind and where it was. */
export interface PickedUp {
	readonly id: string;
	readonly kind: PickupKind;
	readonly at: Vec3;
}

/**
 * Why the store could not sell (#1616): too little Protoculture, nothing to
 * put it in, the store shut, or (#1822) an upgrade line bought out.
 */
export type StoreRefusal = 'short' | 'full' | 'closed' | 'maxed';

/** A run over (#1590, core/waves; #3411 Earth finish): how it ended and what the score is made of. */
export interface RunOver {
	readonly why: 'mia' | 'quit' | 'won';
	/** Foes brought down over the run. */
	readonly kills: number;
	/** How many of them were Invid Scouts (#3417). */
	readonly scouts: number;
	/** Their hits to kill, summed (#1589): how tough they were. */
	readonly worth: number;
	/** The high score (#1589, core/score `scoreOf`): from kills, Scouts, worth and `ms`. */
	readonly score: number;
	/** The run's sim clock when it ended, ms, and the level's before it (#2907). */
	readonly ms: number;
	/** The wave it ended on, 1 the first. */
	readonly wave: number;
	/** Whether it had gone endless. */
	readonly endless: boolean;
}

/**
 * The run gone endless (#1590, #3411): the Victory screen's "Go for high score".
 * The run as it was unless the run is won (the waves' `goEndless`).
 */
export function endlessRun(run: Run): Run {
	const seed = run.waves?.seed ?? run.raid?.seed ?? 0;
	const waves = run.waves && !runLost(run) ? goEndless(run.waves, seed) : null;
	return waves ? { ...run, waves } : run;
}

/** The ESC menu's End run (#1590): only an endless run, not yet over, ends this way. */
export function quitRun(run: Run): Run {
	const w = run.waves;
	if (!w?.endless || w.over || w.quit || runLost(run)) return run;
	return { ...run, waves: { ...w, quit: true } };
}

/**
 * The score summary of a won run (#3411, Finish on Earth's Victory screen), or null unless won. Its
 * time is to the last Invid (`Waves.wonAt`), the city's before it included, whenever Finish is pressed.
 */
export function wonOver(run: Run): RunOver | null {
	const w = run.waves;
	if (!w || w.phase !== 'won' || runLost(run)) return null;
	return overOf(w, 'won', (w.wonAt ?? run.clock) + (w.beforeMs ?? 0));
}

/**
 * The score of a shared world that is lost, or null while it is not (#4494): what its players made
 * together, for a page that came in too late to hear it end (`overNow` says so once).
 */
export function lostOver(run: Run): RunOver | null {
	const w = run.waves;
	return w?.over === 'mia' ? overOf(w, 'mia', run.clock + (w.beforeMs ?? 0)) : null;
}

/** What a run that ended so, in `ms`, was worth. */
function overOf<W extends RunOver['why']>(w: Waves, why: W, ms: number): RunOver & { why: W } {
	const kills = w.kills ?? 0;
	const scouts = w.scouts ?? 0;
	const worth = w.worth ?? 0;
	const score = scoreOf({ kills, scouts, worth, ms });
	return { why, kills, scouts, worth, score, ms, wave: w.index + 1, endless: !!w.endless };
}

/** How the run ends this step (#1590), if it does: a death, or End run. */
function overNow(run: Run): (RunOver & { readonly why: 'mia' | 'quit' }) | null {
	const w = run.waves;
	// In a shared world (#2429) only the last one's death ends it, and one step says so.
	const dead = runLost(run);
	if (!w || w.over || worldDone(run) || (!dead && !w.quit)) return null;
	return overOf(w, dead ? 'mia' : 'quit', run.clock + (w.beforeMs ?? 0));
}

/**
 * `'deck'` is the instant replay: it skips the title. `'arrival'` (#215) comes
 * down into the city through `rules.arrival`, at `entrySpeed`, the speed the
 * craft crossed the breach at; it has no intro. `'chase'` (#392) is the same
 * with the descent over.
 *
 * `draw` (#1980) is the run's place in the rules' supply sequence: its raid
 * seed and its supplies are drawn from there on, and the run keeps where it
 * stopped (`Run.draw`) for the run after it. 0, the first run's.
 *
 * `carried` (#2611) is the ammo the space chase left, which the city starts
 * with. Null: the base bars.
 */
export function createRun(
	rules: RunRules,
	from: 'title' | 'deck' | 'arrival' | 'chase',
	entrySpeed = 0,
	draw = 0,
	carried: Meters | null = null
): Run {
	// Every prop of the city as a run finds it (#2425).
	rules.street?.stand(undefined, 0);
	// ...and every building standing (#454).
	rules.ruins?.stand(undefined, 0);
	// The run's own draws (#1980), in the page's order: its raid's seed, then its supplies.
	let drawn = draw;
	// `'chase'` (#392, the test start) is the arrival already over: level in the
	// city, the intruder `LEAD.ahead` metres on, the stick the player's.
	const arriving = !rules.arrival
		? null
		: from === 'arrival'
			? createArrival(rules.arrival, entrySpeed)
			: from === 'chase'
				? finishArrival(rules.arrival, entrySpeed)
				: null;
	const intro =
		rules.intro && !arriving ? createIntro(from === 'title' ? 'title' : 'deck', rules.intro) : null;
	const { minSpeed, maxSpeed } = rules.flight;
	// With no machine (#2889) its place is held, standing, and the pilot starts on foot there.
	const afoot =
		rules.noMachine && rules.foot && rules.spawn
			? rules.foot.code.createPilot(rules.spawn.position, headingOf({ ...rules.spawn, speed: 0 }))
			: null;
	const stood = !!(rules.spawn?.stood || afoot) && !!rules.guardian && !arriving && !intro;
	const craft = arriving?.craft ??
		intro?.craft ?? {
			position: { ...(rules.spawn?.position ?? SPAWN_POSITION) },
			orientation: { ...(rules.spawn?.orientation ?? { x: 0, y: 0, z: 0, w: 1 }) },
			// A capture pose stood as a Battloid (#701) starts still.
			speed: stood ? 0 : (rules.spawn?.speed ?? (minSpeed + maxSpeed) / 2)
		};
	const mission = createMission(rules.missionStart, rules.ship);
	// The waves (#447) need the city's intruder: it is the first wave.
	const waving = !!rules.waves && !!arriving && !!rules.lead && !!rules.arrival;
	// Raids (#834): through the wall's doors only; a fresh seed every run, a retry too.
	const raid =
		waving && rules.raid && throughWall(rules.arrival!)
			? createRaid(rules.raid.seed(drawn++))
			: null;
	// Supplies move every run (#443): laid out afresh, a retry too.
	const supplies = rules.meters && rules.supplies ? rules.supplies.place(drawn++) : null;
	const cellSeed = rules.cells && rules.hand ? rules.cells.seed(drawn++) : null;
	const invidSeed = rules.invid ? rules.invid.seed(drawn++) : 0;
	const celled =
		cellSeed !== null && afoot ? cellsAtStart(rules, afoot.position, cellSeed) : undefined;
	// A capture stood as Guardian or Battloid (#701) starts with its gear away (#2345).
	const gear = rules.gear
		? stowedOutOfFighter(
				createGear(
					craft.speed,
					heightAbove(gearGround(mission, rules.gear), craft.position),
					rules.gear.tuning
				),
				stood ? { form: 'guardian', progress: 1, stand: 0 } : null
			)
		: null;
	const run: Run = stampFoes({
		intro,
		mission,
		missionBefore: mission,
		craft,
		craftBefore: craft,
		roll: 0,
		yaw: 0,
		boost: false,
		autopilot: null,
		doors: !!rules.autopilot,
		arrives: !!rules.autopilot && !!rules.arrives,
		arrival: arriving?.arrival ?? null,
		fall: 0,
		gear,
		shield: createShield(),
		clock: 0,
		...(rules.nudge && !rules.opening ? { nudge: createNudge() } : {}),
		...(rules.street ? { street: rules.street.start } : {}),
		mode: rules.guardian
			? stood
				? afoot || rules.spawn?.stood === 'guardian'
					? { ...createMode(), form: 'guardian', progress: 1, stand: 0, grounded: true }
					: { ...createMode(), form: 'battloid', progress: 1, stand: 1, grounded: true }
				: createMode()
			: null,
		lead:
			arriving && rules.lead
				? podLead(
						openingLead(
							arrivingLead(
								rules,
								arriving.arrival,
								from,
								waving ? firstTier(rules.waves!) : undefined,
								raid
							),
							waving ? rules.waves! : null
						),
						rules.pods
					)
				: null,
		gun: rules.guardian?.aim || spaceGunOf(rules) ? createGun() : null,
		missiles: rules.missiles ? createMissiles() : null,
		intruderHealth: createHealth(LEAD_TIER),
		foot: afoot,
		footBefore: afoot,
		...(afoot ? { noMachine: true as const } : {}),
		...(rules.brokenPanes?.length ? { broken: rules.brokenPanes } : {}),
		...(rules.scouts?.start.length ? { scouts: rules.scouts.start } : {}),
		// The Cyclone where it stands (#2894), a retry too.
		...(rules.drive?.standing?.length ? { cars: rules.drive.standing } : {}),
		death: createDeath(),
		// Every run starts at the base bars (#442), a retry too (#441); on from the chase, with what it left (#2611).
		meters: rules.meters ? (carried ?? baseMeters(rules.meters)) : null,
		// Every run starts at the first wave, a retry too.
		waves: waving ? createWaves(rules.waves!, raid?.seed ?? 0) : null,
		...(raid ? { raid } : {}),
		supplies,
		...(drawn ? { draw: drawn } : {}),
		// A spare in the bays every run (#451), a retry too.
		hangar: rules.spare && rules.death ? createHangar(rules.spare.tuning) : null,
		// Every disc back on its shelf, every boombox standing, every run (#450, #1482), a retry too.
		...(rules.cassette ? { cassette: createCassette(rules.cassette.sites) } : {}),
		// No toolkit every run (#446), a retry too. Every depot stands for good (#1955).
		...(rules.repair ? { repair: createRepair() } : {}),
		// An empty hand and nothing on the ground, every run (#918), a retry too.
		...(rules.hand ? { hand: createHand() } : {}),
		// The Cyclone's tank part full, and cells lying about the town (#2897), a retry too.
		...celled,
		// ...and scrap to find (#3438), none on the pilot.
		...(rules.scrap && cellSeed !== null && afoot
			? { scrap: rules.scrap.code.scrapAtStart(rules, afoot.position, (cellSeed ^ 0x3438) >>> 0) }
			: {}),
		// ...and the mines where they start (#2901), in the same hand.
		...(rules.mines && rules.hand
			? minesAtStart(rules.mines.start, celled?.hand ?? createHand())
			: {}),
		// Every garage shut, the spare in one (#2902), a retry too.
		...(rules.garages ? { garages: rules.garages.code.shutGarages(rules.garages.tuning) } : {}),
		// ...and every truck (#2903).
		...(rules.trucks ? { trucks: rules.trucks.code.shutTrucks(rules.trucks.at.length) } : {}),
		// ...and every Flower of Life ripe (#3227).
		...(rules.flowers
			? { flowers: rules.flowers.code.ripeFlowers(rules.flowers.code.podsIn(rules.flowers.at)) }
			: {}),
		// ...and the Alpha Fighter under its cloth (#4362).
		...(rules.alphaHangar ? { alphaHangar: rules.alphaHangar.code.coveredHangar() } : {}),
		// ...and every flock of birds on its first perch (#3239).
		...(rules.birds ? { birds: rules.birds.code.flocksAtStart(rules.birds.at) } : {}),
		// The way in open again if a run starts beyond it (#2905), a retry too.
		...(rules.mesa ? { mesa: rules.mesa.code.mesaAtStart(rules.mesa) } : {}),
		// The beacon back on its shelf every run (#927), a retry too.
		...(rules.beacon ? { beacon: createBeacon() } : {}),
		// The hangar's lift up and its door shut every run (#1258), a retry too.
		...(rules.spacy ? { spacy: createLift() } : {}),
		// An empty wallet every run (#1616), a retry too: it carries over between waves only.
		...(rules.economy ? { wallet: createWallet() } : {}),
		// A third of the city's dolls out (#1822), the rest to come with the waves, a retry too.
		...(rules.economy && rules.dolls ? { dolls: { ...startDolls(rules.dolls), taken: [] } } : {})
	});
	// The opening on Earth (#2913): its waves wait for the town.
	if (rules.opening) return rules.opening.code.begun(run, rules, invidSeed);
	// Earth's waves begun (#2906), a retry too.
	const waves = rules.invid?.code.begun(run, rules, invidSeed) ?? run;
	// ...and the hive's guards about it (#4365), on a visit too.
	return rules.hive?.code.begun(waves, rules) ?? waves;
}

/**
 * The city's intruder as the run comes down into it. Loose in the city (#411),
 * it has gone on ahead (#499, guide/entry): out of lock range, out of sight
 * and earshot, found in a few blocks. The test start (#392, `'chase'`) and
 * `?roam=off` keep #226's lead-in, on the route `LEAD.ahead` metres on.
 */
function arrivingLead(
	rules: RunRules,
	arrival: Arrival,
	from: 'title' | 'deck' | 'arrival' | 'chase',
	tier: Tier | undefined,
	raid: Raid | null = null
): Lead {
	if (from !== 'arrival' || !rules.roam) return createLead(rules.lead!, arrival, tier);
	const end = pointAt(arrival.path, arrival.path.total);
	// Raids (#834): gone on to a random spot, not the same one every run.
	const spot = raid
		? raidEntrySpot(rules.roam.world, end, ENTRY.clear, ENTRY.height, raid.seed)
		: null;
	return entryLead(rules.roam, end, tier, ENTRY, spot);
}

/**
 * The first wave's lead with the pods on (#448): the tactical battlepod you
 * followed in, a walker once loose. Off, as it was.
 */
function podLead(lead: Lead, pods: PodTuning | null | undefined): Lead {
	if (!pods) return lead;
	const pod = { ...lead, role: lead.role ?? INTRUDER_ROLE };
	return pod.roam ? asWalker(pod, pods) : pod;
}

/** A run opening past the first wave (#447, `?wave=`, capture and debug): its intruder already down. */
function openingLead(lead: Lead, waves: WaveTuning | null): Lead {
	if (!waves?.start) return lead;
	return { ...lead, health: { ...lead.health, left: 0 } };
}

/** The hull the run collides with in this phase: the gear measures height over it (another player's too, #2501). */
export function gearGround(
	mission: MissionState,
	gear: NonNullable<RunRules['gear']>
): readonly Box[] | FloorIndex {
	const open = breachOpen(mission);
	const { index } = gear;
	if (!index) return open ? gear.ground.open : gear.ground.sealed;
	return 'below' in index ? index : open ? index.open : index.sealed;
}

/**
 * The gear after one step, from where the craft is now. Rails or not: it follows
 * the craft, over the hull the run collides with. It holds once the run has
 * ended, so the doors cannot open through the ending (#239 review).
 */
function nextGear(
	gear: GearState | null,
	craft: FlightState,
	mission: MissionState,
	rules: RunRules,
	mode: ModeState | null = null,
	before: Vec3 | null = null
): GearState | null {
	if (!gear || !rules.gear || !flying(mission)) return gear;
	// Away while Guardian's legs are down (#218): it stands on its feet. Over
	// the gear's own cycle, as if far above anything (#252 review).
	if (grounded(mode)) {
		const held = stepGear(gear, craft.speed, Infinity, STEP_MS, rules.gear.tuning);
		// Folding back to Fighter (#1850): the gear it puts away on the way out is no take-off retraction.
		return playerModeOf({ foot: null, mode }) === 'fighter' ? { ...held, quiet: true } : held;
	}
	const height = heightAbove(gearGround(mission, rules.gear), craft.position);
	// Its real speed this step (#2271): the gravity sink and any drift on top of the airspeed.
	const actual = before ? length(sub(craft.position, before)) / (STEP_MS / 1000) : craft.speed;
	const next = stepGear(gear, craft.speed, height, STEP_MS, rules.gear.tuning, actual);
	// Quiet holds through the transform's own gear cycle (#1850 review): until the
	// gear is stowed again (the step it flips up included), and no longer once
	// it is fully down or the craft heads for another form, so a real landing,
	// take-off or Fighter -> Guardian press keeps its sound.
	const heading = mode?.form ?? 'fighter';
	const keep =
		gear.quiet &&
		heading === 'fighter' &&
		next.extension < 1 &&
		(next.down || gear.down || next.extension > 0);
	return keep ? { ...next, quiet: true } : next;
}

const onRails = (run: Run) => run.intro !== null && run.intro.phase !== 'flight';
/** Whether a cutscene has the player as they are now: what a card raised over it uncovers playing (#4500). */
export const inCutscene = (run: Run): boolean =>
	arriving(run) || (!!run.opening && run.opening.phase !== 'yard');
/** Flight and collision freeze with the run, so a craft on the hull cannot shake through the ending. */
export const flying = (mission: MissionState) => mission.phase !== 'ended';
const breachOpen = (mission: MissionState) => mission.phase === 'entry' || mission.opened;
/** What the craft collides with this step: the hull, and the wreckage blown out of it (#2456). */
function hullNow(mission: MissionState, rules: RunRules): Graze {
	const { openedMs } = mission;
	const hull = breachOpen(mission) ? rules.hull.open : rules.hull.sealed;
	if (!rules.wreck || openedMs === null) return hull;
	return withWreck(hull, openedMs + STEP_MS, rules.graze);
}

/**
 * Which of the player's samples the next `stepRun` reads (#835): the stick
 * (`intent` and `foot`, each read once, and stateful on the device) only off
 * the deck's rails; the cutscene skip only under a cutscene. The client of the
 * local server (core/net) samples by this, so the toggled loop reads the
 * devices exactly as the direct loop does. Mirrors `stepRun`'s branches: a
 * branch that reads input differently changes this too.
 */
export function stepReads(run: Run, rules: RunRules): { stick: boolean; skip: boolean } {
	// The biome card (#2426) reads nothing: presses wait in the latch for the run.
	if (cardHolds(run.card ?? null)) return { stick: false, skip: false };
	// Frozen reads the skip too, so none banks up under MIA (#1564).
	if (run.death.mia || run.waves?.quit || victorious(run.waves, rules.waves))
		return { stick: true, skip: true };
	if (rules.raid && raidCut(run.raid, rules)) return { stick: true, skip: true };
	const cut = rules.beacon?.cut;
	if (cut && cutWatching(run.beacon, run.clock, cut.tuning, rules.beacon!.tuning))
		return { stick: true, skip: true };
	// The punch-in cut (#1483): held as the others, any press skips it.
	if (windowCutOn(run.windowCut, run.clock)) return { stick: true, skip: true };
	// ...and the opening on Earth (#2913), but for the yard.
	if (rules.opening && run.opening && run.opening.phase !== 'yard')
		return { stick: true, skip: true };
	// Driving (#810) reads the on-foot stick as the pilot's own step does, its sprint the
	// boost (#1393, held, in the stick's sample), and gets in and out on the Use (#1383):
	// no branch of its own, so the stick off the rails as ever.
	return { stick: !onRails(run), skip: false };
}

export function stepRun(run: Run, input: RunInput, rules: RunRules): RunStep {
	// The biome card (#1756, #2426): the player's black, then its fade. Only the card
	// steps: the clock, the waves and every foe wait, and no input is read.
	// Over a cutscene the fade does not hold it (#4500): the card steps, and the run with it.
	if (run.card && run.card.phase !== 'open') {
		const carded = { ...run, card: stepRunCard(run.card) };
		if (cardHolds(run.card)) return { run: carded, contact: null, hit: null, held: 'card' };
		run = carded;
	}
	// The city as this run left it (#2425): the boxes gone from it, the posts down.
	rules.street?.stand(run.street, run.clock);
	rules.ruins?.stand(run.ruins, run.clock);
	rules.garages?.stand(run.garages, run.clock);
	rules.mesa?.stand(run.mesa);
	const alpha = rules.alphaHangar;
	alpha?.flight.stand(alpha.at, run.alphaHangar);
	// The buttons that tap and hold (#2430): no time passes for them on the deck's rails.
	const dtMs = stepReads(run, rules).stick ? STEP_MS : 0;
	const timed = timedInput(run.presses, input, dtMs, !!rules.useAtOnce);
	const step = pressesLeft(stepped(run, timed.input, rules), timed.left());
	// What the pilot walked into or a hand closed on (#2425), on every path the step took.
	const picked = step.over ? step : pickedUp(step, rules);
	// Everything that hit the street this step has happened: it breaks (#2425).
	const broken = rules.street ? rules.street.step(run, picked, rules) : picked;
	// ...and the gun's rounds the panes and the moved cars they reached, now the trees have
	// stopped theirs (#2581, #2723).
	// ...then the blasts, the street's cars' with them (#2882).
	const shot = blastsOnMoved(gunOnMoved(gunBroken(broken, rules), rules), rules);
	// ...and the buildings take theirs, the street's blasts with it, and come down (#454).
	const felled = rules.ruins ? rules.ruins.step(run, shot, rules) : shot;
	// ...on a Cyclone left against one, too (#2902).
	const crushed = rules.garages?.code.cycloneCrushed(felled, rules) ?? felled;
	// ...and on its rider, who takes it with them (#4467).
	const fallen = rules.garages?.code.cycloneWithRider(run, crushed, rules) ?? crushed;
	// ...and last the glass, from all of it (#363).
	const shattered = rules.glass ? rules.glass.step(run, fallen, rules) : fallen;
	// What all of that sets off next (#2901).
	const mined = minesShaken(shattered, rules);
	const cracked = rules.hive?.code.struck(mined, rules) ?? mined;
	const shaken = rules.pumps?.code.pumpsStruck(cracked, rules) ?? cracked;
	// The doors swing off whoever is at one (#3366), everybody standing where the step leaves them.
	const swung = rules.swingDoors?.code.swung(run, shaken, rules) ?? shaken;
	// A Shock Trooper under the ground feels every mine and car that went off (#3425).
	const felt = rules.scouts?.troopers?.blown(swung) ?? swung;
	// The birds go up from any of it (#3239), last: nothing in the step answers to them.
	const startled = rules.birds?.code.startled(felt, rules) ?? felt;
	// What each Scout did, whatever made it (#3433), and every armed Invid weapon charge/cancel/shot (#3747).
	const withActs = acted(run.scouts, startled);
	const weaponShots = (withActs.invidWeapons ?? []).filter(
		(e): e is InvidWeaponFire => e.kind === 'fire'
	);
	const invidWeapons = invidWeaponEvents(run.scouts, withActs.run.scouts, weaponShots);
	let withWeapons: RunStep = withActs;
	if (invidWeapons.length) withWeapons = { ...withActs, invidWeapons };
	else if (withActs.invidWeapons) {
		const { invidWeapons: _, ...rest } = withActs;
		void _;
		withWeapons = rest;
	}
	// ...every blow that hurt one of them (#4333), and whether any is noticing the pilot on foot (#3468).
	const told = missionTold(noticedStep(downed(run, struckTold(withWeapons), rules)), rules);
	// ...and the tank the Dev section keeps full (#4044, debug).
	const kept = told.run.fullTank ? { ...told, run: keptFull(told.run) } : told;
	// ...and what the hands of the pilot on foot are at (#4083), and their body does for the glass and the blasts of it (#4082).
	const done = reacts(works(kept, rules), rules);
	// ...and last, once nothing more can happen in it, what the Invid could sense of it all (#4052).
	return rules.scouts?.colony?.code.sealed(run, done, rules) ?? done;
}

/** `step` with the gas pumps due to (#4019) gone up. */
const gasGoes = (step: RunStep, rules: RunRules): RunStep =>
	rules.pumps?.code.pumpsGo(step, rules) ?? step;

/** Whether the hand blaster is up: a shot not long ago. */
const blasterUp = (blaster: Blaster | undefined, rules: RunRules): boolean =>
	!!rules.blaster && !!rules.foot?.code.blasterOut(blaster, rules.blaster);

/** `step` with what its pilot on foot has their hands at (#4083, onfoot/handJobCauses). */
const works = (step: RunStep, rules: RunRules): RunStep =>
	rules.foot?.code.atWork(step, rules, () => fillerBeside(step.run, rules)) ?? step;

/** `step` with what its pilot on foot reacts to in it (#4082, onfoot/reactionCauses). */
function reacts(step: RunStep, rules: RunRules): RunStep {
	const { broken, blaster } = step.run;
	const open = broken?.length ? brokenSet(broken) : null;
	return rules.foot?.code.reacted(step, rules, blasterUp(blaster, rules), open) ?? step;
}

/**
 * The others of a tick hear what went off in each other's `steps` (#4082): `foot`,
 * flinching at it if it was close by and they had nothing else to do.
 */
export function flinchedAt(
	foot: Pilot,
	blaster: Blaster | undefined,
	steps: readonly RunStep[],
	rules: RunRules
): Pilot {
	const code = rules.foot?.code;
	return code?.flinched(foot, code.bangsOfAll(steps), blasterUp(blaster, rules)) ?? foot;
}

/** Mission text (#3829, core/nudge): the line due now, everything having moved. A player alone in space only. */
function missionTold(step: RunStep, rules: RunRules): RunStep {
	const { run } = step;
	if (!rules.nudge || !run.nudge || run.others) return step;
	// Earth's yard (#3830) has its own.
	if ('bike' in run.nudge) return rules.opening?.code.nudged(step, rules) ?? step;
	const { mission, death, autopilot, foot } = run;
	const nudge = stepNudge(
		run.nudge,
		{
			phase: mission.phase,
			phaseMs: mission.phaseMs,
			opened: mission.opened,
			player: run.craft.position,
			intruder: mission.intruder?.visible ? mission.intruder.position : null,
			wait: rules.mission.waitDistance,
			held: onRails(run) || !!autopilot || !!death.mia || !!foot,
			ship: mission.ship,
			clear: (from, to) => !rules.occluders || !ray(rules.occluders, from, to, 'lock')
		},
		STEP_MS
	);
	return nudge === run.nudge ? step : { ...step, run: { ...run, nudge } };
}

/**
 * Reports how far any live Invid is noticing the pilot on foot this step
 * (#3468, earth/noticed) on the fixed sim tick, without changing rules or state.
 */
function noticedStep(step: RunStep): RunStep {
	const { run } = step;
	if (!run.scouts?.length || run.drive || run.death.mia || playerModeOf(run) !== 'foot')
		return step;
	const level = noticing(run.scouts);
	return level > 0 ? { ...step, noticed: level } : step;
}

/**
 * A player lost this step in a world of several (#2424; multiplayer spec
 * section 7.4): what they held drops where they are, for the others, but a
 * beacon they bought goes home (#1688), and the wave they are out for is
 * noted. A player alone keeps it: their run is over.
 */
function downed(was: Run, step: RunStep, rules: RunRules): RunStep {
	const { mia } = step.run.death;
	if (!was.others || !mia || was.death.mia) return step;
	const run = handsEmptied(boughtGoesHome(step.run, rules), rules);
	const { waves, death } = run;
	return {
		...step,
		run: {
			...run,
			...(waves ? { death: { ...death, mia: { ...mia, wave: waves.index } } } : {})
		}
	};
}

/** `step` with what is left of the player's two timed buttons (#2430). */
function pressesLeft(step: RunStep, presses: PressTimers | undefined): RunStep {
	return step.run.presses === presses
		? step
		: { ...step, run: { ...noPresses(step.run), ...(presses ? { presses } : {}) } };
}

/** `run` with its buttons let go (#2430): a press half held is no tap and no hold after it. */
export function noPresses(run: Run): Run {
	if (!run.presses) return run;
	const out: { -readonly [K in keyof Run]: Run[K] } = { ...run };
	delete out.presses;
	return out;
}

/** Nobody else: a player alone, their part stepped apart from the world. */
const NOBODY: Others = { onFoot: [], racks: [] };

/**
 * One player's own part of a tick (#2429; multiplayer spec sections 4.2 and
 * 4.7): `stepRun` with the world's part left out, by the same rules in the
 * same order. The foes, the waves, the strike, the trams' doors and all that
 * lies about stay as `run` has them; what this player does to them (a round
 * that lands, a supply taken, a wall brought down) is done.
 *
 * `stepWorld` runs it for everyone after the first, `run` being the world
 * after the tick with its clock and its trains' holds a tick back, and `holds`
 * the trains' after it. A page predicts its own player with it, on its latest
 * view of the world.
 */
export function stepPlayer(
	run: Run,
	input: RunInput,
	rules: RunRules,
	holds: Run['tramHolds'] = doorHolds(run, rules),
	/** What the foes fired as the world moved (#3031). Absent: nothing, or a page's own guess, which knows of none. */
	fire?: FoeFire
): RunStep {
	const { others } = run;
	const worldMoved = { holds, ...(fire ? { fire } : {}) };
	const view: Run = { ...run, others: { ...(others ?? NOBODY), worldMoved } };
	const step = stepRun(view, input, rules);
	const after: { -readonly [K in keyof Run]: Run[K] } = { ...step.run };
	delete after.others;
	return { ...step, run: others ? { ...after, others } : after };
}

/** The step, all but its pickups (`stepRun`). */
function stepped(run: Run, input: RunInput, rules: RunRules): RunStep {
	// Every foe carries its id before anything saves a reference to it (#1540).
	run = stampFoes(run);
	// The run over (#1590): said once, then held as below.
	if (overNow(run)) {
		// With what died in its last step (#4219).
		run = rules.invid?.code.lastCounted(run) ?? run;
		const over = overNow(run)!;
		const ended = { ...run, waves: { ...run.waves!, over: over.why, phaseMs: 0 } };
		const still = frozen(ended, input);
		// End run's clock holds from its first step (#4466); MIA's runs on.
		const held = clockHeld(ended, rules) ? { ...still, clock: run.clock } : still;
		return { run: held, contact: null, hit: null, over };
	}
	// MIA (#441), the victory stamp down (#447), or End run (#1590): the world holds still.
	if (run.death.mia || run.waves?.quit || victorious(run.waves, rules.waves)) {
		const still = frozen(run, input);
		// Under the stamp the clock holds too (#3204).
		return {
			run: clockHeld(run, rules) ? { ...still, clock: run.clock } : still,
			contact: null,
			hit: null
		};
	}
	// A raid's cutscene (#834): the player held, the wave flying in, guns quiet. A world that
	// plays no cut scenes (#1599) plays the same arrival on in play, nobody held.
	if (rules.raid && raidCut(run.raid, rules)) return watchRaid(run, input, rules);
	// Unwatched (#1599), the beacon's strike still waits the arrival out, as under the cut.
	if (rules.raid && raidWatching(run.raid)) run = strikeWaits(run);
	// The Destroid's cutscene (#1030): the player held, the foes held, the strike playing out.
	if (strikeCutOn(run, rules)) return watchCut(run, input, rules);
	// The punch-in cut (#1483): the world held, the reach playing out, any press skips.
	if (windowCutOn(run.windowCut, run.clock)) return watchWindowCut(run, input, rules);
	// The opening on Earth (#2913): the player held for the landing, the engine and the turn.
	const opening = rules.opening?.code.cutStep(run, input, rules);
	if (opening) return opening;
	// Where the pilot is (#1763), and what that place allows: no weapon fires where it says not (#1731).
	if (rules.places) ({ run, input } = placed(run, input, rules));
	// The Earth rider mends (#4072), on foot, riding or in armour, before anything can hurt them again.
	run = healed(run, STEP_MS);
	// In a Shock Trooper's claw, or thrown (#4073): every press is the struggle's.
	({ run, input } = rules.scouts?.troopers?.gripped(run, input) ?? { run, input });
	// Rolling (#4093), a press is nothing, now or once they are up.
	const { foot: rider } = run;
	if (rider?.tumble) {
		const { input: quiet, tapOwed } = pressless(input, !!run.tapOwed);
		[run, input] = [owing(run, tapOwed), quiet];
	}
	const was = run;
	// An item left lying too long goes home (#924, #925).
	const moveWorld = !worldDone(run);
	if (moveWorld) run = cellsTurnUp(itemsGoHome(run, rules), rules);
	const sight = input.aim?.() ?? null;
	const zoom = input.zoom?.();
	const knocked = unknock(run, rules);
	const holds = doorHolds(run, rules);
	// In the Alpha Fighter (#4473), its step is the pilot's.
	const alpha = rules.alphaHangar?.flight;
	const jet = alpha?.inAlpha(run) ? alpha : null;
	const moved = jet
		? jet.flown(knocked, input, rules)
		: skidded(stepBody(knocked, input, rules, sight, holds), rules);
	const looks = looked({ ...moved, run: withHolds(moved.run, holds) }, input, rules, sight);
	// The hangar's lift (#1258): its door, lights and deck, on where the machine now stands.
	const body = rules.spacy ? spacyStep(looks, input, rules) : looks;
	// The foes see the run's broken glass (#1391): their rounds fly in through it.
	const glazed = glassRules(body.run, rules);
	// In a shared world they move in one player's step a tick (#2429): in the rest they stand as they are.
	const hunting = moveWorld ? hunted(body, rules) : body;
	const led =
		moveWorld && body.run.lead && rules.lead ? stepIntruder(hunting, rules.lead, glazed) : hunting;
	const ordered = moveWorld
		? talked(commanded(glassBroken(stepEscorts(led, glazed)), rules), knocked, rules)
		: firedOnParked(body, !!theirFire(run)?.parked?.includes(youOf(run)));
	// Every body has moved: one contact step (#971 S3), before anything fires.
	// ...and the green Rau's body and limbs follow its thrust (#2045), drawn only.
	// ...and the foes a Battloid has hold of are held, fly or come down (#2313).
	// ...and the car in a Battloid's hands is held, and hurled ones fly or come down (#2356).
	const escorted = carriedCars(
		grappledFoes(foesPosed(contactStep(ordered, run, knocked, rules), rules), rules),
		rules
	);
	// The Destroid's strike (#927), before the player's guns: its rounds land, then theirs.
	const step = rules.beacon
		? barraged(
				moveWorld ? strike(escorted, rules.beacon, rules, occludersOf(rules)) : escorted,
				was.beacon,
				rules.beacon
			)
		: escorted;
	// The foes' own rounds on each other (#2742), in the one step a tick that moved them.
	const crossed = moveWorld ? crossfired(step, rules) : step;
	// Both hands on a car (#2356): the gun and the missiles are quiet, as is the step that hurled it.
	// So in a grip (#2418): both hands on the foe, from the grab to the throw.
	// So under the Flowers of Life hallucination spell or recovery (#3713): combat is temporarily disabled.
	const armed =
		was.mode?.carry ||
		step.run.mode?.carry ||
		was.mode?.grip ||
		step.run.mode?.grip ||
		hallucinationDisarms(step.run.hallucination)
			? unarmed(input)
			: input;
	// The Cyclone's own guns, in armour (#2915).
	const suited = rules.drive?.code.armourFires(was, crossed, armed, rules, zoom) ?? crossed;
	const fought = scavenge(
		backblast(
			reckon(
				jet
					? jet.fires(suited, armed, rules)
					: launch(handShot(fire(suited, armed, rules, sight), armed, rules, zoom), armed, rules),
				rules
			),
			rules
		),
		rules
	);
	// The Earth town's Scouts (#2895), once everything that could hurt them has.
	// ...and the sandstorm (#2899) has turned round whoever went right into it.
	const turned = rules.storm ? stormed(fought, rules.storm) : fought;
	// ...and whoever is in the mesa's bend (#2905) is through it, and the way shut behind them.
	// (Not in the opening, #2913: on foot the tunnel goes nowhere.)
	const weathered = (!turned.run.opening && rules.mesa?.code.mesaStep(turned, rules)) || turned;
	// A cell thrown (#2900) flies, before the Scouts feel it.
	const thrown = (moveWorld && rules.decoy?.code.cellsFly(weathered, rules)) || weathered;
	// The pilot has moved: up against a Flower of Life (#3371), or clear of it,
	// and lingering in its shelter zone advances the hallucination spell (#3713).
	const brushed = rules.flowers?.code.brushes(thrown, rules) ?? thrown;
	const flown = rules.flowers?.code.hallucinate(brushed, rules) ?? brushed;
	// The Scouts walk, and set off the mines they come to (#2901), which a Soldier hears (#3424).
	const blasted = (s: RunStep) => rules.scouts?.soldiers?.blown(s) ?? s;
	// A killed Enforcer comes down on whoever is under it (#4461).
	const felled = (s: RunStep) => rules.scouts?.crush?.crushes(s, rules) ?? s;
	const crushed = (s: RunStep) =>
		rules.scouts?.crush?.crushReach(s, theirFire(run)?.fell ?? [], rules) ?? s;
	// What the Invid did to this player in another's step, with a jet up (#4364).
	const struck = (s: RunStep) =>
		rules.alphaHangar?.air?.reached(s, theirFire(run)?.blows ?? [], rules) ?? s;
	// In the opening (#2913) they walk its rounds.
	const stalked = !moveWorld
		? struck(
				crushed(rules.pumps?.code.pumpsReach(flown, theirFire(run)?.pumps ?? [], rules) ?? flown)
			)
		: rules.opening && flown.run.opening
			? rules.opening.code.yardStep(flown, rules)
			: blasted(
					gasGoes(
						minesGo(felled(scouted(hived(flown, rules), rules, bodyAt(was))), rules, was.clock),
						rules
					)
				);
	// Every foe reports what it did (#971 S4), before the waves move on.
	const done = roofDollReach(
		shop(advanceWaves(reported(body.run, stalked, rules), rules), input, rules),
		rules
	);
	const calmed = steady(done, rules);
	const sung = rules.cassette ? song(calmed, rules.cassette) : calmed;
	const heard = rules.roam?.alert ? { ...sung, run: sounded(sung, rules) } : sung;
	// What the dropped items lay on may have moved off (#1681): they rest on what is under them now.
	// ...and the Protoculture near enough to the pilot comes to them (#3436).
	// The boost wake (#2403) last: the fighter's whole move this step is known.
	return wakeBehind(
		was,
		gathered(
			settleLying(
				gearCued(
					was,
					gearStowed(
						bikeLost(
							was,
							lostWithCar(
								was,
								carFuses(
									flewBy(
										acquired(was, alarmed(was, movedStruck(heard, rules), rules), rules, body.run),
										rules
									),
									rules
								),
								rules
							),
							rules
						)
					)
				),
				rules
			),
			rules
		),
		rules
	);
}

/** Earth's Protoculture coming to the pilot (#3436, earth/pickupStep); the same step anywhere else. */
const gathered = (step: RunStep, rules: RunRules): RunStep =>
	scrapped(rules.cells && step.run.cells ? gather(step, rules) : step, rules);

/** ...and its scrap (#3438, earth/scrapStep). */
const scrapped = (step: RunStep, rules: RunRules): RunStep =>
	atHangarStep(rules.scrap?.code.scrapStep(step, rules) ?? step, rules);

/** ...and what stirs in the Alpha Fighter's hangar (#4362, earth/alphaHangarStep). */
const atHangarStep = (step: RunStep, rules: RunRules): RunStep =>
	rules.alphaHangar?.code.hangarStep(rules.alphaHangar.flight.settled(step), rules) ?? step;

/** The Cyclone lost this step (#2902, earth/garageStep), with its rider or without; the same step where there are no garages. */
const bikeLost = (was: Run, step: RunStep, rules: RunRules): RunStep =>
	rules.garages?.code.cycloneLost(was, rules.drive?.code.armourHurt(was, step) ?? step, rules) ??
	step;

/**
 * The boost wake (#2403, city/boostWake): while the fighter is on the
 * afterburner, in Fighter, flying (not on foot nor in a car), its path this
 * step lays wake points; those due by the run's clock are said in the step
 * for the city's glass. Points laid still come due after the burner is off.
 */
function wakeBehind(was: Run, step: RunStep, rules: RunRules): RunStep {
	const wake = rules.boostWake;
	if (!wake) return step;
	const { run } = step;
	// In Fighter, wings out (not mid-transform), the pilot in the cockpit on both ends of the step.
	const fighter =
		playerModeOf(run) === 'fighter' && playerModeOf(was) === 'fighter' && !run.mode?.progress;
	const live = run.boost && fighter && !run.drive && !was.drive;
	const state = run.boostWake ?? NO_WAKE;
	if (!live && !state.pending.length && !state.carry) return step;
	const next = stepBoostWake(state, was.craft.position, run.craft.position, live, run.clock, wake);
	const moved = next.state === state ? run : { ...run, boostWake: next.state };
	if (!next.due.length) return moved === run ? step : { ...step, run: moved };
	return { ...step, run: moved, boostWake: next.due };
}

/**
 * A car that is already a wreck (#1404): blown (#1853). An emptied car burns
 * for CAR_FUSE (12 s) first (`carFuses`), still a car, and the pilot can get out.
 */
export function wrecked(d: Pick<Drive, 'blown'>): boolean {
	return !!d.blown;
}

/**
 * The cars' fuses (#1853, drive/fuse): after the whole step, so every hit that
 * emptied a car this step (a crash, a ram, a foe's round, a burst on a moved
 * car) lights its fuse on this step's clock, and a fuse that has burnt down
 * blows its car: the driven one and each moved one, by one rule. A blown car
 * with the pilot in it is lost with them (`lostWithCar`, just after). Each
 * blast is booked in `carBlasts` for the ear and the eye.
 */
export function carFuses(step: RunStep, rules: RunRules): RunStep {
	const kit = rules.drive;
	const { run } = step;
	if (!kit || (!run.drive && !run.cars?.length)) return step;
	// In a shared world (#2429) a car somebody has burns in its driver's step alone: the
	// record of it here, and a passenger's own, follow (`rideAlong`).
	const mine = run.others && run.drive?.drivenBy !== undefined ? null : run.drive;
	const theirs = run.others ? (c: MovedCar) => c.drivenBy !== undefined : undefined;
	const f = kit.code.stepFuses(mine, run.cars, run.clock, undefined, theirs);
	if (!f.lit.length && !f.blew.length) return step;
	const next: Run = {
		...run,
		...(f.drive ? { drive: f.drive } : {}),
		...(f.cars ? { cars: f.cars } : {})
	};
	return f.blew.length ? { ...step, run: next, carBlasts: f.blew } : { ...step, run: next };
}

/**
 * The pilot lost with the car (#1404, David 2026-12-14: "if the car you're in
 * gets destroyed, the player is MIA"). Whatever destroyed the car the pilot
 * sat in this step, in either seat (#1333): a crash, a ram into another car
 * (drive/impact), or the foes' fire (`applyHit`), the pilot is MIA where the
 * car stands, on the same step, as a fatal hit on foot is. Read off the car's
 * record, once the whole step has run: it was not a wreck when the step began,
 * and is one now. Only with death's rules on, as every MIA. `drive.lost` says
 * it for the ear and the eye; the HUD and the MIA screen go on `death.mia`.
 */
export function lostWithCar(was: Run, step: RunStep, rules: RunRules): RunStep {
	const a = was.drive;
	const b = step.run.drive;
	if (!rules.death || !a || !b || a.id !== b.id || wrecked(a) || !wrecked(b)) return step;
	if (step.run.death.mia) return step;
	// A death in the won window cancels the win (#1570): the waves ran before this, so a
	// stamp that landed on this very step is taken back (#1585); MIA freezes the waves after.
	const w = step.run.waves;
	const late =
		w && rules.waves && victorious(w, rules.waves) && !victorious(was.waves, rules.waves);
	const waves = late ? { ...w, phaseMs: was.waves ? was.waves.phaseMs : 0 } : w;
	return {
		...step,
		run: applyHit(
			{ ...step.run, waves },
			{ victim: { kind: 'pilot' }, damage: 1, through: true },
			rules
		).run,
		drive: { ...step.drive, lost: true },
		death: { hull: !!step.death?.hull, mia: true }
	};
}

/** Each run's broken panes as a set, made once per list (#1391): the list only ever grows by a new one. */
const brokenSets = new WeakMap<readonly string[], ReadonlySet<string>>();

/**
 * `rules` with the run's broken glass handed to the foes (#1391, guide/roam
 * `RoamRules.broken`); `rules` itself with `foeGlass` off or nothing broken.
 */
function glassRules(run: Run, rules: RunRules): RunRules {
	const roam = rules.roam;
	const list = run.broken;
	if (!roam?.foeGlass || !list?.length) return rules;
	return { ...rules, roam: { ...roam, broken: brokenSet(list) } };
}

export function brokenSet(list: readonly string[]): ReadonlySet<string> {
	let broken = brokenSets.get(list);
	if (!broken) {
		broken = new Set(list);
		brokenSets.set(list, broken);
	}
	return broken;
}

/**
 * The windows the player's gun meets (#2349, guide/glassRounds): the city's
 * panes and the run's broken ones, so a round flies through a building's
 * broken windows to a foe beyond. Null with `foeGlass` off (`?foeglass=off`,
 * the same sim switch the foes' rounds read), outside the city, or with no
 * glass broken: every building a solid box, as before.
 */
export function gunWindows(run: Run, rules: RunRules): Windows | null {
	const panes = rules.roam?.foeGlass ? rules.roam.world.panes : undefined;
	const list = run.broken;
	if (!panes || !list?.length) return null;
	return { panes, broken: brokenSet(list) };
}

/**
 * `run.broken` with `ids` added, the new ones only, in order; `run` itself if
 * none is new. The one way a pane breaks, whatever broke it (city/glassSim).
 */
export function withBroken(run: Run, ids: readonly string[]): Run {
	if (!ids.length) return run;
	const had = run.broken ?? [];
	const seen = new Set(had);
	const added = ids.filter((id) => !seen.has(id) && (seen.add(id), true));
	return added.length ? { ...run, broken: [...had, ...added] } : run;
}

/** The panes the foes' rounds broke this step (#1391): each round that stopped on intact glass. */
function glassBroken(step: RunStep): RunStep {
	const shots = step.intruderFire?.shots;
	if (!shots?.length) return step;
	const ids: string[] = [];
	for (const s of shots) if (s.pane) ids.push(s.pane);
	const run = withBroken(step.run, ids);
	return run === step.run ? step : { ...step, run };
}

/**
 * The panes the player's gun broke this step (#1391): each round that landed
 * on a building's glass, so a foe's round flies in where the player's broke it.
 * After the street's step: a round a tree stopped (`Shot.tree`) breaks no pane
 * behind it (#2581).
 */
function gunBroken(step: RunStep, rules: RunRules): RunStep {
	const gun = step.gun;
	const panes = rules.roam?.foeGlass ? rules.roam.world.panes : undefined;
	if (!panes || !gun?.from || !gun.shots.length) return step;
	const fallen = rules.roam?.world.occluders.world.fallen;
	const ids: string[] = [];
	for (const shot of gun.shots) {
		if (shot.lands !== 'world' || shot.tree) continue;
		// A pane struck from inside, through a broken one (#2349): the gun says which.
		if (shot.pane) {
			ids.push(shot.pane);
			continue;
		}
		const pane = paneAt(panes, shot.to, sub(shot.to, gun.from));
		if (!pane) continue;
		// A fallen building's rubble holds no glass (#3636).
		const building = Number.parseInt(pane.id, 10);
		if (rules.ruins?.fallen(building) || fallen?.has(building)) continue;
		ids.push(pane.id);
	}
	const run = withBroken(step.run, ids);
	return run === step.run ? step : { ...step, run };
}

/**
 * The fly-by (#1382, flight/flyby): the fighter, flown by the player, going
 * fast past a building's side. Read from where the step left the craft, on the
 * fixed tick; the whoosh only answers `step.flyby`.
 */
function flewBy(step: RunStep, rules: RunRules): RunStep {
	const { run } = step;
	const was = run.flyby ?? FLYBY_IDLE;
	const world = occludersOf(rules);
	const flying =
		!!world &&
		playerModeOf(run) === 'fighter' &&
		(run.mode?.progress ?? 0) === 0 &&
		!run.drive &&
		!run.autopilot &&
		!run.death.mia;
	const p = run.craft.position;
	const walls = flying
		? boxesNear(world, p.x, p.z, FLYBY.leave, LAYER.BUILDING).map((e) => e.box)
		: [];
	const next = stepFlyby(was, run.craft, flying, walls, STEP_MS);
	if (!next.pass && next.state.armed === was.armed && !run.flyby && next.state.sinceMs === null)
		return step;
	const moved = { ...step, run: { ...run, flyby: next.state } };
	return next.pass ? { ...moved, flyby: next.pass } : moved;
}

/**
 * The cars the player moved and left (#810, drive/fire), under this step's
 * fire as a parked car is (#479): the player's missiles at their share, the
 * dumbfire whole, the foe's rounds and shells; the gun's own rounds and the
 * street's blasts are booked later in the step (`gunOnMoved`,
 * `blastsOnMoved`). Booked when fired, worn off the car when they land.
 */
export function movedStruck(step: RunStep, rules: RunRules): RunStep {
	const kit = rules.drive;
	const { run } = step;
	if (!kit || (!run.cars?.length && !run.carStrikes?.length)) return step;
	const rounds: CarRound[] = [];
	const bursts: CarBurst[] = [];
	const fire = kit.code.CAR_FIRE;
	for (const burst of step.missiles?.bursts ?? [])
		if (burst.dumb) bursts.push({ at: burst.at, reach: fire.dumbReach, damage: fire.dumbDamage });
		else if (!burst.onTarget)
			bursts.push({
				at: burst.at,
				reach: fire.burstReach,
				damage: fire.burstDamage * VERITECH.missile
			});
	// The Cyclone's own, in armour (#3275): as the Veritech's, on a parked car too (city/street).
	for (const { at, onTarget } of step.armour?.bursts ?? [])
		if (!onTarget)
			bursts.push({
				at,
				reach: fire.burstReach,
				damage: fire.burstDamage * VERITECH.missile
			});
	for (const shot of step.intruderFire?.shots ?? [])
		rounds.push({ from: shot.from, to: shot.to, travelMs: shot.travelMs, damage: fire.foeRound });
	for (const at of step.intruderFire?.blasts ?? [])
		bursts.push({ at, reach: fire.burstReach, damage: fire.burstDamage });
	const booked = aimedAtMoved(run, kit, rounds, bursts);
	// The pilot's own stray bolt (#2902): a parked Cyclone feels it, where a car's steel does not.
	// Never the saddle gun's (#3278).
	const bolt = step.blaster?.saddle ? undefined : step.blaster?.shot;
	if (bolt?.lands === 'world')
		booked.push(
			...aimedAtMoved(run, kit, [{ ...bolt, damage: fire.foeRound }], []).filter(
				(s) => kit.tuning.classes[kit.cars[s.id]!.cls].bike
			)
		);
	const all = booked.length ? [...(run.carStrikes ?? []), ...booked] : (run.carStrikes ?? []);
	const landed = kit.code.landStrikes(run.cars, all, run.clock, run.drive?.id ?? null);
	if (!booked.length && !landed.struck.length) return step;
	const next: Run = {
		...run,
		...(landed.cars ? { cars: landed.cars } : {}),
		carStrikes: landed.pending
	};
	return landed.struck.length
		? { ...step, run: next, cars: [...(step.cars ?? []), ...landed.struck] }
		: { ...step, run: next };
}

/** The strikes `rounds` and `bursts` make on the cars the player moved and left (#810). */
function aimedAtMoved(
	run: Run,
	kit: NonNullable<RunRules['drive']>,
	rounds: readonly CarRound[],
	bursts: readonly CarBurst[]
): CarStrike[] {
	// The car in a Battloid's hands takes fire by the cone ahead (#2356, `carSoaks`), and one in the air none.
	const carried = run.mode?.carry?.car;
	const aimable =
		carried === undefined && !run.hurled?.length
			? run.cars
			: run.cars?.filter((c) => c.id !== carried && !run.hurled?.some((h) => h.car === c.id));
	return kit.code.aimAtCars(kit.cars, aimable, run.drive?.id ?? null, rounds, bursts, run.clock);
}

/**
 * The player's rounds on the cars they moved and left (#810), at their share,
 * from the gun's line, and the Cyclone's in armour from its own (#3275). After the street's step: a round a tree stopped ends
 * there and never reaches the car behind it (#2723), as a street car's (#480).
 * Booked here; `movedStruck` lands them on the steps after.
 */
export function gunOnMoved(step: RunStep, rules: RunRules): RunStep {
	const { run, gun } = step;
	if (!rules.drive || !run.cars?.length) return step;
	const from = gun?.from;
	const worn = step.armour?.shot;
	const rounds = [
		...(from ? gun.shots.map((shot) => ({ ...shot, from })) : []),
		...(worn ? [worn] : [])
	]
		.filter((shot) => shot.lands !== 'target')
		.map(({ from, to, travelMs }) => ({ from, to, travelMs, damage: VERITECH.round }));
	if (!rounds.length) return step;
	const booked = aimedAtMoved(run, rules.drive, rounds, []);
	if (!booked.length) return step;
	return { ...step, run: { ...run, carStrikes: [...(run.carStrikes ?? []), ...booked] } };
}

/**
 * The Destroid's rounds and the cars that blew, on the cars the player moved
 * and left (#2882), at a parked car's reach and weight (city/street): a round
 * lands as the dumbfire does, a blowing car as a missile burst. After the
 * street's step, on every path the step took: the strike lands under its own
 * cutscene too, and only now is it known which of the street's cars blew.
 * Booked here; `movedStruck` lands them on the steps after, once the cutscene
 * is over. A car that has blown takes no more, its own blast included.
 */
export function blastsOnMoved(step: RunStep, rules: RunRules): RunStep {
	const kit = rules.drive;
	const { run } = step;
	if (!kit || !run.cars?.length) return step;
	const fire = kit.code.CAR_FIRE;
	const blast = (at: Vec3, who?: InvidKind): CarBurst => ({
		at,
		reach: fire.burstReach,
		damage: fire.burstDamage,
		...(who ? { who } : {})
	});
	const bursts: CarBurst[] = [
		...(step.beacon?.landed ?? []).map((at) => ({
			at,
			reach: fire.dumbReach,
			damage: fire.dumbDamage
		})),
		...(step.carBlasts ?? []).map(({ at, who }) => blast({ x: at.x, y: at.y + 1, z: at.z }, who)),
		// A mine (#2901), its reach its own.
		...(step.mines?.blew ?? []).map((at) => ({
			...blast(at),
			reach: rules.mines!.tuning.vehicle
		})),
		...(step.street?.blasts ?? []).map(({ at, who }) => blast(at, who))
	];
	if (!bursts.length) return step;
	const blown = new Set(run.cars.filter((c) => c.blown).map((c) => c.id));
	const booked = aimedAtMoved(run, kit, [], bursts).filter((s) => !blown.has(s.id));
	if (!booked.length) return step;
	return { ...step, run: { ...run, carStrikes: [...(run.carStrikes ?? []), ...booked] } };
}

/** First contact (#266): the step the mission went from free flight to contact. */
function acquired(was: Run, step: RunStep, rules: RunRules, driven?: Run): RunStep {
	const first = firstContact(was.mission.phase, step.run.mission.phase)
		? { ...step, acquired: true as const }
		: step;
	return driven ? carStruck(driven, first, rules) : first;
}

/**
 * The driven car (#810) after the fight: hit by a foe's round or a blast since
 * its own step (`driven`, the run as the body left it), and whether that hit
 * killed it. The drive step only knows the deaths it caused (a crash); this
 * adds the rest, for the ear and the eye. A blow the Cyclone's armour takes is
 * no car hit (#3448): `armourHurt` tells that one, and it has its own sound.
 */
export function carStruck(driven: Run, step: RunStep, rules: Pick<RunRules, 'drive'>): RunStep {
	const a = driven.drive;
	const b = step.run.drive;
	if (!a || !b || a.id !== b.id || b.health >= a.health) return step;
	if (rules.drive?.code.inArmour(b)) return step;
	const died = b.dead && !a.dead;
	const was = step.drive ?? {};
	return {
		...step,
		drive: {
			...was,
			hit: true,
			...(died && was.step ? { step: { ...was.step, died: true } } : {}),
			...(died && !was.step ? { step: { slide: 0, died: true } } : {})
		}
	};
}

/** Whether a step from phase `before` to phase `after` is first contact (#266). */
export function firstContact(before: string, after: string): boolean {
	return before === 'free-flight' && after === 'contact';
}

/**
 * The damage warning (#1173, #1269, core/death/alarm): one clock for the craft,
 * whoever raised it. Every reason moves `alarmAt`; only the first after a quiet
 * gap sounds, so a burst plays it once.
 */
function alarmed(was: Run, step: RunStep, rules: RunRules): RunStep {
	if (!alarmCause(was, step.run, step, rules)) return step;
	const due = alarmDue(step.run);
	const run = { ...step.run, alarmAt: step.run.clock };
	return due ? { ...step, run, alarm: true } : { ...step, run };
}

/**
 * The bounces off the space intruder (#903): when the last hit was (one
 * contact counts once), the drift each carries off the other, and how far
 * the intruder is knocked off its own course, easing back.
 */
export interface RamState {
	/** Null before the first (#1979: JSON-safe). */
	readonly lastAt: number | null;
	readonly craftDrift: Vec3;
	readonly foeDrift: Vec3;
	readonly foeOffset: Vec3;
}

const STILL: Vec3 = { x: 0, y: 0, z: 0 };
const IDLE_RAM: RamState = {
	lastAt: null,
	craftDrift: STILL,
	foeDrift: STILL,
	foeOffset: STILL
};

/**
 * The run with the intruder back on its own course (#903): the mission steps
 * it from there, and `rammed` knocks it off again. The same run without a knock.
 */
function unknock(run: Run, rules: RunRules): Run {
	// Knocked already, by the step that moved it (#2429): it stays where that left it.
	if (worldDone(run)) return run;
	const offset = run.ram?.foeOffset;
	const intruder = run.mission.intruder;
	if (!rules.ram || !offset || !intruder || offset === STILL) return run;
	const position = sub(intruder.position, offset);
	return { ...run, mission: { ...run.mission, intruder: { ...intruder, position } } };
}

/** Who a body of the contact step is in the run. */
type BodyRef =
	| { readonly who: 'craft' }
	| { readonly who: 'pilot' }
	| { readonly who: 'foe'; readonly index: number }
	| { readonly who: 'intruder' }
	| { readonly who: 'supply'; readonly id: number };

/** The run's contact table (#971 S3): its own, or CONTACT; with no ram tuning, rams pass. */
function contactTable(rules: RunRules): ContactTable {
	const t = rules.contact ?? CONTACT;
	return rules.ram ? t : withoutRams(t);
}

const unrammed = new WeakMap<ContactTable, ContactTable>();
/** `t` with every `ram` cell passed: a run without the ram's tuning (#903: they pass through, as before). */
function withoutRams(t: ContactTable): ContactTable {
	let out = unrammed.get(t);
	if (!out) {
		const rows = {} as Record<BodyKind, Record<string, unknown>>;
		for (const a of KINDS) {
			const row: Record<string, unknown> = { ...t[a] };
			for (const b of KINDS) if (row[b] === 'ram') row[b] = { pass: 'no ram tuning' };
			rows[a] = row;
		}
		out = rows as unknown as ContactTable;
		unrammed.set(t, out);
	}
	return out;
}

/** The machine's kind as a body (#971 S3): parked with nobody in it, else by its form. */
function machineKind(run: Run): BodyKind {
	if (run.foot) return 'parked';
	const form = run.mode?.form;
	return form === 'battloid' ? 'battloid' : form === 'guardian' ? 'guardian' : 'fighter';
}

/** A foe's kind as a body: the model it wears. */
const foeKind = (foe: Lead, rules: RunRules): BodyKind => foeModel(foe, rules.pods);

/**
 * Every body of the run this step (#971 S3), with who each is: the machine
 * (flown, or parked), the pilot, every city foe up and in the city, the
 * space intruder in view, and the supplies still lying (#987). A scripted
 * move (the rails, the autopilot, the arrival's route, a spare on its lift)
 * has no body: nothing may push it off.
 */
export function bodiesOf(
	run: Run,
	before: Run,
	rules: RunRules
): { bodies: Body[]; refs: BodyRef[] } {
	const bodies: Body[] = [];
	const refs: BodyRef[] = [];
	const live = flying(run.mission) && !onRails(before) && !run.autopilot && !onRoute(run.arrival);
	const lifted = !!run.foot && rising(run.hangar, run.clock, rules.spare?.tuning);
	if (live && !lifted && !run.noMachine) {
		const kind = machineKind(run);
		const craft = run.craft;
		const g = rules.guardian;
		const walking = kind !== 'fighter' && run.mode && g && !g.space;
		const soles = walking
			? run.wheels
				? craft.position.y - wheelHeight(craft.orientation)
				: craft.position.y -
					tuningAt(g.tuning, run.mode!.stand, run.mode!.park, run.mode!.crouch ?? 0).footHeight
			: craft.position.y;
		const boxes =
			walking || (kind === 'parked' && run.mode && g)
				? machineSolids(craft, run.mode!, g!.tuning)
				: shapeOf(kind === 'parked' ? 'fighter' : kind, craft.position, headingOf(craft), soles);
		bodies.push({
			kind,
			at: craft.position,
			from: before.craft.position,
			boxes,
			base: soles,
			grounded: !!run.mode && (grounded(run.mode) || (kind === 'parked' && !!run.wheels))
		});
		refs.push({ who: 'craft' });
	}
	if (run.foot) {
		const at = run.foot.position;
		// Riding the tram (#932), the pilot is the rider: carried by the car, never pushed off it.
		const kind = run.tramRide ? 'rider' : 'pilot';
		bodies.push({
			kind,
			at,
			from: run.footBefore?.position ?? at,
			boxes: shapeOf(kind, at, run.foot.yaw),
			base: at.y,
			grounded: true
		});
		refs.push({ who: 'pilot' });
	}
	foesOf(run).forEach((foe, index) => {
		// In the Battloid's hands (#2355), no body: it would push the Battloid off it every step.
		if (!foe || inHands(foe)) return;
		const kind = foeKind(foe, rules);
		const stand = FOE_LOOKS[foeModel(foe, rules.pods)].stand ?? 0;
		bodies.push({
			kind,
			at: foe.position,
			from: foe.before,
			boxes: foeBody(foe, rules.pods),
			base: foe.position.y - stand,
			grounded: !!foe.walker?.grounded,
			// Falling in through the ceiling, or on the lead-in's route: where its script says.
			// Thrown (#2355), on its arc.
			scripted:
				!!foe.drop ||
				// By what shows of its mind: a page's prediction has no more (#2432).
				!tellOf(foe) ||
				foe.grappled?.phase === 'flying' ||
				(BODY_KINDS[kind].base === 'soles' && !foe.walker)
		});
		refs.push({ who: 'foe', index });
	});
	const intruder = run.mission.intruder;
	if (!rules.lead && intruder?.visible) {
		const at = intruder.position;
		bodies.push({
			kind: 'spaceIntruder',
			at,
			from: before.mission.intruder?.visible ? before.mission.intruder.position : at,
			boxes: shapeOf('spaceIntruder', at, 0),
			base: at.y
		});
		refs.push({ who: 'intruder' });
	}
	// The supplies still lying (#987): solid to the pilot, never moved.
	for (const s of run.supplies ?? []) {
		bodies.push(supplyAsBody(s));
		refs.push({ who: 'supply', id: s.id });
	}
	return { bodies, refs };
}

/** Whether `kind`'s row meets a foe of `foe`'s kind by its own old step (`own`, #953 under `?contact=off`). */
function ownsFoes(kind: BodyKind, rules: RunRules): (foe: Lead | null) => Lead | null {
	const t = contactTable(rules);
	return (foe) => (foe && owned(kind, foeKind(foe, rules), t) ? foe : null);
}

/**
 * The contact step (#971 S3, core/world/contact), once every body has moved
 * and before anything fires: every body pushed out of the world its row
 * meets and onto its floor, every pair that meets pushed apart, and a `ram`
 * pair that closed hard enough hits both, through `applyHit`. The space
 * intruder's bounce (#903) is carried as before: a drift on each, the
 * intruder knocked off its course and easing back onto it.
 */
/** The trams' places and solids a step ago and now (#1016), when they are solid; else null. */
function trainFrames(
	before: Run,
	run: Run,
	rules: RunRules
): { was: MoverFrame; now: MoverFrame } | null {
	const kit = rules.foot;
	const line = kit?.tram;
	if (!kit || !line || kit.tramRide === 'classic' || run.clock === before.clock) return null;
	const code = kit.code;
	return {
		was: code.tramFrame(line, before.clock / 1000, before.tramHolds ?? code.NO_HOLDS),
		now: code.tramFrame(line, run.clock / 1000, run.tramHolds ?? code.NO_HOLDS)
	};
}

/**
 * Whatever lies on a tram car's floor (#1016) goes with it: the supplies, and
 * the items the pilot put down (core/hand). The pilot is carried in their own
 * step (`trainsStep`), before their walls.
 */
function carryLying(run: Run, was: MoverFrame, now: MoverFrame, rules: RunRules): Run {
	const code = rules.foot!.code;
	let out = run;
	const supplies = run.supplies;
	if (supplies?.length) {
		const moved = supplies.map((s) => code.carry(was, now, s));
		if (moved.some((s, i) => s !== supplies[i])) out = { ...out, supplies: moved };
	}
	const hand = run.hand;
	if (hand?.dropped.length) {
		const moved = hand.dropped.map((d) => {
			const at = code.carry(was, now, d.at);
			return at === d.at ? d : { ...d, at };
		});
		if (moved.some((d, i) => d !== hand.dropped[i]))
			out = { ...out, hand: { ...hand, dropped: moved } };
	}
	return out;
}

function contactStep(step: RunStep, before: Run, knocked: Run, rules: RunRules): RunStep {
	const t = rules.ram;
	let { run } = step;
	const state = run.ram ?? IDLE_RAM;
	const dt = STEP_MS / 1000;
	const space = !rules.lead && !run.lead;
	const flown = !onRails(before) && flying(run.mission) && !run.autopilot && !run.foot;
	// The bounce's drifts fade, and the intruder eases back to its course (#903).
	const done = worldDone(run);
	let craftDrift = t && flown ? driftOn(state.craftDrift, STEP_MS, t) : STILL;
	let { foeDrift, foeOffset } = state;
	if (!done) {
		foeDrift = t ? driftOn(state.foeDrift, STEP_MS, t) : STILL;
		foeOffset = t
			? add(scale(state.foeOffset, decay(STEP_MS, t.returnTau)), scale(foeDrift, dt))
			: STILL;
	}
	const intruder = run.mission.intruder;
	if (space && t && intruder && !done)
		run = {
			...run,
			mission: {
				...run.mission,
				intruder: { ...intruder, position: add(intruder.position, foeOffset) }
			}
		};
	// The trams' cars (#1016): what lies in one rides with it, and they are the world too.
	const trains = trainFrames(before, run, rules);
	if (trains && !done) run = carryLying(run, trains.was, trains.now, rules);
	const { bodies, refs } = bodiesOf(run, before, rules);
	const table = contactTable(rules);
	const world = occludersOf(rules);
	const out = bodies.length
		? resolve(bodies, world, {
				table,
				...(t ? { restitution: t.restitution } : {}),
				...(trains ? { movers: trains.now } : {})
			})
		: null;
	// The world's bodies have met each other this tick already (#2429): only what met this player counts.
	const own = (i: number | null) => i !== null && ['craft', 'pilot'].includes(refs[i]!.who);
	const contacts = (out?.contacts ?? []).filter((c) => !done || own(c.a) || own(c.b));
	const met = (i: number) => !done || own(i) || contacts.some((c) => c.a === i || c.b === i);
	let hit = step.hit;
	let event: RunStep['ram'] = undefined;
	let lastAt = state.lastAt;
	let death: RunStep['death'] = step.death;
	if (out) {
		// Each body where the step put it.
		const foes = [...allFoes(run)];
		let foesMoved = false;
		refs.forEach((ref, i) => {
			if (!met(i)) return;
			const push = out.push[i]!;
			const kick = out.kick[i]!;
			const floor = out.floor[i] ?? null;
			const moved = push.x !== 0 || push.y !== 0 || push.z !== 0;
			switch (ref.who) {
				case 'craft':
					if (moved)
						run = { ...run, craft: { ...run.craft, position: add(run.craft.position, push) } };
					if (kick.x || kick.y || kick.z) craftDrift = add(craftDrift, kick);
					break;
				case 'pilot':
					if (moved && run.foot)
						run = { ...run, foot: { ...run.foot, position: add(run.foot.position, push) } };
					break;
				case 'intruder':
					if (moved || kick.x || kick.y || kick.z) {
						const i0 = run.mission.intruder!;
						foeOffset = add(foeOffset, push);
						foeDrift = add(foeDrift, kick);
						run = {
							...run,
							mission: { ...run.mission, intruder: { ...i0, position: add(i0.position, push) } }
						};
					}
					break;
				case 'foe': {
					const foe = foes[ref.index]!;
					// On its feet, it stands on what it found; in the air, it lands on it.
					const { position, walker } = settleFoe(foe.position, foe.walker, push, floor);
					if (position !== foe.position || walker !== foe.walker) {
						foes[ref.index] = { ...foe, position, ...(walker ? { walker } : {}) };
						foesMoved = true;
					}
					break;
				}
			}
		});
		if (foesMoved) run = withFoes(run, foes);
		// A ram that closed hard enough (#903), once a cooldown: both take it, through applyHit.
		for (const c of contacts) {
			if (c.what !== 'ram' || !t || c.b === null) continue;
			const craftAt = refs[c.a]!.who === 'craft' ? c.a : refs[c.b]!.who === 'craft' ? c.b : -1;
			if (craftAt < 0) continue;
			const other = refs[craftAt === c.a ? c.b : c.a]!;
			if (c.closing <= t.minClosing || run.clock - (lastAt ?? -Infinity) < t.cooldownMs - 1e-6)
				continue;
			lastAt = run.clock;
			const damage = ramDamage(c.closing, t);
			const weight = Math.min(1, c.closing / t.fullSpeed);
			const strength = hitStrength(c.closing);
			// Toward what it struck, from the craft.
			const toward = craftAt === c.a ? scale(c.normal, -1) : c.normal;
			let knock = t.knockDeg * weight;
			if (rules.shield) {
				const was = run.death;
				const struck = applyHit(
					run,
					{
						victim: { kind: 'machine' },
						damage: damage.craft,
						flare: { strength, direction: toward },
						source: c.point
					},
					rules
				);
				run = struck.run;
				if (struck.shield && (!hit || struck.shield.strength >= hit.strength)) hit = struck.shield;
				// Down, the hull takes it hard, as off the SDF-1.
				if (struck.shield?.down) knock = Math.max(knock, rules.shield.downKnockDeg);
				const hull = run.death.hits > was.hits;
				const mia = !!run.death.mia && !was.mia;
				if (hull || mia) death = { hull: hull || !!death?.hull, mia: mia || !!death?.mia };
			}
			run = {
				...run,
				craft: {
					...run.craft,
					orientation: knockNose(run.craft.orientation, toward, (knock * Math.PI) / 180)
				}
			};
			if (other.who !== 'intruder' && other.who !== 'foe') continue;
			const victim: Victim =
				other.who === 'intruder' ? { kind: 'intruder' } : foeVictim(run, other.index);
			const foeHit = applyHit(
				run,
				{ victim, damage: damage.foe, source: run.craft.position, by: youOf(run) },
				rules
			);
			run = foeHit.run;
			event = { at: c.point, strength, events: foeHit.events };
		}
	}
	const ram = t ? { lastAt, craftDrift, foeDrift, foeOffset } : run.ram;
	return {
		...step,
		run: {
			...run,
			// The mission stepped from the unknocked intruder; it is drawn from the knocked one.
			missionBefore:
				t && !done && run.missionBefore === knocked.mission ? before.mission : run.missionBefore,
			...(ram ? { ram } : {})
		},
		hit,
		...(contacts.length ? { contacts } : {}),
		...(event ? { ram: event } : {}),
		...(death ? { death } : {})
	};
}

type CassetteRules = NonNullable<RunRules['cassette']>;

/**
 * A building came down (#454): with the stereo's, the song cuts out
 * (core/cassette wreckBuilding), as a blast beside it would. Either shop's
 * before the song is played (#531): there will be none this run.
 */
export function buildingFell(run: Run, rules: RunRules, building: number): Run {
	// No new doll comes to it (#1822); those out already lie on its rubble.
	if (run.dolls) {
		const down = dollsDown(run.dolls, building);
		if (down !== run.dolls) run = { ...run, dolls: { ...run.dolls, ...down } };
	}
	// The beacon's shelf down with it still there (#927): no strike this run.
	const site = rules.beacon?.site;
	const shelf = run.beacon;
	if (shelf && site?.building === building) {
		if (run.hand && !run.hand.homesDown?.includes(building))
			run = { ...run, hand: { ...run.hand, homesDown: [...(run.hand.homesDown ?? []), building] } };
		if (shelf.phase === 'shelf') run = { ...run, beacon: { ...shelf, phase: 'spent' } };
	}
	const c = run.cassette;
	const sites = rules.cassette?.sites;
	if (!c || !sites) return run;
	// A record store down (#924): a disc lying out from it stays where it lies for good.
	if (
		run.hand &&
		sites.stores.some((s) => s.building === building) &&
		!run.hand.homesDown?.includes(building)
	)
		run = { ...run, hand: { ...run.hand, homesDown: [...(run.hand.homesDown ?? []), building] } };
	const next = wreckBuilding(c, sites, building);
	if (next === c) return run;
	// The playing boombox down: the song cuts out and the held wake (#450).
	if (c.phase === 'playing' && next.phase !== 'playing') run = { ...wakeHeld(run), cassette: next };
	else run = { ...run, cassette: next };
	if (next.phase !== 'silent') return run;
	// No song left (#1482: every source gone). A disc put down (#918) is no use: it goes too.
	if (run.hand) run = { ...run, hand: forget(run.hand, 'tape') };
	// A disc still carried leaves the hand: its tick goes with it (#1565).
	if (carriedHere(c)) run = spendProtoculture(run, rules);
	return run;
}

/**
 * `?at=song` (#786, capture and debug only): the song already playing, the
 * fighter held still over the street beside the stereo's shop looking at it,
 * and the wave's foes loose high over the street, to watch them come down
 * onto their feet before the shop. With the song run on (#892), the pods
 * stand at junctions blocks off instead, to watch them run the streets to it.
 * The run as it is without the cassette.
 */
export function stageSong(run: Run, rules: RunRules): Run {
	const c = rules.cassette;
	if (!c || !run.lead) return run;
	// The first radio shop's (#1482): the one the song plays from.
	const stereo = c.sites.stereos[0];
	if (!stereo) return run;
	const { door, out } = stereo;
	const spot = c.spots?.[0]?.[0] ?? holdPoint(stereo, 0, c.tuning);
	// Along the street, toward the middle of the city: the eye never ends up in the hold's wall.
	const way = -out.z * spot.x + out.x * spot.z > 0 ? -1 : 1;
	const along = { x: -out.z * way, y: 0, z: out.x * way };
	const eye = { x: spot.x + along.x * 75, y: 32, z: spot.z + along.z * 75 };
	const mid = { x: (door.a[0] + door.b[0]) / 2, y: 6, z: (door.a[1] + door.b[1]) / 2 };
	const look = sub(mid, eye);
	const n = length(look) || 1;
	const craft = {
		...run.craft,
		position: eye,
		orientation: lookRotation({ x: look.x / n, y: look.y / n, z: look.z / n }),
		speed: 0
	};
	// High over the street, each its own way off: loose, on its legs if it has them.
	const loose = (foe: Lead, k: number): Lead => {
		const off = (k - 1) * 40;
		const at = {
			x: spot.x - along.x * 60 + out.x * off,
			y: 120 + 15 * k,
			z: spot.z - along.z * 60 + out.z * off
		};
		const up = { ...foe, position: at, before: at, drop: null };
		const walker = asWalker(rules.roam ? startRoam(up, rules.roam, k) : up, rules.pods);
		// Running the streets (#892): on its feet at a junction blocks off, round the buildings.
		const from = c.streets && walker.walker ? songStart(c.streets, spot, c.tops, k) : null;
		if (!from || !walker.walker) return walker;
		const feet = { x: from.x, y: walker.walker.stand, z: from.z };
		return {
			...walker,
			position: feet,
			before: feet,
			walker: { ...walker.walker, grounded: true }
		};
	};
	return {
		...mapFoes(run, (f, k) => f && loose(f, k)),
		craft,
		craftBefore: craft,
		cassette: playDisc(takeDisc(run.cassette ?? createCassette(c.sites), 0), 0, run.clock, run.you)
	};
}

/** Every Zentraedi the song held wakes; a boss still reeling reels on. */
function wakeHeld(run: Run): Run {
	const freed = (foe: Lead | null) => (foe?.transfix?.state === 'held' ? wake(foe) : foe);
	return mapFoes(run, freed);
}

/**
 * The playing boombox destroyed (#450): beside a Zentraedi blowing up, by a
 * dumbfire, or with its building (core/cassette wreckBuilding). The song cuts
 * out and every Zentraedi it held wakes; a boss still reeling reels on.
 * Another disc in another boombox plays it again (#1482); with none left
 * (`songLeft`), there is no song this run.
 */
export function silenceStereo(run: Run): Run {
	if (run.cassette?.phase !== 'playing') return run;
	return { ...wakeHeld(run), cassette: stereoLost(run.cassette) };
}

/**
 * A new song put on (#1482): the Zentraedi the last one woke (its boombox
 * destroyed, or a hit) are themselves again, and this one can hold them.
 * A boss still reeling from the last reels on.
 */
function freshSong(run: Run): Run {
	const fresh = (foe: Lead | null) =>
		foe?.transfix?.state === 'woken' ? { ...foe, transfix: null } : foe;
	return mapFoes(run, fresh);
}

/**
 * The playing boombox destroyed by what blew up beside it this step (#450):
 * the song cuts out, and every held Zentraedi wakes. The same `step` if not.
 * On its own, as the Destroid's cutscene has it too (#3941).
 */
function songBlown(step: RunStep, { sites, tuning }: CassetteRules): RunStep {
	const { run } = step;
	const stereo = run.cassette?.phase === 'playing' ? playingStereo(run.cassette, sites) : null;
	if (!stereo) return step;
	const killed = (step.events ?? []).flatMap((e) => (e.kind === 'down' ? [e.at] : []));
	const dumbs = (step.missiles?.bursts ?? []).filter((b) => b.dumb).map((b) => b.at);
	if (!stereoBlown(stereo.at, killed, dumbs, tuning)) return step;
	const event = step.cassette ?? { taken: false, played: false, silenced: false };
	return { ...step, run: silenceStereo(run), cassette: { ...event, silenced: true } };
}

/**
 * Minmei's song (#450), last: the stereo destroyed by what blew up beside it
 * this step (the song cuts out, and every held Zentraedi wakes), or the song
 * played out in full (#1969, the same); else, while it plays and once it has
 * played alone its beat (#748), every Zentraedi in earshot this boombox has
 * never caught is held, each for its own rapture. The step the beat ends, the
 * nearest held is the cutscene's.
 */
function song(step: RunStep, rules: CassetteRules): RunStep {
	const blown = songBlown(step, rules);
	if (blown !== step) return blown;
	const { run } = step;
	const c = run.cassette;
	if (!c || c.phase !== 'playing') return step;
	const { sites, tuning } = rules;
	const playing = playingStereo(c, sites);
	if (!playing) return step;
	const stereo = playing.at;
	const on = c.on ?? 0;
	const spots = rules.spots?.[on] ?? [];
	const event = step.cassette ?? { taken: false, played: false, silenced: false };
	// The rest of it, once a tick (#2429).
	if (worldDone(run)) return step;
	// Played out in full (#1969): it stops, and every Zentraedi it still holds wakes.
	if (songDone(c, run.clock, tuning))
		return {
			...step,
			run: { ...wakeHeld(run), cassette: songEnded(c) },
			cassette: { ...event, ended: true }
		};
	// The song plays alone for its beat first (#748): nobody notices it yet.
	if (!beatOver(c, run.clock, tuning)) return step;
	// Each the song takes stands on the street at its own spot before the shop
	// (#786): the first no other held one stands at.
	const taken: Vec3[] = allFoes(run)
		.filter((f) => f?.transfix && f.transfix.state !== 'woken')
		.map((f) => f!.transfix!.hold);
	const take = (foe: Lead | null): Lead | null => {
		if (!foe || foe.transfix || foe.drop || !engaged(foe)) return foe;
		// In a Battloid's hands, thrown or stunned (#3203): it hears the song once it is up again.
		if (foe.grappled) return foe;
		// This boombox caught it once already (#1969): it is immune to it.
		if (caughtBefore(foe, on)) return foe;
		if (!hearsSong(foe.position, playing, tuning)) return foe;
		const feet = freeSpot(spots, taken, playing, tuning);
		taken.push(feet);
		const hold = standAt(foe, feet, tuning);
		// A pod on its legs runs there down the streets (#892): its way, once.
		const route =
			rules.streets && foe.walker && foe.role !== 'boss'
				? songRoute(rules.streets, foe.position, hold, rules.tops)
				: null;
		return transfix(foe, hold, rules.tops, tuning, route, on);
	};
	const taking = mapFoes(run, take);
	let cassette = c;
	if (beatEnds(c, run.clock, STEP_MS, tuning)) {
		// The cutscene's: the nearest the song took, the step its beat ends.
		const all = allFoes(taking);
		let best = -1;
		let gap = Infinity;
		all.forEach((foe, i) => {
			if (foe?.transfix?.state !== 'held' || foe.transfix.ms > 0) return;
			const d = length(sub(foe.position, stereo));
			if (d < gap) {
				gap = d;
				best = i;
			}
		});
		// Its subject by id (#1540): the cutscene outlives the step, and the slots shift.
		if (best >= 0)
			cassette = {
				...c,
				shot: { foe: idOf(all[best]!, best), eye: shotEye(all[best]!, tuning) }
			};
	}
	if (taking === run && cassette === c) return step;
	return {
		...step,
		run: { ...taking, cassette }
	};
}

/**
 * Every foe's events this step (#971 S4, core/body/report): its feet, its
 * health and its alert, read off each slot of `allFoes` before and after,
 * the lead and the wave's foes alike, whatever moved them. Added to the
 * `fire` events their guns already reported.
 */
function reported(before: Run, step: RunStep, rules: RunRules): RunStep {
	return withEvents(step, reportBodies(before, step.run, rules.pods, STEP_MS));
}

/** `step` with `events` added to its log. */
function withEvents(step: RunStep, events: readonly BodyEvent[]): RunStep {
	if (!events.length) return step;
	return { ...step, events: step.events ? [...step.events, ...events] : events };
}

/**
 * The boombox a held Zentraedi's spot `hold` stands before (#1482): the
 * nearest. Its spots are on the street at its door, and the radio shops
 * stand `spacing` apart, so it is never another's.
 */
function stereoOfHold(sites: CassetteSites, hold: Vec3): Vec3 {
	let best = hold;
	let gap = Infinity;
	for (const shop of sites.stereos) {
		const d = Math.hypot(shop.at.x - hold.x, shop.at.z - hold.z);
		if (d < gap) {
			gap = d;
			best = shop.at;
		}
	}
	return best;
}

/**
 * A Zentraedi in the song's hold, stepped (#450): held, or the boss reeling.
 * A boss that shakes it off comes back angrier: it has you, and its guns are cool.
 */
function held(foe: Lead, rules: RunRules, quarry: Quarry): Lead {
	const c = rules.cassette!;
	// A figure that stands as it flies (#1289, Miriya) is not stood up out of the armour's pitch.
	const pitched = FOE_LOOKS[foeModel(foe, rules.pods)].source.kind === 'craft';
	// Facing the boombox it was held by (#1482): the one its spot stands before.
	const out = stepHeld(foe, stereoOfHold(c.sites, foe.transfix!.hold), STEP_MS, c.tuning, pitched);
	if (foe.transfix?.state !== 'reeling' || out.transfix?.state !== 'woken' || !out.roam) return out;
	const alert = out.roam.alert;
	return {
		...out,
		roam: {
			...out.roam,
			ammo: 1,
			spent: false,
			waitMs: 0,
			...(alert
				? {
						alert: {
							...alert,
							state: 'spotted' as const,
							at: quarry.position,
							ms: 0,
							unseenMs: 0,
							seeMs: rules.roam?.alert?.spotMs ?? alert.seeMs
						}
					}
				: {})
		}
	};
}

/**
 * The context press on foot (#450, the Get out slot): takes the disc off
 * record store `spot.shop`'s shelf (its tick on every bar, #444) or puts it
 * in boombox `spot.shop` (the tick spent): any disc in any boombox (#1482).
 */
function useTape(
	step: RunStep,
	spot: Pick<CassetteSpot, 'offer' | 'shop'> | null,
	rules: RunRules
): RunStep {
	const { run } = step;
	const c = run.cassette;
	if (!spot || !c) return step;
	if (spot.offer === 'take') {
		const next = takeDisc(c, spot.shop);
		if (next === c) return step;
		const carried = collectProtoculture({ ...run, cassette: next }, rules, discTick(next));
		return { ...step, run: carried, cassette: { taken: true, played: false, silenced: false } };
	}
	// The disc goes in with its click (#881); the song, and its clock, start when that ends.
	const songAt = run.clock + (rules.cassette?.tuning.insertMs ?? 0);
	const next = playDisc(c, spot.shop, songAt, run.you);
	if (next === c) return step;
	const playing = spendProtoculture({ ...freshSong(run), cassette: next }, rules);
	return { ...step, run: playing, cassette: { taken: false, played: true, silenced: false } };
}

/**
 * `take` and `play`: Minmei's cassette (#450), on the same slot on foot.
 * `kit` and `repair`: a depot's repair kit (#620's word), and the hold that repairs (#446).
 * `reach`: Battloid reaches in through a window, a door or into rubble for a pickup (#701).
 * `inRepair`: `repair` within reach of the seat, where a tap gets in (#920).
 * `pick`: the pilot's hand (#918): pick up what lies at their feet; with the
 * hand full, the press swaps (#1254).
 */
/** What the Battloid's grapple did this step (#2313); `strain`: a press of the mash that did not yet win (#2355). */
export interface GrappleEvent {
	readonly kind: 'grab' | 'strain' | 'throw' | 'broke' | 'shoved';
	readonly at: Vec3;
}

/**
 * What the Battloid did with a car this step (#2356): lifted it, set it down,
 * hurled it, or let it fall (no longer a Battloid on its feet, the car blown).
 */
export interface CarryEvent {
	readonly kind: 'lift' | 'down' | 'hurl' | 'drop';
	readonly at: Vec3;
}

/** A foe brought down hard this step (#2313, #2355). */
export interface Slam {
	/** Where it came down. */
	readonly at: Vec3;
	/** Thrown into a building (#2355): where on its face, for the city's hit (the glass, the building's harm). */
	readonly wall?: Vec3;
	/** Knocked down by a thrown foe flying into it (#2355), where it stood. */
	readonly bowled?: true;
	/** Whose throw it was, in a world of several (#3033). */
	readonly by?: PlayerId;
}

export type UseOffer =
	| 'out'
	| 'in'
	| 'take'
	| 'play'
	| 'kit'
	| 'repair'
	| 'inRepair'
	| 'reach'
	// Battloid's grapple (#2313): a foe in front within arm's reach, and the mash once it has hold.
	| 'grab'
	| 'wrestle'
	// A car in front to lift (#2356), and the one in its hands to set down (Fire hurls it).
	| 'lift'
	| 'carry'
	| 'pick'
	| 'board'
	| 'alight'
	// The targeting beacon (#927): take it; on a roof, plant it; elsewhere, it says where.
	| 'beacon'
	| 'plant'
	| 'roof'
	// The U.N. Spacy hangar's lift (#1258): green at the street, a tap gets out and a hold rides
	// it down; green in the hall, a hold rides it up.
	| 'lower'
	| 'raise'
	// A mine in hand (#2901): a short hold plants it.
	| 'mine'
	// ...and off the back of the Cyclone (#4017), for as long as the Use is down.
	| 'dropMine'
	// A canister on the belt, or a pod in hand (#2900): a short hold throws it, with something at the pilot's feet for a tap or not.
	| 'throw'
	| 'pickThrow'
	// A ripe Flower of Life (#3227): a hold pulls its pod off, with something at the pilot's feet for a tap or not.
	| 'pull'
	| 'pickPull'
	// The Cyclone's tank (#3436): a hold pours in what the pilot carries, with something at their feet for a tap or not.
	| 'fill'
	| 'pickFill'
	// A shining part (#3438): a hold salvages it, with something at the pilot's feet for a tap or not.
	| 'salvage'
	| 'pickSalvage'
	// The Alpha Fighter in its hangar (#4362): a hold pulls its cloth off, then puts scrap into it; with none, it says so.
	| 'uncover'
	| 'mendAlpha'
	// ...with something at the pilot's feet for a tap (#4468).
	| 'pickUncover'
	| 'pickMend'
	| 'mendShort'
	// The repaired jet (#4368): a hold makes the part the pilot stands at better, a tap gets in, or picks up what lies there.
	| 'upgrade'
	| 'pickUpgrade'
	// ...and the Protoculture brought home, on its bench: a hold takes a canister, and with nothing to take it says what is there.
	| 'takeCan'
	| 'pickTakeCan'
	| 'pileIs'
	// In the air by its hangar (#4473): held, it comes down there by itself.
	| 'landAlpha'
	// In a Shock Trooper's claw (#4073): pressed again and again, it breaks free.
	| 'struggle'
	| null;

/**
 * The player's hold on offer now (#1764), the one record the HUD draws its
 * ring from: the repair's beside the damaged Veritech with a kit, but at a
 * shining part (#3438, `repairNow`); else the
 * hangar lift's (#1730), green and stopped with the machine aboard (the Use's
 * `lower` or `raise`); else the beacon's plant (#1868), the Use pressed on a
 * roof and not let go; else a shining part's (#3438); else a mine's (#2901); else the pour's at
 * the Cyclone (#3436); else a throw's (#2900), or a pull's at a Flower of Life (#3227); else null.
 */
export function activeHold(run: Run, rules: RunRules): Hold | null {
	if (run.repair && repairNow(run, rules) === 'repair') return repairHold(run.repair);
	const deck = spacyUse(run, rules);
	if (run.spacy && (deck === 'tap' || (deck === 'hall' && liftOffer(run.spacy) === 'raise')))
		return liftUseHold(run.spacy);
	// The beacon's plant (#1868): pressed on the roof and still down, timed from that press.
	if (run.beacon?.pressed && playerModeOf(run) === 'foot' && beaconNow(run, rules) === 'plant')
		return plantHold();
	const salvage =
		rules.scrap?.code.salvageHold(run, rules) ?? rules.alphaHangar?.code.hangarHold(run, rules);
	if (salvage) return salvage;
	if (run.mines?.pressed && mineNow(run, rules)) return mineHoldNow();
	if (run.mines?.saddle && mineRideNow(run, rules)) return mineHoldNow();
	return (
		fillHold(run, rules) ??
		rules.decoy?.code.throwHold(run, rules) ??
		rules.flowers?.code.pullHold(run, rules) ??
		null
	);
}

/**
 * What the context button does for repair now (#446): take a toolkit, hold to repair, or nothing.
 * Nothing at a shining part (#3438), whose hold comes first, as `useOffer` says.
 */
export function repairNow(run: Run, rules: RunRules): RepairOffer {
	const fix = ownRepair(run, rules) ?? (mateToMend(run, rules) === null ? null : 'repair');
	if (fix && rules.alphaHangar?.code.hangarOffer(run, rules)) return null;
	return fix && rules.scrap && rules.scrap.code.salvageNow(run, rules) !== null ? null : fix;
}

/**
 * The teammate whose Veritech the kit in hand would mend now (#3033; David,
 * #1976 A): the nearest damaged one in reach and faced, whoever is in it.
 * Null: none, or the kit is for the pilot's own, or for nothing.
 */
export function mateToMend(run: Run, rules: RunRules): PlayerId | null {
	const { foot, others, repair } = run;
	const tuning = rules.guardian?.tuning;
	if (!others?.hurt || !foot || !repair?.toolkit || !rules.repair || !tuning) return null;
	if (run.death.mia || ownRepair(run, rules)) return null;
	const { position: at } = foot;
	let best: { id: PlayerId; d: number } | null = null;
	for (const { id, craft, mode } of others.hurt) {
		const feet = machineFeet(craft, mode, tuning);
		if (!repairOffer(repair, [], at, feet, 1, rules.repair.tuning)) continue;
		if (!facesThing(run, rules, machineFootprint(craft, mode, rules))) continue;
		const d = Math.hypot(feet.x - at.x, feet.z - at.z);
		if (!best || d < best.d) best = { id, d };
	}
	return best?.id ?? null;
}

/** The standing, hurt Cyclone beside the pilot on foot (#3435); null with none. */
function hurtBikeBeside(run: Run, rules: RunRules): MovedCar | null {
	const kit = rules.drive;
	const { foot: pilot } = run;
	if (!kit || !pilot?.grounded || run.drive || run.tramRide || run.lift || run.death.mia)
		return null;
	const bikes = kit.cars.filter((c) => !!kit.tuning.classes[c.cls].bike);
	const offer = offeredCar(run, rules, pilot, kit.tuning, bikes);
	if (!offer?.runs) return null;
	const car = run.cars?.find((c) => c.id === offer.car.id);
	if (!car || car.dead || car.blown) return null;
	return car.health < kit.tuning.classes[offer.car.cls].health ? car : null;
}

/** `repairNow` for the pilot's own Veritech (or Cyclone on Earth, #3435), and the racks. */
function ownRepair(run: Run, rules: RunRules): RepairOffer {
	const r = rules.repair;
	if (!r || !run.repair || run.death.mia) return null;
	const { foot: pilot } = run;
	if (run.noMachine) {
		if (!pilot || run.drive || run.tramRide || run.lift) return null;
		if (run.repair.toolkit) return hurtBikeBeside(run, rules) ? 'repair' : null;
		return rackAt(r.racks, pilot.position, racksOut(run), r.tuning, facesSpot(run, rules))
			? 'kit'
			: null;
	}
	const offer = repairOffer(
		run.repair,
		r.racks,
		pilot?.position ?? null,
		// Its feet, not its pivot (#2359): the hold never reaches through a floor.
		run.mode && rules.guardian
			? machineFeet(run.craft, run.mode, rules.guardian.tuning)
			: run.craft.position,
		run.death.hits,
		r.tuning,
		racksOut(run),
		facesSpot(run, rules)
	);
	// Facing away from the Veritech (#1175), no hold repairs it.
	if (offer === 'repair' && !facesMachine(run, rules)) return null;
	// The hand full (#918): the press swaps (#1254), what is held put down first.
	return offer;
}

/**
 * Whether the pilot faces `thing` (#1175, onfoot/facing): it lies in the cone
 * on the look's heading. True with no facing rule (null: tests only) or no
 * pilot: reach alone decides. `pilot`: the pilot to ask, standard this step's.
 */
function facesThing(run: Run, rules: RunRules, thing: Footprint, pilot?: Pilot | null): boolean {
	const cone = rules.foot?.facing;
	const who = pilot ?? run.foot;
	if (cone == null || !who) return true;
	return faces(who.position, who.yaw, cone, thing);
}

/** The facing test for a point-like thing at `at` (a rack, a dropped item, the stereo). */
export const facesSpot =
	(run: Run, rules: RunRules) =>
	(at: Vec3): boolean =>
		facesThing(run, rules, spot(at));

/** ...and for something `half` m either way round `at` (#3227): a Flower of Life. */
export const facesPlace = (
	run: Run,
	rules: RunRules,
	at: { readonly x: number; readonly z: number },
	half: number
): boolean => facesThing(run, rules, spot(at, half));

/** The parked machine on plan (#1175): its outline (onfoot/shape machineBox), turned to its heading. */
function machineFootprint(
	craft: FlightState,
	mode: Standing['mode'] | null,
	rules: RunRules
): Footprint {
	const g = rules.guardian;
	if (!mode || !g) return spot(craft.position, 2.4);
	const box = machineBox(craft, mode, g.tuning);
	return {
		x: box.center.x,
		z: box.center.z,
		hx: box.half.x,
		hz: box.half.z,
		heading: headingOf(craft)
	};
}

/**
 * Whether the pilot faces the Veritech (#1175): Get in and the repair's hold
 * both ask it, the prompt and the press alike.
 */
export function facesMachine(run: Run, rules: RunRules, pilot?: Pilot | null): boolean {
	return facesThing(run, rules, machineFootprint(run.craft, run.mode, rules), pilot);
}

/**
 * The racks (by building) standing empty because their kit is out (#925): in
 * the pilot's hand, another player's (#2427), or lying where it was dropped. A
 * rack holds one kit.
 */
export function racksOut(run: Run): number[] {
	return emptyRacks(run.repair, [...droppedKitRacks(run.hand), ...(run.others?.racks ?? [])]);
}

/**
 * Whether a dropped item's home stands (#924): a kit's rack (always: a depot
 * never falls, #1955), Minmei's record store. Down, it lies there for good.
 */
export function homeStands(run: Run, rules: RunRules, item: Item): boolean {
	if (item.kind === 'kit') return true;
	// A mine (#2901) has none: it stays where it lies.
	if (item.kind === 'mine') return false;
	// A cell (#2897) has none: it stays where it lies.
	if (item.kind === 'cell') return false;
	if (item.kind === 'beacon') {
		const shelf = rules.beacon?.site.building;
		return shelf !== undefined && !(run.hand?.homesDown ?? []).includes(shelf);
	}
	// The record store the disc came from (#1482).
	const from = run.cassette?.from;
	const store = from == null ? undefined : rules.cassette?.sites.stores[from]?.building;
	return store !== undefined && !(run.hand?.homesDown ?? []).includes(store);
}

/**
 * The step's items left lying `homeMs` gone home (#924, #925): a kit to its
 * rack (fresh, its repair progress lost), the tape back on its shelf. Each
 * only while its home stands.
 */
function itemsGoHome(run: Run, rules: RunRules): Run {
	const h = rules.hand;
	if (!h || !run.hand || !run.hand.dropped.length) return run;
	const { hand, home } = itemsHome(
		run.hand,
		run.clock,
		(item) => homeStands(run, rules, item),
		h.tuning
	);
	if (hand === run.hand) return run;
	const shelved =
		home.includes('tape') && run.cassette?.phase === 'dropped'
			? { cassette: shelveDisc(run.cassette) }
			: {};
	const racked =
		home.includes('beacon') && run.beacon?.phase === 'dropped'
			? { beacon: { ...run.beacon, phase: 'shelf' as const } }
			: {};
	return { ...run, hand, ...shelved, ...racked };
}

/** What the pilot holds now (#918); null with the hand empty, or without its rules. */
export function heldBy(run: Run, rules: RunRules): Item | null {
	if (!rules.hand) return null;
	if (run.mines?.held) return { kind: 'mine' };
	if (run.cells?.pod) return { kind: 'cell', pod: run.cells.pod };
	return heldOf(run.repair, run.cassette, run.beacon);
}

/**
 * What the context press does for Minmei's cassette now (#450): take a
 * disc, play it, or nothing. With the hand full (#918), taking it swaps (#1254).
 */
export function tapeNow(run: Run, rules: RunRules): CassetteOffer {
	return tapeSpot(run, rules)?.offer ?? null;
}

/** Which shop the press acts on now (#1482): the nearest beside the pilot, faced (#1175). */
export function tapeSpot(run: Run, rules: RunRules): CassetteSpot | null {
	const c = rules.cassette;
	if (!c) return null;
	const spot = cassetteSpot(run.cassette, c.sites, run.foot?.position ?? null, c.tuning);
	return spot && facesSpot(run, rules)(spot.at) ? spot : null;
}

/**
 * What the context press does about the hand now (#918): picks up the item
 * at the pilot's feet, full hand or empty: with one full, the press swaps
 * (#1254), what is held put down where the drop would put it.
 */
export function handNow(run: Run, rules: RunRules): HandOffer {
	const h = rules.hand;
	const pilot = run.foot?.position ?? null;
	if (!h || !run.hand || !pilot || run.death.mia) return null;
	// Each only while faced (#1175), as the thing itself asks.
	const lying = nearestDropped(run.hand, pilot, h.tuning, facesSpot(run, rules));
	// Beside a full tank (#2897) a pod lying there is no use: the press gets on.
	if (lying?.item.kind === 'cell' && run.tank && tankFull(run.tank) && besideBike(run, rules))
		return null;
	return lying ? 'pick' : null;
}

/** The car the pilot on foot could get into (drive `carOffer`), across nothing solid to them (#3563): the prompt and the press both ask here. */
function offeredCar(
	run: Run,
	rules: RunRules,
	pilot: Pilot,
	tuning = rules.drive!.tuning,
	cars = rules.drive!.cars
): CarOffer | null {
	const kit = rules.drive!;
	const street = streetWorld(run, rules);
	const world = windowed(rules.ruins?.open(street, pilot.position) ?? street, run, rules);
	return kit.code.carOffer(cars, run.cars, kit.condition, pilot, tuning, world);
}

/** Whether the pilot on foot stands beside the Cyclone, as getting on it asks (#2897), or within `reach` m of it. */
export function besideBike(run: Run, rules: RunRules, reach?: number): boolean {
	return !!bikeBeside(run, rules, reach);
}

/** The Cyclone they stand beside so, or null. */
function bikeBeside(run: Run, rules: RunRules, reach?: number): ParkedCar | null {
	const kit = rules.drive;
	const { foot: pilot } = run;
	if (!kit || !pilot?.grounded || run.drive || run.tramRide || run.death.mia) return null;
	const tuning = reach === undefined ? kit.tuning : { ...kit.tuning, reach };
	// Within a reach of its own (#2900), whatever other car is nearer.
	const isBike = (c: ParkedCar) => !!kit.tuning.classes[c.cls].bike;
	const cars = reach === undefined ? kit.cars : kit.cars.filter(isBike);
	const offer = offeredCar(run, rules, pilot, tuning, cars);
	return offer?.runs && kit.tuning.classes[offer.car.cls].bike ? offer.car : null;
}

/** Where the tank of the Cyclone the pilot stands beside opens (#4083), wherever that has been left. */
function fillerBeside(run: Run, rules: RunRules): Vec3 | null {
	const bike = bikeBeside(run, rules);
	if (!bike || !rules.drive) return null;
	const { x, y, z, heading } = rules.drive.code.carNow(bike, run.cars);
	const { up, ahead } = rules.drive.code.CYCLONE_FILLER;
	return { x: x + Math.sin(heading) * ahead, y: y + up, z: z + Math.cos(heading) * ahead };
}

/**
 * What the Use has to do with the Cyclone's tank now (#2897, #3436): `fill`, a
 * hold pours in what the pilot carries; `empty`, they have nothing to pour.
 * Null: it has nothing to say, or they are not beside it.
 */
export function tankNow(run: Run, rules: RunRules): 'fill' | 'empty' | null {
	if (fillNow(run, rules)) return 'fill';
	return bikeDry(run, rules) ? 'empty' : null;
}

/** Whether there is nothing in the Cyclone's tank. */
const tankDry = (run: Run): boolean => !!run.tank && !!run.cells && run.tank.level <= 0;

/** Whether the pilot stands beside a Cyclone with nothing in its tank. */
const bikeDry = (run: Run, rules: RunRules): boolean => tankDry(run) && besideBike(run, rules);

/** The tank and the town's first cells, as a run starts with the pilot at `pilot` (#2897). */
function cellsAtStart(
	rules: RunRules,
	pilot: Vec3,
	seed: number
): Pick<Run, 'tank' | 'cells' | 'hand'> {
	const { spots, tuning } = rules.cells!;
	// Every house stands as a run starts.
	const town = { spots, fallen: () => false, pilot, clock: 0 };
	return { tank: createTank(tuning), ...firstCells(createHand(), town, seed, tuning) };
}

/** The town's next cell (#2897, earth/cells), when one is due. */
function cellsTurnUp(run: Run, rules: RunRules): Run {
	if (!rules.cells || !run.cells || !run.hand) return run;
	const { spots, tuning } = rules.cells;
	const fallen = rules.ruins?.fallen ?? (() => false);
	const town = { spots, fallen, pilot: bodyAt(run), clock: run.clock };
	// The Invid gather them for their hive (#4366), later on.
	const pace = rules.hive?.code.cellPace(run) ?? 1;
	return { ...run, ...stepCells(run.cells, run.hand, town, STEP_MS * pace, tuning) };
}

/** Where somebody getting off `d` would stand; on it, with no room to. */
function besideRide(d: Drive, run: Run, rules: RunRules): Dropper {
	const { cars, code } = rules.drive!;
	const { world, tuning } = rules.foot!;
	const spot = code.leaveCar(d, cars[d.id]!, code.carsWorld(world, cars, run.cars, d.id), tuning);
	return spot ?? { position: { x: d.x, y: d.y, z: d.z }, facing: d.heading, grounded: true };
}

/**
 * The Cyclone's tank after this step (#2897): `asks`, the throttle is down;
 * `told`, what was poured in (#3436); `stood`, the run before it, with
 * the pilot where they got on from. With the engine running it burns, and run
 * dry the bike rolls on with none.
 */
function tankStep(
	step: RunStep,
	asks: boolean,
	told: Filling['told'],
	{ foot: stood }: Run,
	rules: RunRules
): RunStep {
	const kit = rules.cells;
	if (!kit || !step.run.tank || !step.run.cells) return step;
	if (told.poured || told.filled) return { ...step, cells: told };
	// Both hands are for the bars: a pod goes down behind the pilot, clear of the wheels. The belt stays on them.
	if (step.run.cells.pod && step.drive?.in && stood) {
		// Down out of the air (#4263), from where they would get off it: what is under them is the bike.
		const on = step.drive.in.fell === undefined ? null : step.run.drive;
		const by = on ? besideRide(on, step.run, rules) : stood;
		step = dropHeld(step, { ...by, facing: by.facing + Math.PI }, rules);
	}
	// Filled from elsewhere (#4095, a teammate at a truck), it runs again.
	const run = caught(step.run);
	if (run !== step.run) step = { ...step, run };
	const d = run.drive;
	const code = rules.drive?.code;
	if (!d || !code || !run.tank || !rules.drive?.tuning.classes[d.cls].bike || !code.engineOn(d))
		return step;
	// In armour (#2915) it drinks.
	const thirst = code.inArmour(d) ? (rules.drive?.tuning.classes[d.cls].armour?.burn ?? 1) : 1;
	const tank = burn(run.tank, STEP_MS * thirst, kit.tuning);
	if (tank.level > 0) return { ...step, run: { ...run, tank } };
	// The throttle down as it dies is no new try (#4095).
	const dry: Drive = { ...d, dry: true, ...(asks ? { dryTried: true as const } : {}) };
	return { ...step, run: { ...run, tank, drive: dry }, cells: { dry: true } };
}

/**
 * Whether the mine in hand (#2901) can be planted now: anywhere the pilot
 * stands, but where the press has something nearer to do, a thing to pick up
 * or the Cyclone to get on.
 */
export function mineNow(run: Run, rules: RunRules): boolean {
	const { foot: pilot } = run;
	if (!rules.mines || !run.mines?.held || !pilot?.grounded) return false;
	if (
		run.drive ||
		run.tramRide ||
		run.lift ||
		run.death.mia ||
		hallucinationDisarms(run.hallucination)
	)
		return false;
	return !handNow(run, rules) && !besideBike(run, rules);
}

/**
 * What the Use key does with the tram now (#932): `board` on a platform beside
 * the waiting train, `alight` riding it while it waits at a stop, `aboard`
 * riding it between stops (the press does nothing); null otherwise. Any of
 * them takes the press from everything else.
 */
export function tramNow(run: Run, rules: RunRules): 'board' | 'alight' | 'aboard' | null {
	const kit = rules.foot;
	const tram = kit?.tram;
	if (!kit || !tram || !run.foot) return null;
	if (kit.tramRide !== 'classic') return null;
	if (run.tramRide)
		return kit.code.tramStopped(tram, run.clock + STEP_MS, run.tramRide) ? 'alight' : 'aboard';
	const ms = run.clock + STEP_MS;
	const ride = kit.code.tramBoarding(tram, run.foot, ms);
	// Facing the train (#1175).
	return ride && facesThing(run, rules, kit.code.trainFootprint(tram, ride, ms)) ? 'board' : null;
}

/**
 * What the Use does now (#222): the prompt's offer, which, if any, the run
 * allows. Each thing beside the pilot offers only while faced (#1175,
 * onfoot/facing), as the press that acts on it asks the same.
 */
export function useOffer(run: Run, rules: RunRules): UseOffer {
	const kit = rules.foot;
	const guardian = rules.guardian;
	if (!kit || !guardian || !run.mode) return null;
	const alpha = rules.alphaHangar?.flight;
	if (alpha?.inAlpha(run)) return alpha.offer(run, rules);
	// Held or thrown by a Shock Trooper (#4073), the Use is the way out, or nothing.
	const caught = rules.scouts?.troopers?.caughtOffer(run);
	if (caught !== undefined) return caught;
	// Nor while they roll (#4093).
	const { foot: rider } = run;
	if (rider?.tumble) return null;
	// In a car (#810) the Use gets out (#1383): the car's own prompt says so (`driveOffer`).
	// ...but for the hold that drops a mine behind it (#4017), while that runs.
	if (run.drive) return run.mines?.saddle && mineRideNow(run, rules) ? 'dropMine' : null;
	// The tram (#932), first as its press is: beside the waiting train, Board;
	// riding, Get off at a stop, nothing between.
	const tram = tramNow(run, rules);
	if (tram) return tram === 'aboard' ? null : tram;
	// A shining part (#3438), before all else a hold does.
	const salvage = rules.scrap?.code.salvageOffer(run, rules);
	if (salvage) return salvage;
	// The Alpha Fighter in its hangar (#4362), the same.
	const jet = rules.alphaHangar?.code.hangarPrompt(run, rules);
	if (jet) return jet;
	// Something to pour beside the Cyclone (#3436), before anything lying there: that is the tap's.
	if (fillNow(run, rules)) return handNow(run, rules) && !rules.useAtOnce ? 'pickFill' : 'fill';
	// Minmei's cassette (#450): beside the tape or the stereo, the one context button is its.
	const tape = tapeNow(run, rules);
	if (tape)
		return cutsceneOn(run.cassette, run.clock, rules.cassette?.tuning, run.you) ? null : tape;
	// Repair (#446): beside a depot's rack, take a toolkit; beside the damaged Veritech, hold.
	const fix = repairNow(run, rules);
	// Within reach of the seat a tap gets in, as the hold repairs (#920).
	if (fix === 'repair' && boardable(run, rules)) return 'inRepair';
	if (fix) return fix;
	if (playerModeOf(run) === 'foot') {
		// The hand (#918): pick up what lies here, full hand or empty (#1254: it swaps).
		const thrown = rules.decoy?.code.throwOffer(run, rules);
		if (thrown) return thrown;
		// A ripe Flower of Life (#3227), with nothing in hand.
		const pull = rules.flowers?.code.pullOffer(run, rules);
		if (pull) return pull;
		const grab = handNow(run, rules);
		if (grab === 'pick') return grab;
		// The targeting beacon (#927): taken from its shelf, or planted on a roof, before Get in.
		const signal = beaconNow(run, rules);
		if (signal === 'take') return 'beacon';
		if (signal === 'plant') return 'plant';
		if (mineNow(run, rules)) return 'mine';
		if (boardable(run, rules)) return 'in';
		// At the Alpha Fighter with no scrap (#4437), or at the pile (#4368), only with nothing else to do.
		return rules.alphaHangar?.code.hangarHint(run, rules) ?? signal;
	}
	if (run.arrival?.phase === 'descent') return null;
	// Reaching in (#701): while the hand is out, the button rests.
	if (run.mode.reach) return null;
	// The grapple (#2313): in a grip, mash it; a foe in front within arm's reach, grab it.
	if (run.mode.grip) return 'wrestle';
	// A car in its hands (#2356): the press sets it down (the trigger hurls it).
	if (run.mode.carry) return 'carry';
	if (grabNow(run, rules)) return 'grab';
	if (heldByOther(run, rules)) return null;
	// A pickup in front (#701).
	if (reachNow(run, rules)) return 'reach';
	// A car in front (#2356): lift it.
	if (liftNow(run, rules) !== null) return 'lift';
	// The hangar's lift (#1258): green, the hold rides; riding, nobody gets out.
	const deck = spacyUse(run, rules);
	if (deck === 'tap') return 'lower';
	if (deck === 'none') return null;
	// Parked in the hall (#1490): green, a tap gets out and the hold rides up; else out as ever.
	if (deck === 'hall' && liftOffer(run.spacy) === 'raise') return 'raise';
	return !exitQuiet(run) && kit.code.canExit(run.mode, run.craft, !!run.wheels) ? 'out' : null;
}

/** The pilot could climb back in from where they stand now (#222). */
function boardable(run: Run, rules: RunRules): boolean {
	const kit = rules.foot;
	const guardian = rules.guardian;
	if (rules.alphaHangar?.flight.boards(run, rules)) return true;
	if (!kit || !guardian || !run.foot || !run.mode || run.noMachine) return false;
	// Beside it and facing it (#1175).
	return (
		kit.code.canBoard(run.foot, run.craft, run.mode, guardian.tuning) && facesMachine(run, rules)
	);
}

/**
 * What the pilot holds put down at their feet (#918), keeping its state (a
 * kit its repair progress; the tape its tick of protoculture goes with it,
 * #444, and comes back as full as it went down, #2710). The drop press, and
 * the first half of a swap (#1254). The same step with the hand empty.
 */
function dropHeld(step: RunStep, pilot: Dropper, rules: RunRules): RunStep {
	const { run } = step;
	const h = rules.hand;
	const held = heldBy(run, rules);
	if (!h || !run.hand || !held) return step;
	const at = dropSpot(pilot, lyingWorld(run, rules), h.tuning);
	const hand = drop(run.hand, held, at, pilot.facing - Math.PI / 2, run.clock);
	let next: Run = { ...run, hand };
	// Its rack stays empty (#925): the kit lying here remembers it.
	if (held.kind === 'kit' && run.repair)
		next = { ...next, repair: { ...run.repair, toolkit: false, heldMs: 0, rack: null } };
	if (held.kind === 'tape' && run.cassette) {
		const spent = spendProtoculture(next, rules);
		next = { ...spent, cassette: putDownDisc(run.cassette, tickTaken(next, spent, rules)) };
	}
	if (held.kind === 'beacon' && run.beacon)
		next = { ...next, beacon: { ...run.beacon, phase: 'dropped' } };
	if (held.kind === 'mine' && run.mines) next = { ...next, mines: { ...run.mines, held: false } };
	if (held.kind === 'cell' && run.cells) next = { ...next, cells: emptied(run.cells) };
	return { ...step, run: next, hand: { dropped: held.kind } };
}

/**
 * A player on their way out of a world others stay in (#2434): what they hold
 * is put down where they are, the hand's (`dropHeld`; from a cockpit, on the
 * ground under it) and the Battloid's, a foe let go and a car stood on the street.
 */
export function handsEmptied(run: Run, rules: RunRules): Run {
	run = rules.alphaHangar?.flight.left(run) ?? run;
	const { foot, craft } = run;
	const { position } = craft;
	const at = foot ?? { position, facing: headingOf(craft), grounded: false };
	let next = dropHeld({ run, contact: null, hit: null }, at, rules).run;
	next = gripLoosed(next);
	const carry = next.mode?.carry;
	const tuning = rules.guardian?.tuning.carry;
	if (!carry || !tuning) return next;
	return {
		...next,
		cars: withCar(next.cars, carry.car, (c) => stoodAt(c, carDown(craft, tuning, rules))),
		mode: uncarried(next.mode!)
	};
}

/** `run` with the foe in its Battloid's grip, if any, let go (#2466): anybody's again. */
export function gripLoosed(run: Run): Run {
	const grip = run.mode?.grip;
	if (!grip) return run;
	const slot = slotOf(allFoes(run), grip.foe);
	const foe = slot < 0 ? null : allFoes(run)[slot];
	const freed = foe ? withFoe(run, slot, { ...foe, grappled: null }) : run;
	return { ...freed, mode: ungripped(run.mode!) };
}

/**
 * The pilot's hand on foot (#918): the drop press puts what they hold down
 * at their feet (`dropHeld`); the context press on `pick` takes the item at
 * their feet. With the hand full it swaps (#1254): the item chosen first,
 * then what is held put down where the drop would put it, then the item
 * taken, so the press never takes back what it just put down.
 */
function useHand(
	step: RunStep,
	grab: HandOffer,
	pressed: boolean,
	dropping: boolean,
	riding: boolean,
	rules: RunRules
): RunStep {
	const { run } = step;
	const h = rules.hand;
	const pilot = run.foot;
	if (!h || !run.hand || !pilot) return step;
	const held = heldBy(run, rules);
	if (dropping && held && !riding) return dropHeld(step, pilot, rules);
	// Nothing is put down riding (#634, #932), so nothing is swapped there either.
	if (!pressed || grab !== 'pick' || (held && riding)) return step;
	const lying = nearestDropped(run.hand, pilot.position, h.tuning, facesSpot(run, rules));
	if (!lying) return step;
	return pickUpItem(held ? dropHeld(step, pilot, rules) : step, lying, rules);
}

/**
 * `lying` taken off the ground into the (now empty) hand (#918), its state
 * with it. A swap's step (#1254) reports both: what went down, what came up.
 */
function pickUpItem(step: RunStep, lying: Dropped, rules: RunRules): RunStep {
	const { run } = step;
	if (!run.hand) return step;
	const hand = pickUp(run.hand, lying.id);
	const item = lying.item;
	if (item.kind === 'kit' && run.repair)
		return {
			...step,
			run: {
				...run,
				hand,
				repair: { ...run.repair, toolkit: true, heldMs: item.heldMs, rack: item.rack ?? null }
			},
			repair: { taken: true, repaired: false },
			hand: { ...step.hand, picked: 'kit' }
		};
	if (item.kind === 'tape' && run.cassette?.phase === 'dropped')
		return {
			...step,
			run: collectProtoculture(
				{ ...run, hand, cassette: { ...run.cassette, phase: 'carried' } },
				rules,
				discTick(run.cassette)
			),
			cassette: { taken: true, played: false, silenced: false },
			hand: { ...step.hand, picked: 'tape' }
		};
	if (item.kind === 'beacon' && run.beacon?.phase === 'dropped')
		return {
			...step,
			run: { ...run, hand, beacon: { ...run.beacon, phase: 'carried' } },
			hand: { ...step.hand, picked: 'beacon' }
		};
	if (item.kind === 'mine' && run.mines)
		return {
			...step,
			run: { ...run, hand, mines: { ...run.mines, held: true } },
			hand: { ...step.hand, picked: 'mine' }
		};
	if (item.kind === 'cell' && run.cells)
		return {
			...step,
			run: {
				...run,
				hand,
				cells: { ...run.cells, ...(item.pod ? { pod: item.pod } : {}) }
			},
			hand: { ...step.hand, picked: 'cell' }
		};
	return step;
}

/**
 * The context button on foot for repair (#446): a press at a rack takes a
 * toolkit; held beside the damaged Veritech the radial fills, and full, the
 * toolkit is spent and every hull hit is gone (the #441 warnings with them).
 */
function useRepair(
	step: RunStep,
	fix: RepairOffer,
	/** The teammate whose Veritech it is held by (`mateToMend`); null: the pilot's own. */
	mate: PlayerId | null,
	pressed: boolean,
	holding: boolean,
	rules: RunRules
): RunStep {
	const { run } = step;
	const r = run.repair;
	if (!r || !rules.repair) return step;
	if (fix === 'kit') {
		if (!pressed) return step;
		const pilot = run.foot?.position;
		const from = pilot
			? rackAt(rules.repair.racks, pilot, racksOut(run), rules.repair.tuning, facesSpot(run, rules))
			: null;
		return {
			...step,
			run: { ...run, repair: takeToolkit(r, from?.building ?? null) },
			repair: { taken: true, repaired: false }
		};
	}
	const held = holdRepair(r, fix, holding, STEP_MS);
	if (held.repair === r) return step;
	if (!held.done) return { ...step, run: { ...run, repair: held.repair } };
	// A teammate's (#3033) is the world's to mend (core/players/world).
	if (mate !== null)
		return {
			...step,
			run: { ...run, repair: held.repair },
			repair: { taken: false, repaired: true, whose: mate }
		};
	// Earth's Cyclone (#3435): one kit mends every hit on it.
	if (run.noMachine) {
		const bike = hurtBikeBeside(run, rules);
		if (!bike || !rules.drive) return step;
		const full = rules.drive.tuning.classes[rules.drive.cars[bike.id]!.cls].health;
		return {
			...step,
			run: {
				...run,
				repair: held.repair,
				cars: run.cars!.map((c) => (c.id === bike.id ? { ...c, health: full } : c))
			},
			repair: { taken: false, repaired: true }
		};
	}
	return {
		...step,
		run: { ...run, repair: held.repair, death: { ...run.death, hits: 0, hitAt: null } },
		repair: { taken: false, repaired: true }
	};
}

/**
 * The run with what was heard this step (#449): the pilot, or the machine and
 * its weapons, the player's own; and, with world noise (#1150,
 * guide/worldNoise), what the foes and the Destroid did, the world's one list
 * (#3031), to which each player's step adds what it set off.
 */
function sounded(step: RunStep, rules: RunRules): Run {
	const { worldNoise: before, ...run } = step.run;
	const world = worldRacket(step, rules);
	const all = worldDone(step.run) && before ? [...before, ...world] : world;
	return {
		...run,
		noise: playerRacket(step, rules),
		...(all.length ? { worldNoise: all } : {})
	};
}

/** What the world made heard this step (#1150): nothing with world noise off. */
function worldRacket(step: RunStep, rules: RunRules): Noise[] {
	const t = rules.roam?.alert && rules.roam.worldNoise;
	if (!t) return [];
	return worldNoises(
		{ events: step.events, blasts: step.intruderFire?.blasts, strikes: step.beacon?.landed },
		t
	);
}

/** `step` with its world noise added to what is not yet heard (#3941): the foes held, none has listened. */
function noiseKept(step: RunStep, rules: RunRules): RunStep {
	const made = worldRacket(step, rules);
	if (!made.length) return step;
	const { run } = step;
	return { ...step, run: { ...run, worldNoise: [...(run.worldNoise ?? []), ...made] } };
}

/** A foe's quarry with its own sounds left out (#1150): `foe` is its id (#1540, `idOf`). */
function earsOf(quarry: Quarry, foe: number): Quarry {
	const noise = notOwn(quarry.noise, foe);
	return noise === quarry.noise ? quarry : { ...quarry, noise: noise! };
}

function playerRacket(step: RunStep, rules: RunRules): Noise[] {
	const { run } = step;
	const legs = !!run.mode && run.mode.progress >= 1;
	return noises(
		{
			position: bodyAt(run),
			afoot: capsOf(run).body === 'pilot',
			legs,
			boost: run.boost,
			stride: !!step.guardian?.footfall,
			landed: step.guardian?.landed ?? null,
			footLanded: step.foot?.landed ?? null,
			rounds: step.gun?.shots.filter((s) => s.lands !== 'none').map((s) => s.to) ?? [],
			launched: step.missiles?.launched ?? 0,
			bursts: step.missiles?.bursts.map((b) => b.at) ?? [],
			// The car the pilot drives (#810): a pilot signal the foes hear and come to.
			car: run.drive
				? {
						speed: Math.hypot(run.drive.vx, run.drive.vz),
						runs: rules.drive?.code.engineOn(run.drive) ?? !run.drive.dead,
						...(step.drive?.step?.bump !== undefined ? { bump: step.drive.step.bump } : {})
					}
				: null
		},
		rules.roam!.alert!
	);
}

/**
 * The wave's other foes (#447), after the player has moved: each breaking in
 * through the ceiling, or loose in the city as the lead is, its fire added
 * to the lead's.
 */
function stepEscorts(step: RunStep, rules: RunRules): RunStep {
	const { run } = step;
	if (!run.waves?.escorts.length || !rules.waves) return step;
	const quarry = quarries(run, rules);
	const shots: RoamShot[] = [...(step.intruderFire?.shots ?? [])];
	const blasts: Vec3[] = [...(step.intruderFire?.blasts ?? [])];
	const turns: Vec3[] = [...(step.foeTurns ?? [])];
	const jumps: Vec3[] = [...(step.foeJumps ?? [])];
	const fired: BodyEvent[] = [];
	const dolls = dollsOut(run, rules);
	const parked = new Set(step.intruderFire?.parked);
	let onParked = false;
	const escorts = run.waves.escorts.map((foe, k) => {
		const moved = stepFoe(
			run,
			foe,
			rules,
			earsOf(quarry(foe), idOf(foe, k + 1)),
			saltOf(foe, k + 1),
			allFoes(run),
			run.raid ?? null,
			dolls
		);
		shots.push(...moved.shots);
		blasts.push(...moved.blasts);
		if (moved.shots.length || moved.blasts.length)
			fired.push(fireEvent(moved.lead, k + 1, rules.pods));
		if (moved.creaked) turns.push(moved.lead.position);
		if (moved.jumped) jumps.push(moved.lead.position);
		const whose = moved.onParked ? parkedOf(run, foe) : null;
		if (whose) parked.add(whose);
		else onParked ||= !!moved.onParked;
		return moved.lead;
	});
	return firedOnParked(
		{
			...withEvents(step, fired),
			run: { ...run, waves: { ...run.waves, escorts } },
			...(shots.length || blasts.length
				? { intruderFire: { shots, blasts, ...(parked.size ? { parked: [...parked] } : {}) } }
				: {}),
			...(turns.length ? { foeTurns: turns } : {}),
			...(jumps.length ? { foeJumps: jumps } : {})
		},
		onParked
	);
}

/**
 * The orders between the wave's foes (#910, guide/tactics), once every foe
 * has moved: an officer's callout to the grunts near it, the boss's sweep.
 */
function commanded(step: RunStep, rules: RunRules): RunStep {
	const { run } = step;
	const tactics = rules.roam?.tactics;
	const flanks = rules.roam?.flank;
	const spacings = rules.roam?.spacing;
	if ((!tactics && !flanks && !spacings) || !run.waves?.escorts.length) return step;
	const world = rules.roam!.world;
	const ordered = tactics ? command(allFoes(run), world, tactics) : allFoes(run);
	const quarry = quarries(run, rules);
	const orders = (foes: readonly (Lead | null)[], after: Quarry) => {
		// The flank (#1150, guide/flank): the second foe down a street goes round.
		const flanked = flanks ? flankOrders(foes, world, after, flanks) : foes;
		// Spacing (#1150, guide/spacing): the column left takes both sides of the street.
		return spacings ? spacingOrders(flanked, world, after, spacings) : flanked;
	};
	const [lead, ...escorts] = byTarget(ordered, (foes, one) => orders(foes, quarry(one)));
	return {
		...step,
		run: { ...run, lead: lead ?? null, waves: { ...run.waves, escorts: escorts as Lead[] } }
	};
}

/**
 * `orders` given to each set of `foes` after the same player (#3031), the rest
 * of them left out: foes after two players are no column, and neither goes
 * round for the other. A player alone's are one set.
 */
function byTarget(
	foes: readonly (Lead | null)[],
	orders: (some: readonly (Lead | null)[], one: Lead | null) => readonly (Lead | null)[]
): readonly (Lead | null)[] {
	const after = (f: Lead | null) => f?.hunt?.after ?? null;
	const sets = new Set(foes.map(after));
	if (sets.size <= 1) return orders(foes, foes.find((f) => f) ?? null);
	const out = [...foes];
	for (const who of sets) {
		const some = foes.map((f) => (after(f) === who ? f : null));
		orders(some, some.find((f) => f) ?? null).forEach((f, k) => {
			if (f) out[k] = f;
		});
	}
	return out;
}

/**
 * The foes talk to each other (#1394, core/foes/mien), after the orders: each
 * that called to the others this step (#1257) turns to the nearest other and
 * the two face each other and gesture. `was` is the run before the step.
 */
function talked(step: RunStep, was: Run, rules: RunRules): RunStep {
	const t = rules.mien;
	const { run } = step;
	if (!t || !run.waves?.escorts.length) return step;
	const before = allFoes(was);
	const after = allFoes(run);
	const calls = new Map<number, Vec3>();
	after.forEach((now, k) => {
		const then = before[k];
		if (!now || !then || !now.roam) return;
		// Mid-firefight (#2105): a foe that already spotted the player on an earlier step
		// and still has sight never halts to turn away and chat.
		if (then.roam?.alert?.state === 'spotted' && now.roam.alert?.sees) return;
		const why = callOf(then, now, now.roam.alert?.state ?? 'unaware');
		if (!why) return;
		const swept = now.roam.tactic?.swept;
		calls.set(k, (why === 'sweep' && swept) || now.roam.alert?.at || now.position);
	});
	if (!calls.size) return step;
	const foes = converse(after, calls, (f) => gestureOf(foeModel(f, rules.pods)), t);
	return { ...step, run: withFoes(run, foes) };
}

/** A foe fired on the parked Veritech this step (#451): the alert holds from here. */
function firedOnParked(step: RunStep, onParked: boolean | undefined): RunStep {
	const { run } = step;
	if (!onParked || !run.hangar) return step;
	return {
		...step,
		run: { ...run, hangar: { ...run.hangar, firedAt: run.clock } },
		parked: { fired: true, hit: false, lost: null }
	};
}

/**
 * The planted beacon's strike put back a step (#834): it waits out a raid's
 * arrival, watched (the cut) or not (#1599, a world with no cut scenes), so it
 * comes due when it would in single player and its cut never plays mid-arrival.
 */
function strikeWaits(run: Run): Run {
	const b = run.beacon;
	return !worldDone(run) && b?.phase === 'planted' && b.strike
		? { ...run, beacon: { ...b, strike: strikeDelayed(b.strike, STEP_MS) } }
		: run;
}

/**
 * A step of a raid's cutscene (#834): every press dropped and the player's
 * machine held where it is, as MIA holds it, so nothing can hit it; the
 * wave's foes fly on in and down, and those down already wait, guns quiet.
 */
function watchRaid(run: Run, input: RunInput, rules: RunRules): RunStep {
	// A press skips it (#1030): the wave flies on in under the player's control.
	const tapped = input.skip?.() ?? false;
	const used = input.exit?.() ?? false;
	const skip = tapped || used;
	// The beacon's strike waits it out, so its own cutscene never plays under this one.
	const still = strikeWaits(heldInCut(run, input, rules, used));
	if (skip && still.raid)
		return { run: { ...still, raid: { ...still.raid, scene: null } }, contact: null, hit: null };
	if (worldDone(run)) return { run: still, contact: null, hit: null };
	// Touched down (#1033), each stands on the street until the cutscene lets it go.
	const fly = (foe: Lead | null, slot: number): Lead | null => {
		if (!foe?.drop) return foe && { ...foe, before: foe.position, moving: false };
		return dropStep(foe, rules, saltOf(foe, slot), true);
	};
	const lead = fly(run.lead, 0);
	const waves = still.waves && {
		...still.waves,
		escorts: run.waves!.escorts.map((e, k) => fly(e, k + 1)!)
	};
	// Its touchdowns are heard and felt (#1033): every foe reports, as in play.
	const step = reported(run, { run: { ...still, lead, waves }, contact: null, hit: null }, rules);
	return advanceWaves(step, rules);
}

/**
 * One step of a foe breaking in (core/waves stepDrop), `hold` while the
 * cutscene runs (#1033): touched down, a battle pod is on its legs on the
 * street; arrived, or lifted off, it takes to the streets.
 */
function dropStep(foe: Lead, rules: RunRules, salt: number, hold: boolean): Lead {
	let lead = stepDrop(foe, STEP_MS, rules.waves!, hold);
	if (lead.drop?.stage === 'landed' && !lead.walker) {
		const pod = asWalker(lead, rules.pods);
		const w = pod.walker;
		// On its feet as a landing leaves it: its first hop a while off (guide/roam `stride`).
		const hopMs = rules.roam?.tuning.legs.hopMs[0] ?? 0;
		lead = w
			? { ...pod, walker: { ...w, grounded: true, hopMs, ground: lead.position.y - w.stand } }
			: pod;
	}
	return !lead.drop && rules.roam ? asWalker(startRoam(lead, rules.roam, salt), rules.pods) : lead;
}

/**
 * A step of the Destroid's cutscene (#1030, core/beacon/cutscene): every
 * press dropped and the player held where they are, as a raid's cutscene
 * holds them, so nothing can hurt them; the foes held where they stand, guns
 * quiet; the strike plays on, its rounds landing as they would. A press
 * skips it: the volley fired if it has not, every round down at once, the
 * strike over. A kill beside the playing boombox takes it as in play, and what
 * the strike made heard waits for the foes to move again (#3941).
 */
function watchCut(run: Run, input: RunInput, rules: RunRules): RunStep {
	const tapped = input.skip?.() ?? false;
	const used = input.exit?.() ?? false;
	const skip = tapped || used;
	const still = heldInCut(run, input, rules, used);
	const holding: RunStep = { run: still, contact: null, hit: null };
	const step = barraged(
		// Played on once a tick (#2429); a press of anybody's skips it.
		worldDone(run) && !skip
			? holding
			: strike(holding, rules.beacon!, rules, occludersOf(rules), skip),
		run.beacon,
		rules.beacon!
	);
	// Each foe the rounds hit or bring down reports it (#1098), as under any weapon: its sparks, its fall.
	const seen = reported(still, step, rules);
	return noiseKept(rules.cassette ? songBlown(seen, rules.cassette) : seen, rules);
}

/**
 * `roam` for `self` among `others` (#971 S2): its rounds and shells stop on
 * every other foe's body (core/foes/bodies), never its own.
 */
function amid(
	roam: RoamRules,
	others: readonly (Lead | null)[],
	self: Lead,
	rules: RunRules
): RoamRules {
	const bodies: Box[] = [];
	// Whose each is, so a round says whom it struck (#2742): only with crossfire on.
	const bodyIds = rules.crossfire ? new Map<Box, number>() : null;
	others.forEach((foe, k) => {
		if (!foe || foe === self) return;
		for (const b of foeBody(foe, rules.pods)) {
			bodies.push(b);
			bodyIds?.set(b, idOf(foe, k));
		}
	});
	if (bodyIds) roam = { ...roam, bodyIds };
	return bodies.length ? { ...roam, bodies } : roam;
}

/** One wave foe's step: its fall through the ceiling, then loose in the city (`salt` sets it apart). */
function stepFoe(
	run: Run,
	foe: Lead,
	rules: RunRules,
	quarry: Quarry,
	salt: number,
	others: readonly (Lead | null)[] = [],
	raid: Raid | null = null,
	dolls: DollsOut | null = null
): {
	lead: Lead;
	shots: readonly RoamShot[];
	blasts: readonly Vec3[];
	onParked?: boolean;
	creaked?: boolean;
	jumped?: boolean;
} {
	if (foe.drop) {
		// Levelled out under the hole, or lifted off the street (#1033): it takes to the streets.
		// Touched down while a raid's scene runs on unwatched (#1599, a world with no cut
		// scenes), it stands on the street till the scene ends, as under the cut.
		const hold = raidWatching(raid);
		return { lead: dropStep(foe, rules, salt, hold), shots: [], blasts: [] };
	}
	if (spellbound(foe) && rules.cassette && leadAlive(foe)) {
		const lead = held(stompless(foe), rules, quarry);
		return { lead, shots: [], blasts: [] };
	}
	// A Battloid has hold of it (#2313): held, thrown or stunned, its mind and guns rest.
	if (foe.grappled && leadAlive(foe)) return { lead: grappledRest(foe), shots: [], blasts: [] };
	if (!foe.roam || !rules.roam || !leadAlive(foe))
		return { lead: { ...foe, before: foe.position, moving: false }, shots: [], blasts: [] };
	const stomp = stomping(foe, run, rules, quarry);
	if (stomp) return gazed(stomp, foe, rules, salt, others, dolls);
	const out = roamed(stompless(foe), foe, rules.roam, rules, quarry, others, salt);
	// The boss's feet and swarm (#1395, core/foes/bossMoves), its target the quarry.
	const bossed =
		rules.bossMoves && foe.role === 'boss'
			? stepBoss(foe, out, quarry, rules.roam.world, rules.bossMoves, STEP_MS, salt)
			: out;
	return gazed(bossed, foe, rules, salt, others, dolls);
}

/** Every pilot on foot a foe after `quarry` can stomp (#3017): the one it hunts, and any other. */
function underfoot(run: Run, { position: q }: Quarry): readonly Underfoot[] {
	const { foot, others } = run;
	const theirs = others?.onFoot.filter((_, k) => !others.spared?.includes(k)) ?? [];
	const all = foot && !run.drive && !run.tramRide ? [foot.position, ...theirs] : theirs;
	return all.map((at) => ({ at, hunted: at.x === q.x && at.y === q.y && at.z === q.z }));
}

/** A foe's stomp on whoever is at its feet (#3017) this step, in place of its roam; null for none. */
function stomping(foe: Lead, run: Run, rules: RunRules, quarry: Quarry): RoamStep | null {
	const t = rules.footStomp;
	if (!t || !rules.roam || !foe.roam) return null;
	const pilots = underfoot(run, quarry);
	return stepFootStomp(foe, pilots, quarry, rules.roam, rules.pods, run.clock, STEP_MS, t);
}

/**
 * A roaming foe's step (#1104, core/foes/unstick): its stuck watchdog first,
 * judging where the contact step left it, then its roam, then the shove of a
 * nudge under way. `self` is the foe as `others` holds it, so its own body
 * never stops its rounds.
 */
function roamed(
	foe: Lead,
	self: Lead,
	roam: RoamRules,
	rules: RunRules,
	quarry: Quarry,
	others: readonly (Lead | null)[],
	salt: number
): RoamStep {
	// Its beat, a talk, a peek or a prod (#1394, core/foes/mien): it holds, turning to face it.
	// Staring at a doll (#2582), it still listens and looks ahead.
	if (rules.mien && holding(foe))
		return {
			lead: holdStep(
				staring(foe) ? raptAlert(foe, roam, quarry, STEP_MS) : foe,
				facing(foe, others),
				STEP_MS,
				rules.mien
			),
			shots: [],
			blasts: []
		};
	const t = rules.unstick;
	const world = occludersOf(rules);
	// The boss on its feet, or backing away firing (#1395), is not stuck: it is where it chose to be.
	if (!t || !world || !foe.roam || bossDriving(foe))
		return stepRoam(foe, amid(roam, others, self, rules), quarry, STEP_MS);
	const w = {
		roam: roam.world,
		world,
		table: contactTable(rules),
		kind: foeKind(foe, rules),
		stand: foe.walker?.stand ?? 0,
		quarry
	};
	// Retired (it found nowhere to go), stepRoam leaves it down where it is.
	const { lead } = watchStuck(foe, w, t, STEP_MS, salt);
	const out = stepRoam(lead, amid(roam, others, self, rules), quarry, STEP_MS);
	return { ...out, lead: nudged(out.lead, t, STEP_MS) };
}

/**
 * A walker's look around (#805, core/foes/lookAround), after its step: its
 * body's turn, drawn only, from where it now faces and what it knows of you.
 * `foe` is the walker before the step, whose gaze this carries on.
 */
function gazed<S extends { readonly lead: Lead }>(
	out: S,
	foe: Lead,
	rules: RunRules,
	salt: number,
	others: readonly (Lead | null)[],
	dolls: DollsOut | null
): S {
	const lead = minded(out.lead, foe, rules, salt, dolls);
	// The boss on her feet (#1289): her body turns on her hips as a pod's does (drawn on Miriya's legs).
	const afoot = lead.boss?.feet === 'afoot';
	if (!rules.lookAround || !(lead.walker || afoot))
		return lead === out.lead ? out : { ...out, lead };
	const v = afoot
		? {
				x: (lead.position.x - foe.position.x) * (1000 / STEP_MS),
				z: (lead.position.z - foe.position.z) * (1000 / STEP_MS)
			}
		: lead.roam?.velocity;
	// Its mien's look (#1394): what it holds for, the other it talks to, where it points.
	const look = rules.mien ? gazeTarget(lead, others, rules.mien) : null;
	const gaze = stepGaze(
		foe.gaze,
		{
			position: lead.position,
			orientation: lead.orientation,
			speed: v ? Math.hypot(v.x, v.z) : 0,
			grounded: afoot || !!lead.walker?.grounded,
			alert: lead.roam?.alert,
			...(look ? { at: look.at, far: look.far } : {})
		},
		STEP_MS,
		rules.lookAround,
		salt
	);
	return { ...out, lead: { ...lead, gaze } };
}

/**
 * The Regult's listening tilt (#2116) and the green Queadluun-Rau's pose (#2045), once every body
 * has moved: each living foe wearing it steps its push from its own record.
 * Drawn only: nothing in the run reads it back.
 */
function foesPosed(step: RunStep, rules: RunRules): RunStep {
	const { run } = step;
	if (worldDone(run)) return step;
	const posed = (foe: Lead): Lead => {
		if (!leadAlive(foe)) return foe;
		const model = foeModel(foe, rules.pods);
		if (model === 'regult') return stepCuriosity(foe, STEP_MS, rules.cassette?.tuning.turnMs);
		if (model !== 'queadluun') return foe;
		const rau = stepRauPose(
			foe.rau,
			{
				position: foe.position,
				before: foe.before,
				orientation: foe.orientation,
				firing: (foe.roam?.left ?? 0) > 0
			},
			STEP_MS,
			RAU_MOTION,
			foe.id ?? 0
		);
		return { ...foe, rau };
	};
	const lead = run.lead && posed(run.lead);
	const escorts = run.waves?.escorts.map(posed);
	if (lead === run.lead && !escorts?.some((e, i) => e !== run.waves!.escorts[i])) return step;
	return {
		...step,
		run: {
			...run,
			lead,
			...(run.waves && escorts ? { waves: { ...run.waves, escorts } } : {})
		}
	};
}

/** What a foe's search reads of the city (#1394): its parked cars and its lots, one per world. */
const mienWorlds = new WeakMap<RoamRules['world'], MienWorld>();

function mienWorld(rules: RunRules): MienWorld | null {
	const w = rules.roam?.world;
	if (!w) return null;
	let out = mienWorlds.get(w);
	if (!out) {
		out = {
			...(w.cars ? { cars: w.cars } : {}),
			lotsNear: (x, z) => buildingsNear(w, x, z).map((i) => w.buildings[i]!.lot)
		};
		mienWorlds.set(w, out);
	}
	return out;
}

/** The window dolls still to take (#2582), for the pods to notice; null with the stare off, or no dolls. */
function dollsOut(run: Run, rules: RunRules): DollsOut | null {
	const windows = rules.dollStare ? rules.reach?.windows : null;
	return windows ? () => windows(dollOpen(run)) : null;
}

/** A roaming foe's mien (#1394, core/foes/mien), after its step: `foe` before it, `lead` after. */
function minded(
	lead: Lead,
	foe: Lead,
	rules: RunRules,
	salt: number,
	dolls: DollsOut | null
): Lead {
	if (!rules.mien || !lead.roam) return lead;
	const model = foeModel(lead, rules.pods);
	const mien = stepMien(
		foe,
		lead,
		{
			stand: lead.walker?.stand ?? 0,
			legs: !!lead.walker && !!FOE_LOOKS[model].rig,
			world: mienWorld(rules),
			...(dolls && rules.dollStare && rules.roam
				? {
						dolls: dollSense(lead, model, rules.roam, dolls, rules.dollStare)
					}
				: {})
		},
		STEP_MS,
		rules.mien,
		salt
	);
	return { ...lead, mien };
}

/** The waves (#447), last of all: a cleared wave, the quiet, the breach, the win. */
const countdowns = new WeakMap<WaveTuning, WaveTuning>();

/**
 * The waves' tuning as the run steps them: with the economy (#1616), the
 * quiet between waves is its countdown. The same object step after step.
 */
export function waveTuning(rules: RunRules): WaveTuning | null {
	const waves = rules.waves;
	const economy = rules.economy;
	if (!waves || !economy) return waves ?? null;
	let tuned = countdowns.get(waves);
	if (!tuned || tuned.quietMs !== economy.countdownMs) {
		// WAVES types its quiet as its own number; the countdown is the economy's.
		tuned = { ...waves, quietMs: economy.countdownMs } as WaveTuning;
		countdowns.set(waves, tuned);
	}
	return tuned;
}

/**
 * Whole seconds left on the countdown between waves (#1616), or null when
 * none runs: the economy off, or no wave just cleared.
 */
export function countdownLeft(run: Run, rules: RunRules): number | null {
	if (rules.invid) return rules.invid.code.lullLeft(run, rules);
	const economy = rules.economy;
	const w = run.waves;
	if (!economy || !w || w.phase !== 'quiet' || w.over || runLost(run)) return null;
	return secondsLeft(w.phaseMs, economy);
}

/** Stepped up to one of a depot's store consoles (#2176): its building, or null. A depot never falls (#1955). */
function consoleNear(run: Run, rules: RunRules): number | null {
	const economy = rules.economy;
	const consoles = rules.consoles;
	if (!economy || !consoles || playerModeOf(run) !== 'foot' || run.drive || run.tramRide)
		return null;
	const pilot = bodyAt(run);
	const at = consoles.find(
		(c) =>
			consoleGap(c.at, pilot.x, pilot.z) <= economy.reach &&
			Math.abs(pilot.y - c.at.y) <= economy.sameFloor
	);
	return at ? at.building : null;
}

/**
 * The depot store the pilot stands at (#1616): its building while the
 * countdown runs and the pilot is on foot at one of its consoles (#2176), else null.
 * The HUD shows the store's chips on it; the step sells only then.
 */
export function storeNow(run: Run, rules: RunRules): number | null {
	if (!run.wallet || run.death.mia || countdownLeft(run, rules) === null) return null;
	return consoleNear(run, rules);
}

/**
 * Whether the countdown between waves is paused right now (#2177): in single
 * player while the pilot is at the depot store (unless `?storepause=off`).
 * Co-op (`rules.players > 1`) never pauses.
 */
export function countdownPaused(run: Run, rules: RunRules): boolean {
	if (rules.economy?.pauseInStore === false) return false;
	if ((rules.players ?? 1) > 1 || run.others) return false;
	return storeNow(run, rules) !== null;
}

/** What buying `item` would do now (#1616): null if it can, else why not. */
export function storeRefusal(run: Run, rules: RunRules, item: StoreItem): StoreRefusal | null {
	const economy = rules.economy;
	if (!economy || !run.wallet || storeNow(run, rules) === null) return 'closed';
	const price = priceOf(run.wallet, item, economy);
	if (price === null) return 'maxed';
	if (run.wallet.dolls < price) return 'short';
	return stocked(run, rules, item) ? null : 'full';
}

/** The run with `item` put where it goes (#1616, #1822), or null when there is nowhere to put it. */
function stocked(run: Run, rules: RunRules, item: StoreItem): Run | null {
	const economy = rules.economy!;
	const m = run.meters;
	switch (item) {
		case 'beacon': {
			// Into the hand (#918: one item at a time); one beacon in the city at a time (#927).
			const b = run.beacon;
			if (!rules.beacon || !b || heldBy(run, rules)) return null;
			if (b.phase !== 'shelf' && b.phase !== 'spent') return null;
			return {
				...run,
				beacon: { ...b, phase: 'carried', planted: null, strike: null, marked: [] }
			};
		}
		case 'swarm': {
			// Loaded into the Veritech's bay wherever it is parked (Scout's call): no crate to carry.
			if (!m || (m.bay === 'salvo' && m.missiles.level >= m.missiles.max)) return null;
			return { ...run, meters: loadBay(m, 'salvo', economy.swarmTicks) };
		}
		case 'rockets': {
			if (!m || (m.bay === 'dumbfire' && m.missiles.level >= m.missiles.max)) return null;
			return { ...run, meters: loadBay(m, 'dumbfire', m.missiles.max) };
		}
		case 'capacity':
			// Three more ticks on the pod's bar (#1822), filled: a bigger bar, not a refill. The
			// wallet's next level, paid by shop, is the upgrade (#1981); the machine's max stays.
			return m
				? {
						...run,
						meters: fillGun(
							m,
							economy.capacityTicks,
							podTicks(run.wallet, economy) + economy.capacityTicks
						)
					}
				: null;
		case 'rate':
		case 'damage':
		case 'armour':
			// The wallet's level is the upgrade (#1822): the gun and the hull read it.
			return run;
	}
}

/**
 * The beacon a pilot bought (#1822 review 3), kept up each step: `held`
 * while it is in the hand or lying out; gone home unspent, `owed`, when the
 * next one at any depot is free; spent (planted, or taken some other way),
 * the claim goes. Its shop falling on it there (`buildingFell`) spends it
 * unplanted: nobody used it, so it is owed still (#3205).
 */
function beaconClaim(run: Run): Run {
	const w = run.wallet;
	const phase = run.beacon?.phase;
	if (!w?.beacon || !phase) return run;
	const waits = phase === 'shelf' || (phase === 'spent' && !run.beacon?.planted);
	let claim: Wallet['beacon'] = w.beacon;
	if (w.beacon === 'held' && waits) claim = 'owed';
	else if (w.beacon === 'held' && phase !== 'carried' && phase !== 'dropped') claim = undefined;
	else if (w.beacon === 'owed' && !waits) claim = undefined;
	if (claim === w.beacon) return run;
	const rest = { ...w };
	delete (rest as { beacon?: unknown }).beacon;
	return { ...run, wallet: claim ? { ...rest, beacon: claim } : rest };
}

/** `waves` with the countdown between them at its end (#1616). */
export const countedDown = (waves: Waves, economy: EconomyTuning): Waves => ({
	...waves,
	phaseMs: Math.max(waves.phaseMs, economy.countdownMs)
});

/** What the bay holds, as the wallet counts what of it was bought (#1688). */
export const bayOf = (m: Meters) => ({ kind: m.bay, level: m.missiles.level });

/**
 * The store and the countdown, each step (#1616): every buy press read (and
 * any the store cannot take refused, so none banks up), then Ready, which
 * ends the countdown at once: the rumble and the next wave follow as at zero.
 * With others in the world it is only noted (`Run.ready`): everybody says it.
 */
function shop(step: RunStep, input: RunInput, rules: RunRules): RunStep {
	const economy = rules.economy;
	const asked = STORE_ITEMS.filter((item) => input.buy?.(item) ?? false);
	const atTruck = TRUCK_ITEMS.filter((item) => input.buy?.(item) ?? false);
	const ready = input.ready?.() ?? false;
	// Earth's lull ends on Ready too (#2906).
	if (ready && rules.invid) step = rules.invid.code.called(step, rules);
	// Earth's trucks (#2903) sell for scrap (#3438): no wallet there, nor a depot.
	if (rules.trucks) return rules.trucks.code.trucksStep(step, atTruck, rules);
	if (!economy || !step.run.wallet) return step;
	let run = beaconClaim(step.run);
	if (run.meters && run.wallet?.loaded)
		run = { ...run, wallet: loadKept(run.wallet, bayOf(run.meters)) };
	let store: NonNullable<RunStep['store']> | undefined;
	for (const item of asked) {
		const why = storeRefusal(run, rules, item);
		const paid = why ? null : pay(run.wallet!, item, economy);
		const next = paid ? stocked(run, rules, item) : null;
		if (!paid || !next) {
			store = { ...store, refused: { item, why: why ?? 'full' } };
			continue;
		}
		const { meters } = run;
		const loads = (item === 'swarm' || item === 'rockets') && meters && next.meters;
		const wallet = loads ? loadBought(paid, bayOf(meters), bayOf(next.meters)) : paid;
		run = { ...next, wallet };
		store = { ...store, bought: item };
	}
	if (ready && countdownLeft(run, rules) !== null && run.waves) {
		const { index } = run.waves;
		if (!run.others || run.ready !== index) store = { ...store, ready: true };
		run = run.others
			? { ...run, ready: index }
			: { ...run, waves: countedDown(run.waves, economy) };
	}
	if (store) return { ...step, run, store };
	return run === step.run ? step : { ...step, run };
}

/**
 * Protoculture picked up this step (#361, #701, #1822, #2425): walked into
 * on foot, closed on by a Battloid's hand (`reached`), or a rooftop doll set
 * down beside (`roofDoll`). Each id once a run, into `Run.collected`, paid
 * as `collectDoll` pays it, and said in `collected`.
 */
export function pickedUp(step: RunStep, rules: RunRules): RunStep {
	const { run } = step;
	const source = rules.pickups?.source ?? null;
	const found: PickedUp[] = [];
	const hand = step.reached?.kind === 'protoculture' ? step.reached : null;
	if (hand) found.push({ id: hand.id, kind: source?.kindOf(hand.id) ?? 'crystal', at: hand.hand });
	if (step.roofDoll) {
		const s = rules.dolls?.spots.find((d) => d.id === step.roofDoll);
		const at = s ? { x: s.x, y: s.y, z: s.z } : run.craft.position;
		found.push({ id: step.roofDoll, kind: source?.kindOf(step.roofDoll) ?? 'roof', at });
	}
	// On foot (not driving, not on the tram): what the soles walk into.
	const walking = playerModeOf(run) === 'foot' && !run.drive && !run.tramRide && !run.death.mia;
	const feet = walking ? bodyAt(run) : null;
	if (source && feet) {
		const { x, y, z } = feet;
		// Nothing left in a building that came down (#531) but what its fall threw out.
		const inside = source.within(x, y, z).filter((p) => !rules.ruins?.fallen(p.building));
		const rubble = (run.ruins?.thrown ?? []).filter((p) => inReach(p, x, y, z));
		for (const p of [...inside, ...rubble])
			if (dollShown(run, p)) found.push({ id: p.id, kind: p.kind, at: { x: p.x, y: p.y, z: p.z } });
	}
	if (!found.length) return step;
	let next = run;
	const picked: PickedUp[] = [];
	for (const p of found) {
		if (next.collected?.includes(p.id)) continue;
		next = { ...collectDoll(next, rules, p.id), collected: [...(next.collected ?? []), p.id] };
		picked.push(p);
	}
	return picked.length ? { ...step, run: next, collected: picked } : step;
}

/** Whether a doll is still to take in `run` (#2425): `dollShown`, for reach and the window dolls. */
export const dollOpen =
	(run: Run): DollOpen =>
	(p) =>
		dollShown(run, p);

/**
 * A doll picked up (#361, #1616, #1822): its worth into the wallet with the
 * economy (once an id), else a tick on every bar (#444).
 */
export function collectDoll(run: Run, rules: RunRules, id = ''): Run {
	if (!rules.economy || !run.wallet) return collectProtoculture(run, rules);
	const d = run.dolls;
	if (d && id && d.taken.includes(id)) return run;
	return {
		...run,
		wallet: earnDoll(run.wallet, dollWorth(id)),
		...(d && id ? { dolls: { ...d, taken: [...d.taken, id] } } : {})
	};
}

/**
 * Whether doll `p` is in the city now (#1822): always without the economy's
 * order, and never once the run has picked it up (#2425).
 */
export function dollShown(
	run: Run,
	p: { readonly id: string; readonly building: number }
): boolean {
	// Picked up already (#2425): gone for the rest of the run.
	if (run.collected?.includes(p.id)) return false;
	return !run.dolls || dollOut(run.dolls, p);
}

/**
 * The rooftop dolls out now and still to take (#1822): each glints, seen from
 * the street and from the air. Their roofs only while standing.
 */
export function roofDollsOut(run: Run, rules: RunRules): NonNullable<RunRules['dolls']>['spots'] {
	const d = run.dolls;
	const spots = rules.dolls?.spots;
	if (!d || !spots) return [];
	return spots.filter(
		(s) => d.roofs.includes(s.building) && !d.taken.includes(s.id) && !d.down.includes(s.building)
	);
}

/**
 * Whether doll `p` came with the last cleared wave and is still new (#1822):
 * it glints as it appears, through that wave's countdown.
 */
export function dollNew(
	run: Run,
	rules: RunRules,
	p: { readonly id: string; readonly building: number }
): boolean {
	const d = run.dolls;
	if (!d || !rules.economy || run.clock - (d.freshAt ?? -Infinity) > rules.economy.countdownMs)
		return false;
	return dollFresh(d, p) && !d.taken.includes(p.id);
}

/**
 * The gun pod as the pilot's upgrades make it (#1822): its rate a fifth
 * faster a level. The same object for the same level, step after step.
 */
const rated = new WeakMap<GunTuning, Map<number, GunTuning>>();
export function gunTuningOf(run: Run, rules: RunRules): GunTuning {
	const base = rules.gun ?? GUN;
	const scale = rules.economy ? rateScale(run.wallet, rules.economy) : 1;
	if (scale === 1) return base;
	let byScale = rated.get(base);
	if (!byScale) rated.set(base, (byScale = new Map()));
	let t = byScale.get(scale);
	if (!t) {
		// GUN types its rate as the canon's number; the upgrade's is a multiple of it.
		t = { ...base, roundsPerMinute: base.roundsPerMinute * scale } as GunTuning;
		byScale.set(scale, t);
	}
	return t;
}

/**
 * Hull hits the machine takes under the shield before it is lost (#441):
 * the death rules' 3, and one more each armour plating level (#1822). The
 * hull row's maximum (#1823 reads it).
 */
export function hullMax(
	run: Pick<Run, 'wallet'>,
	rules: Pick<RunRules, 'death' | 'economy'>
): number {
	const base = rules.death?.hullHits ?? 0;
	return rules.economy ? base + armourHits(run.wallet, rules.economy) : base;
}

/** The death rules with this pilot's hull (#1822): `hullHits` its `hullMax`. */
const plated = new WeakMap<DeathTuning, Map<number, DeathTuning>>();
export function deathTuningOf(
	run: Pick<Run, 'wallet'>,
	rules: Pick<RunRules, 'death' | 'economy'>
): DeathTuning | null {
	const t = rules.death;
	if (!t) return null;
	const hits = hullMax(run, rules);
	if (hits === t.hullHits) return t;
	let byHits = plated.get(t);
	if (!byHits) plated.set(t, (byHits = new Map()));
	let out = byHits.get(hits);
	if (!out) byHits.set(hits, (out = { ...t, hullHits: hits }));
	return out;
}

/** Metres on plan and over the roof within which a machine set down takes a rooftop doll (#1822). */
const ROOF_TAKE = { plan: 7, over: 12 } as const;

/**
 * A Guardian or Battloid set down on a roof beside a rooftop doll that is
 * out and not yet taken (#1822): its id for `pickedUp` to take (#2425).
 */
function roofDollReach(step: RunStep, rules: RunRules): RunStep {
	const { run } = step;
	const d = run.dolls;
	const spots = rules.dolls?.spots;
	const mode = run.mode;
	const form = playerModeOf(run);
	if (!d || !spots || !mode || (form !== 'guardian' && form !== 'battloid') || !mode.grounded)
		return step;
	const at = run.craft.position;
	for (const s of spots) {
		if (!d.roofs.includes(s.building) || d.taken.includes(s.id) || d.down.includes(s.building))
			continue;
		const over = at.y - s.y;
		if (over < 0 || over > ROOF_TAKE.over) continue;
		if (Math.hypot(at.x - s.x, at.z - s.z) > ROOF_TAKE.plan) continue;
		return { ...step, roofDoll: s.id };
	}
	return step;
}

function advanceWaves(step: RunStep, rules: RunRules): RunStep {
	const { run } = step;
	if (rules.invid && !worldDone(run)) return rules.invid.code.wavesStep(step, rules);
	if (!run.waves || !rules.waves || !rules.arrival || runLost(run) || worldDone(run)) return step;
	// Raids (#834): the cutscene runs on until the wave is down; the next breaks in elsewhere.
	const raid = run.raid && rules.raid ? raidStep(run, rules) : null;
	const before = raid?.raid ?? null;
	const out = stepWaves(
		run.waves,
		run.lead,
		rules.arrival,
		countdownPaused(run, rules) ? 0 : STEP_MS,
		waveTuning(rules)!,
		raid?.next,
		{ players: playersIn(run), ...(raid ? { more: raid.more, busy: raidWatching(before) } : {}) }
	);
	const after = raid?.blasted() ?? before;
	// A wave cleared brings new dolls (#1822), for each player, to buildings still standing.
	const dolls =
		out.events.cleared !== null && run.dolls && rules.dolls
			? { ...run.dolls, ...waveDolls(run.dolls, rules.dolls, run.clock, rules.players ?? 1) }
			: run.dolls;
	return {
		...step,
		// A new wave's foes take their ids as they come (#1540).
		run: stampFoes({
			...run,
			waves: out.waves,
			lead: out.lead,
			...(after ? { raid: after } : {}),
			...(dolls !== run.dolls ? { dolls } : {})
		}),
		...(out.events === NO_EVENTS
			? {}
			: { waves: raid?.blasted() ? { ...out.events, newHole: true as const } : out.events })
	};
}

/** How many play in the world (#3034): what a wave's size goes by as it breaks in. */
const playersIn = (run: Run): number => 1 + (run.others?.playing ?? 0);

/** Where everybody else in the world is (#3031), the arriving and the held too. */
const othersAt = (run: Run): Vec3[] => (run.others?.around ?? []).map((a) => a.quarry.position);

/**
 * A raid's step (#834, core/waves/raid): the cutscene on a step, and the
 * break-in for stepWaves should the rumble end now: a new hole, and where
 * the wave lands; `more`, the way in of one of its reserve. `blasted` is the
 * raid after a break-in, the hole kept.
 */
function raidStep(run: Run, rules: RunRules) {
	const t = rules.raid!.tuning ?? RAID;
	const foes = allFoes(run);
	const raid = stepRaid(run.raid!, foes, STEP_MS, t);
	let blasted: Raid | null = null;
	/** Where `slots` land out of `hole` and how they fly there, drawn by `draw`. */
	const wayIn = (
		{ hole }: CeilingBreach,
		index: number,
		draw: number,
		slots: readonly Slot[]
	): RaidEntry => {
		const player = [bodyAt(run), ...othersAt(run)];
		const avoid = [...(rules.repair?.racks.map((r) => r.at) ?? []), ...(rules.spare?.bays ?? [])];
		const settle = rules.waves!.settle;
		// Touching down (#1033): clear street under every spot, from a kerb up past its way down.
		const occ = rules.raid!.landing ? occludersOf(rules) : null;
		const street = (x: number, z: number) =>
			occ ? landingGround(occ, x, z, settle + t.headroom, t) : null;
		const to = rules.roam
			? pickLanding(
					rules.roam.world,
					hole,
					player,
					avoid,
					raid.seed,
					draw,
					slots.length,
					settle,
					t,
					occ ? (x, z) => street(x, z) !== null : null
				)
			: [];
		// Each stands its body's centre over the street as its model does.
		const land = occ
			? to.map((p, k) => {
					const ground = street(p.x, p.z);
					const model = foeModel(slots[k], rules.pods);
					return ground === null ? null : ground + standOf(model);
				})
			: undefined;
		return {
			hole: index,
			to,
			pace: t.pace,
			...(land ? { land } : {}),
			// Smooth flight in (#1471), each foe's own from the raid's seed; `?raidflight=rigid` the straight legs.
			...(rules.raid!.flight === 'rigid' ? {} : { flight: flightSeed(raid.seed, draw) })
		};
	};
	const next = (index: number, count: number): RaidBreak => {
		const hole = pickHole(rules.raid!.hall, rules.arrival!, raid.holes, raid.seed, index, t);
		const wave = waveFoes(rules.waves!, index, run.waves!);
		const slots = crowded(wave, playersIn(run)).slice(0, count);
		const entry = wayIn(hole, raid.holes.length, index, slots);
		blasted = raidBlast(raid, hole, entry.to[0] ?? hole.hole, t);
		return { breach: hole, entry, delayMs: t.blastMs };
	};
	/** One who waited outside (#3034): in by the wave's own hole, to a spot clear of everybody as they stand now. */
	const more = (slot: Slot, left: number): RaidBreak | null => {
		const breach = raid.holes.at(-1);
		if (!breach) return null;
		const entry = wayIn(breach, raid.holes.length - 1, run.waves!.index + 1000 * left, [slot]);
		return { breach, entry, delayMs: t.blastMs };
	};
	return { raid, next, more, blasted: () => blasted };
}

/**
 * The foes the player can aim at (#447): the lead, then the wave's escorts.
 * Without waves, just the lead. Down ones, and those still above the ceiling, are null.
 */
export function foesOf(run: Run): readonly (Lead | null)[] {
	return allFoes(run).map((foe) => (engaged(foe) ? foe : null));
}

/**
 * Which foe a weapon pointed from `origin` along `direction` is on: the one
 * nearest its line, by angle, of those ahead of it that it could see (#971
 * S2: a clear `ray` by MASKS.lock, so a foe behind a building is never locked
 * or aimed at past a visible one). An index into foesOf, or null for none.
 */
export function pickFoe(
	run: Run,
	origin: Vec3,
	direction: Vec3,
	occluders: Occluders | null = null
): number | null {
	let best: number | null = null;
	let bestCos = -Infinity;
	foesOf(run).forEach((foe, i) => {
		if (!foe) return;
		const to = sub(foe.position, origin);
		const d = length(to);
		const cos = d > 1e-6 ? dot(to, direction) / d : 1;
		if (cos <= bestCos) return;
		if (occluders && (cos <= 0 || !seen(occluders, origin, foe.position))) return;
		bestCos = cos;
		best = i;
	});
	return best;
}

/**
 * The foe the missiles' lock is on (#1540): the one it holds, by id, while it
 * is up and in sight, so a lock never slides to a foe nearer the nose; else
 * the one off the nose (`pickFoe`). A slot of foesOf, or null for none.
 */
export function lockFoe(run: Run, occluders: Occluders | null): number | null {
	const lock = run.missiles?.lock;
	if (lock?.locked && lock.on != null) {
		const k = slotOf(allFoes(run), lock.on);
		const f = k < 0 ? null : foesOf(run)[k];
		if (f && (!occluders || seen(occluders, run.craft.position, f.position))) return k;
	}
	return pickFoe(run, run.craft.position, forwardOf(run.craft), occluders);
}

/** How far short of a foe's middle a look may meet something and still see it, m: its own bulk. */
const FOE_SHORT = 4;

/** Whether the player could see a foe at `at` from `origin` (#971 S2): nothing MASKS.lock stops on between. */
function seen(occluders: Occluders, origin: Vec3, at: Vec3): boolean {
	return !ray(occluders, origin, at, 'lock', { short: FOE_SHORT });
}

/** The run's occluders (#971 S2): its own, or the city's the intruder roams. */
export function occludersOf(rules: RunRules): Occluders | null {
	return rules.occluders ?? rules.roam?.world.occluders ?? null;
}

/** Who a hit lands on (#971 S2). */
export type Victim =
	/** By its id (#1540, `idOf`), never its slot; `foeVictim` names the one in a slot. */
	| { readonly kind: 'foe'; readonly id: number }
	| { readonly kind: 'intruder' }
	/** An Invid Scout (#2895), by its id. */
	| { readonly kind: 'scout'; readonly id: number }
	| { readonly kind: 'machine' }
	| { readonly kind: 'pilot' };

/** Whose run this is (#2428): what they hit is theirs. */
export const youOf = (run: Pick<Run, 'you'>): PlayerId => run.you ?? SOLO;

/** Whether the player is in the brief post-hit invincibility window (#3739). */
export function pilotInvincible(run: Pick<Run, 'clock' | 'pilotHurt'>): boolean {
	return !!run.pilotHurt && run.clock < run.pilotHurt.safeUntil - 1e-6;
}

/** Velocity `(vx, vz)` pushed away from `source` at least `knock` m/s (cancelling any speed toward it). */
function awayVelocity(
	vx: number,
	vz: number,
	at: { readonly x: number; readonly z: number },
	source: Vec3,
	heading: number,
	knock: number
): { readonly vx: number; readonly vz: number } {
	const dx = at.x - source.x;
	const dz = at.z - source.z;
	const off = Math.hypot(dx, dz);
	const [nx, nz] = off > 1e-3 ? [dx / off, dz / off] : [-Math.sin(heading), -Math.cos(heading)];
	const along = vx * nx + vz * nz;
	const push = Math.max(0, along) + knock - along;
	return { vx: vx + nx * push, vz: vz + nz * push };
}

/** One hit (#971 S2), from any weapon, on any victim: `applyHit` is the only place damage is done. */
export interface Hit {
	readonly victim: Victim;
	/** A foe's or the space intruder's: this many, of `damage` each. Absent: 1. */
	readonly hits?: number;
	/** Per hit on a foe or the intruder; full shield hits on the machine. */
	readonly damage: number;
	/** On the machine: the shield's flare, toward where it came from (a unit vector). */
	readonly flare?: { readonly strength: number; readonly direction: Vec3; readonly range?: number };
	/**
	 * On the machine: it reaches the hull whatever the shield holds (a dumbfire
	 * point blank). On the pilot: no car they sit in takes it for them.
	 */
	readonly through?: boolean;
	/**
	 * Where it came from (#771): on the machine, for the MIA camera; on a foe,
	 * the side its shield flares (#1978), ahead of `shooter`, as a blast's
	 * centre. Null or absent when unknown.
	 */
	readonly source?: Vec3 | null;
	/** Where on a foe it struck (#1394): under its hips, it lames that leg. Absent: unknown. */
	readonly at?: Vec3;
	/**
	 * The player's fire (#1486): where the player was when the shot was fired.
	 * A foe it hits that had not spotted the player turns to it (guide/alert
	 * `shotFrom`). Absent: not the player's shot.
	 */
	readonly shooter?: Vec3;
	/**
	 * Whose blow it was (#2428): the foe it lands on remembers them
	 * (`Lead.hitBy`), for kill credit. Absent: no player's.
	 */
	readonly by?: PlayerId;
	/** On the pilot: the building that came down on them (#1518). */
	readonly building?: number;
	/** On the pilot: which Invid dealt the blow (#3571), carried onto a car it sets off. */
	readonly invid?: InvidKind;
	/** On the pilot: a Scout's disc (#3895), too light to knock them back, to make them safe after it, or to mark a car or the Cyclone's armour. */
	readonly light?: true;
	/** On an Invid: one tick of a beam it stands in (#4333), which chips nothing off it till it kills it. */
	readonly burns?: true;
	/** On the pilot: it has them off the Cyclone however slow they ride (#4461, earth/enforcerCrush). */
	readonly throws?: true;
}

/** What a hit did. */
export interface Struck {
	/** The run after it, its death included. */
	readonly run: Run;
	/** A foe's or the intruder's hit events. */
	readonly events: readonly HitEvent[];
	/** Where the victim was. */
	readonly at: Vec3;
	/** A foe's hull reached through its shield (#796), or the machine's hull struck. */
	readonly hull: boolean;
	/** The machine's shield flare, when it had one. */
	readonly shield: ShieldHit | null;
}

/**
 * A blow that reached a walker's hull under its hips lames that leg (#1394,
 * core/foes/mien): it limps on it from then on. Only with body language on,
 * and only the first leg hurt.
 */
function lamed(was: Lead, foe: Lead, hit: Hit, salt: number, rules?: RunRules): Lead {
	const t = rules?.mien;
	if (!t || !hit.at || !foe.walker || foe.mien?.limp != null) return foe;
	if (healthFraction(foe.health) >= healthFraction(was.health) - 1e-9) return foe;
	const rig = FOE_LOOKS[foeModel(foe, rules.pods)].rig;
	if (!rig) return foe;
	const limp = legStruck(foe, hit.at, foe.walker.stand, rig.leg.hip.y);
	if (limp === null) return foe;
	return { ...foe, mien: { ...(foe.mien ?? createMien(salt, t)), limp } };
}

/**
 * Shot from out of sight (#1486, guide/alert `shotFrom`, `sim`): the
 * player's fire that hits a foe sends it, unless it has spotted the player,
 * to where the shot came from, at any range, on its own record. Only with the
 * alert model on (`?hear=off` turns it off with the rest).
 */
function shotAt(foe: Lead, hit: Hit, hits: number, rules?: RunRules): Lead {
	if (!hit.shooter || hits <= 0 || !rules?.roam?.alert || !foe.roam || !leadAlive(foe)) return foe;
	const was = foe.roam.alert ?? createAlert();
	// Somebody else's shot (#3031) says nothing of the one it is after: `grudged` has it.
	const theirs = !!foe.hunt && hit.by !== undefined && hit.by !== foe.hunt.after;
	const alert = theirs ? was : shotFrom(was, hit.shooter);
	// A held pose skips the entire roam step, including the learned choice (#2113).
	// Drop the distraction before the next tick. A crouching pod still rises
	// before moving, and a burst never starts a new pause.
	const m = foe.mien;
	const awake =
		rules.mien && m && (m.hold !== 'beat' || alert.shot || theirs)
			? {
					...foe,
					mien: {
						...m,
						hold: null,
						holdMs: 0,
						look: null,
						talk: null,
						skyMs: 0,
						searchMs: Math.max(m.searchMs, rules.mien.beatMs[1]),
						squat: m.squat ? { ...m.squat, startled: true } : null
					}
				}
			: foe;
	return alert === was ? awake : { ...awake, roam: { ...foe.roam, alert } };
}

/** `foe` with a hit by a player it is not after remembered (#3031, core/foes/targets): it may turn on them. */
function grudged(foe: Lead, hit: Hit, hits: number, clock: number): Lead {
	if (hit.by === undefined || hits <= 0 || !(hit.damage > 0) || !leadAlive(foe)) return foe;
	return harmedBy(foe, hit.by, hit.damage * hits, clock, hit.shooter);
}

/**
 * The one damage path (#971 S2): `hit` on its victim, whatever fired it.
 * - A foe: its shield first (#796, `foeShields`), then its health; a hit
 *   wakes the one hit from Minmei's song (#450; open question 3, a guess).
 * - The space intruder: its health, never below 1 (#390).
 * - An Invid Scout (#2895): its health, and it turns to where the shot came from.
 * - The machine, flown or parked: its shield (when the run has one), and the
 *   hull when the shield is down or the hit goes `through`; the hull only
 *   with death on (#441).
 * - The pilot on foot: one hit is MIA, with death on. Every death of one is a
 *   hit here (#2428): a round, a fall, a building, the car lost under them.
 */
export function applyHit(run: Run, hit: Hit, rules?: RunRules): Struck {
	const v = hit.victim;
	const hits = hit.hits ?? 1;
	switch (v.kind) {
		case 'foe': {
			const slot = slotOf(allFoes(run), v.id);
			const foe = allFoes(run)[slot];
			// Gone since it was named: nobody is hit, never the foe now in its old slot.
			if (!foe)
				return {
					run,
					events: [],
					at: hit.at ?? hit.source ?? run.craft.position,
					hull: false,
					shield: null
				};
			const armour = {
				shields: rules?.foeShields ?? null,
				pods: rules?.pods ?? null,
				// The flare faces where the blow came from (#1978): a blast's centre,
				// else the shooter, else where it struck, else the craft as before.
				from: hit.source ?? hit.shooter ?? hit.at ?? run.craft.position,
				atMs: run.clock
			};
			const roused = (foe: Lead) => (hits > 0 && foe.transfix?.state === 'held' ? wake(foe) : foe);
			const shot = hurt(roused(foe), hits, hit.damage, armour);
			const hitFoe = hits > 0 && leadAlive(foe) ? interruptTalk(shot.lead) : shot.lead;
			const lame = lamed(foe, hitFoe, hit, saltOf(foe, slot), rules);
			const met = grudged(shotAt(lame, hit, hits, rules), hit, hits, run.clock);
			// The last player to hurt it (#2428); a blow on the wreck changes nothing.
			const credit = hit.by !== undefined && hits > 0 && hit.damage > 0 && leadAlive(foe);
			const lead = credit && met.hitBy !== hit.by ? { ...met, hitBy: hit.by } : met;
			return {
				run: lead === foe ? run : withFoe(run, slot, lead),
				events: shot.events,
				at: foe.position,
				hull: shot.hull,
				shield: null
			};
		}
		case 'intruder': {
			const worn = hitMany(run.intruderHealth, hits, hit.damage, 1);
			return {
				run: { ...run, intruderHealth: worn.health },
				events: worn.events,
				at: run.mission.intruder?.position ?? run.craft.position,
				hull: false,
				shield: null
			};
		}
		case 'scout': {
			const scout = run.scouts?.find((s) => s.id === v.id);
			if (!scout)
				return { run, events: [], at: hit.at ?? run.craft.position, hull: false, shield: null };
			// A Royal Command Battloid's shields, and where it is soft (#3432).
			const taken = scout.royal ? (rules?.scouts?.royals?.takes(scout, hit) ?? 1) : 1;
			// An Enforcer's shell (#3426) shrugs off what does not find its eye or its back.
			const damage = scout.enforcer ? enforcerTakes(scout, hit) : hit.damage * taken;
			const worn = hitMany(scout.health, hits, damage);
			// Shot from out of sight, it goes to see where that came from (#1486), as any foe.
			const alert =
				hit.shooter && worn.events.length ? shotFrom(scout.alert, hit.shooter) : scout.alert;
			const hurts = worn.health.left < scout.health.left;
			const chips =
				hurts && (!hit.burns || worn.health.left <= 0)
					? [...(scout.chips ?? []), chipOf(scout, hit.at, hit.source ?? hit.shooter)]
					: scout.chips;
			const after: Scout = { ...scout, health: worn.health, alert, ...(chips ? { chips } : {}) };
			return {
				run: { ...run, scouts: run.scouts!.map((s) => (s === scout ? after : s)) },
				events: worn.events,
				at: scout.position,
				hull: worn.events.length > 0,
				shield: null
			};
		}
		case 'machine': {
			let out = run;
			let shield: ShieldHit | null = null;
			let hull = true;
			if (rules?.shield && hit.flare) {
				const { strength, direction, range } = hit.flare;
				const struck = strikeShield(
					run.shield,
					{
						strength,
						direction,
						// Everything the player takes, a share off (#1241, combat/damage INCOMING).
						damage: hit.damage * INCOMING,
						...(range !== undefined ? { range } : {})
					},
					run.clock,
					rules.shield
				);
				out = { ...out, shield: struck.shield };
				shield = struck.hit;
				hull = !!hit.through || struck.hit.down;
			}
			// Armour plating (#1822): more hull hits under the shield, a level each.
			const tuning = rules ? deathTuningOf(run, rules) : null;
			if (hull && tuning)
				out = {
					...out,
					death: hullStruck(out.death, run.clock, run.craft.position, tuning, hit.source ?? null)
				};
			return { run: out, events: [], at: run.craft.position, hull, shield };
		}
		case 'pilot': {
			const at = bodyAt(run);
			if (run.death.mia) return { run, events: [], at, hull: false, shield: null };
			// In the Alpha Fighter (#4473) it takes it, and lost it leaves them on foot.
			const alpha = rules?.alphaHangar?.flight;
			if (alpha?.inAlpha(run)) {
				const now = alpha.struck(run, hit.damage, rules!);
				return { run: now, events: [], at, hull: now !== run, shield: null };
			}
			// Post-hit invincibility (#3739): blocks all attackers without extra damage, knockback, or timer reset.
			if (!hit.through && pilotInvincible(run))
				return { run, events: [], at, hull: false, shield: null };
			// In a car (#810), the car takes it: a few and it dies, and the pilot with it
			// (#1404, `lostWithCar`). A wreck shields nobody: a hit on one reaches the pilot.
			// Nor does a bike (#2894): its rider sits in the open, hit as on foot, until it is folded round them (#2915).
			const armourTuning =
				hit.through || hit.building !== undefined || !run.drive
					? undefined
					: rules?.drive?.tuning.classes[run.drive.cls].armour;
			const guarded =
				!!armourTuning && !!run.drive?.armour && run.drive.armour.k >= armourTuning.guards;
			const isBike = !!(run.drive && rules?.drive?.tuning.classes[run.drive.cls].bike);
			if (hit.light && (guarded || (run.drive && !isBike && !(rules?.death && wrecked(run.drive)))))
				return { run, events: [], at, hull: false, shield: null };
			if (guarded) {
				const plated = rules!.drive!.code.armourHit(run.drive, hit.source);
				if (plated) {
					const took = plated !== run.drive;
					const safe =
						took && hit.invid === 'scout'
							? {
									pilotHurt: {
										...run.pilotHurt,
										damage: pilotHarm(run),
										safeUntil: run.clock + SCOUT.claw.invincibleMs
									}
								}
							: {};
					return {
						run: { ...run, drive: plated, ...safe },
						events: [],
						at,
						hull: false,
						shield: null
					};
				}
			}
			const car = isBike ? null : run.drive;
			if (car && rules?.drive && !hit.through && !(rules.death && wrecked(car))) {
				const struck = rules.drive.code.hitCar(car, 1, hit.invid);
				const knocked =
					hit.invid === 'scout' && !struck.drive.blown && hit.source
						? {
								...struck.drive,
								...awayVelocity(
									struck.drive.vx,
									struck.drive.vz,
									struck.drive,
									hit.source,
									struck.drive.heading,
									SCOUT.claw.knock.car
								)
							}
						: struck.drive;
				const safe =
					hit.invid === 'scout' && !struck.drive.blown
						? {
								pilotHurt: {
									...run.pilotHurt,
									damage: pilotHarm(run),
									safeUntil: run.clock + SCOUT.claw.invincibleMs
								}
							}
						: {};
				return {
					run: { ...run, drive: knocked, ...safe },
					events: [],
					at,
					hull: false,
					shield: null
				};
			}
			if (!rules?.death) return { run, events: [], at, hull: false, shield: null };
			const prevDamage = pilotHarm(run);
			const fatal = !!hit.through || guarded || prevDamage + hit.damage >= 1 - 1e-6;
			if (!fatal) {
				if (!(hit.damage > 0)) return { run, events: [], at, hull: false, shield: null };
				const pilotHurt: PilotHurt = {
					damage: prevDamage + hit.damage,
					safeUntil:
						hit.invid === 'scout' && !hit.light
							? run.clock + SCOUT.claw.invincibleMs
							: (run.pilotHurt?.safeUntil ?? 0),
					// Any hurt puts the mending off (#4072).
					healsAt: run.clock + HEAL.waitMs
				};
				let { drive, foot } = run;
				if (hit.source && !hit.light) {
					if (drive && isBike) {
						const v = awayVelocity(
							drive.vx,
							drive.vz,
							drive,
							hit.source,
							drive.heading,
							SCOUT.claw.knock.bike
						);
						// Riding along, a Scout's claw has them off it (#4093): the way they went, and away from it.
						const speed = Math.hypot(drive.vx, drive.vz);
						const off =
							(hit.throws ||
								(hit.invid === 'scout' &&
									speed >= (rules.drive?.tuning.thrown?.claw ?? Infinity))) &&
							!run.opening &&
							thrownOff(run, run.cars, drive, { way: { x: v.vx, z: v.vz }, speed }, rules, false);
						if (off)
							return {
								// What its armour had in the air flies on without them (#4449, as getting off does: #3298).
								run: rules.drive!.code.leftAloft(run, {
									...run,
									pilotHurt,
									drive: null,
									foot: off.pilot,
									footBefore: off.pilot,
									cars: rules.drive!.code.withMoved(run.cars, off.car)
								}),
								events: [],
								at,
								hull: false,
								shield: null
							};
						drive = { ...drive, ...v };
						if (foot) foot = { ...foot, ...v };
					} else if (foot && !drive) {
						const v = awayVelocity(
							foot.vx,
							foot.vz,
							foot.position,
							hit.source,
							foot.facing,
							SCOUT.claw.knock.foot
						);
						// They stagger the way it shoves them (#4082, onfoot/reactions).
						const shove = Math.atan2(v.vx - foot.vx, v.vz - foot.vz);
						foot = { ...foot, ...v, reaction: { how: 'claw', ms: 0, shove } };
					}
				}
				return {
					run: {
						...run,
						pilotHurt,
						...(drive !== run.drive ? { drive } : {}),
						...(foot ? { foot } : {})
					},
					events: [],
					at,
					hull: false,
					shield: null
				};
			}
			const lostBike =
				isBike && hit.invid && run.drive && !run.drive.blown
					? { drive: { ...run.drive, litBy: hit.invid } }
					: {};
			const out = {
				...run,
				...lostBike,
				death: pilotKilled(run.death, run.clock, at, hit.source ?? null, hit.building)
			};
			return { run: out, events: [], at, hull: false, shield: null };
		}
	}
}

/** The intruder's fire on the machine (death/fireOnMachine) as one hit: its shield's flare toward the first that landed. */
function machineHit(
	run: Run,
	blow: { damage: number; from: Vec3; range: number; source: Vec3 | null }
): Hit {
	return {
		victim: { kind: 'machine' },
		damage: blow.damage,
		flare: {
			strength: Math.min(1, 0.4 + blow.damage / 2),
			direction: blow.from,
			range: blow.range
		},
		source: blow.source ?? nearestFoe(run, run.craft.position)
	};
}

export const forwardOf = (craft: FlightState) =>
	rotateVector(craft.orientation, { x: 0, y: 0, z: 1 });

/** `s` with the run held: a Shock Trooper as deep in the ground as it is, too (#3425), and an Enforcer's feet where they are (#3426). */
function invidHeld(s: Scout): Scout {
	const { trooper, enforcer } = s;
	const held = scoutHeld(s);
	if (enforcer) return { ...held, enforcer: { ...enforcer, treadBefore: enforcer.tread } };
	return trooper ? { ...held, trooper: { ...trooper, sunkBefore: trooper.sunk } } : held;
}

/**
 * MIA (#441): the run holds on the killing blow. Every press is read and
 * dropped (every one of `PRESSES`, core/net/messages: core/skipTap.test), so
 * none banks up into the retry; only the clock moves. A cutscene holds the
 * run the same way, and the victory stamp, whose step holds the clock too
 * (`clockHeld`). `used`: the Use already read this step (a cutscene's
 * skip). A dropped Use's release tap is owed and dropped too (#1564).
 */
function frozen(run: Run, input: RunInput, used = false): Run {
	input.launch();
	input.intent();
	input.transform?.();
	input.hold?.();
	input.battloid?.();
	input.fire?.();
	input.aim?.();
	input.missile?.();
	input.shoot?.();
	const exit = (input.exit?.() ?? false) || used;
	input.foot?.();
	input.drop?.();
	const tap = input.exitTap?.() ?? false;
	const held = input.exitHeld?.() ?? false;
	input.skip?.();
	for (const item of [...STORE_ITEMS, ...TRUCK_ITEMS]) input.buy?.(item);
	input.ready?.();
	const lead = run.lead && { ...run.lead, before: run.lead.position };
	const still: Run = {
		// What they have in the air is theirs, so it holds even in a world that goes on (#3943).
		...owing(flyingHeld(run), (exit || !!run.tapOwed) && !tap && !held),
		craftBefore: run.craft,
		footBefore: run.foot,
		roll: 0,
		yaw: 0,
		boost: false,
		clock: run.clock + STEP_MS
	};
	// The world goes on without them (#2429): only the player holds.
	if (worldDone(run)) return still;
	return {
		...still,
		missionBefore: run.mission,
		lead,
		...(run.scouts ? { scouts: run.scouts.map(invidHeld) } : {}),
		...(run.discs ? { discs: run.discs.map((d) => ({ ...d, beforeMs: d.ageMs })) } : {}),
		...(run.swarm ? { swarm: run.swarm.map((m) => ({ ...m, before: m.at })) } : {}),
		// The victory stamp's clock (#447) runs on under it, but not under MIA (#1570):
		// a death in the won window cancels the win, so the run ends one way only.
		// End run's (#1590) runs on too, for its prompt.
		waves: heldWaves(
			(run.waves?.phase === 'won' || run.waves?.over === 'quit') && !run.death.mia
				? { ...run.waves, phaseMs: run.waves.phaseMs + STEP_MS }
				: run.waves
		)
	};
}

/**
 * Every burning car's fuse put back a step under a cutscene (#3202): the driven
 * car's, the moved ones' and the street's own. The clock runs on for the trams,
 * and a fuse that ran with it would blow the car on a pilot held in the seat.
 */
function fusesWait(run: Run): Run {
	const wait = <C extends CarFire>(c: C): C =>
		c.burning ? { ...c, burning: fuseDelayed(c.burning, STEP_MS) } : c;
	const { drive, cars, street } = run;
	const own = drive?.burning ? { ...run, drive: wait(drive) } : run;
	// The world's cars once a tick, in the step that moves it (#2429).
	if (worldDone(run)) return own;
	const fuses = street?.damage.fuses;
	return {
		...own,
		...(cars?.some((c) => c.burning) ? { cars: cars.map(wait) } : {}),
		...(street && fuses?.length
			? {
					street: {
						...street,
						damage: {
							...street.damage,
							fuses: fuses.map((f) => ({ ...f, fuse: fuseDelayed(f.fuse, STEP_MS) }))
						}
					}
				}
			: {})
	};
}

/**
 * Every building's time put back a step under a cutscene (#3987), as the cars'
 * fuses are: a pilot held inside one has the rest of its rumble to get out. The
 * world's, so once a tick, in the step that moves it (#2429).
 */
function ruinsWait(run: Run): Run {
	const { ruins } = run;
	if (!ruins || worldDone(run)) return run;
	const buildings = ruinsDelayed(ruins.buildings, STEP_MS / 1000);
	return buildings === ruins.buildings ? run : { ...run, ruins: { ...ruins, buildings } };
}

/**
 * `frozen` under a cutscene, with the trams running on (#2560): the pilot in a
 * car, and whatever lies in one, go with it as in play, so the scene never
 * leaves them behind on the beam; a pilot in a doorway holds its doors. The
 * classic ride (`tramRide`) finds its place again from the clock.
 */
export function heldInCut(run: Run, input: RunInput, rules: RunRules, used = false): Run {
	let still = ruinsWait(fusesWait(frozen(run, input, used)));
	const kit = rules.foot;
	if (!kit?.tram || kit.tramRide === 'classic') return still;
	const holds = doorHolds(run, rules);
	still = withHolds(still, holds);
	const pilot = still.footBefore;
	if (pilot && playerModeOf(run) === 'foot' && !run.drive) {
		const { carry } = trainsStep(run, kit, kit.tram, still.clock, holds);
		still = { ...still, foot: carry(pilot, pilot.grounded ? 0 : 2) };
	}
	const trains = worldDone(run) ? null : trainFrames(run, still, rules);
	return trains ? carryLying(still, trains.was, trains.now, rules) : still;
}

/** Just after a throw (#2475): a Use never gets the pilot out. */
const exitQuiet = (run: Run): boolean => run.clock < (run.exitQuietUntil ?? 0);

/** `run` owing the tap of a dropped Use (#1564), or not: the same run when nothing changes. */
function owing(run: Run, owed: boolean): Run {
	return owed === !!run.tapOwed ? run : { ...run, tapOwed: owed };
}

/**
 * What hurt the player this step (#441), once everything has moved: a graze
 * with the shield down, and the city intruder's fire. On the machine its fire
 * drains the shield first, and only a hit with it down reaches the hull; on
 * foot one hit is MIA, and so is a foe's foot come down on them (#3017). Out
 * of the machine, the parked one takes nothing yet (#451).
 */
function reckon(step: RunStep, rules: RunRules): RunStep {
	const tuning = rules.death;
	if (!tuning) return step;
	const before = step.run;
	let { run, hit } = step;
	// The graze's hit with the shield down (#227) reaches the hull, through the one damage path.
	// A ram's (#903) did already, in the contact step.
	if (hit?.down && !step.ram)
		run = applyHit(run, { victim: { kind: 'machine' }, damage: 0, source: null }, rules).run;
	// The foes' fire, whichever player's step moved them (#3031); none while still on the way in.
	const safe = safeNow(run);
	const theirs = theirFire(run);
	const fire = theirs ?? step.intruderFire;
	let shots = safe ? [] : (fire?.shots ?? []);
	// The Destroid's rounds (#927) land as the foes' shells do on whoever is under them.
	let blasts: readonly Vec3[] = safe
		? []
		: [...(fire?.blasts ?? []), ...(step.beacon?.landed ?? [])];
	// Another's step fired it before this player moved: it meets them where they stood then.
	const body = theirs ? run.craftBefore.position : run.craft.position;
	// A car held in front (#2356): what comes from ahead lands on it, until it is emptied.
	let soaked: CarStruck[] = [];
	if (run.mode?.carry && playerModeOf(run) === 'battloid') {
		const s = carSoaks(run, shots, blasts, tuning, rules);
		({ run, shots, blasts } = s);
		soaked = s.struck;
	}
	// What its rounds and shells stop on (#971 S2): a wall, a deck, a car between shields you.
	const occluders = occludersOf(rules);
	let parked = step.parked ?? null;
	// What hurts the player is its mode's `damage` row (#971 S5, core/playerMode).
	const pilot = capsOf(run).damage === 'one-hit' ? run.foot : null;
	if (pilot) {
		const soles = pilot.position;
		// The foot that came down on them this step (#3017), whichever player's step moved it.
		const stomper =
			rules.footStomp && !run.drive && !run.tramRide
				? stompedBy(allFoes(run), run.clock, soles, rules.footStomp, occluders)
				: null;
		const killer = stomper
			? { from: stomper.position }
			: pilotKiller(
					shots,
					blasts,
					theirs && run.footBefore ? run.footBefore.position : soles,
					tuning,
					occluders
				);
		if (killer)
			run = applyHit(
				run,
				{ victim: { kind: 'pilot' }, damage: 1, source: killer.from ?? nearestFoe(run, soles) },
				rules
			).run;
		else if (
			run.hangar &&
			!untouched(run.hangar) &&
			!machineBelow(run.spacy) &&
			(shots.length || blasts.length)
		) {
			// The parked Veritech (#451); never the spare before it is first boarded (#674), nor a
			// machine down in its hangar (#1774): its shield, then its hull, as if the pilot were in it.
			const blow = fireOnMachine(shots, blasts, run.craft.position, tuning, null, occluders);
			if (blow.damage > 0 && blow.from) {
				const was = run.death;
				run = applyHit(run, machineHit(run, { ...blow, from: blow.from }), rules).run;
				let lost: Vec3 | null = null;
				if (run.death.mia && !was.mia) {
					lost = { ...run.craft.position };
					// The spare rises; with none left (or nowhere for it), the run ends.
					const spare =
						(run.hangar?.spares ?? 0) > 0 ? spareUp({ ...run, death: was }, lost, rules) : null;
					if (spare) run = spare;
				}
				parked = { fired: parked?.fired ?? false, hit: true, lost };
			}
		}
	} else if (shots.length || blasts.length) {
		const blow = fireOnMachine(shots, blasts, body, tuning, kneeling(run, rules), occluders);
		if (blow.damage > 0 && blow.from) {
			const struck = applyHit(run, machineHit(run, { ...blow, from: blow.from }), rules);
			run = struck.run;
			hit ??= struck.shield;
		}
	}
	if (run === step.run && hit === step.hit) return step;
	const hull = run.death.hits > before.death.hits || !!step.death?.hull;
	const cars = soaked.length ? { cars: [...(step.cars ?? []), ...soaked] } : {};
	const mia = (!!run.death.mia && !before.death.mia) || !!step.death?.mia;
	return {
		...step,
		run,
		hit,
		...cars,
		...(hull || mia ? { death: { hull, mia } } : {}),
		...(parked ? { parked } : {})
	};
}

/**
 * The protoculture at work this step (#2898, core/earth/feel), all the Invid
 * feel: the Cyclone's engine while it runs, ridden or not, a cracked cell (#2900), a torn Flower of Life (#3227), and
 * the hand blaster as it fires.
 */
function pulsesOf({ run, blaster }: RunStep, rules: RunRules): Pulse[] {
	const kit = rules.drive;
	const d = run.drive;
	const engine = !!kit && !!d && !!kit.tuning.classes[d.cls].bike && kit.code.engineOn(d);
	// From further off in armour (#2915).
	const reach = engine ? FEEL.engine * kit.code.feltAs(d, kit.tuning.classes[d.cls].armour) : 0;
	const loose = (kit && run.cars?.filter(kit.code.runsLoose)) || [];
	return [
		...(engine ? [{ at: { x: d.x, y: d.y, z: d.z }, reach, runs: true } as const] : []),
		// One its rider jumped off (#3816), until it stops.
		...loose.map(({ x, y, z }): Pulse => ({
			at: { x, y, z },
			reach: FEEL.engine,
			runs: true,
			empty: true
		})),
		...(rules.alphaHangar?.flight.pulses(run) ?? []),
		...(rules.decoy?.code.loosePulses(run, rules) ?? []),
		...(rules.flowers?.code.tornPulses(run, rules) ?? []),
		...(blaster?.ping ? [blaster.ping] : [])
	];
}

/**
 * The sandstorm (#2899, core/earth/storm): whoever has got to its heart, on
 * foot or riding, is turned to face the town where they stand. They were there
 * a step ago too, so nothing draws them swinging round.
 */
function stormed(step: RunStep, storm: StormCode): RunStep {
	const { foot, drive } = step.run;
	if (!foot || step.run.death.mia) return step;
	const turn = drive
		? storm.stormTurn(drive, drive.heading)
		: storm.stormTurn(foot.position, foot.yaw);
	if (!turn) return step;
	const pilot = storm.turnedPilot(foot, turn);
	return {
		...step,
		storm: turn,
		run: {
			...step.run,
			foot: pilot,
			footBefore: pilot,
			...(drive ? { drive: storm.turnedDrive(drive, turn) } : {})
		}
	};
}

/** A machine is near the player on foot within this (m), as the Regis speaks of it (#3917). */
const NEAR_MACHINE = 10;

/**
 * What the Regis says (#3916, #3917, earth/regis) of a step that left the Invid as `step`
 * has them, `was` as theirs began (the player already moved), `stood` where the player
 * was before they moved (#4528), `went` what each did: `step` with it told. Without her
 * rules, `step` as it is.
 */
function regisTold(
	step: RunStep,
	{ run: was, flowers }: RunStep,
	rules: RunRules,
	stood: Vec3,
	went: readonly ScoutStep[] = []
): RunStep {
	const { run } = step;
	const kit = rules.scouts;
	if (!kit?.regis || !was.scouts || !run.scouts) return step;
	const at = bodyAt(run);
	const { waves } = run;
	const { regis, said } = kit.regis.spoken(was.regis, {
		was: was.scouts,
		now: run.scouts,
		down: went.flatMap((w) => (w.down ? [{ at: w.down, kind: w.scout.kind ?? 'scout' }] : [])),
		ears: [at, ...othersAt(run)],
		wasEars: [stood],
		rumbles: rules.ruins?.rumbles(),
		wave: {
			index: waves?.index ?? -1,
			fighting: waves?.phase === 'fighting',
			seed: waves?.endless?.seed ?? waves?.seed ?? 0,
			...(waves?.invidReserve ? { left: waves.invidReserve.queue.length } : {})
		},
		quarry: {
			at,
			hurt: [was.pilotHurt?.damage ?? 0, run.pilotHurt?.damage ?? 0],
			fallen: !!run.death.mia,
			alone: !run.others,
			machine: () => (run.drive ? 'on' : besideBike(run, rules, NEAR_MACHINE) ? 'near' : null)
		},
		layout: kit.world.layout,
		pulses: pulsesOf(step, rules),
		shelter: rules.flowers?.code.shelterNow(run, rules),
		torn: flowers?.torn
	});
	// Her first line of all is shown (#4164), the player safe meanwhile.
	const next = { ...run, regis, scouts: kit.regis.obeyed(run.scouts, said) };
	const plays = playsCutScenes(rules);
	const seen = kit.regis.shown(next, was.regis, said, kit.world, plays);
	return { ...step, run: seen, ...(said.length ? { regis: said } : {}) };
}

/** The Invid hive (#4365, earth/hiveStep), set off or settling, before its guards move. */
function hived(step: RunStep, rules: RunRules): RunStep {
	const { run } = step;
	if (!rules.hive || !run.hive) return step;
	const players = [bodyAt(run), ...othersAt(run)];
	return rules.hive.code.hiveStep(step, pulsesOf(step, rules), players, rules);
}

/**
 * The Invid Scouts' step (#2895, core/earth/scout): each after the
 * player's body in the world, which is handed to it, with the protoculture at work. A claw that lands is a hit on the pilot,
 * by the one damage path. `stood` is where the player was as the whole step began.
 */
function scouted(step: RunStep, rules: RunRules, stood: Vec3): RunStep {
	const { run } = step;
	if (!rules.scouts || !run.scouts?.length) return step;
	if (run.death.mia) return regisTold(step, step, rules, stood);
	const { foot } = run;
	const body = {
		position: bodyAt(run),
		afoot: capsOf(run).body === 'pilot',
		...(rules.drive?.code.inArmour(run.drive) ? { armoured: true as const } : {}),
		// A jump is their own, and may well be up on a roof.
		...(foot && !run.drive && !foot.grounded && (foot.tossed || foot.tumble)
			? { aloft: true as const }
			: {})
	};
	// With a jet up (#4364), who each of them is after; null without one, and all is as it was.
	const air = rules.alphaHangar?.air;
	const hunt = air?.huntOf(run, body) ?? null;
	const quarry: ScoutQuarry = hunt?.mine ?? body;
	const { world, soldiers, troopers, enforcers, royals, regis: her, swarm: trial } = rules.scouts;
	// None of the big ones lands on one of them (#4163).
	const players = [quarry.position, ...othersAt(run)];
	// The one the Regis is in (#3916) stands and gestures.
	const speaks = her && run.regis?.speaks;
	const allPulses = pulsesOf(step, rules);
	const fallen = rules.ruins?.fallen;
	const rumbles = rules.ruins?.rumbles();
	const shelter = rules.flowers?.code.shelterNow(run, rules);
	const shakes =
		troopers && run.scouts.some((s) => s.trooper) ? troopers.shakesOf(step, rules) : [];
	// Several (#2906) look in different places: each goes by what the rest are doing now.
	// What each has its mind on, off what it sensed of the last step (#4059).
	const minded = rules.scouts.colony?.curious?.code.attending(run, rules, rumbles, fallen);
	const invid = minded?.scouts ?? run.scouts;
	const keeps = rules.hive?.code;
	const heeded = soldiers?.heeding(invid) ?? invid;
	const now = keeps ? heeded.map((s) => (s.hive ? keeps.untold(s) : s)) : [...heeded];
	// In the hive's own flowers, and it calm (#4365), none of them sees anybody.
	const hidden = !!keeps?.hides(run, rules, quarry.position);
	// The experiment (#3507) sees them all as the step began, and never `now`, which changes as each one goes.
	const picks = trial?.code.picksOf(trial, run.scouts, world, rules.storm?.stormHides);
	/** Another player that Invid is after in this step, by its place among them. */
	const whose = now.map((s) => hunt?.of(s).id);
	const went = now.map((s, k): SoldierStep & TrooperStep & EnforcerStep & RoyalStep => {
		const quarry: ScoutQuarry = hunt?.of(s) ?? body;
		const pulses = hunt?.feels(s, allPulses) ?? allPulses;
		// The dust (#2899) hides the player from its eyes as it hides it from theirs; an engine it still feels.
		// A jet is up over it (#4364).
		const lost =
			!quarry.flying && (hidden || !!rules.storm?.stormHides(s.position, quarry.position));
		// A guard of the hive's (#4365) has places and a reach of its own.
		const guards = s.hive && keeps ? keeps : null;
		const home = guards ? rules.hive!.world : world;
		const feels = guards?.guardPulses(run, rules, pulses) ?? pulses;
		const taken = now.flatMap((o, i) =>
			i !== k && scoutUp(o) && o.hive === s.hive ? (o.mind.place ?? []) : []
		);
		const plants = rules.flowers?.code.plantsNow(run, rules, now, k);
		const peeked = now.flatMap((o, i) => (i !== k && scoutUp(o) ? (o.mind.peek ?? []) : []));
		const seen = lost || guards?.strays(rules, quarry.position) ? null : quarry;
		const others = now.filter((o, i) => i !== k && scoutUp(o));
		/** Its own mind's step. */
		const minds = (s: Scout): SoldierStep & TrooperStep & EnforcerStep & RoyalStep =>
			s.royal && royals
				? royals.stepOne(s, seen, world, step, pulses, others, fallen, rumbles, shelter)
				: s.enforcer && enforcers
					? enforcers.stepOne(s, seen, world, pulses, fallen, shelter, players)
					: s.trooper && troopers
						? troopers.stepOne(
								s,
								seen,
								quarry.position,
								home,
								shakes,
								others,
								fallen,
								rumbles,
								shelter,
								feels,
								troopers.graspOf(run)
							)
						: s.kind && soldiers
							? soldiers.stepOne(
									s,
									seen,
									world,
									step,
									pulses,
									others,
									fallen,
									rumbles,
									shelter,
									players
								)
							: stepScout(
									s,
									seen,
									home,
									STEP_MS,
									fallen,
									feels,
									taken,
									plants,
									peeked,
									others,
									rumbles,
									picks?.[k],
									shelter,
									!!troopers,
									minded?.heeds[k]
								);
		const out =
			// Coming down out of the sky (#3431), it has no eyes for anybody yet.
			rules.invid?.code.comesDown(s, run, rules, now) ??
			guards?.idles(s, run, rules, players) ??
			her?.holds(s, speaks, now, world, rumbles) ??
			// Raiding the Alpha Fighter's hangar (#4369).
			rules.alphaHangar?.code.stepThief(
				s,
				run,
				rules,
				{ quarry: seen, pulses: allPulses, fallen },
				world,
				minds
			) ??
			// Up after a jet (#4364), or on its way.
			hunt?.step(s, { quarry, seen, pulses, others, fallen, shelter }, world, minds) ??
			minds(s);
		now[k] = minded?.turned(k, out.scout) ?? out.scout;
		return out;
	});
	const relayed = trial
		? trial.code.relayOf(trial, now, went, soldiers?.relay)
		: { scouts: soldiers?.relay(now, went) ?? now };
	const told = relayed.scouts;
	let next: Run = { ...run, scouts: scoutsApart(told, world, STEP_MS, fallen, speaks?.who) };
	const minds = trial?.code.toldOf(trial, run.scouts, next.scouts!, world, {
		...{ pulses: allPulses, rumbles, picks, hides: rules.storm?.stormHides }
	});
	const orders = relayed.orders;
	const curious = minded?.told(next.scouts!);
	const cues =
		minded && rules.scouts.colony!.curious!.code.cuesOf(run.scouts, next.scouts!, run.colony!.tick);
	const beforeHarm = next.pilotHurt?.damage ?? 0;
	const blows: InvidBlow[] = [];
	for (const [k, w] of went.entries()) {
		if (!w.struck) continue;
		const hit: Hit = {
			victim: { kind: 'pilot' },
			damage: SCOUT.claw.damage,
			source: w.scout.position,
			invid: w.scout.kind ?? 'scout'
		};
		const to = whose[k];
		if (to !== undefined) blows.push({ to, hit });
		else if (!next.death.mia) next = applyHit(next, hit, rules).run;
	}
	// Off the Cyclone by a claw (#4093): told as any way off it is.
	const clawedOff =
		run.drive && !next.drive && !next.death.mia
			? {
					drive: {
						...step.drive,
						...{ out: true as const, thrown: true as const, bike: true as const },
						step: {
							slide: 0,
							...step.drive?.step,
							bump: Math.max(
								step.drive?.step?.bump ?? 0,
								rules.drive?.tuning.thrown?.bike.bump ?? 0
							)
						}
					}
				}
			: {};
	const lased = soldiers?.firing(next, went, quarry, rules, hunt?.others);
	if (lased) next = lased.run;
	const beams = lased?.beams ?? [];
	const flown = troopers?.flying(next, went, quarry, rules, hunt?.others);
	if (flown) next = flown.run;
	const pilotHurt = !next.death.mia && (next.pilotHurt?.damage ?? 0) > beforeHarm;
	const beforeSwarm = next.death.mia;
	const swarm = royals?.swarming(next, went, quarry, rules, hunt?.others);
	if (swarm) next = swarm.run;
	const swarmKilled = !beforeSwarm && !!next.death.mia;
	const bursts = (swarm?.landed ?? []).map((l) => l.at);
	const discs = [...(flown?.landed ?? []), ...(swarm?.landed ?? [])];
	const launches = went.flatMap((w) => w.launches?.from ?? []);
	const hums = went.flatMap((w) => w.hums ?? []);
	const warns = went.flatMap((w) =>
		w.warns && w.scout.royal?.act?.kind === 'pods' ? [w.warns] : []
	);
	const heaved = enforcers?.heaving(next, went, quarry, rules, hunt?.others);
	if (heaved) next = heaved.run;
	blows.push(
		...(lased?.blows ?? []),
		...(flown?.blows ?? []),
		...(swarm?.blows ?? []),
		...(heaved?.blows ?? [])
	);
	const heavy = heaved?.heavy;
	const over = bodiesFall(next, went);
	next = over.run;
	const { crashes } = over;
	const invidShots = invidShotsOf(went, beams.length);
	const fired = went.flatMap((w) => w.fires?.barrels[0] ?? []);
	const [ridges, swells, breaks, digs] = (['ridged', 'swells', 'breaks', 'digs'] as const).map(
		(what) => went.flatMap((w) => w[what] ?? [])
	) as [Vec3[], Vec3[], Vec3[], Vec3[]];
	const feet = (kind?: 'soldier' | 'shockTrooper') =>
		went.flatMap((w) => (w.step && w.scout.kind === kind && scoutUp(w.scout) ? w.step : []));
	const steps = feet();
	const walks = soldiers ? feet('soldier') : [];
	const stomps = troopers ? feet('shockTrooper') : [];
	const said = regisTold({ ...step, run: next }, step, rules, stood, went);
	next = said.run;
	const calls = went.flatMap((w) => (w.calls ? w.scout.position : []));
	const fell = went.filter((w) => w.down);
	const guests = fell.filter((w) => w.scout.guest).length;
	const chiefs = fell.filter((w) => w.scout.kind && !w.scout.guest).length;
	const down = went.flatMap((w) => w.down ?? []);
	const bigDown = went.flatMap((w) =>
		w.down && (w.scout.kind === 'enforcer' || w.scout.kind === 'royalCommand') ? [w.down] : []
	);
	const enforcerDown = went.flatMap((w) => (w.down && w.scout.kind === 'enforcer' ? [w.down] : []));
	const bled = went.flatMap((w) => w.bled ?? []);
	const rising = (kind?: Scout['kind']) =>
		went.flatMap(({ scout }, k) =>
			scout.kind === kind && scout.flight?.phase === 'swell' && !run.scouts![k]!.flight
				? [scout.position]
				: []
		);
	const lifts = rising();
	const takeoffs = (['shockTrooper', 'soldier', 'enforcer'] as const).flatMap(rising);
	// Where the step leaves them, pushed apart and all, as `invidActs` tells it (#3692).
	const spotted = went.flatMap((w, k) =>
		w.raised === 'spotted' ? [next.scouts![k]!.position] : []
	);
	// Killed in the air, its crash is all that is heard and seen of its landing (#4167, #4333); an Enforcer's is all that is felt.
	const goingDown = (s: Scout) => !!enforcers?.goingDown(s);
	const touched = went.flatMap((w) => (scoutUp(w.scout) ? (w.touched ?? []) : []));
	const tremors = [
		...went.flatMap(({ landed, scout }): Tremor[] =>
			landed && !goingDown(scout) ? [{ kind: 'land', who: scout.kind ?? 'scout', ...landed }] : []
		),
		...(heaved?.tremors ?? [])
	];
	const clawed = went.flatMap(({ clawed: at }): InvidHit[] =>
		at ? [{ who: 'scout', at, damage: INVID_HARM.claw }] : []
	);
	const harm = [...clawed, ...(flown?.harm ?? []), ...(swarm?.harm ?? []), ...(heaved?.harm ?? [])];
	// What each that fell is worth over a Scout, by what it took to put down (#3426, #3411: bigger and tougher endless Invid).
	const worth = fell.reduce(
		(sum, { scout: { guest, health } }) =>
			!guest && health.max > TIERS.grunt ? sum + health.max - TIERS.grunt : sum,
		0
	);
	return {
		...step,
		run: next,
		...clawedOff,
		...(minds ? { minds } : {}),
		...(curious ? { curious } : {}),
		...(cues?.length ? { invidCues: cues } : {}),
		...(orders ? { orders } : {}),
		...(said.regis ? { regis: said.regis } : {}),
		...(invidShots.length ? { invidWeapons: invidShots } : {}),
		...(blows.length ? { invidBlows: blows } : {}),
		...(harm.length ? { invidHits: [...(step.invidHits ?? []), ...harm] } : {}),
		...(tremors.length ? { tremors: [...(step.tremors ?? []), ...tremors] } : {}),
		...(steps.length ||
		down.length ||
		bled.length ||
		lifts.length ||
		spotted.length ||
		walks.length ||
		stomps.length ||
		takeoffs.length ||
		calls.length ||
		beams.length ||
		discs.length ||
		ridges.length ||
		swells.length ||
		breaks.length ||
		digs.length ||
		fired.length ||
		heavy ||
		bursts.length ||
		launches.length ||
		hums.length ||
		warns.length ||
		touched.length ||
		crashes.length
			? {
					scouts: {
						...(steps.length ? { steps } : {}),
						...(spotted.length ? { spotted } : {}),
						...(down.length ? { down } : {}),
						...(bigDown.length ? { bigDown } : {}),
						...(enforcerDown.length ? { enforcerDown } : {}),
						...(bled.length ? { bled } : {}),
						...(lifts.length ? { lifts } : {}),
						...(touched.length ? { touched } : {}),
						...(crashes.length ? { crashes } : {}),
						...(walks.length ? { walks } : {}),
						...(stomps.length ? { stomps } : {}),
						...(takeoffs.length ? { takeoffs } : {}),
						...(calls.length ? { calls } : {}),
						...(beams.length ? { beams } : {}),
						...(discs.length ? { discs } : {}),
						...(ridges.length ? { ridges } : {}),
						...(swells.length ? { swells } : {}),
						...(breaks.length ? { breaks } : {}),
						...(digs.length ? { digs } : {}),
						...(fired.length ? { fired } : {}),
						...(heavy ? { heavy } : {}),
						...(worth ? { worth } : {}),
						...(bursts.length ? { bursts } : {}),
						...(launches.length ? { launches } : {}),
						...(hums.length ? { hums } : {}),
						...(warns.length ? { warns } : {}),
						...(chiefs ? { soldiers: chiefs } : {}),
						...(guests ? { guests } : {})
					}
				}
			: {}),
		...(next.death.mia || pilotHurt
			? {
					death: {
						hull: !!step.death?.hull,
						mia: !!next.death.mia,
						...(pilotHurt ? { pilot: true as const } : {})
					}
				}
			: {}),
		...(!run.death.mia && next.death.mia && next.noMachine && !run.drive && !next.drive
			? { pilotDown: { blast: swarmKilled } }
			: {})
	};
}

/**
 * The nearest live intruder to `at` (#771): where a shell's gun was, since a
 * burst only says where it landed.
 */
function nearestFoe(run: Run, at: Vec3): Vec3 | null {
	let best: Vec3 | null = null;
	let bestD = Infinity;
	for (const foe of allFoes(run)) {
		if (!foe || !leadAlive(foe)) continue;
		const d = length(sub(foe.position, at));
		if (d < bestD) {
			bestD = d;
			best = foe.position;
		}
	}
	return best;
}

/** Kneeling in cover (#689): what is between a burst and the machine, by the city the intruder roams. */
function kneeling(run: Run, rules: RunRules): Kneeling | null {
	if ((run.mode?.crouch ?? 0) < 0.5 || !run.mode?.cover) return null;
	const world = rules.roam?.world;
	const body = run.craft.position;
	return { clear: (from) => !world || clearLine(world, from, body, 'enemyRound') };
}

/** Where the intruder aims at a parked Veritech (#451): this far under its middle, on its legs. */
const PARKED_AIM_DROP = 4;

/**
 * The parked Veritech destroyed at `lost` with a spare left (#451): the spare
 * waits on the lowered deck of the hangar furthest from the wreck (#1774,
 * `spareInHangar`); in a city with no hangar, or with `?sparehangar=off`, the
 * bay doors open across the city and it comes up them (`raiseSpare`). Null if
 * the city has nowhere for either. Exported for the tests.
 */
export function spareUp(run: Run, lost: Vec3, rules: RunRules): Run | null {
	const spare = rules.spare;
	const guardian = rules.guardian;
	if (!spare || !guardian || !run.hangar || !run.mode) return null;
	const hangars = spare.tuning.hangar ? (rules.spacy?.hangars ?? []) : [];
	const deck = furthestHangar(hangars, lost);
	if (deck !== null) return spareInHangar(run, deck, lost, rules);
	// Each player's own pick (#3032): two lost in one moment are not sent to one bay.
	const whose = run.you === undefined ? 0 : parseInt(fnv(run.you), 16);
	const rnd = seeded((spare.seed ^ Math.floor(run.clock) ^ whose) >>> 0);
	const theirs = run.others?.bays ?? [];
	const free = spare.bays.filter((b) => !theirs.some((t) => Math.hypot(t.x - b.x, t.z - b.z) < 1));
	const intruder = leadAlive(run.lead) ? run.lead.position : null;
	const at = bayWithRunway(
		free.length ? free : spare.bays,
		lost,
		intruder,
		rnd,
		guardian.ground,
		spare.tuning,
		othersAt(run)
	);
	if (!at) return null;
	// The street's top under the bay: a step up from below finds it.
	const probe = { x: at.x, y: at.y + 3, z: at.z };
	const drop = heightAbove(guardian.ground, probe);
	const top = Number.isFinite(drop) ? probe.y - drop : at.y;
	return raiseSpare(run, { x: at.x, y: top, z: at.z }, run.clock, lost, rules);
}

/**
 * The spare waiting in hangar `deck` (#1774): on its lift's deck, lowered to
 * the hall's floor, a Fighter on its wheels with its engines cold (#674,
 * #730), its nose down the longest clear run of street from the pad (#792),
 * so it can take off from the top. Out of the Zentradi's world until first
 * boarded, whatever `?sparewait` says: in the hangar it always waits. The
 * player's lift goes to that hangar, its deck down, on the next tick
 * (core/spacy/step spareDeck). With the pilot in that hall already, the deck
 * brings it down the shaft from the street instead. Exported for core/net/start's
 * `?spare=deck` capture.
 */
export function spareInHangar(run: Run, deck: number, lost: Vec3, rules: RunRules): Run {
	const h = rules.spacy!.hangars[deck]!;
	const guardian = rules.guardian!;
	const p = h.pad;
	const mid = { x: (p.x0 + p.x1) / 2, z: (p.z0 + p.z1) / 2 };
	const heading = runwayHeading(mid, blockedOver(guardian.ground, h.ground));
	const lift = run.spacy;
	const watched = !!lift?.inside && lift.hangar === deck && lift.deck <= 0 && !lift.ride;
	const tuning = rules.spare!.tuning;
	// On the deck, not `depth` down a bay's shaft: raiseSpare sinks it by that.
	const at = { x: mid.x, y: deckTop(h, watched ? 0 : 1) + tuning.depth, z: mid.z };
	const waiting: RunRules = {
		...rules,
		spare: { ...rules.spare!, tuning: { ...tuning, waits: true } }
	};
	const up = raiseSpare(run, at, run.clock, lost, waiting);
	return {
		...up,
		craft: { ...up.craft, orientation: levelAt(heading) },
		craftBefore: { ...up.craft, orientation: levelAt(heading) },
		hangar: { ...up.hangar!, bay: null, deck }
	};
}

/** The pivot's height over the street of the machine waiting at a bay: on its wheels, or its feet. */
export function standHeight(run: Run, rules: RunRules, piloted = false): number {
	if (run.wheels) return wheelHeight(run.craft.orientation);
	const t = rules.guardian?.tuning;
	return (piloted ? t?.footHeight : t?.parkFootHeight) ?? 0;
}

/**
 * The spare coming up the bay at `at` (the street's top there), the doors
 * opening at `atMs` (#451): parked, canopy open, a sound hull and a full
 * shield, nearly empty (spare/spare spareMeters). It waits (#674, unless
 * `?sparewait=off`): a Fighter on its wheels, its nose down the longest clear
 * run of street, and out of the Zentradi's world until first boarded.
 * Otherwise it stands in Guardian as #451 had it. `lost` is where the last
 * machine went down: its wreck. Exported for main.ts's `?spare=bay` capture.
 */
export function raiseSpare(
	run: Run,
	at: Vec3,
	atMs: number,
	lost: Vec3 | null,
	rules: RunRules
): Run {
	const spare = rules.spare;
	const guardian = rules.guardian;
	if (!spare || !guardian || !run.hangar || !run.mode) return run;
	const waits = spare.tuning.waits;
	const bay = { at: { ...at }, atMs };
	const stand = waits ? TAKEOFF.rideHeight : guardian.tuning.parkFootHeight;
	const craft = {
		...run.craft,
		position: { x: at.x, y: at.y + stand - spare.tuning.depth, z: at.z },
		orientation: waits
			? levelAt(runwayHeading(at, blockedOver(guardian.ground, at.y)))
			: run.craft.orientation,
		speed: 0
	};
	return {
		...run,
		craft,
		craftBefore: craft,
		mode: {
			...run.mode,
			form: waits ? 'fighter' : 'guardian',
			progress: waits ? 0 : 1,
			stand: 0,
			vy: 0,
			side: 0,
			grounded: !waits,
			stride: 0,
			gait: 0,
			park: waits ? 0 : 1,
			canopy: 1
		},
		wheels: waits ? parkedWheels() : null,
		// Its gear down under it on the lift (#229).
		gear: waits && run.gear ? { down: true, extension: 1 } : run.gear,
		// A full shield, as big as protoculture has made it this run (#444).
		shield:
			run.shield.capacity === undefined
				? createShield()
				: { ...createShield(), capacity: run.shield.capacity },
		death: createDeath(),
		meters:
			run.meters && rules.meters
				? spareMeters(run.meters, rules.meters, podTicks(run.wallet, rules.economy))
				: run.meters,
		// Nearly empty (David), but what the pilot holds is theirs, not the
		// machine's (#918): it stays in their hand. With `?hand=off`, as #446
		// had it: no toolkit comes up with it.
		...(run.repair && !rules.hand ? { repair: spareRepair(run.repair) } : {}),
		hangar: {
			spares: run.hangar.spares - 1,
			bay,
			wreck: lost ? { at: lost, atMs } : run.hangar.wreck,
			firedAt: null,
			...(waits ? { untouched: true } : {})
		}
	};
}

/**
 * The spare on its wheels this step (#674, spare/takeoff): held where it is
 * while the pilot is out, else the roll; the canopy swings open or shut.
 */
export function onWheels(
	mode: ModeState,
	craft: FlightState,
	wheels: Wheels,
	intent: InputIntent,
	out: boolean,
	guardian: NonNullable<RunRules['guardian']>,
	ground: readonly Box[]
): {
	step: { mode: ModeState; craft: FlightState; footfall: false; landed: null };
	wheels: Wheels;
	airborne: boolean;
} {
	const street = craft.position.y - wheelHeight(craft.orientation);
	const clear = wheels.taxi ? { ...TAKEOFF, clearHeight: LANDING.clearHeight } : TAKEOFF;
	const wall = out ? null : blockedOver(ground, street, clear, craft.position);
	const blocked = wall && noseBlocked(craft, wall);
	// Landed on its gear (#1513): the taxi, or past its throttle the take-off roll.
	const roll = !blocked
		? null
		: wheels.taxi
			? { ...taxiOn(ground, street, stepTaxi(craft, intent, STEP_MS, blocked)), wheels }
			: stepRoll(craft, wheels, intent, STEP_MS, blocked);
	const swing = (out ? STEP_MS : -STEP_MS) / 1000 / guardian.tuning.canopySeconds;
	const held = heldOnWheels(craft, STEP_MS);
	// Left where it landed (#2961), a roof can fall from under it; space has no gravity to take it down.
	const g = guardian.space ? 0 : guardian.tuning.gravity * GRAVITY_SCALE;
	const left = out && wheels.taxi ? leftOn(ground, street, held, mode.vy, g) : null;
	return {
		step: {
			mode: {
				...mode,
				grounded: false,
				canopy: clamp(mode.canopy + swing, 0, 1),
				...(left ? { vy: left.vy } : {})
			},
			craft: roll?.craft ?? left?.craft ?? held,
			footfall: false,
			landed: null
		},
		wheels: roll?.wheels ?? wheels,
		airborne: roll?.airborne ?? false
	};
}

/**
 * A taxi step kept on the ground under it (#1630 review, gear/landing
 * `onGround`): down a ramp or a kerb it rides; off a roof's edge it is in the
 * air, and the next step is flight, under gravity.
 */
function taxiOn(
	ground: readonly Box[],
	street: number,
	step: { readonly craft: FlightState; readonly airborne: boolean }
): { readonly craft: FlightState; readonly airborne: boolean } {
	if (step.airborne) return step;
	const p = step.craft.position;
	return onGround(step.craft, street, floorBelow(ground, p.x, street + TAKEOFF.kerb, p.z));
}

/**
 * A landed Fighter with its pilot out, kept on the ground under it (#2961): it
 * rides a sinking roof down as the taxi would, and where the ground drops
 * further than that in a step it falls at `gravity` (m/s^2) until its wheels
 * meet what is left. `vy` is its fall so far (m/s, down negative), 0 standing.
 * With no ground at all under it, it stays where it is.
 */
function leftOn(
	ground: readonly Box[],
	street: number,
	craft: FlightState,
	vy: number,
	gravity: number
): { readonly craft: FlightState; readonly vy: number } {
	const p = craft.position;
	const floor = floorBelow(ground, p.x, street + TAKEOFF.kerb, p.z);
	if (floor === -Infinity) return { craft, vy: 0 };
	const on = onGround(craft, street, floor);
	if (!on.airborne && !(vy < 0)) return { craft: on.craft, vy: 0 };
	const falling = vy - (gravity * STEP_MS) / 1000;
	const y = p.y + (falling * STEP_MS) / 1000;
	const stand = floor + wheelHeight(craft.orientation);
	if (y <= stand) return { craft: { ...craft, position: { ...p, y: stand } }, vy: 0 };
	return { craft: { ...craft, position: { ...p, y } }, vy: falling };
}

type GuardianStepOf = ReturnType<typeof stepGuardian>;

/**
 * The backstop under the city's floor (#902, guardian/floor): a machine found
 * under the floor, its pivot under it as the step began or its soles (on its
 * wheels, `ride` under the pivot) under it as it ended, is put back on it at
 * the nearest spot clear of every building for its whole height, standing,
 * its fall over. The step unchanged otherwise. Judged from the start too: the
 * step's own floor would stand it up wherever it was, inside a building.
 */
export function keepOverFloor<S extends GuardianStepOf>(
	before: FlightState,
	step: S,
	ride: number | null,
	guardian: NonNullable<RunRules['guardian']>
): S {
	if (guardian.floor === undefined) return step;
	const { mode, craft } = step;
	// Under the pivot as the step began (#671: the tunnel's road under its roof, the ramp in a mouth).
	const floor = floorAt(guardian.floor, craft.position.x, craft.position.z, before.position.y);
	const t = tuningAt(guardian.tuning, mode.stand, mode.park, mode.crouch ?? 0);
	const below = ride ?? t.footHeight;
	if (!(before.position.y < floor) && !underFloor(craft.position.y - below, floor)) return step;
	const p = craft.position;
	const spot = floorSpot(guardian.ground, p.x, p.z, floor, t.stepUp, 2 * t.footHeight, LEG_REACH);
	const at = spot ?? { x: p.x, z: p.z };
	return {
		...step,
		mode: { ...mode, vy: 0, ...(ride === null ? { grounded: true } : {}) },
		craft: { ...craft, position: { x: at.x, y: floor + below, z: at.z } }
	};
}

/**
 * The player's place this tick (#1763, core/place), from where the last tick
 * left them: the pilot's soles on foot, else the machine's. Stored on the run
 * under the solo seat. Where the place cannot shoot (#1731), or the trigger is
 * still held from one that could not, the step's fire and missile reads come
 * back false: still read, so a press never banks up, but nothing fires, no
 * ammo or heat is spent and nothing flashes or sounds.
 */
function placed(run: Run, input: RunInput, rules: RunRules): { run: Run; input: RunInput } {
	const live = rules.spacy ? liftLive(rules.spacy.hangars, run.spacy) : {};
	const place = placeAt(rules.places!, solesAt(run, rules), live);
	const was = run.places?.[SOLO_PILOT];
	const now = stepPilotPlace(place, was, input.fire?.() ?? false);
	const next = now === was ? run : { ...run, places: { ...run.places, [SOLO_PILOT]: now } };
	if (canShootNow(next.places)) return { run: next, input };
	const quiet: RunInput = {
		...input,
		fire: () => (input.fire?.(), false),
		missile: () => (input.missile?.(), false)
	};
	return { run: next, input: quiet };
}

/** `input` with the gun's trigger and the missiles quiet, each still read once (#2356). */
function unarmed(input: RunInput): RunInput {
	return {
		...input,
		fire: () => (input.fire?.(), false),
		missile: () => (input.missile?.(), false)
	};
}

/** Where the player stands: the pilot's soles on foot, else under the machine (its feet, or its wheels). */
function solesAt(run: Run, rules: RunRules): Vec3 {
	const p = bodyAt(run);
	// On foot the body is the pilot's, its position the soles.
	if (p !== run.craft.position) return p;
	return { x: p.x, y: p.y - standHeight(run, rules, true), z: p.z };
}

/** The spare coming up its shaft (#451): held on the lift, `sink` under where it will stand. */
function onLift(run: Run, rules: RunRules): FlightState | null {
	const bay = run.hangar?.bay;
	const spare = rules.spare;
	if (!bay || !spare || !rules.guardian) return null;
	const lift = riseOf(bay, run.clock, spare.tuning);
	// Guardian steps itself onto its feet once up; a fighter on its wheels (#674) is held on the deck.
	if (lift.up && !run.wheels) return null;
	return {
		...run.craft,
		position: {
			x: bay.at.x,
			y: bay.at.y + standHeight(run, rules) - lift.sink,
			z: bay.at.z
		},
		speed: 0
	};
}

/**
 * Out of the fight (#692), once everything has moved and hit: every
 * `lookMs` a live foe within reach with a clear line on the machine holds
 * the shield's refill, and the step the refill starts carries its cue.
 * Without the city's streets (no roam), only hits hold it. Kneeling in
 * cover (#689) takes every line away.
 */
function steady(step: RunStep, rules: RunRules): RunStep {
	const tuning = rules.shield;
	if (!tuning) return step;
	let { run } = step;
	const calm = tuning.calm;
	const world = rules.roam?.world;
	if (calm && world) {
		const now = Math.floor(run.clock / calm.lookMs);
		if (now !== Math.floor((run.clock - STEP_MS) / calm.lookMs)) {
			const clear = (from: Vec3, to: Vec3) => clearLine(world, from, to);
			if (watched(run.craft.position, foesOf(run), clear, calm, runInCover(run))) {
				const shield = holdShield(run.shield, run.clock, tuning);
				if (shield !== run.shield) run = { ...run, shield };
			}
		}
	}
	return run === step.run ? step : { ...step, run };
}

/**
 * A protoculture pickup (#444): one tick more on every bar for the rest of
 * the run (missiles, the gun pod and the shield), the new tick filled, or as
 * full as `fill` says (Minmei's disc taken up again, #2710).
 * Lost with the run: the next starts at the base bars (createRun). Nothing
 * without the meters (`?meters=off`).
 */
export function collectProtoculture(run: Run, rules: RunRules, fill: TickFill = FRESH_TICK): Run {
	if (!run.meters) return run;
	return {
		...run,
		meters: raiseBars(run.meters, PROTOCULTURE_TICKS, fill),
		shield: rules.shield
			? raiseShield(run.shield, PROTOCULTURE_TICKS, run.clock, rules.shield, fill.shield)
			: run.shield
	};
}

/**
 * Minmei's cassette put on (#450): playing it costs the tick carrying it gave
 * (David), off every bar's max. Nothing without the meters.
 */
export function spendProtoculture(run: Run, rules: RunRules): Run {
	if (!run.meters) return run;
	return {
		...run,
		meters: lowerBars(
			run.meters,
			PROTOCULTURE_TICKS,
			rules.meters ?? undefined,
			podTicks(run.wallet, rules.economy)
		),
		shield: rules.shield
			? lowerShield(run.shield, PROTOCULTURE_TICKS, run.clock, rules.shield)
			: run.shield
	};
}

/** What `spendProtoculture` took out of the bars, from `before` to `after` (#2710): only what was in them. */
function tickTaken(before: Run, after: Run, rules: RunRules): TickFill {
	const a = before.meters;
	const b = after.meters;
	if (!a || !b) return FRESH_TICK;
	const hits = (run: Run) =>
		rules.shield ? shieldHitsLeft(run.shield, run.clock, rules.shield) : 0;
	return {
		missiles: a.missiles.level - b.missiles.level,
		gun: a.gun.level - b.gun.level,
		shield: hits(before) - hits(after)
	};
}

/**
 * Its lead-in is over (#411): the arrival down, and either its route run out
 * or the player no longer following it in Fighter (Guardian or Battloid, or
 * out on foot). From then on it roams the city.
 */
export function leadInOver(run: Run, path: Path): boolean {
	const lead = run.lead;
	if (!lead || run.arrival?.phase === 'descent') return false;
	const landed =
		!!run.foot || (!!run.mode && (run.mode.form !== 'fighter' || run.mode.progress > 0));
	return landed || lead.travelled >= path.total - 1;
}

/**
 * Minmei's discs (#450) on their shelves, as a Battloid reaches in for one
 * (#701): through each record store's door with its disc still there, the
 * hand at the doorway's head. Each `tape.<store>` (#1482).
 */
function tapeTargets(run: Run, rules: RunRules): ReachTarget[] {
	const c = run.cassette;
	const stores = rules.cassette?.sites.stores;
	if (!c || !stores || c.phase !== 'shelf') return [];
	return stores.flatMap((store, i) => {
		if (!discOnShelf(c, i)) return [];
		const { a, b, out, y0 } = store.door;
		return [
			{
				id: `tape.${i}`,
				kind: 'tape' as const,
				through: 'door' as const,
				hand: {
					x: (a[0] + b[0]) / 2 - out[0] * REACH_AT.inset,
					y: y0 + REACH_AT.head,
					z: (a[1] + b[1]) / 2 - out[1] * REACH_AT.inset
				},
				building: store.building
			}
		];
	});
}

/** The record store a reach for a disc (`tape.<store>`) is at (#1482). */
const storeOfReach = (target: ReachTarget): number => Number(target.id.split('.')[1] ?? 0) || 0;

/**
 * The foe the Use would grab now (#2313, guardian/grapple): with the grapple
 * on, a Battloid stood on its feet, not reaching or already in a grip, the
 * nearest live foe on the street in front within arm's reach. Its `need` is
 * null for one that can't be held (the boss): the press only shoves you off.
 */
export function grabNow(run: Run, rules: RunRules): GrabOffer | null {
	return grabAmong(run, rules, (f) => !f.grappled);
}

/**
 * The foe a press would have grabbed is in a teammate's hands (#2466): with no
 * free one in reach, the press is spent on it and does nothing.
 */
const heldByOther = (run: Run, rules: RunRules): boolean =>
	!!run.others && !!grabAmong(run, rules, inHands);

/** The nearest foe in front of a Battloid free to grab, of those `which` takes. */
function grabAmong(run: Run, rules: RunRules, which: (foe: Lead) => boolean): GrabOffer | null {
	const tuning = rules.guardian?.tuning.grapple;
	const mode = run.mode;
	if (!tuning || !mode || run.foot || run.drive || run.death.mia || !flying(run.mission))
		return null;
	if (mode.grip || mode.reach || mode.form !== 'battloid' || mode.stand < 1 || !mode.grounded)
		return null;
	// Both hands on a car (#2356): nothing else is grabbed.
	if (mode.carry) return null;
	const foes = foesOf(run).flatMap((f, k) =>
		f && which(f) && !f.drop
			? [{ id: idOf(f, k), slot: k, position: f.position, role: f.role ?? 'armour' }]
			: []
	);
	return foes.length ? grabOffer(run.craft.position, headingOf(run.craft), foes, tuning) : null;
}

/** In a grip (#2313) the Battloid plants its feet: it turns to aim the throw, and walks, strafes and hops nowhere. */
function planted(intent: InputIntent, mode: ModeState): InputIntent {
	if (!mode.grip) return intent;
	const g = intent.ground;
	return {
		...intent,
		pitch: 0,
		boost: false,
		hop: false,
		...(g ? { ground: { ...g, strafe: 0 } } : {})
	};
}

/** A car in its hands (#2356, guardian/carry): the walk slowed, no dash and no hop. */
function laden(
	intent: InputIntent,
	mode: ModeState,
	guardian: { tuning: GuardianTuning }
): InputIntent {
	const t = guardian.tuning.carry;
	return mode.carry && t ? burdened(intent, t) : intent;
}

/** `mode` with no grip (#2313). */
function ungripped(mode: ModeState): ModeState {
	if (mode.grip === undefined) return mode;
	const next: { -readonly [K in keyof ModeState]: ModeState[K] } = { ...mode };
	delete next.grip;
	return next;
}

/** How far (m) from `from` toward `to` the first built thing stands (#2313), or null: clear. */
function wallOf(rules: RunRules): ((from: Vec3, to: Vec3) => number | null) | null {
	const occ = occludersOf(rules);
	return occ ? (from, to) => ray(occ, from, to, 'enemySight')?.distance ?? null : null;
}

/**
 * The Battloid's grapple this step (#2313, guardian/grapple), before it
 * steps: a press with a foe in front takes hold of it (or, one that can't be
 * held, shoves the Battloid back); in a grip the press counts, and the grip
 * ends in a throw, the foe breaking free, or letting go (no longer a Battloid
 * on its feet, the foe gone or down). The foe's side goes on its record.
 */
function gripStep(
	run: Run,
	mode: ModeState,
	craft: FlightState,
	pressed: boolean,
	grab: GrabOffer | null,
	tuning: GrappleTuning,
	rules: RunRules
): { run: Run; mode: ModeState; craft: FlightState; event: GrappleEvent | null } {
	const heading = headingOf(craft);
	const shove = (): FlightState => {
		const back = shovedBack(craft.position, heading, tuning);
		const wall = wallOf(rules)?.(craft.position, back) ?? null;
		const to =
			wall === null
				? back
				: shovedBack(craft.position, heading, {
						...tuning,
						shove: Math.max(0, wall - 1)
					});
		return { ...craft, position: to };
	};
	/** How far (m, level, short of a wall) `from` can go `d` m along `heading` (back when `d` < 0). */
	const along = (from: Vec3, d: number): Vec3 => {
		const sign = Math.sign(d);
		const far = {
			x: from.x + Math.sin(heading) * d,
			y: from.y,
			z: from.z + Math.cos(heading) * d
		};
		const wall = wallOf(rules)?.(from, far) ?? null;
		const go = wall === null ? Math.abs(d) : Math.min(Math.abs(d), Math.max(0, wall - 1));
		return {
			x: from.x + Math.sin(heading) * go * sign,
			y: from.y,
			z: from.z + Math.cos(heading) * go * sign
		};
	};
	const apart = (foe: Lead): { craft: Vec3; foe: Vec3 } => {
		const p = craft.position;
		const gap = Math.hypot(foe.position.x - p.x, foe.position.z - p.z);
		const need = brokeApart(gap, tuning);
		const back = along(p, -need);
		const went = Math.hypot(back.x - p.x, back.z - p.z);
		const rest = need - went;
		return { craft: back, foe: rest > 1e-3 ? along(foe.position, rest) : foe.position };
	};
	/** However the grapple ends, the rest of the mash never gets the pilot out (#2475, #2680). */
	const hushed = (r: Run): Run => ({ ...r, exitQuietUntil: run.clock + tuning.exitQuietMs });
	const grip = mode.grip;
	if (grip) {
		const foes = allFoes(run);
		const k = slotOf(foes, grip.foe);
		const foe = k < 0 ? null : foes[k]!;
		const freed = (f: Lead): Run => withFoe(run, k, { ...f, grappled: null });
		if (!foe || !leadAlive(foe) || mode.form !== 'battloid' || !mode.grounded)
			return { run: hushed(foe ? freed(foe) : run), mode: ungripped(mode), craft, event: null };
		const s = stepGrip(grip, pressed, STEP_MS, tuning);
		if (s.outcome === 'won') {
			const thrown = throwFrom(foe.position, heading, tuning, wallOf(rules));
			return {
				run: hushed(withFoe(run, k, { ...foe, grappled: { ...thrown, by: youOf(run) } })),
				mode: ungripped(mode),
				craft,
				event: { kind: 'throw', at: foe.position }
			};
		}
		if (s.outcome === 'lost') {
			// The foe wins (#2418): the two pushed apart past arm's reach, the Battloid back as far
			// as the street behind it lets it go, the foe ahead the rest of the way.
			const parted = apart(foe);
			return {
				run: hushed(withFoe(run, k, { ...foe, position: parted.foe, grappled: null })),
				mode: ungripped(mode),
				craft: { ...craft, position: parted.craft },
				event: { kind: 'broke', at: foe.position }
			};
		}
		return {
			run,
			mode: { ...mode, grip: s.grip! },
			craft,
			event: pressed ? { kind: 'strain', at: foe.position } : null
		};
	}
	if (!pressed || !grab) return { run, mode, craft, event: null };
	const foe = allFoes(run)[grab.slot]!;
	if (grab.need === null)
		return { run: hushed(run), mode, craft: shove(), event: { kind: 'shoved', at: foe.position } };
	return {
		run: withFoe(run, grab.slot, {
			// Grabbed, it shakes the song off as from a hit (#3203): its run would go on in the hands.
			...wake(foe),
			grappled: { phase: 'held', ...(run.you === undefined ? {} : { by: run.you }) }
		}),
		mode: {
			...mode,
			// Held where it was taken, in front as the Battloid turns (#2355); the ring part full (#2418).
			grip: newGrip(
				grab.id,
				grab.need,
				Math.hypot(foe.position.x - craft.position.x, foe.position.z - craft.position.z),
				tuning
			)
		},
		craft,
		event: { kind: 'grab', at: foe.position }
	};
}

/**
 * The car the Use would lift now (#2356, guardian/carry): with the carry on, a
 * Battloid stood on its feet, its hands free, the nearest car on the street
 * in front within reach. Not one already gone (blown to rubble, cleared off,
 * blown up where it was left) or burning where the city parked it (its fuse
 * is the street kit's, not core's), nor one in the air.
 */
export function liftNow(run: Run, rules: RunRules): number | null {
	const guardian = rules.guardian;
	const tuning = guardian?.tuning.carry;
	const kit = rules.drive;
	const mode = run.mode;
	if (!guardian || !tuning || !kit || !mode || run.drive || run.death.mia) return null;
	if (playerModeOf(run) !== 'battloid') return null;
	if (!flying(run.mission)) return null;
	if (mode.carry || mode.grip || mode.reach || mode.stand < 1) return null;
	if (!mode.grounded) return null;
	const at = run.craft.position;
	const soles =
		at.y - tuningAt(guardian.tuning, mode.stand, mode.park, mode.crouch ?? 0).footHeight;
	const moved = run.cars?.length ? new Map(run.cars.map((m) => [m.id, m])) : null;
	const flying_ = run.hurled ?? [];
	const near: LiftCandidate[] = [];
	for (const parked of kit.cars) {
		const m = moved?.get(parked.id);
		const c = m ?? parked;
		if (Math.abs(c.x - at.x) > tuning.reach || Math.abs(c.z - at.z) > tuning.reach) continue;
		// Nor another player's (#2489).
		if (m?.drivenBy !== undefined) continue;
		if (m ? m.blown : ['gone', 'burning'].includes(kit.condition(parked.id))) continue;
		if (flying_.some((h) => h.car === parked.id)) continue;
		near.push({ id: parked.id, x: c.x, y: c.y, z: c.z });
	}
	return near.length ? liftCar(at, soles, headingOf(run.craft), near, tuning) : null;
}

/** `mode` with no car in its hands (#2356), nor one just thrown (#2843). */
function uncarried(mode: ModeState): ModeState {
	if (mode.carry === undefined && mode.threw === undefined) return mode;
	const next: { -readonly [K in keyof ModeState]: ModeState[K] } = { ...mode };
	delete next.carry;
	delete next.threw;
	return next;
}

/** The street's height under `p` (#2356): the first floor below a probe just over it, or `p.y` with none. */
function groundUnder(rules: RunRules, p: Vec3): number {
	const ground = rules.guardian?.ground;
	if (!ground) return p.y;
	const probe = { x: p.x, y: p.y + 3, z: p.z };
	const drop = heightAbove(ground, probe);
	return Number.isFinite(drop) ? probe.y - drop : p.y;
}

/** `cars` with the car `id` changed by `f`; `cars` itself when it is not there. */
function withCar(
	cars: readonly MovedCar[] | undefined,
	id: number,
	f: (car: MovedCar) => MovedCar
): readonly MovedCar[] {
	if (!cars?.some((c) => c.id === id)) return cars ?? [];
	return cars.map((c) => (c.id === id ? f(c) : c));
}

/** Where the car in a Battloid's hand goes down (#2356): on the street in front of it, short of a wall. */
function carDown(craft: FlightState, tuning: CarryTuning, rules: RunRules) {
	const heading = headingOf(craft);
	const p = setDownAt(craft.position, heading, craft.position.y, tuning, wallOf(rules));
	return { ...p, y: groundUnder(rules, p) };
}

/**
 * The Battloid and a car this step (#2356, guardian/carry), before it steps:
 * a press with a car in front lifts it; with one in its hand, the trigger
 * (let go since the lift) starts the pitch (#2843, guardian/carThrow), which
 * lets it go once the hand has swung forward, and a press before that sets it
 * down. It falls in front when the Battloid is no longer on its feet, or the
 * car is blown.
 */
function carryStep(
	run: Run,
	mode: ModeState,
	craft: FlightState,
	pressed: boolean,
	firing: boolean,
	lift: number | null,
	tuning: CarryTuning,
	grapple: GrappleTuning | null | undefined,
	rules: RunRules
): { run: Run; mode: ModeState; event: CarryEvent | null } {
	const kit = rules.drive;
	if (!kit) return { run, mode: uncarried(mode), event: null };
	const heading = headingOf(craft);
	const walls = wallOf(rules);
	const carry = mode.carry;
	if (carry) {
		const car = run.cars?.find((c) => c.id === carry.car);
		const at = car ? { x: car.x, y: car.y, z: car.z } : craft.position;
		const standing =
			playerModeOf({ foot: run.foot, mode }) === 'battloid' &&
			mode.grounded &&
			mode.stand >= 1 &&
			!run.death.mia;
		if (!car) return { run, mode: uncarried(mode), event: null };
		const put = (p: { x: number; y: number; z: number; heading: number }): Run => ({
			...run,
			cars: withCar(run.cars, car.id, (c) => stoodAt(c, p))
		});
		if (car.blown || !standing)
			return {
				run: put(carDown(craft, tuning, rules)),
				mode: uncarried(mode),
				event: { kind: 'drop', at }
			};
		// The pull is kept while the car is still coming up: the pitch starts from over the head.
		const pull = carry.throwMs !== undefined || (firing && carry.armed && !!grapple);
		const up = carry.ms >= CAR_THROW.liftMs;
		const throwMs = pull ? (carry.throwMs ?? 0) + (up ? STEP_MS : 0) : undefined;
		if (throwMs !== undefined && throwMs >= releaseMs() && grapple) {
			// It flies from exactly where the hand lets it go.
			const last = carriedCar(craft.position, heading, { ...carry, throwMs: releaseMs() });
			const from = { x: last.x, y: last.y, z: last.z };
			const chest = craft.position.y + tuning.chest;
			const h = hurl(car.id, from, heading, grapple, tuning, walls, from.y, chest);
			const down = groundUnder(rules, { ...h.flight.to, y: chest + 1 });
			// This step puts it at the release; it flies on from there on the next. The cars in the
			// air have still to move this tick, unless another player's step has moved them (#2857).
			const ms = worldDone(run) ? 0 : -STEP_MS;
			const flight = { ...h.flight, ms, to: { ...h.flight.to, y: down } };
			return {
				run: {
					...run,
					cars: withCar(run.cars, car.id, (c) => stoodAt(c, last)),
					hurled: [...(run.hurled ?? []), { ...h, flight, by: youOf(run) }]
				},
				mode: { ...uncarried(mode), threw: { ms: 0, heading } },
				event: { kind: 'hurl', at: from }
			};
		}
		if (pressed && !pull) {
			const spot = carDown(craft, tuning, rules);
			return { run: put(spot), mode: uncarried(mode), event: { kind: 'down', at: spot } };
		}
		const armed = carry.armed || !firing;
		return {
			run,
			mode: {
				...mode,
				carry: {
					...carry,
					ms: carry.ms + STEP_MS,
					armed,
					...(throwMs === undefined ? {} : { throwMs })
				}
			},
			event: null
		};
	}
	if (!pressed || lift === null) return { run, mode, event: null };
	const parked = kit.cars[lift];
	if (!parked) return { run, mode, event: null };
	const now = kit.code.carNow(parked, run.cars);
	const was = now.health === null ? kit.condition(lift) : 'whole';
	const from = { x: now.x, y: now.y, z: now.z, heading: now.heading };
	const car: MovedCar = {
		id: parked.id,
		...from,
		health: now.health ?? kit.tuning.classes[parked.cls].health,
		// A dented car comes up as dented as it was (#1404): it will not start again.
		dead: now.health === null ? was !== 'whole' : now.dead,
		...kit.code.fireOf(now)
	};
	return {
		run: { ...run, cars: kit.code.withMoved(run.cars, car) },
		mode: { ...uncarried(mode), carry: { car: parked.id, ms: 0, armed: !firing, from } },
		event: { kind: 'lift', at: { x: now.x, y: now.y, z: now.z } }
	};
}

/**
 * The step after a car is pitched (#2843, guardian/carThrow): the Battloid is
 * pushed a short way back from the throw, short of a wall behind it, while its
 * arm follows through. Over once the arm is home, or it is off its feet.
 */
function threwStep(
	run: Run,
	mode: ModeState,
	craft: FlightState,
	rules: RunRules
): { mode: ModeState; craft: FlightState } {
	const { threw } = mode;
	if (!threw) return { mode, craft };
	if (playerModeOf({ ...run, mode }) !== 'battloid' || mode.stand < 1 || !mode.grounded)
		return { mode: uncarried(mode), craft };
	const next = stepThrew(threw, STEP_MS);
	const after = next ? { ...mode, threw: next } : uncarried(mode);
	const push = recoilStep(threw.ms, STEP_MS);
	if (push <= 0) return { mode: after, craft };
	const back = { x: -Math.sin(threw.heading), z: -Math.cos(threw.heading) };
	const to = (d: number): Vec3 => ({
		x: craft.position.x + back.x * d,
		y: craft.position.y,
		z: craft.position.z + back.z * d
	});
	// As close to a wall as the graze lets it walk, and no closer.
	const wall = wallOf(rules)?.(craft.position, to(push + rules.graze.radius)) ?? null;
	const go = wall === null ? push : clamp(wall - rules.graze.radius, 0, push);
	return { mode: after, craft: { ...craft, position: to(go) } };
}

/** The foe a car in the air at `at` flies into (#2356), if any. */
function foeStruck(run: Run, at: Vec3, grapple: GrappleTuning, tuning: CarryTuning) {
	const foes = allFoes(run).flatMap((f, k) =>
		f && !f.grappled && !f.drop && leadAlive(f) ? [{ slot: k, position: f.position }] : []
	);
	return struckBy(at, foes, grapple, tuning);
}

/** The car `h` threw: spiralling along its flight (#2886), or level where it came `down`. */
function carInAir(car: MovedCar, h: Hurled, down: Vec3 | null, rules: RunRules): MovedCar {
	const { heading } = car;
	const { grapple, carry } = rules.guardian?.tuning ?? {};
	if (down || !grapple || !carry) return stoodAt(car, { ...(down ?? car), heading });
	const height = rules.drive?.cars[car.id]?.h ?? 0;
	return stoodAt(car, hurledCar(h, heading, height, grapple, carry));
}

/** Where `h`, stopped at `at` by a foe, comes down (#2356): on the street under it. */
function downAtFoe(
	h: Hurled,
	at: Vec3,
	grapple: GrappleTuning,
	tuning: CarryTuning,
	rules: RunRules
): Vec3 {
	const point = hurledDown(h, grapple, tuning);
	return { ...point, y: groundUnder(rules, { ...point, y: Math.max(point.y, at.y) }) };
}

/**
 * `run` with the cars `by` hurled flown on `steps` ticks, for that player's own
 * page (#2857): in a shared world the room moves them, and its word is ticks
 * old. Where they go is all it says. One that has come down, or met a foe,
 * lies there still `hurled` until the room says what came of it: the wreck,
 * the blow and the slam are the room's. `these` are the cars to move, by id;
 * absent, all of `by`'s.
 */
export function hurledOn(
	run: Run,
	by: PlayerId,
	steps: number,
	rules: RunRules,
	these?: ReadonlySet<number>
): Run {
	const tuning = rules.guardian?.tuning.carry;
	const grapple = rules.guardian?.tuning.grapple;
	if (!tuning || !grapple || steps <= 0 || !run.hurled) return run;
	let { cars } = run;
	const hurled = run.hurled.map((h) => {
		if ((h.by ?? SOLO) !== by || (these && !these.has(h.car))) return h;
		let down: Vec3 | null = null;
		for (let i = 0; i < steps && !down; i++) {
			const s = stepHurled(h, STEP_MS, grapple, tuning);
			// Held at the step before: the next one finds it down in the same place.
			if (!s.hurled) down = s.position;
			else if (foeStruck(run, s.position, grapple, tuning))
				down = downAtFoe(h, s.position, grapple, tuning, rules);
			else h = s.hurled;
		}
		cars = withCar(cars, h.car, (c) => carInAir(c, h, down, rules));
		return h;
	});
	return { ...run, hurled, ...(cars ? { cars } : {}) };
}

/**
 * The car in the Battloid's hand and the cars in the air (#2356,
 * guardian/carry), once every body has moved: held, it stays over the
 * head as the Battloid turns and walks (#2843); hurled, it flies its arc. One that
 * flies into a foe stops there and strikes it down (`applyHit`: a grunt dies,
 * the rest take `blow` of their health), the foe stunned. Down, it is a wreck:
 * emptied, its fuse lit on the step's end (`carFuses`), and blown at once if
 * it was burning. `slammed` says where, and where a building's face took it.
 */
function carriedCars(step: RunStep, rules: RunRules): RunStep {
	const tuning = rules.guardian?.tuning.carry;
	const grapple = rules.guardian?.tuning.grapple;
	let run = step.run;
	if (!run.mode?.carry && !run.hurled?.length) return step;
	if (!tuning || !grapple) {
		const next: { -readonly [K in keyof Run]: Run[K] } = { ...run };
		delete next.hurled;
		return { ...step, run: { ...next, mode: next.mode && uncarried(next.mode) } };
	}
	const carry = run.mode?.carry;
	if (carry) {
		const held = carriedCar(run.craft.position, headingOf(run.craft), carry);
		run = { ...run, cars: withCar(run.cars, carry.car, (c) => stoodAt(c, held)) };
	}
	// Those in the air fly on once a tick (#2429), whoever hurled them.
	if (!run.hurled?.length || worldDone(run)) return run === step.run ? step : { ...step, run };
	const slammed: Slam[] = [];
	const hits: { slot: number; damage: number; at: Vec3; by?: PlayerId }[] = [];
	const still: Hurled[] = [];
	for (const h of run.hurled) {
		const s = stepHurled(h, STEP_MS, grapple, tuning);
		let at = s.position;
		let down = s.landed;
		let struckFoe = false;
		if (!down) {
			const hit = foeStruck(run, at, grapple, tuning);
			if (hit) {
				const foe = allFoes(run)[hit.slot]!;
				// One too big to hold (#2400: the boss, the siege walker) takes a lighter blow and stands.
				const role = foe.role ?? 'armour';
				const holdable = grapple.presses[role] !== undefined;
				at = downAtFoe(h, at, grapple, tuning, rules);
				down = true;
				struckFoe = true;
				hits.push({
					slot: hit.slot,
					...(h.by ? { by: h.by } : {}),
					at: foe.position,
					damage: strikeDamage(role, blowBase(foe, rules), tuning, slamWhole(foe, rules), holdable)
				});
				if (holdable)
					run = withFoe(run, hit.slot, {
						...foe,
						grappled: { phase: 'stunned', ms: 0, wall: false }
					});
				slammed.push({ at: foe.position, bowled: true });
			}
		}
		const clock = run.clock;
		run = {
			...run,
			cars: withCar(run.cars, h.car, (c) => {
				if (!down) return carInAir(c, s.hurled!, null, rules);
				const moved = stoodAt(c, { x: at.x, y: at.y, z: at.z, heading: c.heading });
				// Down as a wreck: emptied, so it burns and blows (drive/fuse); burning already, it blows now.
				return {
					...moved,
					health: 0,
					dead: true,
					...(c.burning
						? { burning: { ...c.burning, until: Math.min(c.burning.until, clock) } }
						: {})
				};
			})
		};
		if (!down) {
			still.push(s.hurled!);
			continue;
		}
		const face = !struckFoe && h.flight.wall ? h.flight.face : undefined;
		slammed.push({ at, ...(face ? { wall: face } : {}) });
	}
	for (const l of hits)
		run = applyHit(
			run,
			{
				victim: foeVictim(run, l.slot),
				damage: l.damage,
				source: l.at,
				...(l.by ? { by: l.by } : {})
			},
			rules
		).run;
	const next: { -readonly [K in keyof Run]: Run[K] } = { ...run, hurled: still };
	if (!still.length) delete next.hurled;
	return slammed.length
		? { ...step, run: next, slammed: [...(step.slammed ?? []), ...slammed] }
		: { ...step, run: next };
}

/**
 * Fire from the front on a Battloid holding a car (#2356, guardian/carry
 * `soaks`): each round and shell from inside the cone ahead lands on the car
 * instead, until it is emptied. `shots` and `blasts` are what still reach the
 * machine; `run` has the car's hits worn off it, and `struck` where they
 * landed. Exported for the tests.
 */
export function carSoaks(
	run: Run,
	shots: readonly RoamShot[],
	blasts: readonly Vec3[],
	death: DeathTuning,
	rules: RunRules
): { run: Run; shots: readonly RoamShot[]; blasts: readonly Vec3[]; struck: CarStruck[] } {
	const tuning = rules.guardian?.tuning.carry;
	const carry = run.mode?.carry;
	const car = carry && run.cars?.find((c) => c.id === carry.car);
	if (!tuning || !car || car.dead || car.health <= 0 || (!shots.length && !blasts.length))
		return { run, shots, blasts, struck: [] };
	const at = run.craft.position;
	const heading = headingOf(run.craft);
	const middle = { x: car.x, y: car.y, z: car.z };
	let health = car.health;
	const struck: CarStruck[] = [];
	const take = (damage: number, from: Vec3): boolean => {
		if (health <= 0 || !soaks(at, heading, from, tuning)) return false;
		health = Math.max(0, health - damage);
		struck.push(health <= 0 ? { id: car.id, at: middle, died: true } : { id: car.id, at: middle });
		return true;
	};
	// Only what would have reached the machine: a round on its line, a shell within its reach.
	const rest = shots.filter(
		(s) =>
			s.kind !== 'pulse' ||
			segmentDistance(s.from, s.to, at) > death.craftRadius ||
			!take(tuning.round * (s.weight ?? 1), s.from)
	);
	const open = blasts.filter(
		(b) => length(sub(b, at)) > death.blastRadius || !take(tuning.shell, b)
	);
	if (!struck.length) return { run, shots, blasts, struck };
	const next = {
		...run,
		cars: withCar(run.cars, car.id, (c) => ({ ...c, health, dead: c.dead || health <= 0 }))
	};
	return { run: next, shots: rest, blasts: open, struck };
}

/** A foe in a Battloid's hands (#2355): held, not yet thrown. */
const inHands = (foe: Lead): boolean => foe.grappled?.phase === 'held';

/** A foe a Battloid has hold of (#2313), in its own step: its mind and guns rest (`grappledFoes` moves it). */
function grappledRest(foe: Lead): Lead {
	return { ...stompless(foe), before: foe.position, moving: false };
}

/**
 * Every foe a Battloid has hold of (#2313, guardian/grapple), once every body
 * has moved: held it stays in the Battloid's hands, in front as it turns
 * (#2355); thrown it flies its arc; stunned it lies there till it comes to.
 * One that came down this step takes the slam through `applyHit`, as any
 * blow: a grunt's share of its health and shield (#2355, #2475), the rest's share,
 * worse into a wall, whose face takes a hit of its own (`Slam.wall`). One that
 * flies into another foe stops there and knocks it down (#2355): both
 * stunned, the other taking its `bowled` share. `slammed` says where. Without
 * the grapple's rules, every one is let go.
 */
function grappledFoes(step: RunStep, rules: RunRules): RunStep {
	const tuning = rules.guardian?.tuning.grapple;
	const landed: {
		slot: number;
		at: Vec3;
		damage: number;
		wall?: Vec3;
		bowled?: true;
		by?: PlayerId;
	}[] = [];
	const grip = step.run.mode?.grip;
	const craft = step.run.craft;
	const walls = tuning ? wallOf(rules) : null;
	let run = mapFoes(step.run, (foe, k) => {
		if (!foe?.grappled) return foe;
		if (!tuning || !leadAlive(foe)) return { ...foe, grappled: null };
		const was = foe.grappled;
		const held =
			was.phase === 'held' && grip?.reach !== undefined && grip.foe === idOf(foe, k)
				? heldAt(craft.position, headingOf(craft), grip.reach, foe.position.y, walls)
				: foe.position;
		// One this player holds is in their hands in their own step; the rest move once a tick (#2429).
		// One just thrown by a later player starts on the throw's own tick, as the first's does (#2866).
		const leaves = was.phase === 'flying' && was.ms === 0;
		if (worldDone(step.run) && !leaves)
			return held === foe.position ? foe : { ...foe, position: held };
		const g = stepGrappled(was, held, STEP_MS, tuning);
		const moved =
			g.position === foe.position
				? { ...foe, grappled: g.grappled }
				: { ...foe, before: foe.position, position: g.position, grappled: g.grappled };
		if (g.grappled?.phase !== 'stunned' || !g.grappled.landed) return moved;
		const wall = g.grappled.wall;
		landed.push({
			slot: k,
			at: g.position,
			damage: slamDamage(
				foe.role ?? 'armour',
				blowBase(foe, rules),
				wall,
				tuning,
				slamWhole(foe, rules)
			),
			...(was.phase === 'flying' && was.face ? { wall: was.face } : {}),
			...(was.phase === 'flying' && was.by ? { by: was.by } : {})
		});
		return { ...moved, grappled: { phase: 'stunned', ms: 0, wall } };
	});
	if (tuning && !worldDone(step.run)) run = bowling(run, rules, tuning, landed);
	for (const l of landed)
		run = applyHit(
			run,
			{
				victim: foeVictim(run, l.slot),
				damage: l.damage,
				source: l.at,
				...(l.by ? { by: l.by } : {})
			},
			rules
		).run;
	if (landed.length)
		return {
			...step,
			run,
			slammed: landed.map((l) => ({
				at: l.at,
				...(l.wall ? { wall: l.wall } : {}),
				...(l.bowled ? { bowled: true as const } : {}),
				...(l.by ? { by: l.by } : {})
			}))
		};
	return run === step.run ? step : { ...step, run };
}

/** The other foes a thrown one in `slot` can fly into (#2355): up, and in no grapple. */
function skittles(run: Run, slot: number) {
	return allFoes(run).flatMap((f, j) =>
		f && j !== slot && !f.grappled && !f.drop && leadAlive(f)
			? [{ slot: j, position: f.position }]
			: []
	);
}

/** The foes in the air that `by` threw (#2866), by id. */
export function thrownBy(run: Run, by: PlayerId): ReadonlySet<number> {
	return new Set(
		allFoes(run).flatMap((f, k) =>
			f?.grappled?.phase === 'flying' && (f.grappled.by ?? SOLO) === by ? [idOf(f, k)] : []
		)
	);
}

/**
 * `run` with the foes `by` threw flown on `steps` ticks, for that player's own
 * page (#2866), as `hurledOn` flies their cars. One that has come down, or met
 * another foe, lies there still `flying` until the room says what came of it:
 * the slam and the stun are the room's. One that did not move on its last tick
 * is held there with the whole world (MIA, the run over, a cut): it stays till
 * the room moves it. `these` are the foes to move, by id; absent, all of `by`'s.
 */
export function thrownOn(
	run: Run,
	by: PlayerId,
	steps: number,
	rules: RunRules,
	these: ReadonlySet<number> = thrownBy(run, by)
): Run {
	const tuning = rules.guardian?.tuning.grapple;
	if (!tuning || steps <= 0 || !these.size) return run;
	return mapFoes(run, (foe, k) => {
		if (!foe || !these.has(idOf(foe, k)) || !leadAlive(foe)) return foe;
		const others = skittles(run, k);
		for (let i = 0; i < steps; i++) {
			const g: Lead['grappled'] = foe.grappled;
			if (g?.phase !== 'flying') return foe;
			const { before: was, position: at }: Lead = foe;
			if (was.x === at.x && was.y === at.y && was.z === at.z) return foe;
			const s = stepGrappled(g, at, STEP_MS, tuning);
			// Down, or stopped, it keeps the tick before's flight: the next finds it in the same place.
			const flown = s.grappled?.phase === 'flying' ? s.grappled : null;
			const hit = flown && bowledInto(s.position, others, tuning);
			foe = {
				...foe,
				before: at,
				position: hit ? groundAt(flown, tuning) : s.position,
				grappled: flown && !hit ? flown : g
			};
		}
		return foe;
	});
}

/** A foe as its first blow leaves it: its shield carved out of its health (#796), if it wears one. */
function armedFoe(foe: Lead, rules: RunRules): Lead {
	const shields = rules.foeShields;
	return shields?.models[foeModel(foe, rules.pods ?? null)] ? armFoe(foe, shields) : foe;
}

/**
 * What downs a foe whatever it wears (#2355): its health, and on top of it
 * the whole of the shield it has, or would be given on the first blow.
 */
function slamWhole(foe: Lead, rules: RunRules): number {
	const { health, shield } = armedFoe(foe, rules);
	const shields = rules.foeShields;
	return health.max + (shield && shields ? shieldCapacity(shield, shields.shield) : 0);
}

/**
 * What a slam, a knock-down, a hurled car or a ram is a share of (#2712): the
 * foe's full hull once its shield is carved out, whether or not it has been
 * hit yet. A guess: the figure a foe already shot always took. For its whole
 * hits-to-kill instead (half as much again), use the armed foe's `toKill`.
 */
function blowBase(foe: Lead, rules: RunRules): number {
	return armedFoe(foe, rules).health.max;
}

/**
 * A thrown foe still in the air that flies into another foe (#2355,
 * guardian/grapple `bowledInto`): it stops there and comes down, the other
 * is knocked down where it stands, both stunned; the slams go on `landed`.
 * One the grab can't hold (no `presses` entry: the boss, a siege walker,
 * #2400) stops it all the same and is not knocked down. A foe already in
 * a grapple (held, flying, stunned) is not in the way.
 */
function bowling(
	run: Run,
	rules: RunRules,
	tuning: GrappleTuning,
	landed: { slot: number; at: Vec3; damage: number; wall?: Vec3; bowled?: true; by?: PlayerId }[]
): Run {
	const foes = allFoes(run);
	for (let k = 0; k < foes.length; k++) {
		const foe = allFoes(run)[k];
		const g = foe?.grappled;
		if (!foe || g?.phase !== 'flying' || !leadAlive(foe)) continue;
		const hit = bowledInto(foe.position, skittles(run, k), tuning);
		if (!hit) continue;
		const at = groundAt(g, tuning);
		const other = allFoes(run)[hit.slot]!;
		const by = g.by ? { by: g.by } : {};
		run = withFoe(run, k, {
			...foe,
			before: foe.position,
			position: at,
			grappled: { phase: 'stunned', ms: 0, wall: false }
		});
		landed.push({
			slot: k,
			at,
			damage: slamDamage(
				foe.role ?? 'armour',
				blowBase(foe, rules),
				false,
				tuning,
				slamWhole(foe, rules)
			),
			...by
		});
		// One the grab can't hold (the boss, a siege walker, #2400) stops it and stands.
		if (tuning.presses[other.role ?? 'armour'] === undefined) continue;
		run = withFoe(run, hit.slot, {
			...other,
			grappled: { phase: 'stunned', ms: 0, wall: false }
		});
		landed.push({
			slot: hit.slot,
			at: other.position,
			damage: blowBase(other, rules) * tuning.bowled,
			bowled: true,
			...by
		});
	}
	return run;
}

/**
 * What the context button reaches in for now (#701, guardian/reach): the
 * pickup most nearly in front of a Battloid on its feet, behind a window, a
 * door or on rubble within the arm; or nothing. main.ts shows *Reach in* on
 * the button; the step acts on the press.
 */
export function reachNow(run: Run, rules: RunRules): ReachTarget | null {
	const guardian = rules.guardian;
	const tuning = guardian?.tuning.reach;
	if (!guardian || !tuning || !run.mode || run.foot || !canKneel(run.mode)) return null;
	if (run.mode.cover || run.mode.reach || run.mode.carry) return null;
	const mode = run.mode;
	const at = run.craft.position;
	const soles =
		at.y - tuningAt(guardian.tuning, mode.stand, mode.park, mode.crouch ?? 0).footHeight;
	// The hand full (#918): the discs stay on their shelves.
	const tapes = heldBy(run, rules) ? [] : tapeTargets(run, rules);
	const city = rules.reach?.targets(at, tuning.arm, dollOpen(run), run.ruins?.thrown) ?? [];
	const targets = tapes.length ? [...city, ...tapes] : city;
	if (!targets.length) return null;
	return reachOffer(
		mode,
		at,
		soles,
		rotateVector(run.craft.orientation, { x: 0, y: 0, z: 1 }),
		targets,
		tuning
	);
}

/**
 * The hand closed on it (#701): the tape is taken as on foot (#450, its tick
 * on every bar, #444); protoculture is reported for the city to collect.
 */
function reachedOut(step: RunStep, target: ReachTarget, rules: RunRules): RunStep {
	const { run } = step;
	if (target.kind === 'tape' && run.cassette?.phase === 'shelf')
		return {
			...useTape(step, { offer: 'take', shop: storeOfReach(target) }, rules),
			reached: target
		};
	return { ...step, reached: target };
}

/** The fist through a window doll's pane (#1483): the pane broken for the run, and said for the glass. */
function punchedOut(step: RunStep, target: ReachTarget | null): RunStep {
	const w = target?.window;
	if (!w) return step;
	return {
		...step,
		run: withBroken(step.run, [w.pane]),
		punched: { pane: w.pane, at: { x: w.x, y: w.y, z: w.z } }
	};
}

/**
 * A reach for a window doll began this step (#1483): its cut starts, where
 * this world plays cut scenes (`playsCutScenes`, #1599). `was` is the run
 * before the step.
 */
function windowReach(was: Run, step: RunStep, rules: RunRules): RunStep {
	const reach = step.run.mode?.reach;
	if (!reach?.target.window || was.mode?.reach) return step;
	const aligned = alignWindowReach(reach.target.window, step.run.craft.position);
	const craft = { ...step.run.craft, ...aligned };
	if (!playsCutScenes(rules)) return { ...step, run: { ...step.run, craft } };
	const doll = rules.reach?.windows?.(dollOpen(step.run)).find((d) => d.id === reach.target.id);
	if (!doll) return { ...step, run: { ...step.run, craft } };
	return {
		...step,
		run: { ...step.run, craft, windowCut: startWindowCut(doll, step.run.clock) }
	};
}

/** The stick at rest: what the reach reads under the cut, so nothing cuts it short. */
const RESTING: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false };

/**
 * `input` for a cut that any press skips, each read once as `frozen` reads it:
 * `any` is whether a press was among what has been read. The stick is not one.
 */
export function pressesOf(input: RunInput): { input: RunInput; any: () => boolean } {
	let any = false;
	const press = (v: boolean | undefined): boolean => {
		if (v) any = true;
		return !!v;
	};
	// The Use's release (`exitTap`) is the reach's own press letting go, not a new one.
	const seen: RunInput = {
		launch: () => press(input.launch()),
		intent: () => input.intent(),
		transform: () => press(input.transform?.()),
		hold: () => press(input.hold?.()),
		battloid: () => press(input.battloid?.()),
		fire: () => press(input.fire?.()),
		aim: () => input.aim?.() ?? null,
		zoom: () => input.zoom?.(),
		missile: () => press(input.missile?.()),
		shoot: () => press(input.shoot?.()),
		exit: () => press(input.exit?.()),
		exitHeld: () => input.exitHeld?.() ?? false,
		drop: () => press(input.drop?.()),
		exitTap: () => input.exitTap?.() ?? false,
		skip: () => press(input.skip?.()),
		// The store's presses too (#1704): each skips the cut and is spent on it, none banked for after.
		buy: (item) => press(input.buy?.(item)),
		ready: () => press(input.ready?.()),
		...(input.foot ? { foot: () => input.foot!() } : {})
	};
	return { input: seen, any: () => any };
}

/**
 * A step under the punch-in cut (#1483): the world held as under the other
 * cuts (`frozen`), the reach playing on (its punch and its grab as ever). Any
 * press (a tap on the scene, a button, the trigger) skips it: the reach is
 * finished there and then, the glass broken and the doll taken, and control
 * comes back. Over on its own after `WINDOW_CUT.ms`.
 */
function watchWindowCut(run: Run, input: RunInput, rules: RunRules): RunStep {
	const { input: seen, any: pressed } = pressesOf(input);
	const still = heldInCut(run, seen, rules);
	const any = pressed();
	const g = rules.guardian;
	const tuning = g?.tuning.reach;
	let mode = still.mode;
	let grabbed: ReachTarget | null = null;
	let punched: ReachTarget | null = null;
	if (mode?.reach && g && tuning) {
		const soles =
			still.craft.position.y -
			tuningAt(g.tuning, mode.stand, mode.park, mode.crouch ?? 0).footHeight;
		const quiet = { press: null, firing: false, intent: RESTING, soles };
		// Skipped: the rest of the reach at once, its outcome applied.
		do {
			const r = stepReach(mode, quiet, STEP_MS, tuning);
			mode = r.mode;
			grabbed ??= r.grabbed;
			punched ??= r.punched;
		} while (any && mode.reach);
	}
	const over = any || !windowCutOn(run.windowCut, still.clock);
	const step: RunStep = {
		run: { ...still, mode, windowCut: over ? null : run.windowCut! },
		contact: null,
		hit: null
	};
	return punchedOut(grabbed ? reachedOut(step, grabbed, rules) : step, punched);
}

/** In cover (#689): a Battloid down on its knee behind something. For the shield's recharge (#692). */
export function runInCover(run: Run): boolean {
	return !run.foot && inCover(run.mode);
}

/**
 * The player as the city intruder reads them: the pilot on foot, else the
 * machine. With the spare's rules (#451), the pilot out, the parked machine
 * is there to be found too, unless it is still coming up its shaft, or is a
 * spare nobody has climbed into yet (#674).
 */
export function quarryOf(run: Run, spare?: SpareTuning): Quarry {
	const heard = run.worldNoise ? [...(run.noise ?? []), ...run.worldNoise] : run.noise;
	const noise = heard ? { noise: heard } : {};
	if (run.foot) {
		const c = run.craft.position;
		// Not the spare before the pilot has first climbed in (#674): it is not in their world.
		// Nor a machine down in its hangar (#1774): out of every foe's reach and off their lists.
		const parked =
			run.hangar &&
			!rising(run.hangar, run.clock, spare) &&
			!untouched(run.hangar) &&
			!machineBelow(run.spacy)
				? { parked: { x: c.x, y: run.wheels ? c.y : c.y - PARKED_AIM_DROP, z: c.z } }
				: {};
		return { position: run.foot.position, afoot: true, forward: null, ...noise, ...parked };
	}
	return {
		position: run.craft.position,
		afoot: false,
		forward: rotateVector(run.craft.orientation, { x: 0, y: 0, z: 1 }),
		...noise
	};
}

/** Whether a player is on their way in still (#3031): on rails, or the stick not yet all theirs. */
export function arriving({ arrival, intro }: Pick<Run, 'arrival' | 'intro'>): boolean {
	return (!!arrival && arrival.phase !== 'flight') || (!!intro && intro.phase !== 'flight');
}

/** Whether nothing the foes do reaches this step's player (#3031): they are arriving, in a world of several. */
const safeNow = (run: Run): boolean => run.you !== undefined && arriving(run);

/** What the foes fired in the step that moved the world, in another player's (#3031). */
const theirFire = (run: Run): FoeFire | undefined => run.others?.worldMoved?.fire;

/** Everybody the foes can go for now (#3031): whoever this step is of, then the others. */
export function preyOf(run: Run, spare?: SpareTuning): readonly Prey[] {
	const mine =
		run.death.mia || safeNow(run) ? [] : [{ id: youOf(run), quarry: quarryOf(run, spare) }];
	return [...mine, ...(run.others?.around ?? []).filter((a) => !a.safe)];
}

/**
 * Whose each foe's quarry is (#3031): the player it is after, or nobody, of
 * whom it is told only where the prowl drifts and what the world sounds like.
 * With a player alone it is them, as ever.
 */
function quarries(run: Run, rules: RunRules): (foe: Lead | null) => Quarry {
	const spare = rules.spare?.tuning;
	const own = quarryOf(run, spare);
	if (run.you === undefined) return () => own;
	const prey = new Map(preyOf(run, spare).map((p) => [p.id, p.quarry]));
	const { worldNoise } = run;
	const nobody: Quarry = {
		position: own.position,
		afoot: own.afoot,
		forward: null,
		nobody: true,
		...(worldNoise ? { noise: worldNoise } : {})
	};
	return (foe) => prey.get(foe?.hunt?.after ?? '') ?? nobody;
}

/** The other player whose parked Veritech `foe` fires on (#3031); null: this step's own. */
function parkedOf(run: Run, foe: Lead): PlayerId | null {
	const after = foe.hunt?.after;
	return after && after !== youOf(run) ? after : null;
}

/**
 * The foes choose whom they are after (#3031, core/foes/targets), once the
 * player has moved and before any of them does: a world that names its players
 * only, so a player alone is hunted as ever.
 */
function hunted(step: RunStep, rules: RunRules): RunStep {
	const { run } = step;
	const { roam } = rules;
	if (run.you === undefined || !roam) return step;
	const foes = allFoes(run);
	const out = chosen(foes, {
		prey: preyOf(run, rules.spare?.tuning),
		clock: run.clock,
		dtMs: STEP_MS,
		rests: (foe) => !!foe.grappled || spellbound(foe),
		sense: (foe, slot, quarry, was) => {
			const asked = { ...foe, roam: { ...foe.roam!, alert: was } };
			return awareOf(asked, roam, earsOf(quarry, idOf(foe, slot)), STEP_MS, (t) => t)?.alert ?? was;
		}
	});
	return { ...step, run: withFoes(run, out) };
}

/** The wave's foes held where they are (#447): drawn still, between steps. */
function heldWaves(waves: Waves | null): Waves | null {
	if (!waves?.escorts.length) return waves;
	return { ...waves, escorts: waves.escorts.map((e) => ({ ...e, before: e.position })) };
}

/** What `foe` fired this step, naming whose parked Veritech it was at, if another player's (#3031). */
function firedBy(run: Run, foe: Lead, out: RoamStep): FoeFire {
	const parked = out.onParked ? parkedOf(run, foe) : null;
	return { shots: out.shots, blasts: out.blasts, ...(parked ? { parked: [parked] } : {}) };
}

/**
 * Whom the lead on its route goes ahead of (#3031): the nearest player there is
 * to follow it, or while all are still on their way in, this step's own arrival.
 */
function ledFor(
	run: Run,
	lead: Lead,
	rules: RunRules
): [Pick<Run['craft'], 'position'>, Run['arrival']] {
	const others = run.others ? preyOf(run, rules.spare?.tuning) : [];
	let best: Vec3 | null = null;
	for (const { quarry } of others)
		if (!best || length(sub(quarry.position, lead.position)) < length(sub(best, lead.position)))
			best = quarry.position;
	return best ? [{ position: best }, null] : [run.craft, run.arrival];
}

/** The city's intruder, after the player has moved: on its route, or loose (#411). */
function stepIntruder(body: RunStep, path: Path, rules: RunRules): RunStep {
	const run = body.run;
	const lead = run.lead!;
	const roam = rules.roam;
	// Minmei's song has it (#450): held where the music is, guns quiet.
	if (spellbound(lead) && rules.cassette && leadAlive(lead)) {
		const out = held(stompless(lead), rules, quarries(run, rules)(lead));
		// Running to it (#892), its feet land on the street like any pod's (core/body/gait `gaitStep`).
		return { ...body, run: { ...run, lead: out } };
	}
	// A Battloid has hold of it (#2313): held, thrown or stunned, its mind and guns rest.
	if (lead.grappled && leadAlive(lead))
		return { ...body, run: { ...run, lead: grappledRest(lead) } };
	// A wave's lead (#447) breaking in through the ceiling, or loose: never on the route again.
	if (rules.waves && (lead.drop || (run.waves && run.waves.index > 0))) {
		const out = stepFoe(
			run,
			lead,
			rules,
			earsOf(quarries(run, rules)(lead), idOf(lead, 0)),
			saltOf(lead, 0),
			allFoes(run),
			run.raid ?? null,
			dollsOut(run, rules)
		);
		const fired = out.shots.length || out.blasts.length;
		return firedOnParked(
			{
				...withEvents(body, fired ? [fireEvent(out.lead, 0, rules.pods)] : []),
				run: { ...run, lead: out.lead },
				...(fired ? { intruderFire: firedBy(run, lead, out) } : {}),
				...(out.creaked ? { foeTurns: [out.lead.position] } : {}),
				...(out.jumped ? { foeJumps: [out.lead.position] } : {})
			},
			out.onParked && !parkedOf(run, lead)
		);
	}
	if (!roam || !leadAlive(lead) || (!lead.roam && !leadInOver(run, path))) {
		return {
			...body,
			run: { ...run, lead: stepLead(lead, path, ...ledFor(run, lead, rules), STEP_MS) }
		};
	}
	const quarry = earsOf(quarries(run, rules)(lead), idOf(lead, 0));
	const out = gazed(
		stomping(lead, run, rules, quarry) ??
			roamed(
				lead.roam ? stompless(lead) : asWalker(startRoam(lead, roam), rules.pods),
				lead,
				roam,
				rules,
				quarry,
				allFoes(run),
				saltOf(lead, 0)
			),
		lead,
		rules,
		saltOf(lead, 0),
		allFoes(run),
		dollsOut(run, rules)
	);
	const fired = out.shots.length || out.blasts.length;
	return firedOnParked(
		{
			...withEvents(body, fired ? [fireEvent(out.lead, 0, rules.pods)] : []),
			run: { ...run, lead: out.lead },
			...(fired ? { intruderFire: firedBy(run, lead, out) } : {}),
			...(out.creaked ? { foeTurns: [out.lead.position] } : {}),
			...(out.jumped ? { foeJumps: [out.lead.position] } : {})
		},
		out.onParked && !parkedOf(run, lead)
	);
}

/**
 * The space intruder has taken its first damaging hit (#390): its health is
 * below full. The missiles and the Fighter's gun in space (#855) reach it,
 * and they never take it below 1, so it cannot die.
 */
export function intruderWounded(run: Run): boolean {
	return !run.lead && run.intruderHealth.left < run.intruderHealth.max;
}

/** Space's gun (#855): its line, where there is no Guardian or it is in space (#905); else null. */
export function spaceGunOf(rules: RunRules): ((craft: FlightState) => Aim) | null {
	return rules.guardian && !rules.guardian.space ? null : (rules.spaceGun ?? null);
}

/**
 * The gun may fire in space (#855): the rules give it, and the fighter is
 * the player's to fly, when the missiles may fire. main.ts arms the trigger by it.
 */
export function spaceGunReady(run: Run, rules: RunRules): boolean {
	if (!run.gun || !spaceGunOf(rules)) return false;
	// Guardian or Battloid in space (#905): its own gun, legs down, as in the city.
	if (rules.guardian?.space && grounded(run.mode)) return playerArmed(run) && gunReady(run.mode);
	return missileReady(run);
}

/**
 * The missiles may fire (#221): a fighter the player flies, the run going
 * on, off the ground (#1140). The lock, the HUD's button and the press all
 * read it, so on its wheels nothing locks, shows ready or fires.
 */
export function missileReady(run: Run): boolean {
	return playerArmed(run) && missilesReady(run.mode) && airborne(run);
}

/**
 * Off the ground (#1140): nothing under the machine holding it up. The one
 * question every way of standing on the ground answers; today that is the
 * spare on its wheels (#674), parked, braked or on its take-off roll, until
 * it rotates. A new way onto the ground (a landing on the gear) answers here.
 * Says nothing of the form: Guardian on its feet is `mode.grounded`'s.
 */
export function airborne(run: Run): boolean {
	return !run.wheels;
}

/** The player has the craft and the run is going on: nothing scripted, nobody out. */
function playerArmed(run: Run): boolean {
	return (
		!onRails(run) &&
		!onRoute(run.arrival) &&
		!run.autopilot &&
		// Never from the pilot on foot beside the spare on its wheels (#674): a mode with no gun (#971 S5).
		capsOf(run).gun &&
		flying(run.mission)
	);
}

/**
 * Whether the pass has had first contact (#221 review): the missiles' target
 * has existed at least once. The Missiles button waits for it, so the first
 * seconds of free flight stay as they were (constitution §2); once seen it
 * stays seen, so the button never blinks. The keys and the pad are live
 * throughout.
 */
export function contactMade(seen: boolean, run: Run): boolean {
	return seen || missileTarget(run) !== null;
}

/**
 * What the missiles lock and home on (#221): the intruder leading the way
 * through the city while it flies, else the space intruder through contact
 * and the chase (not once it is going in at the breach).
 */
export function missileTarget(run: Run, occluders: Occluders | null = null): Vec3 | null {
	if (run.lead) {
		// A wave's foes (#447): the one the lock holds, else off the nose, that it can see (#971 S2, #1540).
		const foe = lockFoe(run, occluders);
		return foe === null ? null : foesOf(run)[foe]!.position;
	}
	const { phase, intruder } = run.mission;
	if (!intruder?.visible || (phase !== 'contact' && phase !== 'chase')) return null;
	// Behind the SDF-1's hull (#971 S2), nothing locks it or aims at it.
	if (occluders && !seen(occluders, run.craft.position, intruder.position)) return null;
	return intruder.position;
}

/**
 * Where the lock the sim picked this step is (#1978): the foe the missiles
 * aimed at (`MissileState.aim`, set with the run's occluders), by id, or the
 * space intruder. The lock reticle draws this, so it never marks a foe behind
 * a building, or another foe, from the one a salvo would go for. Null: none.
 */
export function lockedAt(run: Run): Vec3 | null {
	const aim = run.missiles?.aim ?? null;
	if (aim === null) return null;
	if (aim === AIM_UNNAMED) return run.lead ? null : (run.mission.intruder?.position ?? null);
	const k = slotOf(allFoes(run), aim);
	return (k < 0 ? null : foesOf(run)[k])?.position ?? null;
}

/**
 * The trams' door holds after this tick (#1016): one answer for the world, from
 * every pilot on foot in it (#2427), whichever of them is being stepped. None
 * on foot, or no solid trains: as they were.
 */
function doorHolds(run: Run, rules: RunRules): Run['tramHolds'] {
	if (run.others?.worldMoved) return run.others.worldMoved.holds;
	const { foot: pilot } = run;
	const kit = rules.foot;
	const line = kit?.tram;
	if (!kit || !line || kit.tramRide === 'classic' || !flying(run.mission)) return run.tramHolds;
	const bodies = [
		...(pilot && !run.drive && !run.tramRide ? [pilot.position] : []),
		...(run.others?.onFoot ?? [])
	];
	if (!bodies.length) return run.tramHolds;
	const { holdTrams, NO_HOLDS } = kit.code;
	return holdTrams(line, run.tramHolds ?? NO_HOLDS, (run.clock + STEP_MS) / 1000, bodies);
}

/** `run` with the tick's door holds on it. */
const withHolds = (run: Run, holds: Run['tramHolds']): Run =>
	holds === run.tramHolds ? run : { ...run, tramHolds: holds! };

/**
 * The mission a step on, by where `craft` is and its shield's share; as it
 * was once another's step has moved it this tick (#2429).
 */
export function missionOn(
	run: Run,
	craft: FlightState,
	shield: number,
	rules: RunRules
): Pick<Run, 'mission' | 'missionBefore'> {
	if (worldDone(run)) return { missionBefore: run.missionBefore, mission: run.mission };
	return {
		missionBefore: run.mission,
		mission: stepMission(
			run.mission,
			craft,
			STEP_MS,
			rules.mission,
			rules.intruderAi ?? null,
			shield,
			intruderWounded(run)
		)
	};
}

function stepBody(
	run: Run,
	input: RunInput,
	rules: RunRules,
	sight: Sight | null,
	holds: Run['tramHolds']
): RunStep {
	if (onRails(run)) {
		// A transform press on the deck (#905) is spent, never banked for free flight.
		if (rules.guardian) input.transform?.();
		// The mission (free flight onward) starts the step after the craft clears the bow.
		const intro = stepIntro(run.intro!, STEP_MS, input.launch(), rules.intro!, rules.graze.radius);
		return {
			run: {
				...run,
				intro,
				craftBefore: run.craft,
				craft: intro.craft,
				gear: nextGear(run.gear, intro.craft, run.mission, rules, null, run.craft.position),
				clock: run.clock + STEP_MS
			},
			contact: null,
			hit: null
		};
	}
	// Read even when the autopilot flies, so nothing banks up behind the handoff.
	const read = input.intent();
	// On foot (#222): read every step too, so a press or a look never banks up.
	const used = input.exit?.() ?? false;
	// The tram (#932): beside the waiting train, or in it, the press is its alone.
	const tramUse = tramNow(run, rules);
	// In a car (#810) the Use gets out (#1383) and does nothing else: nothing is
	// picked up, boarded or played from the seat.
	const inCar = !!run.drive;
	const tramPress = used && !!tramUse && !inCar;
	const pressed = used && !tramUse && !inCar;
	const asked = input.foot?.() ?? null;
	// In among a Flower of Life's vines (#3371), they and what they ride are held back.
	const waded = rules.flowers?.code.wade(run, asked, rules);
	if (waded) run = waded.run;
	// ...and so in the soft sand under the storm (#3445).
	const mired = rules.storm?.mired(run, waded ? waded.intent : asked);
	if (mired) run = mired.run;
	const walk = (mired ?? waded)?.intent ?? asked;
	// Minmei's cassette (#450): beside the tape or the stereo the press is its,
	// not Get in; through the cutscene the pilot stands and watches.
	const spot = tapeSpot(run, rules);
	const offer = spot?.offer ?? null;
	const watching = cutsceneOn(run.cassette, run.clock, rules.cassette?.tuning, run.you);
	// Repair (#446): beside a depot's rack the press takes a toolkit; beside a
	// damaged Veritech with one, the button is held to repair it, and a tap
	// gets in (#920; under `?usekey=old` nothing taps, so never Get in).
	const fix = offer ? null : repairNow(run, rules);
	const mate = fix === 'repair' ? mateToMend(run, rules) : null;
	const holding = input.exitHeld?.() ?? false;
	// The hand (#918): the drop press, read every step; the context press picks
	// up what lies at the pilot's feet, or (hand full) does nothing.
	const dropping = (input.drop?.() ?? false) && !inCar;
	const grab = offer || fix ? null : handNow(run, rules);
	// The targeting beacon (#927): taken off its shelf, or planted on the roof
	// underfoot; off a roof the prompt says it needs one and the press does nothing.
	const signal = offer || fix || grab === 'pick' ? null : beaconNow(run, rules);
	// A take with the hand full swaps (#1254): what is held goes down first.
	const takes = offer === 'take' || fix === 'kit' || signal === 'take';
	const signalling = signal === 'take' || signal === 'plant';
	const tap = input.exitTap?.() ?? false;
	// The release of a Use a frozen step dropped (#1564: it skipped a cutscene) is
	// spent with it: it never gets in or out. Owed until it comes or turns into a hold.
	const tapped = tap && !run.tapOwed;
	// So is the release of one pressed in the quiet after a grapple (#2475), if it comes later.
	const quiet = exitQuiet(run);
	run = owing(run, (!!run.tapOwed || (quiet && used)) && !tap && !holding);
	// The Cyclone's tank (#3436): held beside it, the Use pours in what the pilot carries, and
	// a tap is for what a press would do. Before every other hold.
	// ...but a shining part's (#3438), which has the Use whatever else it could do.
	const parts = rules.scrap?.code.salvageNow(run, rules) ?? null;
	// ...or the Alpha Fighter's, in its hangar (#4362).
	const jet = parts === null ? (rules.alphaHangar?.code.hangarOffer(run, rules) ?? null) : null;
	const filling = run.cells
		? holdFill(
				run,
				rules,
				{ used, holding: holding && !watching, tapped, up: tap },
				parts !== null || !!jet
			)
		: null;
	if (filling) run = filling.run;
	const parting =
		parts === null && run.scrap?.at === undefined
			? undefined
			: rules.scrap?.code.holdSalvage(run, rules, holding && !watching, tapped);
	if (parting) run = parting.run;
	const mending =
		jet || run.hangarHold
			? rules.alphaHangar?.code.holdHangar(run, rules, holding && !watching, tapped)
			: undefined;
	if (mending) run = mending.run;
	/** Whichever of the two has the Use: never both. */
	const salvaging = mending?.offered ? mending : parting;
	const free = pressed && !watching && !filling?.offered && !salvaging?.offered;
	/** What was armed by a press before is no hold while the pilot is at a part. */
	const elsewhere = holding && !salvaging?.offered;
	// Planting takes the short hold (#1868): the press on the roof arms it, the
	// hold from that press plants it, a tap plants nothing and does nothing else.
	const beaconHeld = beaconHold(run, watching ? null : signal, pressed, holding, tap);
	run = beaconHeld.run;
	// A mine in hand (#2901), the same short hold, when the press has nothing else to do.
	const mining =
		!watching && !offer && !fix && !signal && !salvaging?.offered && mineNow(run, rules);
	const mineHeld = mineHold(run, mining, pressed, holding, tap);
	run = mineHeld.run;
	// ...and one in hand in the Cyclone's saddle (#4017): held, it drops behind, and only a tap gets off.
	const fromSaddle = rideHold(run, rules, {
		pressed: used,
		held: holding,
		tapped,
		down: input.exitDown?.() ?? true
	});
	run = fromSaddle.run;
	// A cell in hand (#2900), the same: held, the Use throws it, so what a press would pick up waits for the tap.
	const throwing = rules.decoy?.code.holdThrow(run, rules, free, elsewhere, tap);
	if (throwing) run = throwing.run;
	// A pod on a Flower of Life (#3227), with nothing in hand: the same, held for longer.
	const pulling = rules.flowers?.code.holdPull(run, rules, free, elsewhere, tap);
	if (pulling) run = pulling.run;
	// What waits on a hold like those acts on its tap instead.
	const waits = [salvaging, filling, throwing, pulling].find((h) => h?.offered);
	const picks = waits ? waits.taps : pressed;
	// Reaching in (#701): a pickup in front. While it reaches, the button rests.
	const reaching = !!run.mode?.reach;
	// The grapple (#2313): a foe in front within arm's reach takes the press before a pickup does;
	// in a grip, every press is the mash's.
	const gripping = !!run.mode?.grip;
	const grabFor = offer || fix || reaching || gripping ? null : grabNow(run, rules);
	// ...and one in a teammate's hands takes it for nothing (#2466).
	const theirs = !offer && !fix && !grabFor && heldByOther(run, rules);
	const reach = offer || fix || reaching || grabFor || theirs ? null : reachNow(run, rules);
	// A car (#2356): one in its hands takes every press (it sets it down); a car in front
	// takes the press after a foe and a pickup.
	const carrying = !!run.mode?.carry;
	const liftFor =
		offer || fix || reaching || gripping || grabFor || theirs || reach || carrying
			? null
			: liftNow(run, rules);
	const grappling = gripping || !!grabFor || theirs || carrying || liftFor !== null;
	const handPress = grab === 'pick';
	// The hangar's lift (#1258): green on its deck at the street, or parked down in the
	// hall (#1490), a tap gets out (the hold rides it); riding it, nobody gets out.
	const deck = spacyUse(run, rules);
	const exitPress =
		!quiet &&
		(deck === 'tap' || deck === 'hall'
			? tapped
			: deck !== 'none' &&
				(((salvaging?.offered ? salvaging.taps : pressed) &&
					!offer &&
					!fix &&
					!handPress &&
					!signalling &&
					!reach &&
					!reaching &&
					!grappling &&
					!watching) ||
					(tapped && fix === 'repair' && !watching)));
	// Drivable cars (#810) on the Use (#1383): in a car it gets out; on foot a
	// car beside the pilot is the Use's last job, after the tram, the tape, the
	// repair, a pickup, the beacon and getting into the Veritech.
	const carPress =
		(inCar && (fromSaddle.offered ? fromSaddle.taps : used)) ||
		(!inCar &&
			!offer &&
			!handPress &&
			!signalling &&
			!mining &&
			!reach &&
			!reaching &&
			!grappling &&
			!watching &&
			!boardable(run, rules) &&
			((picks && !fix) || (tapped && fix === 'repair' && !!run.noMachine)));
	const firing = input.fire?.() ?? false;
	// At a part (#3438) the feet are still and the look is free.
	const footIntent = watching
		? null
		: salvaging?.working && walk
			? { ...walk, forward: 0, right: 0, sprint: false, jump: false }
			: walk;
	if (onRoute(run.arrival)) return { run: descend(run, rules), contact: null, hit: null };
	const alpha = rules.alphaHangar?.flight;
	if (exitPress && alpha?.boards(run, rules)) return alpha.boarded(run, rules, read.throttle);
	const clock = run.clock + STEP_MS;
	const arrival = run.arrival && stepArrival(run.arrival, run.craft, STEP_MS).arrival;
	// Only the run's own wake sets the speed bonus (#1977): a record's is dropped.
	const hands: InputIntent = { ...read };
	delete hands.speedBonus;
	// Off the catapult (#2457): its speed eases into the player's throttle.
	const easing = handingOver(run.intro, rules.intro);
	const intro = easing
		? stepIntro(run.intro!, STEP_MS, false, rules.intro!, rules.graze.radius)
		: run.intro;
	const weighedIntent = run.arrival
		? weighed(hands, run.craft.speed, controlWeight(run.arrival), rules)
		: easing && playerModeOf(run) === 'fighter'
			? {
					...hands,
					throttle: handoverThrottle(run.intro!, hands.throttle, rules.intro!, rules.flight)
				}
			: hands;
	const live = flying(run.mission);
	// Slipstream (#267): in the chase only, and only while the player flies.
	const wake = rules.slipstream
		? wakeNow(run, rules.slipstream, live && !run.autopilot)
		: undefined;
	const intent =
		wake && wake > 0
			? { ...weighedIntent, speedBonus: speedBonus(wake, rules.slipstream!) }
			: weighedIntent;
	let fall = run.fall;
	let craft = run.craft;
	let contact: Contact | null = null;
	let touchdown: { at: Vec3; speed: number } | null = null;
	// The transform's tap is read every step too, and only counts with the switch.
	const press = input.transform?.() ?? false;
	// Out of the machine (#222), nobody is at its controls: no press transforms it.
	const out = !!run.foot;
	// Riding the hangar's lift (#1258), the form stays as it stood on the deck.
	const riding = !!run.spacy?.ride;
	// Parked on it in the hall (#1490), it doesn't walk, roll, turn or transform; only a
	// Fighter on its wheels may stand up into Guardian where it is, so its pilot can get out.
	const parked = spacyParked(run, rules);
	const locked = riding || parked;
	const standUp = parked && playerModeOf(run) === 'fighter';
	let mode =
		run.mode && press && live && !out && (!locked || standUp) ? tapForm(run.mode) : run.mode;
	const guardian = rules.guardian;
	// The hold (#315), not on the same step as a tap: that one wins.
	const hold = input.hold?.() ?? false;
	if (mode && hold && !press && live && !out && !locked && guardian) mode = holdForm(mode);
	// The Battloid button (#324): its own tap, so a phone needs no hold. A
	// transform press on the same step wins.
	const stand = input.battloid?.() ?? false;
	if (mode && stand && !press && !hold && live && !out && !locked && guardian)
		mode = battloidForm(mode);
	// Into the breach in space (#905, #2877): a Guardian or Battloid coming in
	// through the autopilot's cone is taken there and then, whichever way it
	// faces, and folds back to Fighter on the way in. One that crossed the portal
	// wide of the cone is carried on inside the same way.
	let autopilot = run.autopilot;
	if (rules.autopilot && guardian?.space) {
		if (!autopilot && !out && grounded(mode) && breachOpen(run.mission)) {
			const { breach } = run.mission.ship;
			const velocity = scale(sub(run.craft.position, run.craftBefore.position), 1000 / STEP_MS);
			const coming = live ? machineComing(craft, velocity, breach, rules.autopilot) : null;
			if (coming) autopilot = engageMachine(craft, coming, breach, rules.autopilot);
			else if (!live) autopilot = carryInside(craft, velocity, breach, rules.autopilot);
		}
		// Its own: no press transforms it again on the way in.
		if (autopilot && mode) mode = foldStep(run.mode ?? mode, STEP_MS, guardian.tuning);
	}
	// The spare on its wheels (#674): a press to Guardian
	// stands it up off them, its soles on the street, and it is Guardian's.
	let wheels = run.wheels ?? null;
	if (wheels && mode && guardian && mode.form !== 'fighter') {
		const street = craft.position.y - wheelHeight(craft.orientation);
		const y = street + guardian.tuning.footHeight;
		craft = { ...craft, position: { ...craft.position, y } };
		mode = { ...mode, grounded: true, vy: 0 };
		wheels = null;
	}
	// Down on its knee or up (#689, #1108): the crouch held, moving, and firing up out of it.
	if (mode && guardian?.tuning.cover && live && !out && !parked)
		mode = stepCover(
			mode,
			{ crouch: !!read.crouch, firing, intent },
			STEP_MS,
			guardian.tuning.cover
		);
	// Reaching in (#701): the press, the hand closing on it, and moving or firing cutting it short.
	let grabbed: ReachTarget | null = null;
	let punched: ReachTarget | null = null;
	if (mode && guardian?.tuning.reach && live && !out) {
		const t = tuningAt(guardian.tuning, mode.stand, mode.park, mode.crouch ?? 0);
		const soles = craft.position.y - t.footHeight;
		({ mode, grabbed, punched } = stepReach(
			mode,
			{ press: pressed ? reach : null, firing, intent, soles },
			STEP_MS,
			guardian.tuning.reach
		));
	}
	// The grapple (#2313): the grab, the mash, the throw or the foe breaking free.
	let grappled: GrappleEvent | null = null;
	const grapple = guardian?.tuning.grapple;
	if (mode && grapple && live && !out) {
		if (theirs && pressed) run = { ...run, exitQuietUntil: run.clock + grapple.exitQuietMs };
		const g = gripStep(run, mode, craft, pressed, grabFor, grapple, rules);
		({ run, mode, craft } = g);
		grappled = g.event;
	}
	// The car (#2356): lifted, carried, set down or hurled.
	let carried: CarryEvent | null = null;
	const carryTuning = guardian?.tuning.carry;
	if (mode && carryTuning && live && !out && (mode.carry || liftFor !== null)) {
		const c = carryStep(run, mode, craft, pressed, firing, liftFor, carryTuning, grapple, rules);
		({ run, mode } = c);
		carried = c.event;
	}
	// The arm following through, and the push back (#2843): from the step after the release.
	if (mode?.threw && live && !carried) ({ mode, craft } = threwStep(run, mode, craft, rules));
	const wheeled = !!wheels && !!mode && !grounded(mode);
	if (guardian && mode && live && !autopilot && (grounded(mode) || wheeled)) {
		// Parked, it stands where it was left (#222); a spare rides its lift up (#451).
		const lifted = run.noMachine
			? run.craft
			: ((out ? onLift({ ...run, clock }, rules) : null) ?? onSpacyLift(run, rules));
		const rolled =
			!lifted && wheels && wheeled
				? onWheels(
						mode,
						craft,
						wheels,
						parked ? PARKED : intent,
						out,
						guardian,
						wheelsGround(run.mission, rules, guardian, craft)
					)
				: null;
		if (rolled) wheels = rolled.wheels;
		const airborne = rolled?.airborne ?? false;
		let step: GuardianStepOf = lifted
			? { mode, craft: lifted, footfall: false, landed: null }
			: rolled
				? rolled.step
				: guardian.step(
						mode,
						craft,
						out || parked
							? PARKED
							: aimed(laden(planted(intent, mode), mode, guardian), mode, sight, guardian),
						STEP_MS,
						guardian.tuning,
						{
							graze: guardian.space ? hullNow(run.mission, rules) : rules.hull.sealed,
							grazeRadius: rules.graze.radius,
							ground: guardian.ground,
							...(guardian.near ? { near: guardian.near } : {}),
							minSpeed: rules.flight.minSpeed,
							...(guardian.floor !== undefined ? { floor: guardian.floor } : {}),
							// The intruders' bodies, where the contact table leaves them to its step (#953, `own`).
							bodies: guardian.space
								? []
								: foeBodiesNear(
										foesOf(run).map((f) =>
											f && inHands(f) ? null : ownsFoes(machineKind(run), rules)(f)
										),
										rules.pods,
										craft.position.x,
										craft.position.z,
										rules.graze.radius + 5
									),
							// Space (#905): no gravity, no ground; the thrusters follow the view's tilt.
							...(guardian.space ? { zeroG: { look: run.look ?? 0, tuning: guardian.space } } : {})
						},
						out
					);
		// The backstop (#902): whatever put it there, a machine under the floor
		// is put back on top at the nearest open spot, never inside a building.
		const ride = rolled ? wheelHeight(rolled.step.craft.orientation) : null;
		if (!lifted) step = keepOverFloor(craft, step, ride, guardian);
		mode = step.mode;
		const rode = drive(run, carPress, footIntent, rules, (press || hold) && !watching);
		const walked = rode
			? null
			: foot(run, mode, step.craft, exitPress, footIntent, rules, holds, tramPress, clock);
		const driven = rode ?? droppedOnto(run, walked!, footIntent, rules);
		// Shoved or falling cars skid on in `skidded` once a tick, whatever this player flies (#1343, #2429, #3777).
		const slid = driven?.cars;
		const onFoot = driven
			? {
					pilot: driven.pilot,
					before: driven.before,
					event: null,
					tram: run.tramRide ?? null,
					lift: undefined
				}
			: walked!;
		// Climbed in (#674): the spare is in their world from now on, and its
		// brakes hold until the pilot opens the throttle past where they found it.
		let hangar = run.hangar;
		// The press that got in (#1490) has its release still to come, as a tap: spent, so on
		// the hangar's lift, where a tap gets out, climbing in never puts the pilot straight out.
		// So is the release of one that got out, of it or a car, or picked something up (#3201): beside
		// the damaged Veritech with a kit, where a tap gets in, it never puts them straight back in.
		const { boarded, exited } = onFoot.event ?? {};
		const picked = picks && handPress && !watching;
		// (Not one the Cyclone put off itself, run dry: no press did that, #3436.)
		const leftCar = used && driven?.event?.out && !driven.event.thrown;
		if ((boarded || exited || leftCar || picked) && !tap) {
			run = owing(run, true);
			// Nor does it go on to pour what they carry (#3436).
			if (run.cells) run = { ...run, cells: { ...run.cells, deaf: 'press' } };
		}
		if (onFoot.event?.exited && wheels) {
			wheels = wheels.taxi ? { ...wheels, throttle: null } : parkedWheels();
		}
		if (onFoot.event?.boarded) {
			if (hangar?.untouched) hangar = { ...hangar, untouched: false };
			if (wheels) wheels = { ...wheels, throttle: read.throttle };
		}
		// Fell more than three storeys (#1127): MIA where they landed, as a fatal hit on foot.
		const fellDead =
			onFoot.event?.fatal && onFoot.pilot
				? {
						death: applyHit(
							{ ...run, foot: onFoot.pilot, clock },
							{ victim: { kind: 'pilot' }, damage: 1, through: true },
							rules
						).run.death
					}
				: {};
		const stepped: RunStep = {
			run: {
				...run,
				// Both run down out of Fighter too (#3206): paused, they came back with it.
				intro,
				...(wake === undefined ? {} : { wake }),
				...fellDead,
				hangar,
				...(run.wheels !== undefined || wheels ? { wheels: airborne ? null : wheels } : {}),
				...(run.climbOut || airborne ? { climbOut: airborne } : {}),
				foot: onFoot.pilot,
				footBefore: onFoot.before,
				...(driven ? { drive: driven.drive } : {}),
				...(slid ? { cars: slid } : {}),
				...(driven?.smashed ? { smashed: driven.smashed } : {}),
				...(onFoot.tram || run.tramRide ? { tramRide: onFoot.tram ?? null } : {}),
				...(onFoot.lift || run.lift ? { lift: onFoot.lift ?? null } : {}),
				craftBefore: run.craft,
				craft: step.craft,
				...missionOn(run, step.craft, foe(run.shield, clock, rules), rules),
				// Nothing rolls under gravity, and the turn is the heading's own.
				roll: 0,
				yaw: 0,
				boost: !out && intent.boost,
				arrival,
				// Standing, it carries its own weight: no wing sink to carry back into flight.
				fall: 0,
				mode,
				// On its wheels, the gear stays down under it (#674), on the lift too.
				gear:
					wheeled && run.gear && !airborne
						? { down: true, extension: 1 }
						: nextGear(run.gear, step.craft, run.mission, rules, mode, run.craft.position),
				clock
			},
			contact: null,
			hit: null,
			guardian: {
				footfall: step.footfall,
				landed: step.landed,
				...('hopped' in step && step.hopped ? { hopped: true as const } : {})
			},
			...(onFoot.event ? { foot: onFoot.event } : {}),
			...(driven?.event ? { drive: driven.event } : {}),
			...(driven?.armour ? { armour: driven.armour } : {}),
			...(grappled ? { grapple: grappled } : {}),
			...(carried ? { carried } : {}),
			...('death' in fellDead && !run.death.mia ? { death: { hull: false, mia: true } } : {}),
			...('death' in fellDead &&
			fellDead.death.mia &&
			!run.death.mia &&
			run.noMachine &&
			!run.drive &&
			!driven?.drive
				? { pilotDown: { blast: false } }
				: {})
		};
		const harmed = rammedHarm(stepped, rules);
		const reached = windowReach(
			run,
			punchedOut(grabbed ? reachedOut(harmed, grabbed, rules) : harmed, punched),
			rules
		);
		// Nothing is dropped in a moving lift car (#634) or in the tram (#932).
		const riding = onFoot.lift !== undefined || !!onFoot.tram;
		// A take with the hand full (#1254): put down first, as the drop would;
		// riding, nothing is put down, so nothing is taken.
		const swapper =
			pressed && takes && !watching && heldBy(reached.run, rules) ? onFoot.pilot : null;
		const swap = !!swapper;
		const handed = swapper && !riding ? dropHeld(reached, swapper, rules) : reached;
		const barred = swap && riding;
		const taped =
			pressed && offer && !watching && onFoot.pilot && !barred
				? useTape(handed, spot, rules)
				: handed;
		const fixed =
			fix && !watching && onFoot.pilot && !barred
				? // The Use still down from something else (./earth/cells `deaf`) mends nothing.
					useRepair(taped, fix, mate, pressed, holding && !run.cells?.deaf, rules)
				: taped;
		const handed2 =
			onFoot.pilot && !watching && !onFoot.event?.boarded
				? useHand(fixed, grab, picks, dropping, riding, rules)
				: fixed;
		if (parting?.told) return { ...handed2, scrap: parting.told };
		if (mending?.told) return { ...handed2, ...mending.told };
		if (mineHeld.plants && onFoot.pilot && !riding) return setMine(handed2, rules);
		if (throwing?.throws && onFoot.pilot && !riding)
			return rules.decoy!.code.throwCell(handed2, rules);
		if (rules.flowers && pulling?.tears != null && onFoot.pilot && !riding && !onFoot.event?.fatal)
			return rules.flowers.code.tear(handed2, pulling.tears, rules);
		const beaconUse = signal === 'plant' ? beaconHeld.plants : pressed && signal === 'take';
		const placed =
			beaconUse && onFoot.pilot && !watching && !onFoot.event?.boarded && !barred
				? useBeacon(handed2, signal, rules)
				: handed2;
		// A kit off a rack, or a disc or beacon off its shelf, is a press that already acted (#3938):
		// its release tap is spent, while keeping the Use held can still flow into a repair.
		// Not a Battloid's reach-in, whose hand closes on the disc long after its press.
		const spent =
			pressed &&
			onFoot.pilot &&
			!tap &&
			(taped.cassette?.taken || fixed.repair?.taken || placed.beacon?.taken)
				? { ...placed, run: owing(placed.run, true) }
				: placed;
		const asks = !!rules.drive?.code.asksGas(footIntent, rules.drive.tuning);
		const laid = fromSaddle.drops && spent.run.drive ? dropMine(spent, rules) : spent;
		return tankStep(laid, asks, filling?.told ?? {}, run, rules);
	}
	let climbing = false;
	const pilot = rules.autopilot;
	const breach = run.mission.ship.breach;
	if (pilot && !autopilot && breachOpen(run.mission) && inBreachCone(craft, breach, pilot)) {
		autopilot = engageAutopilot(craft, breach, pilot);
	}
	if (pilot && autopilot) {
		// Scripted, through the middle of the opening: no hull to collide with.
		({ autopilot, craft } = stepAutopilot(autopilot, craft, STEP_MS, pilot, grounded(mode)));
	} else if (live) {
		const collide = hullNow(run.mission, rules);
		let moved = rules.fly(craft, intent, STEP_MS);
		// Just off its wheels (#2279): the speed builds on at the roll's pace, no surge.
		if (run.climbOut) ({ craft: moved, climbing } = climbOut(craft, moved, intent.boost, STEP_MS));
		// A bounce off the intruder (#903) carries the craft on top of its own flight, into the hull's test.
		const drift = run.ram?.craftDrift;
		if (drift && rules.ram)
			moved = { ...moved, position: add(moved.position, scale(drift, STEP_MS / 1000)) };
		if (rules.gravity) ({ craft: moved, fall } = stepGravity(moved, fall, STEP_MS, rules.gravity));
		const touch = touchdownOf(run, craft, moved, mode, rules);
		if (touch) {
			// Down on its gear (#1513): on its wheels, no contact, no hit.
			craft = touch;
			fall = 0;
			touchdown = { at: touch.position, speed: touch.speed };
		} else {
			const before = craft;
			({ state: craft, contact } = collide(craft, moved, STEP_MS, rules.fighterShape));
			// The floor met on its wheels, as on the rotation off them (#1513): no hit.
			if (contact && wheelsTake(run, before, moved, contact, mode, rules)) {
				contact = null;
				craft = { ...craft, position: offWheels(run, before, moved, craft, rules) };
			}
		}
	} else if (pilot) {
		// Crossed under its own control: it carries on in while the doors close.
		craft = coast(craft, STEP_MS);
	}
	if (touchdown) climbing = false;
	let shield = run.shield;
	let hit: ShieldHit | null = null;
	if (contact && rules.shield) {
		({ shield, hit } = touchShield(shield, contact, clock, rules.shield));
		// With the shield down the hull lands hard: the nose is knocked off it.
		if (hit?.down) {
			const angle = (rules.shield.downKnockDeg * Math.PI) / 180;
			craft = { ...craft, orientation: knockNose(craft.orientation, hit.direction, angle) };
		}
	}
	const flown = live && !autopilot;
	return {
		run: {
			...run,
			intro,
			craftBefore: run.craft,
			craft,
			...missionOn(run, craft, foe(shield, clock, rules), rules),
			roll: flown ? intent.roll : 0,
			yaw: flown ? intent.yaw : 0,
			boost: flown && intent.boost,
			...(wake === undefined ? {} : { wake }),
			autopilot,
			arrival,
			fall,
			mode,
			gear: nextGear(run.gear, craft, run.mission, rules, mode, run.craft.position),
			...(touchdown ? { wheels: landedWheels(intent.throttle) } : {}),
			...(run.climbOut || climbing ? { climbOut: climbing } : {}),
			shield,
			clock
		},
		contact,
		hit,
		...(touchdown ? { landing: { touchdown } } : {})
	};
}

/**
 * What the wheels land and roll on (#2266): the gear's ground, the hull the run
 * collides with in this phase. In the city that is the city's solids, as
 * Guardian's ground; in space it is the SDF-1's hull, the Prometheus's and the
 * Daedalus's decks among it, where Guardian has no ground at all. Without the
 * gear's rules (`?gear=off`), Guardian's ground, as before. Of a hull of
 * plates (cut boxes, that never move), only those a step could meet (#2931),
 * read off a grid as the flight's collision reads them (collision/graze).
 */
export function wheelsGround(
	mission: MissionState,
	rules: RunRules,
	guardian: NonNullable<RunRules['guardian']>,
	craft: FlightState
): readonly Box[] {
	const gear = rules.gear;
	if (!gear) return guardian.ground;
	const all = breachOpen(mission) ? gear.ground.open : gear.ground.sealed;
	if (!all.some((b) => b.cuts)) return all;
	const p = craft.position;
	// The nose and a step's roll ahead, down past the wheels and up to a wall's top.
	const reach = NOSE + 2 + (craft.speed * STEP_MS) / 1000;
	const top = { ...p, y: p.y + TAKEOFF.clearHeight };
	return nearBoxes(all)(p, top, reach, 0);
}

/**
 * The craft set down on its gear this step (#1513, gear/landing), or null: a
 * Fighter in free flight over the gear's ground with Guardian's rules (so its
 * wheels have a step to roll on), its gear down, coming down gently: a city
 * street, a roof or a deck, or the SDF-1's flight decks in space (#2266).
 * Anything else meets the ground as it always has.
 */
function touchdownOf(
	run: Run,
	before: FlightState,
	after: FlightState,
	mode: ModeState | null,
	rules: RunRules
): FlightState | null {
	if (!rules.gear || !rules.guardian || !mode) return null;
	if (playerModeOf({ ...run, mode }) !== 'fighter') return null;
	if (grounded(mode) || run.wheels || run.autopilot) return null;
	const height = heightAbove(gearGround(run.mission, rules.gear), after.position);
	const reach = bellyReach(rules);
	if (!touchesDown(before, after, run.gear, height, reach, STEP_MS)) return null;
	return landedCraft(after, height);
}

/** A floor contact the fighter's gear takes (#1513, gear/landing `onGear`): gentle, gear down, a floor under it. */
function wheelsTake(
	run: Run,
	before: FlightState,
	after: FlightState,
	contact: Contact,
	mode: ModeState | null,
	rules: RunRules
): boolean {
	if (!rules.gear || !rules.guardian || !mode) return false;
	if (playerModeOf({ ...run, mode }) !== 'fighter') return false;
	return contact.normal.y > 0.7 && onGear(before, after, run.gear, STEP_MS);
}

/** The most (m) a step eases the hull out of the floor its wheels take: 3 m/s. */
const HULL_EASE = 0.05;

/**
 * Where the hull leaves a craft whose wheels take the floor (#2507). Level, its
 * balls reach a little below its tyres (`hullUnderWheels`), and going over a
 * roof's edge they would hop it that much in one step: that much is eased out
 * at `HULL_EASE`. Anything deeper is pushed out at once, as the tail swinging
 * down on the edge, or it would sink in until the hull threw it out sideways, a
 * hit. Ground rising under the pivot still carries it, at its wheels' height.
 */
function offWheels(
	run: Run,
	before: FlightState,
	moved: FlightState,
	pushed: FlightState,
	rules: RunRules
): Vec3 {
	const p = pushed.position;
	const free = Math.max(
		moved.position.y,
		before.position.y + HULL_EASE,
		p.y - hullUnderWheels(pushed.orientation)
	);
	if (p.y <= free) return p;
	const ground = gearGround(run.mission, rules.gear!);
	const stand = p.y - heightAbove(ground, p) + TAKEOFF.rideHeight;
	return { ...p, y: Math.min(p.y, Math.max(free, stand)) };
}

/** How far (m) the fighter's body reaches below its pivot: its balls (#721), or the old sphere. */
function bellyReach(rules: RunRules): number {
	const shape = rules.fighterShape;
	if (!shape) return rules.graze.radius;
	let reach = 0;
	for (const ball of shape) reach = Math.max(reach, ball.radius - ball.at.y);
	return reach;
}

/**
 * Only a Fighter at rest has its gear out (#2345): whatever branch stepped the
 * run (flight, Guardian, the hangar's lift, on foot), the gear is stowed with
 * the transform out of Fighter and stays stowed in Guardian and Battloid.
 */
function gearStowed(step: RunStep): RunStep {
	const { gear, mode } = step.run;
	if (!gear) return step;
	const stowed = stowedOutOfFighter(gear, mode);
	return stowed === gear ? step : { ...step, run: { ...step.run, gear: stowed } };
}

/**
 * The gear's sound this step (#1513): it started down or up. A snap to fully
 * down (the spare on its lift) is no swing, so no sound.
 */
function gearCued(was: Run, step: RunStep): RunStep {
	const before = was.gear;
	const after = step.run.gear;
	if (!before || !after || before.down === after.down) return step;
	// Put away or lowered by the transformation out of Guardian (#1850): no clip.
	// The gear after the step decides, so the flip on the step quiet starts is silent too.
	if (after.quiet) return step;
	if (after.down && after.extension >= 1) return step;
	return { ...step, landing: { ...step.landing, gear: after.down ? 'down' : 'up' } };
}

/**
 * The mouse's aim near the cone's side edge (#397): the machine turns slowly
 * after it, on top of the arrows, only with the gun ready.
 */
function aimed(
	intent: InputIntent,
	mode: ModeState,
	sight: Sight | null,
	guardian: NonNullable<RunRules['guardian']>
): InputIntent {
	if (!sight || !guardian.aim || !gunReady(mode)) return intent;
	const turn = edgeTurn(sight.point, sight.reach ?? sight.limits, sight.cone);
	if (turn === 0) return intent;
	const g = intent.ground;
	return {
		...intent,
		yaw: clamp(intent.yaw + turn, -1, 1),
		// Strafing (#657): the mouse turns the machine there too.
		...(g ? { ground: { ...g, turn: clamp(g.turn + turn, -1, 1) } } : {})
	};
}

/**
 * The street seat's look up or down after this step (#546, guardian/look):
 * the stick, and the mouse's reticle near the top or bottom of its cone with
 * the gun ready, tilt it in Guardian and Battloid. Back in the fighter it
 * eases level; with the pilot out, the parked machine's view holds.
 */
function looked(step: RunStep, input: RunInput, rules: RunRules, sight: Sight | null): RunStep {
	// Read every step, so nothing banks up.
	const stick = input.look?.() ?? 0;
	const tuning = rules.guardian?.look;
	const { run } = step;
	const now = run.look ?? 0;
	if (!tuning || !run.mode || run.foot) return step;
	let next: number;
	if (run.mode.form === 'fighter') next = relaxLook(now, STEP_MS, tuning);
	else {
		const edge =
			sight && gunReady(run.mode) ? edgeTilt(sight.point, sight.reach ?? sight.limits, tuning) : 0;
		next = stepLook(now, clamp(stick + edge, -1, 1), STEP_MS, tuning);
	}
	return next === now ? step : { ...step, run: { ...run, look: next } };
}

/**
 * The wake the craft rides after this step (#267): how deep it sits behind the
 * tail of the intruder through the chase, ramped; it fades once out of the cone,
 * out of the chase or out of Fighter (#3206).
 */
function wakeNow(run: Run, tuning: SlipstreamTuning, flown: boolean): number {
	const { phase, intruder } = run.mission;
	const target =
		flown && !grounded(run.mode) && phase === 'chase' && intruder?.visible && !run.lead
			? inWake(run.craft.position, intruder, tuning)
			: 0;
	return stepWake(run.wake ?? 0, target, STEP_MS, tuning);
}

/**
 * The trams over one step to `clock` (#1016): the door holds after it (a
 * pilot in a doorway as the doors close opens them again), the trains'
 * places and solids before and after, and how anything standing in a car is
 * carried: `reach` (m) over a carrying top still counts, for a pilot mid-jump.
 */
function trainsStep(
	run: Run,
	kit: NonNullable<RunRules['foot']>,
	line: Tram,
	clock: number,
	holds: readonly [number, number] | undefined
): {
	was: MoverFrame;
	now: MoverFrame;
	carry: (pilot: Pilot, reach: number) => Pilot;
} {
	const code = kit.code;
	const before = run.tramHolds ?? code.NO_HOLDS;
	const was = code.tramFrame(line, run.clock / 1000, before);
	const now = code.tramFrame(line, clock / 1000, holds ?? before);
	return {
		was,
		now,
		carry: (pilot, reach) => {
			const d = code.carried(was, now, pilot.position, reach);
			return d ? { ...pilot, position: add(pilot.position, d) } : pilot;
		}
	};
}

/** The pilot with no jump kept from the air (#1137). */
function withoutBuffer(pilot: Pilot): Pilot {
	const rest = { ...pilot };
	delete (rest as { jumpBuffer?: number }).jumpBuffer;
	return rest;
}

/**
 * Drivable cars (#810), before the pilot's own step: in the car, the
 * Accelerate button and the stick drive it (#3294) and the pilot sits in it; the Use (#1383) gets them out beside
 * it. On foot beside a car, the Use gets them in (a dented one takes them,
 * but will not start). Null when none of that is happening: the pilot's own
 * step runs as ever.
 */
function drive(
	run: Run,
	press: boolean,
	intent: FootIntent | null,
	rules: RunRules,
	transform: boolean
): {
	pilot: Pilot;
	/** The pilot a step back, to draw them between steps. */
	before: Pilot;
	drive: Drive | null;
	cars: readonly MovedCar[] | undefined;
	event: NonNullable<RunStep['drive']> | null;
	/** What its armour did (#2915). */
	armour?: ArmourEvent;
	/** The props broken so far (#1343), when this step broke more. */
	smashed?: readonly number[];
} | null {
	const kit = rules.drive;
	const foot = rules.foot;
	const { foot: pilot } = run;
	if (!kit || !foot || !pilot || run.tramRide || !flying(run.mission)) return null;
	const { code, tuning } = kit;
	const riding = rideAlong(run, code);
	if (riding) {
		// The Accelerate button held since before it was the car's (#3294) does nothing until it is let go.
		const held = code.gasHeld(riding, !!intent?.gas, code.holdsWheels(riding.armour));
		if (intent?.gas && held.gasSpent) intent = { ...intent, gas: false };
		// Dry (#4095), a press of it only clicks.
		const { drive: ride, clicked } = code.tryDry(held, code.asksGas(intent, tuning));
		const car = kit.cars[ride.id]!;
		// Off the street where it was parked; every car moved before it solid where it was left.
		const world = code.carsWorld(builtWorld(run, foot, rules), kit.cars, run.cars, ride.id);
		// The Cyclone's armour (#2915): folding, its wheels are told what that wants; stood up, it walks.
		const suit = code.moveArmour(run, ride, transform, intent, world, rules);
		const armour = suit?.event && Object.keys(suit.event).length ? { armour: suit.event } : {};
		if (suit?.pilot)
			return {
				pilot: suit.pilot,
				before: pilot,
				drive: suit.drive,
				cars: run.cars,
				event: suit.step ? { step: suit.step, bike: true } : null,
				...(suit.step?.smashed
					? { smashed: [...(run.smashed ?? []), ...suit.step.smashed.map((s) => s.id)] }
					: {}),
				...armour
			};
		const d = suit?.drive ?? ride;
		const stick = suit ? suit.intent : intent;
		const bike = tuning.classes[d.cls].bike ? { bike: true as const } : {};
		// Only once it has nearly stopped (#1344): at speed the press does nothing, and is not kept.
		// Its tank run dry (#2897), its rider is off it as soon as it has rolled to a stop.
		// Nor up on a roof (#3299), where they could never get back to it.
		// Jumped off at speed (#3816), the Cyclone rolls on by itself and its rider slides after it (#4042).
		const jumps = press && jumpsOffNow(run, d, kit);
		if (
			(((press || d.dry === true) && code.slowEnoughToLeave(d)) || jumps) &&
			!code.inArmour(d) &&
			!code.perched(d, world, rules)
		) {
			const beside = code.leaveCar(d, car, world, foot.tuning);
			if (beside) {
				const parked = jumps ? code.sentOn(d, run.clock) : code.parkCar(d, run.clock);
				const out = jumps ? code.slidOff(beside, d, pilot) : beside;
				return {
					pilot: out,
					before: out,
					drive: null,
					cars: code.withMoved(run.cars, parked),
					event: { out: true, ...bike }
				};
			}
		}
		// Another player drives (#2490): the car is where they took it (`sharedCars`), the look their own.
		if (d.drivenBy !== undefined) {
			const carried = code.seatedPilot(pilot, d, intent ?? code.STILL, foot.tuning);
			return { pilot: carried, before: pilot, drive: d, cars: run.cars, event: null };
		}
		// The cars it may hit this step (#1343) are no walls to it: they give way (drive/impact).
		const others = code.nearCars(kit.cars, run.cars, kit.condition, d, NEAR_CARS, tuning, kit.fuse);
		const open = others.length
			? code.carsWorld(builtWorld(run, foot, rules), kit.cars, run.cars, [
					d.id,
					...others.map((o) => o.car.id)
				])
			: world;
		const ran = code.stepDrive(
			d,
			car,
			stick ?? code.STILL,
			open,
			STEP_MS,
			tuning,
			kit.fence ?? null,
			{
				props: kit.props ?? null,
				smashed: run.smashed?.length ? new Set(run.smashed) : null,
				bodies: rammable(run, rules, d)
			}
		);
		const hit = others.length ? code.shoveCars(ran.drive, car, others, tuning, d) : null;
		let cars = run.cars;
		for (const m of hit?.struck ?? []) cars = code.withMoved(cars, m);
		let now = hit?.drive ?? ran.drive;
		const step: DriveEvent = hit
			? {
					...ran.event,
					...(hit.bump !== undefined ? { bump: Math.max(ran.event.bump ?? 0, hit.bump) } : {}),
					...(hit.shoved.length ? { shoved: hit.shoved } : {}),
					...(hit.died ? { died: true as const } : {})
				}
			: ran.event;
		const smashed = ran.event.smashed?.length
			? [...(run.smashed ?? []), ...ran.event.smashed.map((s) => s.id)]
			: undefined;
		// Into something solid, hard and head-on (#4093): its rider is thrown, and it goes down.
		if (!run.opening && code.canThrow(d, tuning)) {
			const how = code.crashed(d, now, ran.event, hit?.bump ?? 0, tuning.thrown);
			const off = how && thrownOff(run, cars, now, how, rules);
			if (off)
				return {
					pilot: off.pilot,
					before: off.pilot,
					drive: null,
					cars: code.withMoved(cars, off.car),
					event: { out: true, thrown: true, step, ...bike },
					...armour,
					...(smashed ? { smashed } : {})
				};
		}
		// Pulled over backward (#3378): its rider is thrown, and it falls on its side.
		if (tuning.wheelie && code.wentOver(now, tuning.wheelie)) {
			const way = { x: now.vx, z: now.vz };
			const speed = Math.hypot(way.x, way.z);
			const off = code.canThrow(now, tuning)
				? thrownOff(run, cars, now, { way, speed }, rules)
				: !code.perched(now, world, rules)
					? code.wipeout(now, car, world, pilot, foot.tuning, run.clock, tuning.wheelie)
					: null;
			if (off) {
				const bump = Math.max(step.bump ?? 0, tuning.wheelie.wipeout.bump);
				return {
					pilot: off.pilot,
					before: off.pilot,
					drive: null,
					cars: code.withMoved(cars, off.car),
					event: { out: true, thrown: true, step: { ...step, bump }, ...bike },
					...armour,
					...(smashed ? { smashed } : {})
				};
			}
			// No room to come off: the wheel comes back down with them on.
			now = { ...now, wheelie: tuning.wheelie.front.low };
		}
		const seated = code.seatedPilot(pilot, now, intent ?? code.STILL, foot.tuning);
		return {
			pilot: seated,
			before: pilot,
			drive: now,
			cars,
			event: { step, ...bike, ...(clicked ? { clicked } : {}) },
			...armour,
			...(smashed ? { smashed } : {})
		};
	}
	if (!press || !pilot.grounded) return null;
	const offer = offeredCar(run, rules, pilot);
	if (!offer) return null;
	return gotOnto(run, offer, pilot, intent, rules);
}

/** `pilot` in the saddle or the seat of `offer` from this step on: with a press, or out of the air at `fell` m/s (#4263). */
function gotOnto(
	run: Run,
	offer: CarOffer,
	pilot: Pilot,
	intent: FootIntent | null,
	rules: RunRules,
	fell?: number
): NonNullable<ReturnType<typeof drive>> {
	const { code, tuning } = rules.drive!;
	const got = code.boardCar(offer, run.cars, tuning, run.clock);
	// With nothing in its tank (#4095) they are on it all the same.
	const dry = got.seat === 'driver' && (fell === undefined ? bikeDry(run, rules) : tankDry(run));
	const boarded = code.gasHeld(
		dry ? { ...got, dry: 'boarded' as const } : got,
		!!intent?.gas,
		true
	);
	// On the car's nose (#1496): the look is held off it from here.
	const seated = code.seatedPilot(
		{ ...pilot, yaw: boarded.heading, facing: boarded.heading },
		boarded,
		code.STILL,
		rules.foot!.tuning
	);
	const event = {
		in: {
			runs: offer.runs,
			seat: boarded.seat,
			...(code.carNow(offer.car, run.cars).doorOpen ? { shut: true as const } : {}),
			...(tuning.classes[boarded.cls].bike ? { bike: true as const } : {}),
			...(dry ? { dry: true as const } : {}),
			...(fell === undefined ? {} : { fell })
		},
		// The bike takes the landing on its wheels.
		...(fell === undefined ? {} : { bike: true as const, step: { slide: 0, landed: fell } })
	};
	// Theirs to place from here on: no old parked record is left behind it for anyone to get into (#2427).
	const cars =
		boarded.drivenBy === undefined ? run.cars?.filter((c) => c.id !== boarded.id) : run.cars;
	return { pilot: seated, before: seated, drive: boarded, cars, event };
}

/** The pilot down in the saddle of the Cyclone their fall ends on in this step (#4263, drive/saddleDrop), from `was` in the air to `now`; else null. */
function droppedOnto(
	run: Run,
	{ pilot: now, event }: ReturnType<typeof foot>,
	intent: FootIntent | null,
	rules: RunRules
): ReturnType<typeof drive> {
	const kit = rules.drive;
	const { foot: was } = run;
	if (!kit?.tuning.saddleDrop || !rules.foot || !was || was.grounded || !now) return null;
	if (event?.fatal || run.death.mia || run.tramRide || !flying(run.mission)) return null;
	const { code, fall } = rules.foot;
	// It saves nobody from a fall that kills (#1127).
	const fell = (was.fallFrom ?? was.position.y) - now.position.y;
	if (rules.death && code.fatalFall(fell, fall ?? null)) return null;
	const street = streetWorld(run, rules);
	const world = windowed(rules.ruins?.open(street, now.position) ?? street, run, rules);
	const { cars, condition, tuning } = kit;
	const offer = kit.code.fallsOnto(cars, run.cars, condition, was, now, tuning, world);
	if (!offer) return null;
	// Sat down, there is nothing left of the fall.
	const down = { ...now };
	delete (down as { fallFrom?: number }).fallFrom;
	delete (down as { reaction?: unknown }).reaction;
	return gotOnto(run, offer, down, intent, rules, -was.vy);
}

/**
 * `run`'s rider thrown off `d` as `how` says (#4093, drive/thrown), and the bike going
 * down; null where there is no room to come off. `moved`: the cars as this step
 * has left them; `slides`: they have their skid still to do in this tick, before the next.
 */
function thrownOff(
	run: Run,
	moved: Run['cars'],
	d: Drive,
	how: Throw,
	rules: RunRules,
	slides = true
): { readonly pilot: Pilot; readonly car: MovedCar } | null {
	const kit = rules.drive;
	const { foot } = rules;
	const { foot: rider, clock } = run;
	if (!kit || !foot || !rider || !kit.code.canThrow(d, kit.tuning)) return null;
	const { code, cars, tuning } = kit;
	const built = podded(run, rules, foot.world);
	const world = rules.ruins?.open(built, d) ?? built;
	const perched = (at: Pick<Drive, 'x' | 'y' | 'z'>, open: FootSurroundings) =>
		code.perched({ cls: d.cls, x: at.x, y: at.y, z: at.z }, open, rules);
	return code.throwOff(
		d,
		{ world, cars, moved, slides, perched },
		rider,
		foot.tuning,
		clock,
		how,
		tuning
	);
}

/**
 * A car as another page says it is now (#2489), its fire kept as this run has
 * it: burning on, its fuse is this run's own. Said to have blown while it
 * burns here, its fuse is cut to `clock`, so the step's own rule (`carFuses`)
 * blows it, once; a car this run never saw burn is found a wreck.
 */
function withFireOf(car: MovedCar, here: MovedCar | undefined, clock: number): MovedCar {
	if (car.health > 0 || !here?.burning || here.blown) return car;
	const next: { -readonly [K in keyof MovedCar]: MovedCar[K] } = { ...car };
	next.burning = car.blown
		? { ...here.burning, until: Math.min(here.burning.until, clock) }
		: here.burning;
	delete next.blown;
	return next;
}

/**
 * The cars other players moved or are driving (#2489, core/net/mp/cars), as
 * the room has them: this run's moved cars from now on, so the street loses
 * each from where it was parked and every rule finds it where it is. The car
 * this run's pilot is in carries them as another's passenger (#2490, drive
 * `rideNow`); a seat another had first is theirs: the pilot is out beside
 * it, on foot. One in a Battloid's hands or in the air is let go of.
 */
export function sharedCars(run: Run, rules: RunRules, cars: readonly MovedCar[]): Run {
	const kit = rules.drive;
	if (!kit) return run;
	const theirs = new Set<number>();
	let ride = run.drive;
	const byId = new Map((run.cars ?? []).map((c) => [c.id, c]));
	for (const car of cars) {
		const parked = kit.cars[car.id];
		if (!parked) continue;
		if (run.drive?.id === car.id) {
			const kept = kit.code.rideNow(run.drive, withFireOf(car, run.drive, run.clock), STEP_MS);
			if (kept) {
				ride = kept;
				continue;
			}
		}
		if (car.drivenBy !== undefined) theirs.add(car.id);
		byId.set(car.id, withFireOf(car, byId.get(car.id), run.clock));
	}
	let next: Run = { ...run, cars: [...byId.values()], ...(ride ? { drive: ride } : {}) };
	const d = run.drive;
	const { foot: pilot } = run;
	if (d && theirs.has(d.id) && pilot && rules.foot) {
		const world = kit.code.carsWorld(
			podded(run, rules, rules.foot.world),
			kit.cars,
			next.cars,
			d.id
		);
		const beside = kit.code.leaveCar(d, kit.cars[d.id]!, world, rules.foot.tuning);
		const foot = beside ?? { ...pilot, vx: 0, vz: 0 };
		next = kit.code.leftAloft(run, { ...next, drive: null, foot, footBefore: foot });
	}
	if (next.mode?.carry && theirs.has(next.mode.carry.car))
		next = { ...next, mode: uncarried(next.mode) };
	if (next.hurled?.some((h) => theirs.has(h.car)))
		next = { ...next, hurled: next.hurled.filter((h) => !theirs.has(h.car)) };
	return next;
}

/**
 * What a driven car meets that never gives way and takes harm (#1510): the
 * parked Veritech, by the fitted solids the pilot and the foes already meet
 * (onfoot/shape machineSolids; key 0), and every intruder up within reach,
 * by its body (foes/bodies; key 1 + its index). Not a spare still on its lift.
 */
function rammable(run: Run, rules: RunRules, d: Drive): SolidBody[] {
	const out: SolidBody[] = [];
	const g = rules.guardian;
	if (g && run.mode && !run.noMachine && !rising(run.hangar, run.clock, rules.spare?.tuning)) {
		const { x, z } = run.craft.position;
		if (Math.abs(x - d.x) < NEAR_BODY && Math.abs(z - d.z) < NEAR_BODY)
			out.push({ key: 0, boxes: machineSolids(run.craft, run.mode, g.tuning) });
	}
	foesOf(run).forEach((foe, index) => {
		if (!foe) return;
		if (Math.abs(foe.position.x - d.x) > NEAR_BODY || Math.abs(foe.position.z - d.z) > NEAR_BODY)
			return;
		const boxes = foeBody(foe, rules.pods);
		if (boxes.length) out.push({ key: 1 + index, boxes });
	});
	return out;
}

/** How far round the driven car (m) a body is checked for a ram (#1510): past a Battloid's span and a car's step. */
const NEAR_BODY = 20;

/**
 * The harm of the bodies a driven car ran into this step (#1510, drive/impact
 * `bodyHarm`), through `applyHit`: the parked Veritech its share off the
 * shield, its flare toward the car; an intruder its share of its health. The
 * car took the wall's crash rule in its own step.
 */
function rammedHarm(step: RunStep, rules: RunRules): RunStep {
	const kit = rules.drive;
	const struck = step.drive && 'step' in step.drive ? step.drive.step?.struck : undefined;
	if (!kit || !struck?.length) return step;
	const before = step.run.death;
	let { run, hit } = step;
	for (const s of struck) {
		const harm = kit.code.bodyHarm(s.speed, kit.tuning);
		if (harm <= 0) continue;
		if (s.key === 0) {
			// Without a shield, a ram would be a whole hull hit: the armour is the shield.
			if (!rules.shield) continue;
			const to = sub(s.at, run.craft.position);
			const n = Math.hypot(to.x, to.z) || 1;
			const struckMachine = applyHit(
				run,
				{
					victim: { kind: 'machine' },
					damage: harm * shieldCapacity(run.shield, rules.shield),
					flare: { strength: hitStrength(s.speed), direction: { x: to.x / n, y: 0, z: to.z / n } },
					source: s.at
				},
				rules
			);
			run = struckMachine.run;
			if (struckMachine.shield && (!hit || struckMachine.shield.strength >= hit.strength))
				hit = struckMachine.shield;
		} else {
			const foe = allFoes(run)[s.key - 1];
			if (!foe) continue;
			run = applyHit(
				run,
				{
					victim: foeVictim(run, s.key - 1),
					damage: harm * blowBase(foe, rules),
					at: s.at,
					by: youOf(run)
				},
				rules
			).run;
		}
	}
	if (run === step.run && hit === step.hit) return step;
	// Through to the hull with the shield down: told as any hull hit is, the spark, and the kill.
	const hull = run.death.hits > before.hits || !!step.death?.hull;
	const mia = (!!run.death.mia && !before.mia) || !!step.death?.mia;
	const harmed = { ...step, run, hit, ...(hull || mia ? { death: { hull, mia } } : {}) };
	// Told here (#3940): by the step's own report, the harm is already in its "before".
	return reported(step.run, harmed, rules);
}

/** Whether Get off now is a jump off the Cyclone at speed (#3816, drive/bail). Never in the opening, whose ride is its own. */
const jumpsOffNow = (run: Run, d: Drive, kit: NonNullable<RunRules['drive']>): boolean =>
	!run.opening && kit.code.jumpsOff(d, kit.tuning);

/** The Cyclones rolling on with nobody on them (#3816, drive/bail), one step on. */
function rolledLoose(step: RunStep, rules: RunRules): RunStep {
	const kit = rules.drive;
	const foot = rules.foot;
	if (!kit || !foot || !step.run.cars?.some((c) => c.loose)) return step;
	const { code, tuning, cars } = kit;
	for (const { id } of step.run.cars.filter((c) => c.loose)) {
		const { run } = step;
		const m = run.cars!.find((c) => c.id === id)!;
		const near = code
			.nearCars(cars, run.cars, kit.condition, m, NEAR_CARS, tuning, kit.fuse)
			.filter((o) => o.car.id !== run.drive?.id);
		const rolled = code.rollLoose(
			m,
			run.cars!,
			{
				cars,
				world: podded(run, rules, foot.world),
				fence: kit.fence ?? null,
				street: {
					props: kit.props ?? null,
					smashed: run.smashed?.length ? new Set(run.smashed) : null
				},
				near,
				ends: (at, heading) => !!rules.storm?.stormTurn(at, heading)
			},
			STEP_MS,
			tuning
		);
		const broke = rolled.event?.smashed?.map((s) => s.id);
		step = {
			...step,
			run: {
				...run,
				cars: rolled.cars,
				...(broke?.length ? { smashed: [...(run.smashed ?? []), ...broke] } : {})
			},
			...(rolled.event ? { bolted: rolled.event } : {})
		};
	}
	return step;
}

/** Shoved or falling cars skid on (#1343, #2429, #3777), once a tick, whatever this player flies. */
function skidded(step: RunStep, rules: RunRules): RunStep {
	if (worldDone(step.run)) return step;
	step = rolledLoose(step, rules);
	const { run } = step;
	const cars = slideMoved(run, rules, run.drive?.id ?? null);
	return cars === run.cars || !cars ? step : { ...step, run: { ...run, cars } };
}

/**
 * The car this pilot is a passenger of, in a shared world (#2429), as its
 * driver's step left it this tick: carried there, burning or blown with it.
 * The driver gone, it is this pilot's to roll to rest. Nobody else has the seat.
 */
function rideAlong(run: Run, code: NonNullable<RunRules['drive']>['code']): Drive | null {
	const d = run.drive ?? null;
	// A shared world's passenger (`drivenBy` is a PlayerId string) still takes over the car if their driver leaves them alone.
	const car =
		(run.others || typeof d?.drivenBy === 'string') &&
		d?.seat === 'passenger' &&
		run.cars?.find((c) => c.id === d.id);
	if (!d || !car) return d;
	return code.rideNow(d, { ...car, seatFree: 'passenger' }, STEP_MS) ?? d;
}

/** How far round the driven car (m) another car is checked for a hit (#1343): two car lengths. */
const NEAR_CARS = 12;

/** The shoved cars' skid (#1343, drive/impact `slideCars`), one step on; undefined when none moved. */
function slideMoved(
	run: Run,
	rules: RunRules,
	driving: number | null
): readonly MovedCar[] | undefined {
	const { cars } = run;
	const kit = rules.drive;
	const foot = rules.foot;
	if (!kit || !foot || !kit.code.sliding(cars)) return cars;
	const { ruins } = rules;
	return kit.code.slideCars(
		cars,
		kit.cars,
		podded(run, rules, foot.world),
		driving,
		STEP_MS,
		kit.tuning,
		ruins ? (world, at) => ruins.open(world, at) : undefined
	);
}

/**
 * What the Use does for a car now (#810, #1383): get in (a car that starts,
 * or one that will not), get out, `slow` in a car still rolling too fast to
 * get out of (#1344: the press does nothing yet), or nothing. Beside a car
 * the Use's other jobs come first (`useOffer`): while one of them takes the
 * press, or the tap where a hold is offered, the car offers nothing.
 */
export function driveOffer(run: Run, rules: RunRules): 'in' | 'dead' | 'out' | 'slow' | null {
	const kit = rules.drive;
	const { foot: pilot } = run;
	if (!kit || !pilot || run.tramRide || run.death.mia) return null;
	// Folded round its rider (#2915), nobody gets off it.
	if (kit.code.inArmour(run.drive)) return null;
	if (run.drive && rules.foot && kit.code.perched(run.drive, parkedStreet(run, rules), rules))
		return null;
	if (run.drive)
		return kit.code.slowEnoughToLeave(run.drive) || jumpsOffNow(run, run.drive, kit)
			? 'out'
			: 'slow';
	if (!pilot.grounded || pilot.tossed || pilot.tumble) return null;
	// The beacon's hint (`roof`) takes no press, and a pull (#3227), a throw (#2900), a fill (#3436)
	// or a salvage (#3438, #3942) alone takes only the hold, its tap left over (#3343; `useAtOnce`
	// has no taps, and a Veritech in reach comes first): the car may have it. A repair's tap is the
	// car's on Earth alone (#3435), as in `stepBody`.
	const other = useOffer(run, rules);
	const spare =
		(other === 'pull' ||
			other === 'throw' ||
			other === 'fill' ||
			other === 'salvage' ||
			other === 'uncover' ||
			other === 'mendAlpha' ||
			other === 'takeCan' ||
			(other === 'repair' && !!run.noMachine)) &&
		!rules.useAtOnce &&
		!boardable(run, rules);
	const hint = other === 'roof' || other === 'mendShort' || other === 'pileIs';
	if (other && !hint && !spare) return null;
	const offer = offeredCar(run, rules, pilot);
	return offer ? (offer.runs ? 'in' : 'dead') : null;
}

/** Whether what `driveOffer` speaks of is a bike (#2894): got on and off, not in and out of. */
export function offersBike(run: Run, rules: RunRules): boolean {
	const kit = rules.drive;
	const { foot: pilot } = run;
	if (!kit || !pilot) return false;
	const cls = run.drive?.cls ?? offeredCar(run, rules, pilot)?.car.cls;
	return !!cls && !!kit.tuning.classes[cls].bike;
}

/** The parked machine's stick (#222): nobody at it. */
const PARKED: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false };

/**
 * On foot (#222), after the machine has stepped: the pilot gets out of it
 * standing still, walks, and gets back in from beside it. One press each way.
 */
function foot(
	run: Run,
	mode: ModeState,
	craft: FlightState,
	press: boolean,
	intent: FootIntent | null,
	rules: RunRules,
	holds: Run['tramHolds'],
	tramPress = false,
	clock = run.clock + STEP_MS
): {
	pilot: Pilot | null;
	before: Pilot | null;
	event: RunStep['foot'] | null;
	/** Riding the tram after this step (#932); absent or null: not. */
	tram?: TramRide | null;
	/** In a moving lift car this step (#634), and the ride after it: null, it landed. Absent: in none. */
	lift?: LiftTrip | null;
} {
	const kit = rules.foot;
	const guardian = rules.guardian;
	if (!kit || !guardian || !flying(run.mission))
		return { pilot: run.foot, before: run.foot, event: null, tram: run.tramRide ?? null };
	const { code, tuning } = kit;
	const world = streetWorld(run, rules);
	// The tram (#932): riding, the car carries the pilot; a press at a stop gets them off.
	const line = kit.tram;
	if (line && run.foot && run.tramRide) {
		const off = tramPress ? code.tramAlighting(line, run.tramRide, run.foot, clock) : null;
		if (off) return { pilot: off, before: off, event: null, tram: null };
		const pilot = code.ridingPilot(
			line,
			run.tramRide,
			run.foot,
			intent ?? code.STAND_STILL,
			clock,
			STEP_MS,
			tuning
		);
		return { pilot, before: run.foot, event: null, tram: run.tramRide };
	}
	if (line && run.foot && tramPress) {
		const ride = code.tramBoarding(line, run.foot, clock);
		if (ride) {
			const pilot = code.ridingPilot(
				line,
				ride,
				run.foot,
				code.STAND_STILL,
				clock,
				STEP_MS,
				tuning
			);
			return { pilot, before: pilot, event: null, tram: ride };
		}
	}
	if (!run.foot) {
		if (!press || run.arrival?.phase === 'descent' || !code.canExit(mode, craft, !!run.wheels))
			return { pilot: null, before: null, event: null };
		const pilot = code.exitPilot(craft, mode, guardian.tuning, tuning, world);
		if (!pilot) return { pilot: null, before: null, event: null };
		return { pilot, before: pilot, event: { exited: true, boarded: false, footfall: false } };
	}
	// A building's lift (#577, #634): a button pressed, or its car moving with the pilot stood in it.
	if (kit.lifts) {
		const stick = intent ?? code.STAND_STILL;
		const rode = code.rideLift(kit.lifts, run.lift ?? null, run.foot, stick, STEP_MS, tuning);
		if (rode) return { pilot: rode.pilot, before: run.foot, event: null, lift: rode.trip };
	}
	// The trams (#1016): a doorway the pilot stands in holds its doors; a car
	// the pilot stands in carries them first, then its walls, floor and doors
	// are met as the street's are.
	const out = run.foot;
	const trains =
		line && kit.tramRide !== 'classic' ? trainsStep(run, kit, line, clock, holds) : null;
	const carried = trains ? trains.carry(out, out.grounded ? 0 : 2) : out;
	// Carried mid-jump (#1127), the fall's top goes with the car: riding is never a fall.
	const lifted =
		carried.fallFrom !== undefined && carried !== out
			? { ...carried, fallFrom: carried.fallFrom + carried.position.y - out.position.y }
			: carried;
	// Aboard a car (#1137), in it or on anything it carries, a jump does
	// nothing, and one kept from the air is dropped: no hop, no sound.
	const onTram =
		!!trains && (code.aboard(trains.was, out.position) || code.aboard(trains.now, lifted.position));
	const start = onTram && lifted.jumpBuffer !== undefined ? withoutBuffer(lifted) : lifted;
	const kept = onTram && intent?.jump ? { ...intent, jump: false } : intent;
	// Setting the beacon down (#1255): crouched, the crouch's own pose, for a beat after the plant.
	// ...and a mine (#2901).
	const down = planting(run, rules) || settingMine(run, rules);
	const footIntent = down ? { ...(kept ?? code.STAND_STILL), crouch: true } : kept;
	const { position: at, vx, vz } = start;
	const solids = standingSolids(run, craft, mode, rules);
	// Out as far as a step can carry it: a strafe-jump chain has no top speed (#1008).
	const reach = 2.5 + (Math.hypot(vx, vz) * STEP_MS) / 1000;
	const boxes = [
		// A building sinking round them has no shell to them (#2425): they drop onto its pile.
		// ...and a window it has broken is a way in (#2896).
		...windowed(rules.ruins?.open(world, at) ?? world, run, rules).near(
			at.x,
			at.z,
			reach,
			at.y - 3,
			at.y + tuning.height + 3
		),
		...solids,
		// The passages' doors not open for this player (#1773): a shut leaf is a wall.
		...(rules.spacy ? passageDoorBoxes(rules.spacy.hangars, run.spacy, at, reach) : []),
		// An Invid Scout is as solid as a car (#2895).
		...scoutBodiesNear(run.scouts, at.x, at.z, reach),
		// The intruders' bodies, where the contact table leaves them to this step (#953, `own`).
		...foeBodiesNear(foesOf(run).map(ownsFoes('pilot', rules)), rules.pods, at.x, at.z, reach),
		...(trains
			? code.boxesOfMovers(
					trains.now,
					at.x,
					at.z,
					reach,
					LAYER.MOVING,
					at.y - 3,
					at.y + tuning.height + 3
				)
			: [])
	];
	const step = code.stepPilot(start, footIntent ?? code.STAND_STILL, STEP_MS, tuning, boxes);
	// Not while a spare is still on its lift (#451).
	if (
		press &&
		!run.noMachine &&
		code.canBoard(step.pilot, craft, mode, guardian.tuning) &&
		facesThing(run, rules, machineFootprint(craft, mode, rules), step.pilot) &&
		!rising(run.hangar, run.clock, rules.spare?.tuning)
	)
		return {
			pilot: null,
			before: null,
			event: { exited: false, boarded: true, footfall: false }
		};
	// A fall of more than three storeys (#1127) is MIA, with death's rules on.
	const fatal =
		!!rules.death &&
		code.fatalFall(step.fell, kit.fall ?? null) &&
		!rules.ruins?.softens(at, run.you);
	return {
		pilot: step.pilot,
		before: run.foot,
		event:
			step.footfall || step.landed || step.bump || step.jumped || fatal
				? {
						exited: false,
						boarded: false,
						footfall: step.footfall,
						...(step.landed ? { landed: step.landed } : {}),
						...(step.bump ? { bump: step.bump } : {}),
						...(step.jumped ? { jumped: true as const } : {}),
						...(step.fell && step.landed ? { fell: step.fell } : {}),
						...(fatal ? { fell: step.fell!, fatal: true as const } : {}),
						...(onTram ? { aboard: true as const } : {})
					}
				: null
	};
}

/**
 * The street as the pilot on foot meets it: drivable cars (#810), a car the
 * player moved gone from its spot and solid where it was left.
 */
export function streetWorld(run: Run, rules: RunRules): FootSurroundings {
	if (!rules.foot) return NOWHERE;
	const world = builtWorld(run, rules.foot, rules);
	return rules.drive && run.cars?.length
		? rules.drive.code.carsWorld(world, rules.drive.cars, run.cars)
		: world;
}

/** The world on foot without its cars, the Alpha Fighter where somebody left it (#4473), and the hive's pods as they are (#4502). */
function builtWorld(run: Run, kit: NonNullable<RunRules['foot']>, rules: RunRules) {
	const world = rules.alphaHangar?.flight.aroundIt(run, kit.world) ?? kit.world;
	return podded(run, rules, world);
}

/** `world` with the hive's pods in it as they are (#4502): for whatever moves in there, on foot or on wheels. */
const podded = (run: Run, rules: RunRules, world: FootSurroundings): FootSurroundings =>
	rules.hive?.code.aroundIt(run, rules, world) ?? world;

/** `world` with the run's broken windows open to go through (#2896), where the rules have it so. */
export function windowed(world: FootSurroundings, run: Run, rules: RunRules): FootSurroundings {
	if (!rules.windows || !rules.foot || !run.broken?.length) return world;
	return rules.foot.code.openWindows(world, rules.windows, brokenSet(run.broken));
}

/**
 * The pilot's hand blaster (#2896, onfoot/blaster), once they stand where this
 * step leaves them. Its press is read every step, so none banks up. No hand for
 * it: in a car, a lift or the tram, lost, or with the suit's radar button held.
 */
function handShot(was: RunStep, input: RunInput, rules: RunRules, zoom?: CameraZoom): RunStep {
	const pressed = input.shoot?.() ?? false;
	// In the Cyclone's saddle the same press is its gun's (#3270), and none of this one's.
	const step = rules.drive?.code.saddleFires(was, pressed, rules) ?? was;
	const { run } = step;
	const press = pressed && !run.drive;
	const kit = rules.foot;
	const pilot = run.foot;
	// In the opening (#2913) it is put away.
	if (!rules.blaster || !kit || !pilot || run.opening || (!press && !run.blaster)) return step;
	const { code, tuning } = kit;
	const ready =
		!run.drive &&
		!run.tramRide &&
		!run.lift &&
		!pilot.tossed &&
		!pilot.tumble &&
		!run.death.mia &&
		!pilot.radar?.on &&
		!hallucinationDisarms(run.hallucination) &&
		flying(run.mission) &&
		canShootNow(run.places);
	const { blaster, fires, cue } = code.stepBlaster(
		run.blaster ?? code.createBlaster(rules.blaster),
		press,
		ready,
		STEP_MS,
		rules.blaster
	);
	const foot =
		ready && code.blasterOut(blaster, rules.blaster)
			? code.squareUp(pilot, tuning, STEP_MS)
			: pilot;
	const next = { ...run, blaster, foot };
	if (!fires && !cue) return { ...step, run: next };
	const targets = scoutTargets((run.scouts ?? []).filter(scoutUp));
	const shot = fires
		? code.traceBlaster(
				pilot,
				tuning,
				streetWorld(run, rules),
				rules.windows ?? null,
				run.broken?.length ? brokenSet(run.broken) : null,
				targets.boxes,
				heldBy(run, rules) ? -1 : 1,
				rules.blaster,
				kit.world.doorways?.(pilot.position.x, pilot.position.z),
				zoom
			)
		: null;
	// It stings (#2896), and tells whoever it struck where it came from. At this range the bolt is there at once.
	const struck = shot?.body === undefined ? undefined : targets.whose[shot.body];
	const stung = struck
		? applyHit(
				next,
				{
					victim: { kind: 'scout', id: struck.id },
					damage: blasterDamageOf(run.trucks, rules.blaster.damage, rules.trucks?.tuning),
					shooter: pilot.position,
					at: shot!.to
				},
				rules
			).run
		: next;
	return {
		...step,
		run: stung,
		blaster: {
			...(shot ? { shot, ping: { at: pilot.position, reach: rules.blaster.ping } } : {}),
			...(cue ? { cue } : {})
		}
	};
}

/**
 * The street as what lies on it meets it (#1681): `streetWorld`, but the car
 * the pilot drives is solid where it is now, not where it was last left. An
 * item on its roof stays there while the car stands still, and falls once
 * the car is driven out from under it.
 */
function drivenStreet(run: Run, rules: RunRules): FootSurroundings {
	const kit = rules.foot;
	const drive = rules.drive;
	const d = run.drive;
	const car = d && drive ? drive.cars[d.id] : undefined;
	if (!kit || !drive || !d || !car) return streetWorld(run, rules);
	const rest = drive.code.carsWorld(podded(run, rules, kit.world), drive.cars, run.cars, d.id);
	const body = drive.code.carBox(car, d);
	return {
		near(x, z, reach, y0, y1) {
			const out = [...rest.near(x, z, reach, y0, y1)];
			// A car's half-diagonal is under 4 m (as drive carsWorld).
			if (
				Math.abs(d.x - x) <= reach + 4 &&
				Math.abs(d.z - z) <= reach + 4 &&
				body.center.y + body.half.y >= y0 &&
				body.center.y - body.half.y <= y1
			)
				out.push(body);
			return out;
		}
	};
}

/**
 * The street with only the cars that stand still (#1681 review): every car
 * where it was left, the one being driven not at all, neither where it was
 * left nor where it is.
 */
function parkedStreet(run: Run, rules: RunRules): FootSurroundings {
	const kit = rules.foot;
	const drive = rules.drive;
	const d = run.drive;
	if (!kit || !drive || !d) return streetWorld(run, rules);
	return drive.code.carsWorld(podded(run, rules, kit.world), drive.cars, run.cars, d.id);
}

/**
 * The parked machine's fitted solids, as the pilot walks round them
 * (onfoot/shape machineSolids). A spare on its lift (#451) rises through
 * where the pilot stands: its legs shoulder them aside, but the parts that
 * stand clear of the street once it is up (the body, the nose, the wings,
 * #523) pass them rather than scooping them up as it comes.
 */
function standingSolids(run: Run, craft: FlightState, mode: ModeState, rules: RunRules): Box[] {
	const { foot: kit, guardian } = rules;
	if (!kit || !guardian || run.noMachine) return [];
	const solids = kit.code.machineSolids(craft, mode, guardian.tuning);
	if (!rising(run.hangar, run.clock, rules.spare?.tuning)) return solids;
	const sole = Math.min(...solids.map((b) => b.center.y - b.half.y));
	return solids.filter((b) => b.center.y - b.half.y <= sole + 0.01);
}

const NOWHERE: FootSurroundings = { near: () => [] };

/**
 * What an item the pilot puts down meets (#1681), as their own feet do: the
 * street with every car where the player left it and the driven one where
 * it is (`drivenStreet`), the parked machine (`standingSolids`) and the
 * trams' cars where they stand (#1016).
 * The drop's spot (`dropSpot`), the beacon's (`plantSpot`), and what a lying
 * item rests on (`settleLying`) all read it. Not `moving`: only what stands
 * still (`parkedStreet`, and the machine only once it is parked with the pilot
 * out, its fitted parts: never walking, flying, or the coarse box it is mid
 * transform, #1712 review), what a solid come to stand round an item may lift
 * it onto or push it out of.
 */
export function lyingWorld(run: Run, rules: RunRules, moving = true): FootSurroundings {
	const kit = rules.foot;
	if (!kit) return NOWHERE;
	const street = moving ? drivenStreet(run, rules) : parkedStreet(run, rules);
	const parked = moving || playerModeOf(run) === 'foot';
	const solids =
		parked && run.mode && rules.guardian ? standingSolids(run, run.craft, run.mode, rules) : [];
	const code = kit.code;
	const line = kit.tram;
	const trains =
		moving && line && kit.tramRide !== 'classic'
			? code.tramFrame(line, run.clock / 1000, run.tramHolds ?? code.NO_HOLDS)
			: null;
	if (!solids.length && !trains) return street;
	return {
		near(x, z, reach, y0, y1) {
			const out = [...street.near(x, z, reach, y0, y1)];
			for (const b of solids) {
				const r = Math.max(b.half.x, b.half.z) * Math.SQRT2;
				if (Math.abs(b.center.x - x) > reach + r || Math.abs(b.center.z - z) > reach + r) continue;
				if (b.center.y + b.half.y < y0 || b.center.y - b.half.y > y1) continue;
				out.push(b);
			}
			if (trains) out.push(...code.boxesOfMovers(trains, x, z, reach, LAYER.MOVING, y0, y1));
			return out;
		}
	};
}

/**
 * Every item lying dropped (#918) rests on what is under it now (#1681): one
 * left on a car's roof falls to the street once the car is driven off, one
 * on the parked machine's foot once it walks or flies away. A car shoved or
 * parked onto one lifts it onto its roof; the car being driven over one, or
 * a tram, does not. The trams carry theirs first (`carryLying`).
 */
function settleLying(step: RunStep, rules: RunRules): RunStep {
	const { run } = step;
	const hand = run.hand;
	if (!hand?.dropped.length || !rules.foot || worldDone(run)) return step;
	const world = lyingWorld(run, rules);
	const still = lyingWorld(run, rules, false);
	const t = rules.hand?.tuning;
	const dropped = hand.dropped.map((d) => {
		// A cell still where the town laid it (#2897) lies on the open ground.
		if (d.item.kind === 'cell' && (d.item.spot ?? d.item.hive) !== undefined) return d;
		const at = settled(d.at, world, t, still);
		return at === d.at ? d : { ...d, at };
	});
	return dropped.some((d, i) => d !== hand.dropped[i])
		? { ...step, run: { ...run, hand: { ...hand, dropped } } }
		: step;
}

/** The player's shield, 0-1, as an enemy reads it (#192): full with no shield. */
function foe(shield: ShieldState, clock: number, rules: RunRules): number {
	return rules.shield ? shieldFraction(shield, clock, rules.shield) : 1;
}

/** A step down the arrival's route: on rails, so no stick, no gravity and no hull. */
function descend(run: Run, rules: RunRules): Run {
	const { arrival, craft } = stepArrival(run.arrival!, run.craft, STEP_MS);
	// Off the rails, gravity takes it with a sink it settles out of.
	const fall = onRoute(arrival) || !rules.gravity ? 0 : ARRIVAL.settleFall;
	return {
		...run,
		arrival,
		craftBefore: run.craft,
		craft,
		...(worldDone(run)
			? {}
			: {
					missionBefore: run.mission,
					mission: stepMission(run.mission, craft, STEP_MS, rules.mission)
				}),
		roll: 0,
		yaw: 0,
		boost: false,
		fall,
		gear: nextGear(run.gear, craft, run.mission, rules, null, run.craft.position),
		clock: run.clock + STEP_MS
	};
}

/**
 * The stick as the handover lets it through (#215): `weight` of the turn, and
 * a throttle that starts at the speed the craft came down at, so taking the
 * controls does not brake or lurch it. Boost waits for half the stick.
 */
function weighed(intent: InputIntent, speed: number, weight: number, rules: RunRules): InputIntent {
	if (weight >= 1) return intent;
	const { minSpeed, maxSpeed } = rules.flight;
	const held = Math.min(1, Math.max(0, (speed - minSpeed) / (maxSpeed - minSpeed)));
	return {
		pitch: intent.pitch * weight,
		yaw: intent.yaw * weight,
		roll: intent.roll * weight,
		throttle: held + (intent.throttle - held) * weight,
		boost: intent.boost && weight >= 0.5,
		...(intent.ground
			? {
					ground: {
						turn: intent.ground.turn * weight,
						strafe: intent.ground.strafe * weight
					}
				}
			: {})
	};
}

/** Time since the player crossed the portal; null while the run is going. */
export function msSinceEnd(run: Run): number | null {
	return run.mission.phase === 'ended' ? run.mission.phaseMs : null;
}

/** Instant replay waits for its prompt, so a press cannot skip the door flash. */
export function canReplay(run: Run): boolean {
	const ms = msSinceEnd(run);
	return ms !== null && endingVisual(ms, run.doors, run.arrives).prompt;
}

/**
 * Whether the space run is done and the city should take over (#215): the
 * doors have shut and the black is all the way down. main.ts then starts the
 * run `from: 'arrival'` as soon as the city is up.
 */
export function arrivalDue(run: Run): boolean {
	const ms = msSinceEnd(run);
	return run.arrives && ms !== null && endingVisual(ms, run.doors, true).black >= 1;
}

/** Whether the doors met between two consecutive steps (#200): main.ts plays their sound. */
export function doorsShut(before: Run, after: Run): boolean {
	return after.doors && doorsSealed(msSinceEnd(before), msSinceEnd(after));
}

/**
 * Whether the catapult fired between two consecutive steps: the stroke starts.
 * main.ts plays the catapult sound on it (#168), once per launch, and a replay
 * from the deck fires it again.
 */
export function catapultFired(before: Run, after: Run): boolean {
	return after.intro?.phase === 'launch' && before.intro?.phase !== 'launch';
}

/**
 * Whether the player took the controls between two consecutive steps: the
 * craft left the rails. main.ts centres tilt on the phone's pose here (#182).
 */
export function controlHandedOver(before: Run, after: Run): boolean {
	return (
		(onRails(before) && !onRails(after)) || (onRoute(before.arrival) && !onRoute(after.arrival))
	);
}

/** The engine demand the plumes and the engine sound follow. */
export function runThrust(run: Run, throttle: number, wake = 0): number {
	// The catapult stroke runs at full burner; the deck idles at the throttle.
	if (run.intro?.phase === 'launch') return BOOST_THRUST;
	// On its wheels: a landed Fighter (#1513, `taxi`) follows the throttle
	// (#2097: zero at 0%, growing through taxi and take-off, full on boost).
	// The spare (#674) is cold while nobody is in it, idling on its brakes,
	// then full throttle (or the burner on boost) down the street.
	if (run.wheels && !grounded(run.mode)) {
		if (run.foot) return 0;
		if (run.wheels.taxi) return thrustTarget(throttle, run.boost);
		if (!run.wheels.rolling) return thrustTarget(0, false);
		return thrustTarget(1, run.boost);
	}
	// Guardian (#218): the takeoff is full burner as the legs fold; on its feet
	// the engines idle under the walk, and boost is the thrusters' skate or hover.
	if (grounded(run.mode)) {
		if (run.mode!.form === 'fighter') return BOOST_THRUST;
		return run.boost ? thrustTarget(1, false) : thrustTarget(0, false);
	}
	const thrust = thrustTarget(throttle, run.boost);
	// Slipstream (#267): the engine note and plumes lift with the wake.
	return wake > 0 ? Math.min(BOOST_THRUST, thrust + wake * SLIPSTREAM.thrustLift) : thrust;
}

/**
 * Whether the machine's engines run at all (#730): the flame, its pilot glow
 * and the engine note. David (2026-12-10): "when the spare veritech is on the
 * ground, the thrusters should be off until the player engages". So the spare
 * on its wheels with nobody in it is dark and silent, coming up its bay and
 * waiting there; they light the moment the pilot climbs in. Every other
 * machine, and the spare with `spare.cold` off (`?sparethrust=on`), always runs.
 */
export function engineLit(run: Run, spare: { readonly cold: boolean } | null): boolean {
	if (run.noMachine) return false;
	if (!spare?.cold) return true;
	return !(untouched(run.hangar) && run.wheels && run.foot && !grounded(run.mode));
}

/** This player lets go of the stick and the buttons, and their machine is drawn where it stands. */
export function letGo(run: Run): Run {
	return { ...noPresses(run), craftBefore: run.craft, roll: 0, yaw: 0, footBefore: run.foot };
}

/**
 * A pause (blur, hidden tab, the menu): the player lets go, and with the world
 * stopped every foe is drawn where it stands. Only a player alone stops the
 * world: with others in it, `letGo` is all there is (core/players `actSeat`).
 */
export function suspendRun(run: Run): Run {
	const lead = run.lead && { ...run.lead, before: run.lead.position };
	return { ...letGo(run), lead, waves: heldWaves(run.waves) };
}
