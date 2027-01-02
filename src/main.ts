import { pickMeterBg } from './ui/hud/meterBg';
import { removeCdnDependencies } from './render/decoders';
import { Engine } from '@babylonjs/core/Engines/engine';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { advance, createAccumulator, STEP_MS } from './core/loop';
import { defaultTuning } from './core/flight/model';
import { defaultGrazeTuning } from './core/collision/graze';
import { spaceHull } from './core/deckGear';
import {
	interpolatePose,
	boxCaster,
	chaseCamera,
	clipBoom,
	pickCamClip,
	type BoomCast,
	type ChaseView
} from './core/camera/chase';
import {
	drawnCameraZoom,
	easeCameraZoom,
	isDefaultCameraZoom,
	type CameraZoom,
	type EasedCameraZoom
} from './core/camera/zoom';
import { liveCameraZoomOf, zoomLive } from './core/camera/zoomLive';
import { leanOrientation, stepLean } from './core/camera/roll';
import { craftFades } from './core/camera/bodyFade';
import { keepCutInHull } from './core/camera/cut';
import {
	cityHold,
	floorVolume,
	HOLD_CLEARANCE,
	holdVolume,
	hullCast,
	keepInHull,
	nearestCast,
	type HullVolume
} from './core/camera/hull';
import { holdProgress, pressHold } from './core/hold/hold';
import {
	activeHold,
	canReplay,
	clockHeld,
	countdownLeft,
	racksOut,
	repairNow,
	heldBy,
	homeStands,
	contactMade,
	intruderWounded,
	missileReady,
	lockedAt,
	msSinceEnd,
	runThrust,
	engineLit,
	stepRun,
	useOffer,
	youOf,
	driveOffer,
	offersBike,
	deathTuningOf,
	dollShown,
	gearGround,
	gunWindows,
	occludersOf,
	wonOver,
	type Run,
	type RunInput,
	lostOver,
	type RunOver,
	type RunRules
} from './core/run';
import type { Heard } from './core/players/events';
import { rehearse } from './core/rehearse';
import { levelOf, podTicks } from './core/economy/economy';
import { dollWorth } from './core/economy/dolls';
import { createFlightInput } from './render/devices/flightInput';
import { gamepads } from './render/devices/gamepads';
import { drawScale, pickDrawCap } from './render/devices/drawSize';
import { isLowPower, isPhone } from './render/devices/phone';
import { setPlayerFocus, setShadowFocus } from './render/casters';
import { onGround, pickBiome, pickFoot, wantsChase, wantsDoors, wantsSong } from './core/city/pick';
import {
	aiEditEnabled,
	CITY_BEHAVIOUR_KEY,
	clearBehaviour,
	pickBehaviour,
	pickCityBehaviour,
	saveBehaviour,
	shippedBehaviour,
	shippedCityBehaviour
} from './core/ai/behaviourEdit';
import { ACTIONS, type Behaviour } from './core/ai/utility';
import { CITY_ACTIONS } from './core/ai/behaviour';
import { roamEnabled, shelterOf, type LearnedRules, type RoamRules } from './core/guide/roam';
import { editorAsked, experimentOf, loadGeneration, pickGeneration } from './core/guide/regultLab';
import { learnedDrives } from './core/mind/enabled';
import type { LearnedCode } from './core/mind/cityLearned';
import {
	CASSETTE,
	cassetteShotView,
	cassetteShown,
	playingStereo,
	songOn,
	raptureCountdown,
	shotView,
	type Cassette
} from './core/cassette/cassette';
import { insertVoice, musicDuck } from './core/audio/cassetteSong';
import { pickRadioShow } from './core/cassette/deadRadio';
import { songVerbEnabled } from './core/audio/songVerb';
import type { CassetteAudio } from './ui/cassetteAudio';
import type { CassetteView } from './render/city/cassetteView';
import type { CassetteSites, Shop } from './core/cassette/sites';
import { roundAt } from './core/beacon/beacon';
import {
	cutMuzzles,
	cutShot,
	cutTimes,
	cutView,
	hatchAt,
	strikePose
} from './core/beacon/cutscene';
import { destroidGait } from './core/beacon/gait';
import { beaconCutShot, beaconFireIn, beaconPoseKind } from './core/beacon/pose';
import { shotFoes, shotGrab } from './core/body/placeFoes';
import { pickShotPilot, shotPilotSpot } from './core/city/shotSpots';
import { pickShotLift } from './core/spacy/pose';
import type { GlassCause } from './core/city/glass';
import type { RuinStep } from './core/city/ruinSim';
import type { BeaconAudio } from './ui/beaconAudio';
import type { TramAudio } from './ui/tramAudio';
import { tramChimeFalloff, tramChimePan } from './core/audio/tram';
import { tramEvent, type TramState } from './core/city/trams';
import { tramPoseKind } from './core/city/tramPose';
import { TRAM, trackZ, type Track } from './core/city/levels';
import type { BeaconShown, StrikeView } from './render/city/strikeView';
import type { CellShown, CellView } from './render/city/cellView';
import type { DropletView } from './render/city/dropletView';
import type { PoseViewer } from './render/invidPoses';
import { pickInvidPose } from './render/invidPoses/poseLink';
import type { ScoutView } from './render/city/scoutView';
import type { SoldierView } from './render/city/soldierView';
import type { ShockTrooperView } from './render/city/shockTrooperView';
import type { RegisView } from './render/city/regisView';
import type { RoyalView } from './render/city/royalView';
import type { RidgeView } from './render/city/ridgeView';
import type { EnforcerView } from './render/city/enforcerView';
import type { MineShown, MineView } from './render/city/mineView';
import { floorUnder, ROYAL_SIZE } from './core/earth/scout';
import { shapesOf } from './core/earth/arrivals';
import { pickShotFlower } from './core/earth/flowers';
import { hasWreck, keepWreck, waitingWreck } from './core/earth/lastWreck';
import { pickShotHangar } from './core/earth/alphaHangarPose';
import { thiefCanAt } from './core/earth/hangarRaid';
import { pickShotScrap } from './core/earth/scrapPose';
import { pickShotBleed } from './core/earth/bleedPose';
import { pickShotBunch } from './core/earth/bunchPose';
import { pickShotSky } from './core/earth/skyPose';
import { pickShotColony } from './core/earth/colonyPose';
import { pickShotSwarm } from './core/earth/swarmPose';
import { pickShotRegis } from './core/earth/regisPose';
import { shotOn, shotView as regisShotView } from './core/earth/regisShot';
import { pickShotSoldier } from './core/earth/soldierPose';
import { pickShotTrooper } from './core/earth/trooperPose';
import { pickShotEnforcer } from './core/earth/enforcerPose';
import { pickShotRoyal } from './core/earth/royalPose';
import { pickShotPeek } from './core/earth/peekPose';
import { mineArmed } from './core/earth/mines';
import { mineRideNow } from './core/earth/mineSaddle';
import { CELLS, emptyWords } from './core/earth/cells';
import { loadFullTank, saveFullTank } from './core/earth/fullTank';
import { armourSalvoOf, truckLevel } from './core/earth/trucks';
import { PICKUP } from './core/earth/pickups';
import type { StormView } from './render/sky/storm';
import type { ShopBoard } from './core/cassette/boards';
import { alertMarks, createAlertMarks, createMarkAges, scoutMarks } from './ui/hud/alertMark';
import {
	createSongMarks,
	pickSongNote,
	SONG_NOTE_OVER,
	songMarkElement,
	songNoted
} from './ui/hud/songMark';
import { pickIntruderAi } from './core/mission/tactics';
import { arrivalCamera, arrivalCover, arrivalOver, throughWall } from './core/arrival/arrival';
import { doorsWanted, outside } from './core/arrival/doors';
import { openHoles, RAID, raidCut, raidView, shotHoles, shutterWanted } from './core/waves/raid';
import { bossMoment, FLIGHT, pickBossZoom } from './core/waves/flight';
import { shutterSlams, slamFalloff } from './core/audio/raidShutter';
import {
	airRushing,
	pickAirRush,
	stepAirRush,
	wispPuffs,
	type AirRush
} from './core/waves/airRush';
import { createLetterbox, keepsControl } from './ui/hud/letterbox';
import { createArrivalFlow } from './core/arrival/flow';
import type { CityBiome } from './render/city/biome';
import { joinSearch, pageCity } from './render/pageCity';
import type { ArrivalCity } from './render/arrival';
import { createScene } from './render/scene';
import { createGrazeFeedback } from './render/graze';
import { createShieldBubble } from './render/shield';
import { createFoeShieldView, type FoeShieldDraw } from './render/foeShields';
import { pickFoeShields } from './core/combat/foeShield';
import { barrierAllowed, barrierFor } from './render/barrier';
import {
	defaultShieldTuning,
	oldShieldTuning,
	pickShield,
	pickShieldRegen,
	pickShieldTint,
	shieldCapacity,
	shieldFraction,
	type ShieldHit
} from './core/collision/shield';
import { chainSfx, createShieldAudio } from './ui/shieldAudio';
import { startMusic } from './ui/music';
import { createMusicDirector } from './ui/musicDirector';
import { createCustomMusic } from './ui/customMusic';
import { customMusicShown } from './core/audio/customMusic';
import {
	hallucinationDisarms,
	hallucinationVisual,
	pickHallucinationShow
} from './core/earth/hallucination';
import { createHallucinationAudio } from './ui/hallucinationAudio';
import { createEngineAudio } from './ui/engineAudio';
import { closingSpeed, intruderVoice, pickRolloff, voiceAt } from './core/audio/intruder';
import {
	FOE_SOUND_IDLE,
	hearFoes,
	ONFOOT_STEP,
	pickFoeSound,
	pickPodStep,
	type FoeHeard
} from './core/audio/foes';
import {
	INVID_STEPS_IDLE,
	classifyInvidSteps,
	hearInvidSteps,
	unvoicedScoutSteps,
	type InvidStepHeard
} from './core/audio/invidSteps';
import { chatterClip } from './core/audio/miriyaVoice';
import { clearTrail, createTrail, layWake } from './core/guide/trail';
import { createTrailView } from './render/guide/trail';
import { createSmokeView } from './render/smoke';
import { createBoomView } from './render/boom';
import {
	BOOM,
	BOOM_LOW_POWER,
	boomShake,
	BOOM_SIZE,
	BOOM_SMALL,
	BOOM_SMALL_LOW_POWER,
	clearBooms,
	createBooms,
	pickBigBoom,
	startBoom,
	type BoomKind
} from './core/boom/boom';
import {
	SMOKE,
	SMOKE_LOW_POWER,
	HULL_SMOKE,
	HULL_SMOKE_LOW_POWER,
	clearPuffs,
	createPuffs,
	emitPuff,
	smoking,
	type SmokeTuning
} from './core/smoke/puffs';
import { createSpacing } from './core/smoke/spacing';
import { standOf } from './core/foes/bodies';
import { gearActuated, pickFilmSet, pickFilmLevel, alertSound } from './core/audio/film';
import { createReadySignal } from './ui/ready';
import { pickPrecompile, precompile } from './render/precompile';
import { biomeReady, firstFrames, WORLD_FRAMES } from './render/biomeReady';
import { countArrivals } from './render/arrivals';
import {
	biomeName,
	loadingLine,
	arrivalBlack,
	cardCover,
	cardHolds,
	cardOnEntry,
	loadingCovers,
	cardTuningOf,
	pickBiomeCard
} from './core/biomeCard/card';
import { createBiomeCardView, SLOW_MS } from './ui/biomeCard';
import { createJoinCover } from './ui/mp/joinCover';
import { createTipDeck } from './ui/tips/deck';
import { createTipLine } from './ui/tips/tipLine';
import { showTitleTip } from './ui/tips/titleTip';
import { doorsClosed } from './core/mission/doors';
import { heldView, startHold, type Hold } from './core/camera/hold';
import { createTargetMarker, pickAcquire } from './ui/hud/targetMarker';
import { createMissionLine } from './ui/hud/missionLine';
import { createHangarRaidAlert } from './ui/hud/hangarRaidAlert';
import { createTankWords } from './ui/hud/tankWords';
import { createLookPrompt } from './ui/hud/lookPrompt';
import { openMenuOnLookLost, showLookPrompt } from './core/input/foot';
import { bindBattloidButton, bindTransformButton } from './ui/hud/transformButton';
import { guardPlaySurface } from './ui/hud/playSurface';
import { bindFireButton } from './ui/hud/fireButton';
import { bindDropButton } from './ui/hud/dropButton';
import { bindDriveButton, type DriveOffer } from './ui/hud/driveButton';
import type { InputDevice } from './core/input/intent';
import { bindExitButton, bindExitPresses, type ExitOffer } from './ui/hud/exitButton';
import { cornerOffer, holdOffer, labelThumbButtons, pickUse, useView } from './ui/hud/usePrompt';
import {
	bindChipPresses,
	chipRadial,
	glyphDevice,
	transformChips,
	useChips,
	type ChipView
} from './ui/hud/chips';
import { bindRepairRing } from './ui/hud/repairRing';
import { bindRepairRadial, pickRepairHud, repairKey } from './ui/hud/repairRadial';
import type { RepairAudio } from './ui/repairAudio';
import { depotsOf } from './core/depot/depots';
import { repairFill } from './core/depot/repair';
import { carriedBeacon, carriedTape } from './core/depot/carry';
import { carriedHere, shownAt, type HeldKind } from './core/hand/hand';
import { repairPoseKind } from './core/depot/pose';
import { pickBreakBeacon } from './render/city/beacons';
import type { Carrier, DepotView } from './render/city/depotView';
import { pilotHarm } from './core/onfoot/pilotHealth';
import { pickCarryPose } from './core/onfoot/pilotRig';
import type { FootStage } from './render/city/footStage';
import { interiorFocusOf } from './render/city/interiorFocus';
import type { Way } from './render/climb';
import { beaconFrom } from './render/city/setDown';
import type { wireBlaster } from './render/blaster.wire';
import type { SupplyView } from './render/city/supplyView';
import type { GlassKit } from './render/city/glassView';
import { wireWindowGlint } from './render/city/windowGlint.wire';
import { wireScrap } from './render/city/scrap.wire';
import { playsCutScenes, WINDOW_CUT, windowCutView } from './core/guardian/windowCut';
import { holdClearance, isFootPose, lensNear } from './core/camera/lens';
import { CAMERA_FOV, CAMERA_NEAR } from './core/sdf1';
import type { BreakablesKit } from './render/city/breakablesView';
import type { AcUnitView } from './render/city/acUnitView';
import type { RuinKit } from './render/city/ruinView';
import { feelsTremor, footprintOf, RUIN_STAGES, type RuinEvent } from './core/city/ruin';
import { buildingHeight, collapseDone, collapseShakeAt } from './core/city/collapseShake';
import { attachmentsOf } from './core/city/attachments';
import { joltOf, slamOf } from './core/city/breakThrough';
import { nearestBuilding } from './core/city/ruinPose';
import type { Heard as GlassHeard } from './core/audio/glass';
import type { GlassAudio } from './ui/glassAudio';
import type { CityAudio } from './ui/cityAudio';
import type { CarAlarmAudio } from './ui/carAlarmAudio';
import { alarmVoice, pickCarAlarm } from './core/audio/carAlarm';
import { INVID_ALERT_IDLE, stepInvidAlert, unvoicedSpotted } from './core/audio/invidAlert';
import { blastFalloff, CAR_BLAST } from './core/city/carBlast';
import { chimeFalloff } from './core/audio/liftChime';
import { hangarLiftFalloff } from './core/audio/hangarLift';
import { liftOverhead, liftOverheadWeight } from './core/camera/liftOverhead';
import { isSmoking, TIERS } from './core/combat/damage';
import { dispatch, stings } from './core/body/events';
import { allFoes, foeById, lockWarned } from './core/body/foes';
import {
	cockpitShake,
	stompCracks,
	stompGlass,
	stompLoud,
	stompScale,
	stompShake,
	type Stomp
} from './core/body/stomp';
import type { StepAudio } from './ui/stepAudio';
import type { DriveAudio } from './ui/driveAudio';
import { wireArmourChangeAudio } from './ui/armourChangeAudio.wire';
import { wireArmourJetsAudio } from './ui/armourJetsAudio.wire';
import { wireEarthCellAudio } from './ui/earthCellAudio.wire';
import { wireInvidAudio } from './ui/invidAudio.wire';
import { wireInvidMomentAudio } from './ui/invidMomentAudio.wire';
import { wireInvidStepAudio } from './ui/invidStepAudio.wire';
import { wirePilotDownAudio } from './ui/pilotDownAudio.wire';
import { wireRegisAudio } from './ui/regisAudio.wire';
import { wireRiderLaserAudio } from './ui/riderLaserAudio.wire';
import { wireRustleAudio } from './ui/rustleAudio.wire';
import { runSoundEnded } from './ui/soundWire';
import { wireSounds } from './ui/soundWires';
import { ARMOUR_FELT, armourSeen, type ArmourWireDeps } from './render/armour.wire';
import { alphaBars, armourLoaded, cycloneBars } from './ui/hud/armourBars';
import type { GearAudio } from './ui/gearAudio';
import { gearStepWarm } from './ui/gearWarm';
import type { ShopAudio } from './ui/shopAudio';
import { idleVoice } from './core/audio/drive';
import { LANDING_FULL, pickJumpSfx } from './core/audio/steps';
import type { DoorAudio } from './ui/doorAudio';
import type { BlastDoorAudio } from './ui/blastDoorAudio';
import type { LiftDeckAudio } from './ui/liftDeckAudio';
import type { AirRushAudio } from './ui/airRushAudio';
import type { NearMissAudio } from './ui/nearMissAudio';
import type { Quat, Vec3 } from './core/math';
import type { FlightState } from './core/flight/model';
import type { FlownJet } from './render/city/hangarView';
import type { Ear } from './core/audio/intruder';
import { createMateEngines, hearMates, MATES_IDLE, type MateHeard } from './core/audio/mates';
import { HULL_ECHO_IDLE, pickHullEcho, stepHullEcho, type Bang } from './core/audio/hullEcho';
import { crackVoice, NEAR_MISS_IDLE, pickNearMiss, stepNearMiss } from './core/audio/nearMiss';
import { buildingEvent, impactEvent, pickImpactSound, type CityEvent } from './core/audio/city';
import {
	buildingParts,
	groundSurface,
	roofOrGroundUnder,
	surfaceAt,
	type FallT
} from './core/city/surface';
import { footSurface } from './core/place/underfoot';
import { canShootNow, SOLO_PILOT } from './core/place/place';
import {
	cityTilt,
	easeTilt,
	glassInView,
	pickSkyBattle,
	screenReach,
	skylineFor,
	type SkyGaze,
	type SkyHold
} from './core/city/skyBattle';
import type { Protoculture } from './core/onfoot/protoculture';
import type { FootIntent, Pilot } from './core/onfoot';
import { lerpPilot } from './core/onfoot/lerp';
import { createRadarHud } from './ui/hud/radar';
import { pickRadarFoes, pickSpareRadar, veritechOnRadar } from './core/onfoot/radar';
import { pickEveryBeam, pickRadarLoot, type LootPoint } from './core/onfoot/loot';
import { freshLoot, lootNow } from './core/onfoot/lootNow';
import type { LootBeams } from './render/city/lootBeams';
import type { SupplyKind } from './core/meters/supplies';
import { fullNotice, quietNotice } from './core/meters/fullNotice';
import { NO_GAINS, type MaxGains } from './core/meters/gains';
import { FIGHTER_BARRELS, fighterMuzzle, GUN, gunReady, type Shot } from './core/gun/gun';
import {
	aimLimits,
	aimToScreen,
	arcAim,
	bodyYawToward,
	pickAimArc,
	pickMouseAim,
	pickMouseFire,
	pickMouseTurn,
	screenToAim,
	type AimPoint,
	type Lens,
	type Sight
} from './core/gun/aim';
import { leadAlive, tellOf, type Lead } from './core/guide/lead';
import { pickStrafe } from './core/input/strafe';
import { pickFighterKeys } from './core/input/fighterKeys';
import { pickSlideRoll, pickTiltAll } from './core/input/touch';
import { pressFill } from './core/input/tapHold';
import { pickRadarZoom } from './core/onfoot/suitRadar';
import { createGunView, DAMAGE_TRACERS, GUN_LOOK, INTRUDER_GUN_LOOK } from './render/gun';
import { pickGunFx } from './core/gun/fx';
import { createMissileView } from './render/missiles';
import { createWingtipTrailsView } from './render/wingtipTrails';
import {
	crouchAngle,
	crouchedPose,
	noseLegLift,
	pickCatapultCrouch
} from './render/catapultCrouch';
import { pickWingSweep, stepWingSweep, sweepAngle, wingsBack } from './render/wingSweep';
import { FEET_LEVEL, feetWant, pickFeetSteer, stepFeet } from './render/feetSteer';
import { createMetalSparksView, METAL_SPARKS } from './render/metalSparks';
import { createHitDebrisView } from './render/hitDebris';
import { blastPoints } from './core/missile/dumbfire';
import { bindMissileButton, missilesLoaded } from './ui/hud/missileButton';
import { bindHopButton } from './ui/hud/hopButton';
import { bindCrouchButton } from './ui/hud/crouchButton';
import { bindGasButton } from './ui/hud/gasButton';
import {
	bodyAt,
	capsOf,
	machineBody,
	MODE_CAPS,
	modeShows,
	playerModeOf,
	type PlayerMode
} from './core/playerMode';
import { createLockReticle } from './ui/hud/lockReticle';
import { createTelemetry, pickTelemetry } from './ui/hud/telemetry';
import { createEnding } from './ui/hud/ending';
import { deadDriveState, mountInstruments } from './ui/hud/instruments';
import { applyReticleScale, OLD_RETICLE_REM, pickReticleScale } from './ui/hud/reticleSize';
import {
	hudEdges,
	inPlay,
	NEAREST,
	pickReticleDepth,
	playArea,
	reticleDepth,
	reticleDraw,
	type HudBox,
	type PlayArea
} from './core/gun/reticleDepth';
import { fighterReticle, fighterTargets } from './core/gun/fighterReticle';
import { heldSight } from './core/gun/sight';
import { createMeterBars, pickHullRow } from './ui/hud/meterBars';
import {
	createPickupWord,
	pickAnnounce,
	pickFullMsg,
	pickPickupWord,
	gainsLine,
	FULL_WORD,
	KIT_WORD,
	SUPPLY_WORD,
	supplyBar
} from './ui/hud/pickupWord';
import {
	DISC_NAME,
	createDiscMark,
	discForced,
	discShown,
	pickDiscHud,
	trackPanelHeight
} from './ui/hud/discMark';
import { kitForced, kitShown, pickKitHud } from './ui/hud/kitMark';
import { meterBars, salvoLoaded } from './core/meters/meters';
import { pickSupplyDraw, supplySeedStart, supplyVisit } from './core/city/supplies';
import { cityRoam } from './core/guide/cityRoam';
import {
	pickSpare,
	riseOf,
	spareDeckStaged,
	spareStaged,
	underAttack,
	untouched
} from './core/spare/spare';
import { pickTakeoffHint, waitingOnBrakes } from './core/spare/takeoff';
import { machineBelow } from './core/spacy/lift';
import type { BayView } from './render/city/bayView';
import type { SpacyHangarView } from './render/city/spacyHangarView';
import { createMachineMark, machineMark } from './ui/hud/machineMark';
import { spareAnchor } from './ui/hud/spareAnchor';
import {
	createShopMarks,
	pickShopMarks,
	shopMarkElement,
	shopMarks,
	type ShopMarkKind
} from './ui/hud/shopMark';
import { mountFps } from './ui/hud/fps';
import { driftLine, showDrift } from './ui/hud/drift';
import { easePilot, easePose } from './core/net/ease';
import { loadPerfCapture, perfCaptureSearch, pickPerf, savePerfCapture } from './core/perf';
import { createPadReplay, replayAction } from './ui/hud/replay';
import {
	consumeSkipIntroOnce,
	introCamera,
	introEnabled,
	markSkipIntroOnce,
	sessionStore,
	withSkipIntro
} from './core/intro/launch';
import { catapultShudder, pickShudderScale } from './core/intro/shudder';
import { gearPose, heightAbove } from './core/gear/gear';
import { pickGuardian, tuningAt } from './core/guardian/mode';
import { pickSpaceTransform } from './core/guardian/space';
import { reachArm, reachLean } from './core/guardian/reach';
import {
	GRAPPLE_FELT,
	gripHands,
	gripStrain,
	slamShake,
	type GrappleTuning,
	type Grip
} from './core/guardian/grapple';
import { createGuardianLoad } from './core/guardian/load';
import { calmed, createShake, kick, settle } from './core/collision/shake';
import { fallShake, pickFootShake, pilotGroundShake, worldJolt } from './core/onfoot/footShake';
import { FLASH_SIZE } from './core/earth/beamScorch';
import { tremorFelt } from './core/earth/tremors';
import { CEILING_DUST } from './core/onfoot/ceilingDust';
import { buildingAt } from './core/city/interior';
import { transformVariant } from './render/gameAssets';
import { pickNewVeritech, WINGTIP } from './render/newVeritech';
import { shakeView } from './core/collision/shake';
import { prefersReducedMotion } from './render/motes';
import {
	createHitStop,
	defaultHitStopTuning,
	hitStopFlash,
	hitStopCatchUp,
	screenFrame,
	startHitStop
} from './core/feel/hitstop';
import { createImpactFrame } from './ui/hud/impactFrame';
import { createMia } from './ui/hud/mia';
import { createNameEntry, scoreLine } from './ui/hud/nameEntry';
import { createEarthEnding } from './ui/hud/earthEnding';
import {
	createScoreOffer,
	isRetryDue,
	OFFER_BOARD_TIMEOUT_MS,
	stampReady
} from './ui/hud/scoreOffer';
import { pickScoresUrl, postScore, rememberMine, pageStore } from './ui/settings/hiscores';
import { runningBuild } from './ui/settings/build';
import { buildLabel } from './core/build/builds';
import { fullRun, type BoardList } from './core/score/board';
import { cleanSpeedrunLink, isSpeedrunEligible } from './core/score/speedrun';
import { scoreOf } from './core/score/score';
import { REFUSAL_TEXT } from './core/score/vulgar';
import { mpServerUrl } from './core/net/host';
import {
	boomReach as miaBoom,
	clearTurn,
	MIA_CLEAR,
	miaTurnProgress,
	turnToKiller,
	wallReach
} from './core/camera/miaTurn';
import {
	absoluteYaw,
	facadePoint,
	pickShotCam,
	PILOT_EYE,
	shotView as shotCamEye
} from './core/camera/shotCam';
import { miaHushed, pickMiaHush } from './core/audio/miaHush';
import { gunPodArmed, gunPodSoundOn } from './core/audio/playerGun';
import { engineSoundLit, waveSoundEnded } from './core/audio/playerEngine';
import { listenerOf } from './core/audio/listener';
import { landsOn, pickMuffle } from './core/audio/muffle';
import { HOME_BLAST, isTimber, ruinSounds, timberHit, timberStrikes } from './core/audio/timber';
import { shotLandings } from './core/audio/shotLand';
import { inTunnel } from './core/audio/tunnel';
import { tunnelOf } from './core/city/tunnel';
import {
	pickShipHits,
	shipHitsArmed,
	stepWorldHits,
	worldHits,
	SHIP_HITS,
	shiverAt,
	startShipHits,
	stepShipHits,
	type ShipHitState
} from './core/city/shipHits';
import type { ShipHitAudio } from './ui/shipHitAudio';
import type { LanternView } from './render/city/lanternView';
import { ARMS_OUT, easedRest, standsIdle, stepArmRest } from './render/armRest';
import { battloidAirStrafeTarget, stepAirStrafe } from './render/airStrafe';
import { lookPoint, pickHeadLook } from './render/headLook';
import { aimPose, handsFree, NO_AIM, pickTakeAim, stepTakeAim } from './render/takeAim';
import { plantedAmount, stepPlanted } from './render/plantedFeet';
import { carriedGait, pickWeight, stepWeight, UPRIGHT, weightCue } from './render/weight';
import {
	answeredGait,
	blowFrom,
	movesCue,
	pickBattloidMoves,
	pickShotBlow,
	stepMoves,
	UNMOVED
} from './render/battloidMoves';
import type { CarHopView } from './render/city/carHopView';
import { CAR_HOP, craftHopWeight } from './core/city/carHop';
import type { ShelfGoodsView } from './render/city/shelfGoodsView';
import { roomLanterns } from './render/city/roomLanterns';
import { pickBlastDoors } from './core/audio/blastDoors';
import { pickActiveLiftDeck, pickLiftDeckAudio, spareBaySample } from './core/audio/liftDeck';
import { pickGunBrass } from './core/audio/casings';
import {
	CASING,
	clampCarry,
	createCasingPool,
	ejectCasing,
	podPort,
	stepCasings,
	type CasingPool
} from './core/gun/casings';
import { createCasingView, type CasingView } from './render/casingView';
import { brassFloor, type BrassFloor } from './render/brassFloor';
import { seeded } from './core/breach/random';
import type { CasingsAudio } from './ui/casingsAudio';
import { pickShieldSfx, shieldAbsorbed } from './core/audio/shield';
import { createWaveHud } from './ui/hud/waveHud';
import { wireWaves } from './ui/hud/waves.wire';
import { wireBarrage } from './render/city/barrage.wire';
import { wireCityMarks } from './render/city/marks.wire';
import { canGoAgain } from './core/waves/waves';
import { pickPodWalk } from './core/foes/podGait';
import { pickRauRig } from './core/foes/rauRig';
import {
	buildSpaceRules,
	cityRulesData,
	createLocalServer,
	createLoopback,
	createNetClient,
	shotCarSide,
	shotHull,
	shotHurt,
	shotKills,
	shotStore,
	shotWrecks,
	spaceRulesData,
	type RunAct,
	type View,
	type RunStart,
	handoffStart,
	type StartStage
} from './core/net';
import {
	FOE_LOOKS,
	foeLook,
	foeModel,
	pickPods,
	airborne,
	podVoice,
	type FoeModelId
} from './core/foes/pods';
import {
	canRetry,
	hullBar,
	hullWarning,
	miaFxClock,
	miaFxScale,
	miaInk,
	msIntoMia,
	MIA_TIMELINE,
	pickCollapseShot,
	pickDeath,
	pickMiaTurn
} from './core/death/death';
import { collapseShot, type CollapseView } from './core/camera/collapseShot';
import { createInkPanel } from './render/inkPanel';
import { createFrameClock } from './render/frameClock';
import { clamp, length, multiply, rotateVector, smoothstep, sub } from './core/math';
import { headingOf as craftHeading } from './core/onfoot/shape';
import { carriedCar, shownThrow, stoodAt, throwReach } from './core/guardian/carThrow';
import { stretchedBy, wakeShiver } from './core/mission/slipstream';
import { speedLinesActive } from './core/feel/speedLines';
import { createSpeedLines } from './ui/hud/speedLines';
import { clearLeftoverTitle, createIntroOverlay, NO_WEBGL, titleSearch } from './ui/intro';
import { mountTitleScores } from './ui/titleScores';
import { createWorldCover } from './ui/worldCover';
import {
	browserStore,
	effectivePrefs,
	loadSaved,
	savePrefs,
	urlOverrides
} from './core/input/prefs';
import { KEYS, pickUseKey, setUseKeyScheme } from './core/input/bindings';
import { createSettingsMenu } from './ui/settings/menu';
import { applyPrefs } from './ui/settings/applyPrefs';
import { rayDistance } from './core/world/occlusion';
import { LAYER } from './core/world/layers';
import { localeOf } from './core/world/locale';
import { createEntryGate, menuMayOpen } from './ui/settings/controller';
import {
	deviceExperiments,
	EXPERIMENTS,
	experimentSearch,
	saveExperiments
} from './core/experiments';
import {
	isUnlocked,
	lockDevice,
	readDevLink,
	restartShown,
	unlockFromLink
} from './core/devDevice';
import { lookAt } from './core/timings/look';
import { createTimingsSwitch } from './core/timings/switch';
import { pickGhostPark, pickGhostStall, pickMpGhosts } from './core/net/mpGhosts';
import { pickChatDemo, pickLobbyDemo, pickMpChat } from './core/net/mpChat';
import { pickMpCoop, pickMpWorld } from './core/net/mpWorld';
import { hushInput } from './core/net/hush';
import { loadStartBiome, saveStartBiome, startBiomeSearch } from './core/startBiome';
import { loadStartWave, saveStartWave, startWaveSearch } from './core/startWave';
import {
	loadStartAlpha,
	pickStartAlpha,
	saveStartAlpha,
	startAlphaSearch
} from './core/startAlpha';
import {
	canMark,
	carriedOf,
	clearForTitle,
	consumeContinue,
	continueSearch,
	markContinue,
	nextBiome,
	titleReturnUrl
} from './core/continue/continue';
import { bootGraphicsSearch, loadGraphics, saveGraphics } from './render/graphics';
import { seatColour, seatLivery, syncOwnLivery, type Livery } from './core/livery/livery';

removeCdnDependencies();

// The link plus the menu's Experimental switches (#255): every picker reads
// this, so a stored experiment reads as its link word (?biome=city), and a
// word in the link still wins for the visit.
// David's devices (#1597): `?dev=<phrase>` unlocks this device once. The word
// leaves the address bar at once, right phrase or wrong; a new unlock reloads so
// the title script and every picker see the flag. Locked, stored picks are ignored.
const devLink = readDevLink(location.search);
if (devLink.phrase !== null) {
	history.replaceState(history.state, '', location.pathname + devLink.search + location.hash);
	void unlockFromLink(devLink.phrase, browserStore()).then((now) => {
		if (now) location.reload();
	});
}
const deviceUnlocked = isUnlocked(browserStore());
const bootExperiments = deviceExperiments(browserStore(), deviceUnlocked);
// "Reload to apply" (#290) leaves a one-shot flag that reads as ?intro=0, so a
// reload lands back in flight; consumed here, a later plain reload shows the title.
// Start in (#2160) and Frame capture (#1993, #2122): the Dev section's controls,
// on an unlocked device only; link words (`biome=`/`at=`, `perf=`) still win.
const bootStartBiome = loadStartBiome(browserStore(), deviceUnlocked);
const bootStartWave = loadStartWave(browserStore(), deviceUnlocked);
const bootStartAlpha = loadStartAlpha(browserStore(), deviceUnlocked);
const bootPerfCapture = loadPerfCapture(browserStore(), deviceUnlocked);
/** The Dev section's Keep Protoculture full (#4044), as it is now (`tellFullTank`). */
let keepFull = loadFullTank(browserStore(), deviceUnlocked);
// Graphics (#2445): what the player turned off, on any device, over the experiments' looks.
const bootGraphics = loadGraphics(browserStore());
const experimentWords = experimentSearch(location.search, bootExperiments);
const placedSearch = startBiomeSearch(
	bootGraphicsSearch(location.search, experimentWords, bootGraphics),
	bootStartBiome
);
const stagedSearch = startAlphaSearch(startWaveSearch(placedSearch, bootStartWave), bootStartAlpha);
/** Boot search before continueSearch and one-shot skipIntro: checked for speedrun eligibility (#3750). */
const speedrunCheckSearch = perfCaptureSearch(stagedSearch, bootPerfCapture);
const speedrunLinkOk = cleanSpeedrunLink(speedrunCheckSearch);
const linkSearch = withSkipIntro(speedrunCheckSearch, consumeSkipIntroOnce(sessionStore()));
/** The score brought here by Continue to next level (#2907), whose reload this boot is; null for any other. */
const continued = consumeContinue(sessionStore());
// A title the page put away is none to launch from (#3304).
const search = titleSearch(continued ? continueSearch(linkSearch) : linkSearch, document);
/** Every run on this page starts in the Alpha Fighter (#4509). */
const startInAlpha = pickStartAlpha(search);
const resetButton = document.querySelector<HTMLButtonElement>('#reset')!;
resetButton.hidden = !restartShown({
	unlocked: deviceUnlocked,
	multiplayer: false,
	replayDue: false
});
// The raid cut camera's push-in on the boss as she clears the hole (#1471); `?bosszoom=off`, `view`.
const bossZoom = pickBossZoom(search);
// The Use key is F, with its prompt in the centre (#920); `?usekey=old` puts
// back G, R/F throttle, E and the side box. Before anything reads a key.
const useScheme = pickUseKey(search);
setUseKeyScheme(useScheme);
document.body.dataset['usekey'] = useScheme;
// The meters panel's background (#2844): see-through; `?meterbg=black`, `view`.
document.body.dataset['meterbg'] = pickMeterBg(search);
// Input prompts (#1480, #1593 C): every press a round chip with its word on a plate, on
// keyboard, pad and touch. `?usekey=old` keeps its own old look.
const chips = useScheme === 'new';
if (chips) document.body.dataset['prompts'] = 'plate';
/** The device whose glyphs the HUD draws: the one in hand, or `?glyphs=` for a capture. */
const hudDevice = () => glyphDevice(search, input.device);
const canvas = document.querySelector<HTMLCanvasElement>('#scene')!;
const music = document.querySelector<HTMLButtonElement>('#music')!;
const soundMute = document.querySelector<HTMLButtonElement>('#sound')!;
const instruments = mountInstruments(document);
// The gun reticle, twice its old size (#837); `?reticle=old` is the kill switch.
const reticleScale = pickReticleScale(search);
applyReticleScale(document.querySelector<HTMLElement>('#reticle')!, reticleScale);
/** How many cities the page has built rules for: each later visit's supplies start somewhere new. */
let cityVisits = 0;
/** Where this visit's supply seeds start, and how many the runs before this one drew: a session's word on how to play it again (#3864). */
const suppliesNow = { seed: 0, draw: 0 };
const meterHud = createMeterBars(document, document.querySelector<HTMLElement>('#meters')!);
/** The hull's ticks in the shield's row (#1823); `?hullrow=off` leaves them out. */
const hullRow = pickHullRow(search);
const fps = mountFps(document, search);
// The wave cutscene's film bars, the HUD hidden under them (#834, David's C on #849).
const letterbox = createLetterbox(document.body);
/** The page's <main> landmark (#1468): HUD parts made at runtime go in it, beside the ones in index.html. */
const hud: HTMLElement = document.querySelector('main') ?? document.body;
// A tap or click on the scene skips a cutscene (#1030), never one in the pause menu.
document.addEventListener('pointerdown', (e) => {
	const menu = e.target instanceof Element && e.target.closest('#settings');
	if (cutPlaying && !menu) cutSkip = true;
});
// Touch flight (#76): tilt steers by default on phones and tablets, the
// touch-first devices isPhone() matches (#182), and drag elsewhere;
// the menu's switch stores the player's pick, and ?touch=tilt|drag forces it.
// Desktop (#123): W noses down, flight-stick style (#128). The settings menu's
// invert toggles are stored; ?pitch= and ?wheel= (invert or normal) override
// them for the visit without being stored.
const savedPrefs = loadSaved(browserStore());
const prefOverrides = urlOverrides(search);
const prefDefaults = { tilt: isPhone() };
const startPrefs = effectivePrefs(savedPrefs, prefOverrides, prefDefaults);
const biome = pickBiome(search);
/** Which tips this device has seen: one deck for every loading screen, the title's too. */
const tipDeck = createTipDeck(browserStore());
const tipPage = {
	local: browserStore(),
	still: prefersReducedMotion,
	away: () => document.hidden,
	now: () => performance.now()
};
/** The tips while a place loads (#4108). With no title, up from here, under the loading line; space's wait for its card. `?tips=off` is the kill switch: `view`. */
const tips = createTipLine(
	{ ...tipPage, root: document.querySelector<HTMLElement>('#tip')!, session: sessionStore() },
	search,
	tipDeck
);
if (biome !== 'space' && !introEnabled(search)) tips.cover(biome, 1);
/** The title's own (#4202): one space tip until the campaign can be launched. Null with no title. */
const titleTip = introEnabled(search)
	? showTitleTip(
			{ ...tipPage, root: document.querySelector<HTMLElement>('#intro .intro-tip')! },
			search,
			tipDeck
		)
	: null;
/** The Earth town (#2889): the city's streets and rooms, with no ship round them and no Veritech. */
const onEarth = biome === 'earth';
// Guardian (#218, #251), city only and always there: one press (E, the pad's Y, the Transform
// button) turns the fighter into Guardian and back. ?guardian=off is a debug kill switch.
// A page that opens in the city has it from boot; a run that arrives there
// fetches it on the way in (#302, guardianLoad below).
// Battloid (#219, standard since David's call of 2026-12-09) rides on Guardian's
// tuning: tap E (the pad's Y, the Transform button) for Guardian, hold it for
// the full robot (#315), wherever Guardian is, after an arrival too.
// In space too (#905, standard; `?spacetransform=off` the kill switch): the same
// transform with no gravity (core/guardian/space). The space run loads the
// transformable hero and Guardian's code at boot, as the city does.
const spaceTransform = !onGround(biome) && pickSpaceTransform(search);
let guardianTuning =
	pickGuardian(search, biome) ?? (spaceTransform ? pickGuardian(search, 'city') : null);
// The hero's lite transformable form (#258): a low-power device's.
const heroLite = isLowPower();
// Guardian's movement, camera and transform are their own chunks, fetched
// only for the city, like the city's.
// On foot (#222) comes with them, standard (`?foot=off` kills it):
// the pilot gets out of Guardian or Battloid.
const onFoot = pickFoot(search);
const importGuardianCode = () =>
	Promise.all([
		import('./core/guardian/guardian'),
		import('./core/guardian/view'),
		import('./render/transform'),
		onFoot ? import('./core/onfoot') : null
	]).then(([core, view, transform, foot]) => ({ core, view, transform, foot }));
let guardianCode = guardianTuning ? await importGuardianCode() : null;
/**
 * The mouse (#397): in Guardian and Battloid it aims the gun's reticle; on foot,
 * pointer locked, it looks as a shooter's does. `?mouseaim=off`, a debug kill
 * switch, is #360's mouse that does neither.
 */
const mouseAim = pickMouseAim(search);
/**
 * The gun in space (#855): the left button and Q fire the Fighter's pod down
 * the nose there too, as in the city. `?mousefire=off`, a debug kill switch,
 * leaves space with the missiles only.
 */
const mouseFire = pickMouseFire(search);
const mouseTurn = pickMouseTurn(search);
/**
 * The gun's arc (#929): the reticle reaches only where the gun pod can point,
 * measured from the machine, never behind it. Standard; `?aimarc=off` is the kill switch.
 */
const aimArc = pickAimArc(search);
/**
 * The reticle in the world (#983, core/gun/reticleDepth): anywhere in the play
 * area, hidden by the player's own Veritech where the Veritech is nearer.
 * Standard; `?reticledepth=off` is the kill switch, the 2D mark over everything.
 */
const reticleDepthOn = pickReticleDepth(search);
/**
 * Strafing on the ground (#657): A/D, the left stick's x and the first thumb
 * move Guardian, Battloid and the pilot sideways. On; `?strafe=off`, a debug
 * kill switch, brings back the old turning.
 */
const strafe = pickStrafe(search);
/** The fighter's keys (#908): the arrows roll and A/D yaw; `?fighterkeys=old`, a debug kill switch, swaps them back. */
const fighterKeys = pickFighterKeys(search);
/** Tilt steers only the fighter (#931); `?tiltall=on`, a debug kill switch, brings it back to Guardian and Battloid. */
const tiltAll = pickTiltAll(search);
/** Steering by tilt, a finger slid sideways rolls the fighter (#2845); `?slideroll=off`, the kill switch: `view`. */
const slideRoll = pickSlideRoll(search);
/** The street seat's tilt a step back (#546), to draw it between steps. */
let lookBefore = 0;
/** The car the pilot drives, a step ago (#2676): its body is drawn between the two, as `run.footBefore` is. */
let driveBefore: Run['drive'] = null;
const input = createFlightInput(canvas, {
	guardian: !!guardianTuning,
	foot: onFoot,
	mouseLook: mouseAim,
	mouseFire,
	strafe,
	fighterKeys,
	tiltAll,
	slideRoll,
	...startPrefs,
	scheme: startPrefs.tilt ? 'tilt' : 'drag'
});
// Every page opens on the space run, which reaches Macross City through the
// arrival (#215, #302). ?biome=city (#216) is a debug start in the city: no
// intro, no mission, the city's own collision.
// Beats 1-3 (load, deck, launch) open the run (#65); ?intro=0 skips to free flight.
const intro = introEnabled(search);
// The page clears its own title for these; one it missed would hide the world for good (#3302).
if (!intro) clearLeftoverTitle(document);
// Guardian's footsteps (#310) are fetched only where Guardian is.
// A late alarm is timed on the run's clock (#570): `run` is made below, before any alarm.
// Nor is the battle heard over Earth (#2889): the ambience is the fight outside the ship.
const engineSound = createEngineAudio(onEarth ? `${search}&ambience=off` : search, undefined, {
	// Space's Guardian (#905) never walks: the footsteps wait for the city.
	footsteps: !!guardianTuning && onGround(biome),
	now: () => run.clock
});
// The graze shield (#190): a bubble and a hit sound on every graze; ?shield=off for
// neither. It is the player's health too (#227): it drains, refills, and with it
// down a hit lands hard. ?shield=off turns that off with it.
const shieldOn = pickShield(search);
// Death and the MIA stamp (#441, standard since #619, `?death=off`): in the city and
// the space chase (#2611), the hull takes the hits once the shield is down, and one hit on foot kills.
const death = pickDeath(search);
// MIA silences every environmental sound (#637, standard): `?miahush=off` is its kill switch.
const miaHushOn = pickMiaHush(search);
// Muffled indoors (#719, standard since #919): the battle outside goes dull through
// the walls with the pilot on foot under a roof. `?muffle=off` is its kill switch.
const muffleOn = pickMuffle(search);
/** The building the pilot is hiding in, as the muffle last heard it, and its city's roam world; null outdoors. */
let muffleHome: { world: RoamRules['world']; building: number } | null = null;
// Ship hits outside (#743, standard since #919): `?shiphits=off` is its kill switch.
const shipHitsOn = !onEarth && pickShipHits(search);
// The MIA camera turns to face the intruder whose shot killed you (#771, standard): `?miaturn=off` is its kill switch.
const miaTurnOn = pickMiaTurn(search);
// Killed by the building they were in coming down (#1518, standard: David asked for it), the camera
// watches it fall from outside before the MIA screen. Its kill switch (view): `?collapseshot=off`.
const collapseShotOn = pickCollapseShot(search);
/** Whether a collapse death plays its shot (#1518): on, and in a world that plays cut scenes (#1599). */
const collapseShotPlays = (): boolean => collapseShotOn && playsCutScenes(rules);
/** The collapse shot's eye, made once per building (it is steady): `[layout, building, view]`. */
let collapseEyeMade: [unknown, number, CollapseView | null] | null = null;
// The chase camera pulls in at walls (#864, standard): `?camclip=off` is its kill switch.
const camClipOn = pickCamClip(search);
// The blast doors on the end wall sound as they open (#658, standard): `?doorsfx=off` is its kill switch.
const blastDoorsOn = pickBlastDoors(search);
// David's shield hit (#720, standard) on each hit the shield absorbs: `?shieldsfx=off` is its kill switch.
const shieldSfxOn = pickShieldSfx(search);
// The spare bay's hydraulic groan and latch/stop sounds (#2228, #2477), on by default. `?liftdeckaudio=off` is a `view` kill switch.
const liftDeckAudioOn = pickLiftDeckAudio(search);
// GU-11 55 mm brass casings, seen and heard (#2226, standard since #2310): `?gunbrass=off` is its kill switch.
const gunBrassOn = pickGunBrass(search);
// The parked Veritech can be found and lost, and one spare rises from bay doors
// (#451, standard since #619, `?spare=off`): with death on only.
const spareTuning = death ? pickSpare(search) : null;
// The spare's takeoff line (#769, standard): `?takeoffhint=off` is its kill switch.
const takeoffHintOn = pickTakeoffHint(search);
// The battle pods (#448, standard since #619, `?pods=off`): the intruder and the fodder walk.
const pods = pickPods(search);
// ...on their legs (#653, standard), `?podwalk=off` the kill switch: they float on their bob.
const podWalk = pickPodWalk(search);
// The green Rau's body and limbs follow its thrust (#2045, standard): `?raurig=off` (`view`) the rigid scan.
const rauRig = pickRauRig(search);
// The shield comes back out of the fight (#692, standard): `?shieldregen=old` is #235's
// every-hit-restarts-the-wait, the kill switch.
const shieldTuning = {
	...(pickShieldRegen(search) === 'old' ? oldShieldTuning : defaultShieldTuning)
};
const shieldSound = createShieldAudio(shieldOn);
// The shield flashes blue, yellow, then red as it drains (#796, standard): `?shieldtint=off`
// keeps it blue, the kill switch. The foes' shields go by the same colours.
const shieldTintOn = pickShieldTint(search);
// The city foes' shields (#796, standard): they take the player's hits before the hull and
// refill once left alone; with them down, hits burst on the body. `?foeshields=off` is the kill switch.
const foeShields = pickFoeShields(search);
// The protoculture radar (#415): a scope on foot, a blip in the Veritech near a
// building that hides one. Standard with Protoculture (`?protoculture=off` drops it). The pulse look (#434, A).
// Every pickup on it in its own colour and shape (#556); `?radarloot=off` keeps the amber of #415.
const radarHud = createRadarHud(document, () => shieldSound.blip(), pickRadarLoot(search));
/** The suit's radar button's presses already sounded (#1158): the pilot's count, last frame. */
let suitPressesHeard = 0;
// The enemy on the scope (#654): standard; `?radarfoes=off` is the debug kill switch.
const radarFoes = pickRadarFoes(search);
// The spare Veritech on the scope until the pilot is in (#676): standard; `?spareradar=off` is the debug kill switch.
const radarSpare = pickSpareRadar(search);
// ?rolloff=<dB per doubling> tries another slope for the intruder's sound (#145).
const intruderRolloff = pickRolloff(search);
// The one answer to "is the world covered" (#3304): the HUD, the sounds, the hands and the menu wait on it.
const worldCover = createWorldCover(document.body, [engineSound, shieldSound]);
// One launch press for every sound (#190); two mutes, music and sound, both kept (#274).
const sfx = chainSfx(engineSound, shieldSound);
const soundtrack = startMusic(music, soundMute, {
	onLaunch: intro,
	sfx,
	store: browserStore(),
	context: () => engineSound.bus()?.ctx ?? null
});
// Player-supplied local music (#3581, #3719): never blocks boot; overrides tracks locally when picked.
const customMusic = createCustomMusic();
// Flowers of Life hallucination music (#3713): silent until a player swaps in `earth_music_invid_hallucination`.
const hallucinationAudio = createHallucinationAudio({
	context: () => engineSound.bus()?.ctx ?? null
});
const hallucinationShow = pickHallucinationShow(search);
// Which moment's track plays, and when one may start (#3719, #4101).
const musicDirector = createMusicDirector(soundtrack, customMusic);
function syncCustomMusic() {
	musicDirector.filesChanged();
	cassetteAudio?.setOverride(customMusic.urlFor('disc'), () =>
		customMusic.reportUnplayable('disc')
	);
	hallucinationAudio.setOverride(customMusic.urlFor('earthHallucination'), () =>
		customMusic.reportUnplayable('earthHallucination')
	);
}
customMusic.subscribe(syncCustomMusic);
void customMusic.restore();
// The shared high-score boards (#1589, #2906, #3750, #4496): City Section 2, Earth, and Fastest runs; `?scores=off` none.
const scoresRelay = mpServerUrl(import.meta.env.PROD);
const scoresUrls: Readonly<Record<BoardList, string | null>> = {
	city: pickScoresUrl(search, scoresRelay, 'city'),
	earth: pickScoresUrl(search, scoresRelay, 'earth'),
	speed: pickScoresUrl(search, scoresRelay, 'speed'),
	speed8: pickScoresUrl(search, scoresRelay, 'speed8')
};
const pageFetch = (url: string, init?: RequestInit) => fetch(url, init);
// A click on the overlay moves focus to <body>; flight keys listen on the
// canvas, so hand focus back as the craft launches (#66 review).
const overlay = intro
	? createIntroOverlay(
			() => {
				soundtrack.play();
				canvas.focus({ preventScroll: true });
				// The launch tap is the gesture iOS needs for motion. Tilt centres here
				// for now, and again when the craft leaves the catapult (#182).
				input.calibrate();
			},
			input.device,
			() => input.touchScheme
		)
	: null;
if (overlay) {
	const introRoot = document.querySelector<HTMLElement>('#intro');
	if (introRoot) {
		mountTitleScores({
			introRoot,
			overlay,
			urls: scoresUrls,
			fetch: pageFetch
		});
	}
}

const flightTuning = { ...defaultTuning, lag: 0.12 };
const loading = document.querySelector<HTMLElement>('#loading')!;
// Earth has no jet fighter or SDF-1 to name (#3645); the page's own line stays for the others.
loading.textContent = loadingLine(biome);
/** Say why the game stopped, on the title and on the loading line (?intro=0). */
function failLoad(message: string, error: unknown): never {
	loading.textContent = message;
	tips.clear();
	titleTip?.clear();
	overlay?.fail(message);
	throw error;
}
// No WebGL (blocklisted GPU, acceleration off) throws here, not in createScene (#115).
let engine: Engine;
try {
	// The canvas keeps the page's tabindex 0 (#1478 CI): Babylon resets it to
	// `canvasTabIndex`, 1 by default, on every pointer move, which axe flags.
	engine = new Engine(canvas, true, { canvasTabIndex: 0 });
} catch (error) {
	failLoad(NO_WEBGL, error);
}
// The drawing size limit (#3365, #3399; `?drawcap=off` turns it off): phones and tablets only, set before the scene sizes anything by it.
const drawCap = pickDrawCap(search, isLowPower());
function fitDrawing() {
	if (drawCap) engine.setHardwareScalingLevel(drawScale(canvas.clientWidth, canvas.clientHeight));
}
fitDrawing();
// The AI behaviour editor (#286, Options > Experimental): with it on, the intruder
// flies the stored table, and edits swap it at once. Off, the shipped table, always.
const aiEdit = aiEditEnabled(search);
/** The editor's page, which reads the foes' minds: the server sends them to it whole (#2431, core/net/view). */
const aiEditorOn = editorAsked(search);
const game = await createScene(engine, overlay?.progress, {
	biome,
	search,
	// Guardian loads the hero with its transformation kept (tools/assets, #218);
	// Battloid, with the whole of it (#219); a low-power device, their lite forms (#258).
	craftTransforms: !!guardianTuning,
	transform: guardianCode?.transform.createTransformView ?? null
}).catch((error: unknown) => failLoad('Flight models could not load. Reload to retry.', error));
// The shadow audit (#1650, tools/shot/shadows.ts): every standing, opaque mesh
// drawn now that neither casts nor says why not. Read only; its own chunk.
(
	globalThis as { __robotechShadowAudit?: (ground?: number) => Promise<unknown> }
).__robotechShadowAudit = (ground) =>
	import('./render/shadowPolicy').then(({ auditShadows }) => auditShadows(game.scene, ground));
// The perf harness's scripted remote craft (#1808, `?mpghosts=N`, debug only), in their own
// chunk. The Multiplayer tracer toggle that also used it was deleted (#1880 A, #1898).
let mpTabs: import('./render/mp/tabs').MpTabs | null = null;
/**
 * The chat field and log (#2239), once a world is joined; null in
 * single player. While its field is open the page's hands are hushed.
 */
let mpChat: import('./ui/mp/chat').ChatPanel | null = null;
/** The roster in the pause menu (#2241): everyone in the world, and Mute. Null in single player. */
let mpRoster: import('./ui/mp/roster').RosterPanel | null = null;
/** The pause menu's roster section (index.html), hidden until a world mounts it. */
const rosterSection = () => document.querySelector<HTMLElement>('#mp-roster');
/** The chat's hands back to the game: the scene takes the keys and pointer lock again (#4585). */
const chatRefocus = (reclaim = true) => {
	canvas.focus({ preventScroll: true });
	if (reclaim && livePlay(menu.up)) input.requestLook();
};
const lobbyDemo = pickLobbyDemo(search);
if (lobbyDemo)
	void import('./ui/mp/lobbyDemo').then(({ openLobbyDemo }) =>
		openLobbyDemo(lobbyDemo, () => isPhone() || input.device === 'touch')
	);
if (pickMpGhosts(search) > 0)
	void Promise.all([
		import('./render/mp/tabs'),
		// `?mpchatdemo=1|open` (#2239, capture and a11y only, debug): the scripted seats talk.
		pickChatDemo(search) ? import('./ui/mp/chatDemo') : null
	])
		.then(([{ startMpTabs }, demo]) => {
			const feed = demo?.demoChat(pickMpGhosts(search)) ?? null;
			if (demo && feed)
				mpChat = demo.mountDemoChat(
					feed,
					document.body,
					chatRefocus,
					pickChatDemo(search) || 'log',
					() => isPhone() || input.device === 'touch'
				);
			const section = rosterSection();
			if (demo && feed && section) mpRoster = demo.mountDemoRoster(feed, section);
			return startMpTabs(
				game.scene,
				document.body,
				game.shade,
				null,
				null,
				pickMpGhosts(search),
				game.standIn,
				false,
				feed,
				undefined,
				pickGhostPark(search),
				null,
				pickGhostStall(search),
				pickTakeAim(search),
				pickWeight(search),
				pickBattloidMoves(search)
			);
		})
		.then((mp) => (mpTabs = mp))
		.catch((error: unknown) => console.warn('The scripted remote craft could not start', error));
/**
 * A new seed for each run's supplies (#443): they move every run, the city
 * does not. From the city seed when `?cityseed=` pins one (#619), and so the
 * room's in a room (#1753): every window there finds the same supplies.
 */
const supplyStart = supplySeedStart(search);
/** The first run in a city draws from here on (#3864, `?supplydraw=`, debug): 0 but for a run played again. */
const supplyDraw = pickSupplyDraw(search);
// The frame probe for the city bench (#795, `npm run perf:city`): debug only, its own chunk.
const perfMode = pickPerf(search);
const perf =
	perfMode === 'off'
		? null
		: await import('./render/perfProbe')
				.then(({ installPerfProbe }) => installPerfProbe(engine, game.scene, perfMode === 'hold'))
				// A probe that fails never stops the game.
				.catch((error: unknown) => {
					console.warn('The frame probe could not start', error);
					return null;
				});
/** What the page booted with, for a capture's options line and a session's (#2817, #3864). */
const bootedOptions = () => ({
	link: location.search,
	registry: EXPERIMENTS,
	experiments: bootExperiments,
	graphics: { search: experimentWords, lowPower: isLowPower(), off: bootGraphics },
	startBiome: bootStartBiome,
	startWave: bootStartWave,
	startAlpha: bootStartAlpha
});
// The on-device frame capture (#1993, #2122, Dev section, playbook §5): with the probe,
// started and stopped from the pause menu. It only reads the frames and the steps.
const frameCapture = perf
	? await import('./ui/perfCapture')
			.then(({ mountPerfCapture }) =>
				mountPerfCapture({
					probe: perf,
					booted: bootedOptions,
					scenario: () => `play, biome=${placeNow()}`,
					renderSize: () => ({ width: engine.getRenderWidth(), height: engine.getRenderHeight() }),
					renderer: () => engine.getGlInfo().renderer,
					gpuTimer: () =>
						typeof (engine as { getGPUFrameTimeCounter?: unknown }).getGPUFrameTimeCounter ===
							'function' && !!engine.getCaps().timerQuery
				})
			)
			.catch((error: unknown) => {
				console.warn('The frame capture could not start', error);
				return null;
			})
	: null;
/** How many play in this world: a number, never who. */
let playersHere = () => 1;
/** Where the player is, for a session (#3864). */
const placeNow = () =>
	onEarth && !joinedCity ? 'earth' : cityHere() && rules !== spaceRules ? 'city' : 'space';
/** Nobody else is, or could be, in this world: only then may a session name its seeds (#3864). */
const aloneHere = () => !sharedWorld && !joinedCity && !joinCover.up;
/** The game's first frame, ms after the page was opened. */
let firstFrameAt: number | null = null;
// Send timings to Mach (#3864, Dev section): on by itself on David's unlocked devices, on the
// live game only. Its chunk is fetched only then, and not waited for; `?timings=off`, `view`.
const timings = createTimingsSwitch(
	{
		unlocked: deviceUnlocked,
		store: browserStore(),
		origin: location.origin,
		automated: navigator.webdriver,
		search
	},
	(mode) =>
		import('./ui/timings').then(({ mountTimings }) =>
			mountTimings({
				mode,
				engine,
				scene: game.scene,
				store: browserStore(),
				renderer: engine.getGlInfo().renderer,
				relay: mpServerUrl(true),
				booted: bootedOptions,
				firstFrame: () => firstFrameAt,
				place: placeNow,
				titled: !!overlay,
				alone: aloneHere,
				// Alone only: a shared world's seeds could say which it is.
				seed: () => (aloneHere() ? (cityHere()?.layout.seed ?? null) : null),
				look: (onScreen) => {
					const place = placeNow();
					const supply = place !== 'space' && aloneHere() ? { ...suppliesNow } : null;
					return { ...lookAt(run, place, playersHere(), onScreen), supply };
				},
				probed: !!perf
			})
		)
);
const grazeTuning = { ...defaultGrazeTuning };
// The city's code is its own chunk, fetched only here (render/city/biome.ts).
// `?biome=city&at=arrival` (#215) opens on the arrival through the wall (#594), to
// look at it without flying the space run first.
// `?at=chase` (#392, Options > Experimental > Start in) opens the same city with
// the arrival already over: the craft level, the intruder ahead, the chase live.
// `?at=doors` (#594, capture and debug): the same, the fighter held still facing the end wall's doors.
// `?at=song` (#786, capture and debug): the same, the song already playing and the foes high over the stereo's street.
const startSong = wantsSong(search);
const startDoors = wantsDoors(search) || startSong;
const startChase = wantsChase(search) || startDoors;
const startArriving =
	biome === 'city' && (new URLSearchParams(search).get('at') === 'arrival' || startChase);
const cityOptions = { lowPower: isLowPower(), graze: grazeTuning };
let arrivalCity: ArrivalCity | null = startArriving
	? await import('./render/arrival')
			.then(({ loadArrivalCity }) => loadArrivalCity(game.scene, search, cityOptions))
			.catch((error: unknown) => failLoad('The city could not load. Reload to retry.', error))
	: null;
arrivalCity?.show(true);
if (onEarth) {
	// Nothing of space's stands over the town, and no Veritech in it (#2889).
	game.showSpace(false);
	game.showCraft(false);
}
/** The battle seen from the city (#1013, core/city/skyBattle): raised, or `?skybattle=low`. */
const skyBattle = pickSkyBattle(search);
/** The battle's tilt as last drawn; null before the first frame, which takes its target at once. */
let skyTilt: number | null = null;
/** The tilt the battle holds (#1234, #1511, core/city/skyBattle cityTilt); null on a cut, which takes it afresh. */
let skyHeld: SkyHold | null = null;
let skyInCity = false;
/** Your last wreck (#4018, #4343), and the town it waits in. A test run in the Alpha (#4509) leaves it waiting. */
const waiting = startInAlpha ? null : waitingWreck(sessionStore(), search);
// A `let`: a multiplayer join (#2213) builds its city after boot and hands it here, so
// the frame (`cityNow`) draws the pilot on foot in it (#2238).
let city: CityBiome | null =
	arrivalCity?.city ??
	(onGround(biome)
		? await import('./render/city/biome')
				.then(({ loadCityBiome }) =>
					loadCityBiome(game.scene, search, { ...cityOptions, seed: waiting?.seed })
				)
				.catch((error: unknown) => failLoad('The city could not load. Reload to retry.', error))
		: null);
/** The city a multiplayer world's join built (#2213); null until one is joined. */
let joinedCity: CityBiome | null = null;
/** The city the page is in now (#2265, render/pageCity): every frame's city work reads it; null in space. */
const cityHere = (): CityBiome | null =>
	pageCity({ boot: city, arrival: arrivalCity?.city ?? null, joined: joinedCity });
/** A city just made: its foes' shaders compile with it (#3026). Nothing hunts the Earth town (#2889). */
const warmCityFoes = () => {
	if (biome !== 'earth') game.mission.warmFoes();
};
if (city) warmCityFoes();
/** The sandstorm round the Earth town (#2899), on the horizon from the first frame; null anywhere else. */
const stormView: StormView | null = onEarth
	? await import('./render/sky/storm')
			.then(({ createStormView }) => createStormView(game.scene, isLowPower(), search))
			.catch((error: unknown) => failLoad('The storm could not load. Reload to retry.', error))
	: null;
// Every shader not yet compiled starts compiling under the load screen (#795).
if (pickPrecompile(search)) precompile(game.scene);
loading.remove();
titleTip?.ready();
overlay?.ready();
/** The biome card's screen (#1756, #2006): the run's card's, or the join cover's while that is up. */
const cardView = createBiomeCardView(
	document.querySelector<HTMLElement>('#biome-card')!,
	biomeName(biome),
	tips
);
/** Over a multiplayer join, from the click until its world is drawn (#2876). */
const joinCover = createJoinCover(cardView, biomeName('city'), biomeName(biome));
// The title's multiplayer servers (#2213, #4495), on every title since #2258 (card #2254 A).
// Loaded dynamically after the title is up, so the boot chunk does not grow; the label and
// its spinner are the page's own first paint, and single player never waits for any of it.
if (overlay) {
	const introRoot = document.querySelector<HTMLElement>('#intro');
	const mpOverride = new URLSearchParams(search).get('mpserver')?.trim() ?? '';
	const serverUrl = /^wss?:\/\/[^\s/]+/i.test(mpOverride)
		? mpOverride
		: mpServerUrl(import.meta.env.PROD);
	if (introRoot) {
		void import('./ui/mp/titleJoin')
			.then(
				({
					mountTitleJoin,
					leaveWorld,
					abandonJoin,
					enterBehind,
					leaveNote,
					takeNote,
					leaveWayBack,
					takeWayBack
				}) => {
					let wayBack: ReturnType<typeof takeWayBack> = null;
					/** Out of a world or its lobby, by `leaveWorld`: the title, as a fresh visit. */
					const toTitle = () => {
						clearForTitle(sessionStore());
						location.reload();
					};
					const title: Parameters<typeof mountTitleJoin>[0] = {
						serverUrl,
						introRoot,
						marker: overlay.marker,
						shared: pickMpWorld(search),
						waves: pickMpCoop(search),
						onPlaySinglePlayer: () => {
							overlay.launch();
						},
						onJoining: (on) => (on ? joinCover.raise() : joinCover.lower()),
						onJoin: (joined) => {
							overlay.dismiss();
							soundtrack.play();
							canvas.focus({ preventScroll: true });
							input.calibrate();
							const seed = joined.seed ?? 0;
							const joinedSearch = (shared: typeof import('./ui/mp/sharedWorld') | null) =>
								shared
									? shared.worldCitySearch(search, seed, joined.client.waves)
									: joinSearch(search, joined.seed);
							// The other players' Veritech (#3010): asked for with the city's code, drawn once behind the cover.
							let others: import('./render/mp/remoteCraftModel').RemoteCraftModel | null = null;
							const arrivals = countArrivals();
							/** The city's marks and window glints (#3221), part of the wait. */
							let viewsIn: Promise<unknown>[] = [];
							/**
							 * The lobby (#4494), over the level as it loads, if that world's game is not on yet.
							 * Its page is up, and drawn, before the city is built: that holds the page up.
							 */
							const lobbyPage = !joined.client.lobby
								? null
								: import('./ui/mp/lobby').then(async ({ openLobby }) => {
										const page = openLobby({
											client: joined.client,
											where: `${joined.world?.biome ?? 'City'} · wave 1`,
											...(wayBack?.said ? { said: wayBack.said } : {}),
											store: browserStore(),
											chat: pickMpChat(search),
											touch: () => isPhone() || input.device === 'touch',
											pads: gamepads,
											leave: () => leaveWorld(joined.client, toTitle)
										});
										wayBack = null;
										addEventListener('pagehide', () => joined.client.close());
										await new Promise((drawn) =>
											requestAnimationFrame(() => requestAnimationFrame(drawn))
										);
										return page;
									});
							// Where the waves come in (#3030): the doors, the raids' holes, and the way in by them.
							let wayIn: ArrivalCity | null = null;
							void enterBehind(joined, joinCover, {
								load: () =>
									Promise.all([
										import('./render/city/biome'),
										guardianLoad.start(),
										import('./render/mp/tabs'),
										joined.client.shared ? import('./ui/mp/sharedWorld') : null,
										import('./render/mp/remoteCraftModel').then(
											({ loadRemoteCraft }) =>
												(others = loadRemoteCraft(game.scene, game.shade, game.standIn))
										),
										joined.client.waves ? import('./render/arrival') : null,
										joined.client.shared ? import('./render/city/joinViews') : null,
										joined.client.shared ? askStrikeView() : null,
										lobbyPage
									]),
								// A shared world's city is the world's own (#2434): one for every link and device.
								build: ([cityMod, guardian, , sharedMod, , arrivalMod, viewsMod]) => {
									sharedMod?.stayHere(joined.client);
									const options = sharedMod ? { ...cityOptions, lowPower: false } : cityOptions;
									if (arrivalMod) {
										wayIn = arrivalMod.loadArrivalCity(
											game.scene,
											joinedSearch(sharedMod),
											options
										);
										wayIn.show(true);
										game.mission.warmFoes();
									}
									const built =
										wayIn?.city ??
										cityMod.loadCityBiome(game.scene, joinedSearch(sharedMod), options);
									// The picture as it will be, before it is drawn once (#3010): the own
									// Veritech that transforms, in this seat's accent colour (#3649), and no space.
									// The rules move over in `enter`.
									if (guardian && !guardianCode) guardian.swap();
									syncOwnCraftColour(seatColour(joined.client));
									game.showSpace(false);
									// The views the world's run will ask for, under the wait below, not after it (#3221).
									if (viewsMod) {
										viewsMod.askCityViews(built, run.craft.position);
										strikeView ??= createStrikeViewNow();
										viewsIn = [marks.ask(built), windowGlint.ask()];
									}
									return built;
								},
								// Before the world is entered: nobody flies in it unseen.
								ready: async () => {
									await awaitBiome(true, {
										loads: [others?.warmed, ...viewsIn],
										progress: arrivals.count
									});
									others?.rest();
									arrivals.stop();
								},
								// Loaded: the lobby waits here for Start, and a game that is on already lets this page in.
								begun: async () => {
									const page = await lobbyPage;
									await page?.ready();
									page?.close();
									// Everybody down: the scores have been read, and the room has the same players in
									// its lobby again. This page starts over and goes back there, its seat kept.
									joined.client.onLobby((lobby) => {
										if (!lobby) return;
										const over = sharedOver;
										leaveWayBack(sessionStore(), {
											world: joined.client.world ?? '',
											said: over ? `Wave ${over.wave} · ${scoreLine(over)}` : ''
										});
										joined.client.keepSeat();
										location.reload();
									});
								},
								enter: async ([, guardian, tabsMod, sharedMod, craft], builtCity) => {
									const world = await sharedMod?.openSharedWorld(
										joined.client,
										seed,
										builtCity,
										guardian?.code ?? guardianCode,
										{
											screen: () => ({ ...playNow(), fov: lens().fov, aspect: lens().aspect }),
											entered: () => {
												camera = null;
												holdAt = null;
											}
										}
									);
									// The frame reads its city from `city` (#2238): without it no foot stage is made,
									// and out of the Veritech no pilot is drawn and the camera stays on the machine.
									city = builtCity;
									watchProtoculture(builtCity.foot?.protoculture ?? null);
									joinedCity = builtCity;
									if (wayIn) arrivalCity = wayIn;
									if (guardian && !guardianCode) {
										guardianCode = guardian.code;
										guardianTuning = pickGuardian(joinedSearch(sharedMod), 'city');
										seat = guardianCode.view.pickSeat(joinedSearch(sharedMod));
									}
									rules = world?.rules ?? cityRules(builtCity, false);
									if (world) {
										netClient.close();
										netClient = world.client;
										sharedWorld = true;
										playersHere = () =>
											Math.max(1, joined.client.roster.filter((r) => !r.held).length);
										hullHits = worldHits(seed);
										if (rules.waves)
											downed = sharedMod?.createDowned(joined.client, rules.places) ?? null;
										sharedMod?.worldMenu(joined.client);
										// The server gone: back to the title. The seat's token gets the craft back for a while.
										joined.link.onClose(() => location.reload());
									}
									// The pilot's helmet (#2343) and Veritech accents (#3649) in this seat's colour, as the others see them (#1737).
									ownLivery = seatLivery(joined.client);
									syncOwnCraftColour(seatColour(joined.client));
									footStage?.dispose();
									footStage = null;
									offerGuardian(!!rules.guardian);
									if (rules.guardian) engineSound.film.wantFootsteps();
									camera = null;
									holdAt = null;
									accumulator = createAccumulator();
									run = begin({ from: 'deck', speed: 0, stages: [] });
									const chatOn = pickMpChat(search);
									mpTabs = tabsMod.startMpTabs(
										game.scene,
										document.body,
										game.shade,
										joined.client,
										null,
										0,
										game.standIn,
										true,
										chatOn ? joined.client : null,
										(id) => builtCity.drive?.drawn(id) ?? null,
										false,
										craft,
										false,
										pickTakeAim(search),
										pickWeight(search),
										pickBattloidMoves(search)
									);
									// Chat (#2239): Enter or the button, in this world only.
									if (chatOn)
										void Promise.all([import('./ui/mp/chat'), import('./ui/mp/roster')])
											.then(([{ mountChat }, { mountRoster }]) => {
												mpChat = mountChat({
													root: document.body,
													client: joined.client,
													refocus: chatRefocus,
													onOpen: () => input.releaseLook(),
													touch: () => isPhone() || input.device === 'touch'
												});
												// The roster and Mute (#2241), in the pause menu.
												const section = rosterSection();
												if (section) mpRoster = mountRoster(section, joined.client);
											})
											.catch((error: unknown) => console.warn('Chat could not start', error));
									const leaveBtn = document.querySelector<HTMLButtonElement>('#leave-world');
									if (leaveBtn) {
										leaveBtn.hidden = false;
										leaveBtn.addEventListener(
											'click',
											() => leaveWorld(mpTabs?.client ?? null, toTitle),
											{ once: true }
										);
									}
								},
								drawn: () =>
									firstFrames(game.scene, undefined, joined.client.shared ? WORLD_FRAMES : 0),
								reload: (why) => {
									// The connection dropped in the lobby (#4494): straight back to the place kept in it.
									if (joined.client.lobby && joined.client.world && !joined.link.open)
										leaveWayBack(sessionStore(), { world: joined.client.world, said: '' });
									leaveNote(sessionStore(), why);
									location.reload();
								}
							}).catch((error: unknown) => {
								console.error('Could not enter multiplayer city', error);
								void lobbyPage?.then((page) => page.close()).catch(() => {});
								others?.rest();
								arrivals.stop();
								// In the city already, there is no title to go back to.
								if (!joinedCity) syncOwnCraftColour(null);
								if (joinedCity) joined.client.close();
								else
									abandonJoin(
										joined,
										overlay.restore.bind(overlay),
										() => mountTitleJoin({ ...title, initialWorld: null }),
										error
									);
								joinCover.lower();
							});
						}
					};
					// The last join's end (#3344): said on the title, no join window over it.
					const turned = takeNote(sessionStore());
					// ...or the game it was in is over, and its players are in the lobby again (#4494).
					const back = takeWayBack(sessionStore());
					wayBack = back;
					if (back) mountTitleJoin({ ...title, initialWorld: back.world });
					else mountTitleJoin(turned ? { ...title, initialWorld: null } : title);
					if (turned) overlay.say(turned);
				}
			)
			.catch((error: unknown) => {
				console.warn('The multiplayer servers could not load', error);
				overlay.noServers();
			});
	}
}
// The biome card (#1756, on for everyone since #2021): after the start (the title's launch
// press, or the boot with no title), black with the biome's name until the renderer has
// drawn all of the biome once (render/biomeReady), then a fade. The card is the run's
// (#2426): raised by an act, it holds the run's clock in the step until it has ended
// (core/biomeCard), and the page steps every tick under it. `?biomecard=off` is its kill switch.
const cardOn = pickBiomeCard(search);
/** Reduced motion cuts instead of fading. */
const cardCut = prefersReducedMotion();
/** The title's launch press raises the card (the title itself is never held). */
let cardArmed = cardOn && !!intro;
/** The renderer's word that the biome is in, or gave up waiting (#1756): sent to the card as `shown`. */
let biomeIn = false;
/**
 * Ms with nothing at all coming in before the readiness wait gives up, and the card fades in
 * anyway. A place that is only slow is waited out, in a multiplayer join (#3010) and everywhere
 * else (#4500): let go at 15 s all told, the card lifted on one still loading.
 */
const BIOME_STALL_MS = 30_000;
/** What only the opening on Earth sounds, in (#4500): told once the sounds are wired, below. */
let openingHeard!: () => void;
const openingSounds = new Promise<void>((resolve) => (openingHeard = resolve));
/** What a join's wait adds to the city's own. */
interface JoinWait {
	readonly loads: readonly (Promise<unknown> | undefined)[];
	readonly progress: () => unknown;
}
/** Which readiness wait is current: a later biome entry's (#2006) outranks an earlier one still out. */
let biomeWait = 0;
/** Waits for the biome to be ready to be seen, for the card raised on entering it. */
function awaitBiome(inCity: boolean, join: JoinWait | null = null): Promise<void> {
	const wait = ++biomeWait;
	biomeIn = false;
	delete document.body.dataset['biomeReady'];
	if (inCity) warmCityFoes();
	const arrivals = join ? null : countArrivals();
	return biomeReady(game.scene, {
		city: inCity,
		precompile: pickPrecompile(search),
		arm: game.armCraftFade,
		capMs: BIOME_STALL_MS,
		// With its sound, so the two begin together (#4500).
		loads: [engineSound.loaded(), openingSounds],
		...(arrivals ? { progress: arrivals.count } : {}),
		...join
	}).then((inTime) => {
		arrivals?.stop();
		if (wait !== biomeWait) return;
		biomeIn = true;
		// For a headless check and the load-time measure: whether it was ready or the cap came first.
		document.body.dataset['biomeReady'] = inTime ? 'ready' : 'capped';
	});
}
// With no title the card is up from here, over what is left of the boot, not from the first frame (#3304).
if (cardOn && !intro) cardView.show(1, continued ? SLOW_MS : 0);
if (cardOn) void awaitBiome(onGround(biome));
// With no card to take over the one up since the first paint (#2907, index.html), it goes now, and any tip (#4108).
else cardView.show(0, 0);
// Protoculture (#361), standard with On foot: the
// chime when one is picked up, and its id on the page and as an event for a
// headless check. With Run meters on, each adds a tick to every bar (#444).
// Picking up is the run's step (#2425, core/run `pickedUp`): the page hears `step.collected`.
const watched = new WeakSet<object>();
/**
 * The run's word on which dolls are out (#1822, core/run `dollShown`): set
 * once the run is made (below `begin`); until then every one is.
 */
let dollsOut: ((p: { readonly id: string; readonly building: number }) => boolean) | null = null;
function watchProtoculture(protoculture: Protoculture | null) {
	if (!protoculture || watched.has(protoculture)) return;
	watched.add(protoculture);
	// The Endless economy's dolls come over time (#1822): the page shows only those out, and not taken (core/run).
	protoculture.gate((p) => !dollsOut || dollsOut(p));
}
/**
 * Protoculture the step picked up (#2425): the chime, the burst where it lay
 * on foot, its id on the page and the event the pickup word flies on, with what
 * it granted for the word's second line (#1157).
 */
function heardPickups(step: Heard): void {
	const picked = step.collected;
	if (!picked?.length) return;
	const gains = step.gains ?? NO_GAINS;
	for (const c of picked) {
		shieldSound.chime();
		footStage?.burst(c.at);
		document.body.dataset['protoculture'] = c.id;
		document.dispatchEvent(
			new CustomEvent('robotech:collected', { detail: { id: c.id, kind: c.kind, gains } })
		);
	}
}
watchProtoculture(city?.foot?.protoculture ?? null);
// The pickup word (#488): PROTOCULTURE flies into the meters, and the bars
// gain their tick as it lands; with Run meters off it fades where it is. On
// the collected event, so a headless capture can raise it. On twos (#505 A);
// `?pickupword=off` is its kill switch. Minmei's disc's word uses it too (#548).
const pickupWord = pickPickupWord(search) ? createPickupWord(hud, prefersReducedMotion) : null;
if (pickupWord) {
	const meters = document.querySelector<HTMLElement>('#meters');
	document.addEventListener('robotech:collected', (ev) => {
		// The economy (#1616): a doll is money, into the wallet's count, the bars left as they were.
		if (rules.economy && run.wallet) {
			const purse = document.querySelector<HTMLElement>('#economy .wallet');
			// Its worth (#1822): "+4 Protoculture" for a rooftop or window doll, +2 indoors.
			const id = (ev as CustomEvent<{ id?: string }>).detail?.id ?? '';
			pickupWord.show(
				`+${dollWorth(id)} Protoculture`,
				purse,
				`${run.wallet.dolls} to spend at a depot`
			);
			return;
		}
		const gains = (ev as CustomEvent<{ gains?: MaxGains }>).detail?.gains ?? NO_GAINS;
		const lands = pickupWord.show('Protoculture', meters, gainsLine(gains));
		if (lands !== null) meterHud.holdGrowth(lands);
	});
}
/** Every pickup says what it was (#840): standard; `?announce=off` is its kill switch. */
const announce = pickAnnounce(search);
/** A supply's word (#840), into the bar it filled: the bar's new ticks wait for it to land. */
function saySupply(kind: SupplyKind) {
	if (!pickupWord) return;
	const bar = document.querySelector<HTMLElement>(`#meters [data-meter="${supplyBar(kind)}"]`);
	const lands = pickupWord.show(SUPPLY_WORD[kind], bar);
	if (lands !== null) meterHud.holdGrowth(lands);
}
/**
 * A supply left lying because its bar is full says so (#868): SHIELDS FULL,
 * once on contact (core/meters/fullNotice). Standard; `?fullmsg=off` is its
 * kill switch.
 */
const fullMsg = pickFullMsg(search) && !!pickupWord;
let notice = quietNotice();
/**
 * The disc's or the repair kit's word onto its mark (#548, #620); with every
 * pickup announced (#840), where it is when the mark is not shown.
 */
function sayMarked(word: string, mark: { shown(): boolean }, el: HTMLElement | null) {
	if (mark.shown()) pickupWord?.show(word, el);
	else if (announce) pickupWord?.show(word, null);
}
/**
 * The rules inside Macross City, however the fighter got there (#215): the
 * city's collision, its ground under the gear, gravity, and the ceiling it
 * comes in through when it arrives. What follows from the seed and the query
 * is built from data (#835 slice 4, core/net/cityRules `buildCityRules`), as a
 * server builds it; the page adds what it still holds on top.
 */
function cityRules(city: CityBiome, arrival: boolean): RunRules {
	// The run's supply seeds (#443): this visit's start, the first visit's the page's own.
	const supplySeed = (suppliesNow.seed = supplyVisit(supplyStart, cityVisits++));
	const data = cityRulesData(
		search,
		{
			seed: city.seed,
			lowPower: cityOptions.lowPower,
			arrival,
			supplySeed
		},
		{
			flight: flightTuning,
			graze: grazeTuning,
			shield: shieldTuning,
			intruderAi: liveIntruderAi,
			guardian: guardianTuning,
			cityBehaviour: liveCityBehaviour
		}
	);
	const breach = arrival ? city.sim.breach : null;
	return {
		// The roam brain, the raids, the supplies and the spare are built from the data too (#835 slice 5),
		// and reach and the learned minds with their alarm list (#835 slice 7).
		...city.rules(data, guardianCode, spaceRules, learnedKit),
		// The roam brain with the AI editor's live table, and the learned minds once their chunk is in.
		get roam() {
			return breach ? roamFor(city) : null;
		}
	};
}
// What drives the Regults (#3290): Patient Gen 2, or the link's word, till the AI editor swaps it.
const regultAsked = pickGeneration(search);
let regultTrial = loadGeneration(regultAsked);
// The city intruder at large (#411): its table, the editor's edits with it on.
let liveCityBehaviour = pickCityBehaviour(search, browserStore());
const roaming = roamEnabled(search);
// The roam brain's switches (hearing, high ground, skill, tactics, footwork, falling back,
// street routes, world noise, the flank, the corner, the second look) are read where it is made, on both sides (core/guide/cityRoam).
// Minmei's cassette (#450), the song run (#892), repair (#446), the tram (#1016), the
// pilot's hand (#918) and the beacon (#927): their switches are read where the city's
// rules are built, on both sides (core/net/cityRules).
// Its ghost-town reverb (#748, `?songverb=off` the kill switch): the song echoes off the empty city.
const songVerbOn = songVerbEnabled(search);
// Learned enemies (#627, standard from #733 to #898): with ?regultai=off, a Regult on its legs is driven by a
// small net trained in the city, through a hand-built body. Its code and weights load
// as their own chunk only then (and not with ?learned=off); till they have, and for every other foe, the rules roam.
// Standard since #898: the Regult runs the Glaug's mind, the rules roam (guide/roam), on its own legs.
const learnedOn = learnedDrives(search);
// Enemy sight passes through windows, never walls (#731, standard): both the rules
// AI's eyes and the learned mind's (read where each is made). `?windowsight=off` is the kill switch.
let learnedKit: LearnedCode | null = null;
if (learnedOn)
	void import('./core/mind/learned')
		.then(async (m) => {
			learnedKit = { net: await m.loadRegultMind(), create: m.createLearned };
		})
		.catch((error: unknown) => console.error('Learned enemies could not load', error));
/** `city` as the roam brain reads it: its streets and buildings (core/city/simCity), made once. */
function roamWorldOf(city: CityBiome): RoamRules['world'] {
	return city.sim.roam;
}
/** The last rules made, and what they were made from: asked for by every foe every step (#795). */
let flightLog: import('./ui/aiEditor/recorder').Recorder | undefined;
let roamMade: {
	city: CityBiome;
	behaviour: typeof liveCityBehaviour;
	learned: LearnedRules | null;
	rules: RoamRules;
} | null = null;
/** The city intruder's rules in `city`, the live table in them; null with ?roam=off. */
function roamFor(city: CityBiome): RoamRules | null {
	if (!roaming) return null;
	// The learned minds for `city` (core/mind/cityLearned), once loaded; null unless ?regultai=off (#898).
	const learned = city.learned(learnedKit);
	const made = roamMade;
	if (
		made &&
		made.city === city &&
		made.behaviour === liveCityBehaviour &&
		made.learned === learned
	)
		return made.rules;
	// The same brain a server builds from the data (core/guide/cityRoam), the live table in it.
	const alarms = () => city.street?.sounding() ?? [];
	const final = cityRoam(roamWorldOf(city), liveCityBehaviour, search, learned, alarms);
	if (!final) return null;
	// The AI editor's pick this visit, in place of the link's.
	const control = aiEditorOn
		? { ...final, lab: regultTrial && experimentOf(regultTrial, alarms) }
		: final;
	const selected = flightLog ? { ...control, observe: flightLog.observe } : control;
	roamMade = { city, behaviour: liveCityBehaviour, learned, rules: selected };
	return selected;
}
let liveIntruderAi = pickIntruderAi(search);
if (aiEdit && liveIntruderAi) {
	liveIntruderAi = { ...liveIntruderAi, behaviour: pickBehaviour(search, browserStore()) };
}
// The space run's rules, built from their data (#835 slice 3, core/net/rules): the
// query string and the tunings, so a server given the same data plays by the same rules.
const spaceRulesSource = spaceRulesData(search, {
	flight: flightTuning,
	graze: grazeTuning,
	shield: shieldTuning,
	intruderAi: liveIntruderAi
});
const spaceRules: RunRules = {
	...buildSpaceRules(spaceRulesSource, guardianCode),
	// The AI editor swaps the intruder's behaviour live (#192): read it each step.
	get intruderAi() {
		return liveIntruderAi;
	}
};
/** The rules the run plays by now: space's, or the city's once it is there. */
let rules: RunRules = city ? cityRules(city, !!arrivalCity) : spaceRules;
// Guardian for a run that arrives (#302): its code and the hero's guardian
// transformable variant (battloid, #219), fetched once as the autopilot takes the craft in (or at the
// crossing, whichever comes first), swapped in under the arrival's black. A
// space-only run never fetches them; a failed fetch leaves the city to the fighter.
const guardianLoad = createGuardianLoad(
	!guardianCode && pickGuardian(search, 'city')
		? async () => {
				const [code, swap] = await Promise.all([
					importGuardianCode(),
					import('./render/transform').then(({ createTransformView }) =>
						game.loadCraft(transformVariant(heroLite), createTransformView)
					)
				]);
				return { code, swap };
			}
		: null,
	(message, error) => console.error(message, error)
);
const transformButton = document.querySelector<HTMLButtonElement>('#transform')!;
// Get out and back in (#222): G, the pad's B, or this button.
const exitButton = bindExitButton(document.querySelector<HTMLButtonElement>('#exit')!, input);
// The Drop button (#918): on foot, while the pilot holds something.
const dropButton = bindDropButton(document.querySelector<HTMLButtonElement>('#drop'), input);
const driveButton = bindDriveButton(document.querySelector<HTMLButtonElement>('#drive'), input);
const battloidButton = document.querySelector<HTMLButtonElement>('#battloid')!;
const refocus = () => canvas.focus({ preventScroll: true });
// Tap or hold (#315); on touch a tap, with Battloid its own button (#324): see ui/hud/transformButton.
// Input prompts' chips (#1480): Transform's tap chip taps on release, and the
// Battloid button is its hold chip, the X hold's own (let go early, nothing).
if (!chips) {
	bindTransformButton(transformButton, input, refocus);
	bindBattloidButton(battloidButton, input, refocus);
} else {
	bindChipPresses(
		transformButton,
		() => 'tap',
		{ press: () => input.pressTransform(), hold: () => {} },
		refocus
	);
	bindChipPresses(
		battloidButton,
		() => 'hold',
		{ press: () => {}, hold: (on) => input.pressTransformHold(on) },
		refocus
	);
}
// Battloid's thruster hop (#705): Space, the pad's X, or this button on touch.
const hopButton = bindHopButton(document.querySelector<HTMLButtonElement>('#hop')!, input, refocus);
// The pilot's crouch on touch (#416, #971 S5): held down, they duck.
const crouchButton = bindCrouchButton(document.querySelector<HTMLButtonElement>('#crouch'), input);
// Accelerate on touch (#3294): held down, what the pilot drives goes.
const gasButton = bindGasButton(document.querySelector<HTMLButtonElement>('#gas'), input);
let guardianOffered = false;
/** What the player is (#971 S5, core/playerMode): main.ts's copy, for the buttons. */
let modeNow: PlayerMode = 'fighter';
/** Whether that fighter is the Alpha (#4473), as the last frame had it. */
let alphaNow = false;
// The gun pod's trigger (#220): held, shown only while the gun is ready.
const fireButton = document.querySelector<HTMLButtonElement>('#fire')!;
const fire = bindFireButton(fireButton, input);
// The missiles' launch (#221): a tap, shown while the fighter can fire them.
const missileButton = bindMissileButton(
	document.querySelector<HTMLButtonElement>('#missile')!,
	input
);
/** Guardian is there in the city, and only there: its key, pad button and Transform button. */
function offerGuardian(on: boolean) {
	input.setGuardian(on);
	guardianOffered = on;
	transformButton.hidden = !on;
	if (!on) fire.show(false);
	showBattloidButton();
}
/** Battloid's button (#324): on touch only, wherever Guardian is; not on foot (#222). */
function showBattloidButton() {
	// As Transform's hold chip (#1480) on every device, under the tap chip.
	const show =
		guardianOffered &&
		!transformButton.hidden &&
		(chips || isPhone() || input.device === 'touch') &&
		modeShows(modeNow, 'battloid') &&
		!alphaNow;
	if (battloidButton.hidden === show) battloidButton.hidden = !show;
}
// The arrival's city (#215): its code is fetched as the craft crosses the
// breach, built once the black is down, and entered (core/arrival/flow).
/** When the page's own loading cover went up, and whether it has said the city's name (#3015); view only. */
let loadingSince: number | null = null;
let loadingNamed = false;
const arrivalFlow = createArrivalFlow({
	// The loading screen is drawn twice before the build blocks the page (#3015).
	paintFrames: 2,
	load: () =>
		Promise.all([import('./render/arrival'), guardianLoad.start()]).then(([arrival, guardian]) => ({
			arrival,
			guardian
		})),
	build: ({ arrival, guardian }) => ({
		city: arrival.loadArrivalCity(game.scene, search, cityOptions),
		guardian
	}),
	enter(built, from: View) {
		arrivalCity = built.city;
		watchProtoculture(built.city.city.foot?.protoculture ?? null);
		game.showSpace(false);
		built.city.show(true);
		// The first arrival swaps the hero for its guardian variant, under the black.
		if (built.guardian && !guardianCode) {
			built.guardian.swap();
			guardianCode = built.guardian.code;
			guardianTuning = pickGuardian(search, 'city');
			seat = guardianCode.view.pickSeat(search);
		}
		rules = cityRules(built.city.city, true);
		footStage?.dispose();
		footStage = null;
		offerGuardian(!!rules.guardian);
		// Guardian is in the run from here: fetch David's footstep (#323), not at boot.
		if (rules.guardian) engineSound.film.wantFootsteps();
		camera = null;
		holdAt = null;
		accumulator = createAccumulator();
		entrySpeed = from.craft.speed;
		// With the ammo the chase left (#2611).
		if (cityVisits === 1 && supplyDraw) return begin({ ...handoffStart(from), draw: supplyDraw });
		return begin(handoffStart(from));
	},
	// A replay after the arrival goes back to space and the deck.
	leave(built) {
		footStage?.dispose();
		footStage = null;
		// Every building inside (#629): none drawn over the deck.
		built.city.city.foot?.around?.clear();
		// `show(false)` dropped the views the city built on use (#3194); forget ours.
		depotView = cassetteView = spacyView = null;
		// The beacon and Destroid strike view lives on game.scene, outside the city (#3654).
		strikeView?.dispose();
		strikeView = null;
		rules = spaceRules;
		offerGuardian(!!spaceRules.guardian);
		built.city.show(false);
		game.showSpace(true);
	},
	// The city could not come (#904): core drops the arrival, here and on the server.
	strand: (r: View) => acted(r, { kind: 'strand' }),
	log: (message, error) => console.error(message, error)
});
offerGuardian(!!rules.guardian);
// Guardian's thuds (#218): the landing and the footfalls jolt the camera.
let thud = createShake();
// ?seat=<degrees> swings the camera round the craft, to judge Guardian side on.
let seat = guardianCode ? guardianCode.view.pickSeat(search) : null;
// ?seatdist=<factor> (debug) pulls it away: 2 puts the eye twice as far, to see the feet.
const seatDist = Number(new URLSearchParams(search).get('seatdist')) || 1;
/** The speed the craft crossed the breach at: a retry after MIA (#441) comes down at it again. */
let entrySpeed = 150;
const radarZoomOn = pickRadarZoom(search);
// While the chat field is open (#2239) the hands are hushed: no key, button or stick reaches
// the record. With no chat (single player) it is the input exactly as it was.
const runInput: RunInput = hushInput(
	{
		launch: () => false,
		intent: () => input.sampleStep(STEP_MS),
		transform: () => input.consumeTransform(),
		transformDown: () => input.transformDown,
		transformUp: () => input.consumeTransformUp(),
		battloid: () => input.consumeBattloid(),
		fire: () => input.firing,
		aim: () => sightNow(),
		zoom: () => liveCameraZoom(),
		look: () => input.lookTilt,
		missile: () => input.consumeMissile(),
		shoot: () => input.consumeShoot(),
		exit: () => input.consumeExit(),
		exitDown: () => input.exitDown(),
		drop: () => input.consumeDrop(),
		exitUp: () => input.consumeExitUp(),
		// A tap or click on the scene skips a cutscene (#1030); the Use skips one too (core/run).
		skip: () => {
			const asked = cutSkip;
			cutSkip = false;
			return asked;
		},
		// The depot's store and Ready (#1616): 1 to 4 and N, or the store's chips.
		buy: (item) => input.consumeBuy(item),
		ready: () => input.consumeReady(),
		foot: () => {
			const intent = footSteer(run.foot) ?? input.sampleFoot(STEP_MS);
			// The suit's radar button (#1158), dead with `?radarzoom=off`.
			return radarZoomOn ? intent : { ...intent, radar: false };
		}
	},
	() => worldCover.on || (mpChat?.open ?? false)
);
// The title covers the world too (#3304), and its launch press is the one that counts there.
runInput.launch = () => overlay?.consume() ?? false;
// Single player through the local server (#835, Decision 0019; standard, #1176): every
// step goes as an input record through a server on this thread, as multiplayer will.
// A `let`: a shared world (#2434) is stepped by the server's, joined after boot.
let netClient = createNetClient(createLoopback(createLocalServer({ minds: aiEditorOn })));
/** The page plays in a shared world (#2434): its run is the server's. */
let sharedWorld = false;
/** How the shared world's game ended (#4494): its score is everybody's in it, on no board. */
let sharedOver: RunOver | null = null;
/** ...and its hits on the ship's hull are the world's (#3034): the same for everybody in it. */
let hullHits: ReturnType<typeof worldHits> | null = null;
/** In one with waves, whom the player watches while they are down, until the wave is over (#3032); else null. */
let downed: import('./ui/mp/sharedWorld').Downed | null = null;
/** The Use is held past a tap (#2430): the run's own word, as the step reads it. */
const useHeld = () => pressFill(run.presses?.exit, rules.useAtOnce) >= 1;
/**
 * What happened between steps that the page found (#835's no-amends slice,
 * core/net/acts): a pause, the biome drawn. Core applies it, here and
 * on the server alike; the page never writes the run for these itself.
 */
function actOn(act: RunAct) {
	run = acted(run, act);
}
function acted(r: View, act: RunAct): View {
	return netClient.act(r, act, rules);
}
/** Keep Protoculture full (#4044), told to a run that has not heard. Never a shared world's: its tank is everyone's. */
function tellFullTank() {
	if (run.tank && keepFull !== !!run.fullTank && aloneHere())
		actOn({ kind: 'fullTank', on: keepFull });
}
/**
 * A new run (#835's no-amends slice, core/net/start): the boot, a replay, the
 * arrival's handoff. Core builds it from `start`, here and on the server
 * alike; the page never makes the run itself.
 */
function begin(start: RunStart): View {
	suppliesNow.draw = start.draw ?? 0;
	return netClient.start(start, rules);
}
// The gun pod's tracers, muzzle flash and impacts (#220): two draw calls, pooled.
// Drawn the Kanada way (#588) (standard, #608 A) unless `?gunfx=clean`, the kill switch.
const gunFx = { fx: pickGunFx(search), reducedMotion: prefersReducedMotion };
const gunView = createGunView(game.scene, GUN_LOOK, gunFx);
// The pilot's hand blaster (#2896): its code comes with the first rules that have one.
let blasterView: ReturnType<typeof wireBlaster> | null = null;
let blasterAsked = false;
// The city intruder's guns (#411): its own tracers, in its own colours.
const intruderGunView = createGunView(game.scene, INTRUDER_GUN_LOOK, gunFx);
// The missiles' smoke, heads and bursts (#221): two draw calls, pooled.
const missileView = createMissileView(game.scene, { lowPower: isLowPower() });
// Soft wingtip condensation ribbons (#2143, standard since #2250; soft look settled on #2270).
const wingtipTrails = createWingtipTrailsView(game.scene, {
	lowPower: isLowPower(),
	...(pickNewVeritech(search) && { tip: WINGTIP })
});
// The Low Poly VFX Kit's metal sparks (#2175, standard since #2370): trailing a driven
// car's scrape, bursting from a dying ceiling light.
const metalSparks = createMetalSparksView(game.scene, { lowPower: isLowPower() });
/** Chips off an Invid where a blow hurts it (#4333): Earth's alone. */
const hitDebris = onEarth ? createHitDebrisView(game.scene, { lowPower: isLowPower() }) : null;
let scrapeSteps = 0;
const shotSparks = new URLSearchParams(search).get('shotsparks') === '1';
let shotSparkMs = 900;
const graze = createGrazeFeedback(
	game.scene,
	city ? city.proxies : spaceHull().open,
	grazeTuning,
	prefersReducedMotion
);
game.mission.onGlint(() => engineSound.glint());
// The SDF-1's pinpoint barrier (#265, kept by David 2026-12-09): space only.
const barrier = barrierFor(game.scene, onGround(biome), {
	lowPower: isLowPower(),
	// Its crackle as Zentraedi bolts splash against it (#2141, standard since #2250).
	onHit: (point) => {
		const listener = game.scene.activeCamera?.globalPosition ?? run.craft.position;
		const distance = Math.hypot(point.x - listener.x, point.y - listener.y, point.z - listener.z);
		shieldSound.barrierHit(distance);
	}
});
const shield = shieldOn
	? createShieldBubble(game.scene, shieldTuning, grazeTuning.radius, { tinted: shieldTintOn })
	: null;
// The city foes' shields (#796): the same bubble around each one a hit has lit.
const foeShieldView = foeShields
	? createFoeShieldView(game.scene, foeShields.shield, { tinted: shieldTintOn })
	: null;
// Capture only (#796's card): `?shieldprobe=1` lets a headless script land full
// hits on the player's shield, from ahead, to shoot its colours. Never for play.
if (new URLSearchParams(search).get('shieldprobe') === '1')
	(globalThis as { __robotechShieldProbe?: (hits: number) => void }).__robotechShieldProbe = (
		hits
	) => actOn({ kind: 'shieldProbe', hits });
/** When the last small explosion burst on a foe's bare hull (#796), on the run's clock: a few a second. */
let hullBoomAt = -Infinity;
// The catapult's shudder (#168): ?shudder=<scale> or off; a quarter for reduced motion.
const shudder = pickShudderScale(search, prefersReducedMotion());
// The ground shaking under the pilot on foot (#791): ?footshake=off. Reduced motion
// quarters it where the graze jolt meets the view (#1435), with every other jolt.
const footShakeScale = pickFootShake(search, false);
// The intruder's wake through the city (#226): one ribbon.
const leadTrail = createTrail();
const trailView = createTrailView(game.scene, leadTrail);
// The wounded intruder's smoke (#390): pooled, one draw call, half as many puffs on low power.
const smokePuffs = createPuffs(isLowPower() ? SMOKE_LOW_POWER : SMOKE);
const smokeView = createSmokeView(game.scene, smokePuffs);
// A damaged hull's smoke (#441): the trail the wounded intruder wears, smaller,
// and it smokes standing still too. Only with death on.
const hullSmoke = death
	? (() => {
			const puffs = createPuffs(isLowPower() ? HULL_SMOKE_LOW_POWER : HULL_SMOKE);
			return { puffs, view: createSmokeView(game.scene, puffs) };
		})()
	: null;
// The intruder's death explosion (#797, standard): a fireball rolling into
// cel smoke, and a shake by how near it was. Since #1303 every explosion in the
// game is one, sized (BOOM_SIZE): the big ones on one ring, the small hits on
// another, so a stream of hits never pushes a kill's boom off. Two draw calls.
// `?bigboom=off` (view) draws none, for debugging.
const bigBoom = pickBigBoom(search)
	? (() => {
			const booms = createBooms(isLowPower() ? BOOM_LOW_POWER : BOOM);
			const small = createBooms(isLowPower() ? BOOM_SMALL_LOW_POWER : BOOM_SMALL);
			return {
				booms,
				// The big ones' view draws a raid hole's last wisps of smoke too (#2776).
				view: createBoomView(game.scene, booms, wispPuffs(isLowPower())),
				small,
				smallView: createBoomView(game.scene, small)
			};
		})()
	: null;
/**
 * The effects' clock (#1604): the run's alive; once MIA, the slow blow's, then
 * the freeze's (core/death miaFxClock). Every boom is stamped on it and drawn
 * on it, so one born in the slow blow (a car a round reaches after the killing
 * blow, the city stepping at full rate) shows at once and plays slowly with the
 * rest, rather than waiting on a birth the screen's clock never reaches.
 */
const fxNow = (): number =>
	downed?.watching
		? run.clock
		: miaFxClock(run.death, run.clock, MIA_TIMELINE, collapseShotPlays());
/** An explosion at `at` (#1303), the intruder's boom at its size: a small one on the hits' ring. */
function boom(at: Vec3, kind: BoomKind & { size: number }) {
	if (!bigBoom) return;
	startBoom(kind.size < 0.5 ? bigBoom.small : bigBoom.booms, at, fxNow(), kind);
}
/** Capture and test only: metres ahead of the eye to set off one boom (`?boomat=`), 0 for none. */
let boomAt = Math.max(0, Number(new URLSearchParams(search).get('boomat')) || 0);
/**
 * An intruder down at `at` (#220, #221): the kill's star and its explosion, and
 * with the big boom (#797) the fireball, its smoke and the shake. `size` scales
 * the visible star and fireball (BOOM_SIZE.invid for an Enforcer, invidSmall for any other Invid, #3693, #4295).
 */
function intruderDown(at: Vec3, voiced = false, size: number = BOOM_SIZE.kill) {
	gunView.kill(at, size);
	// One with a sound of its own (#3433, #3956) goes down in it.
	if (!voiced) {
		engineSound.film.kill();
		hullBangs.push({ of: 'kill', at });
	}
	// Intruders down so far, for a headless check.
	document.body.dataset['downed'] = String(Number(document.body.dataset['downed'] ?? 0) + 1);
	if (!bigBoom) return;
	startBoom(bigBoom.booms, at, fxNow(), { size });
	const ear = bodyAt(run);
	const d = Math.hypot(at.x - ear.x, at.y - ear.y, at.z - ear.z);
	// Reduced motion quarters it where the jolt meets the view (#1435). Not in a car (#1628).
	graze.jolt(worldJolt(run, 'down', boomShake(d, false)));
}
/** `a` to `b`, `t` of the way. */
function between(a: Vec3, b: Vec3, t: number): Vec3 {
	return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
}
/**
 * The foe the intruder's engine loop follows (#971 S4, audit #963 gap 2): the
 * nearest still up with an engine, the lead or an escort, so the wave keeps
 * its sound once the lead is down. One voice (ui/engineAudio has one).
 */
function nearestVoiced(
	r: Run,
	alpha: number,
	eye: Vec3
): { foe: Lead; model: FoeModelId; at: Vec3 } | null {
	let best: { foe: Lead; model: FoeModelId; at: Vec3 } | null = null;
	let gap = Infinity;
	for (const foe of allFoes(r)) {
		if (!foe || !leadAlive(foe)) continue;
		const model = foeModel(foe, pods);
		if (!(FOE_LOOKS[model].voice.engine > 0)) continue;
		const at = between(foe.before, foe.position, alpha);
		// One in the air is chosen before any on its feet (#1865): a standing pod,
		// silent, never mutes a flying intruder farther off.
		const d = Math.hypot(at.x - eye.x, at.y - eye.y, at.z - eye.z) + (airborne(foe) ? 0 : 1e9);
		if (d < gap) {
			gap = d;
			best = { foe, model, at };
		}
	}
	return best;
}
/** A foe's hit through its shield (#971 S4): its sparks' size. Taste call (pacing): a guess. */
const FOE_HIT_SPARK = 3;
/**
 * A wounded foe's smoke (#971 S4): the trail the space intruder wears (#390),
 * from every foe at half health or less, as high on its body as its model
 * says (FoeModel `woundSmoke`). One pool, one draw call; each foe puffs at
 * most every `WOUND_EVERY_MS`, so several share it.
 */
const woundPuffs = createPuffs(isLowPower() ? HULL_SMOKE_LOW_POWER : HULL_SMOKE);
const woundView = createSmokeView(game.scene, woundPuffs);
const WOUND_EVERY_MS = 160;
const woundSpacing = createSpacing(WOUND_EVERY_MS);
function woundPuff(model: FoeModelId, at: Vec3, index = -1) {
	const rise = FOE_LOOKS[model].woundSmoke;
	if (rise === null) return;
	if (index >= 0) {
		if (!woundSpacing.due(index, run.clock)) return;
	}
	woundPuffs.last = null;
	emitPuff(woundPuffs, { x: at.x, y: at.y + rise, z: at.z }, run.clock);
}
/**
 * A wave's touchdown (#1033): a ring of dust kicked up round its feet as it
 * comes down onto the street, the wounded smoke's puffs, wider and quicker.
 * Taste call (colour-lighting, pacing): a guess, not yet seen by David.
 */
const TOUCHDOWN_DUST: SmokeTuning = {
	lifeMs: 1500,
	spacing: 0,
	capacity: isLowPower() ? 12 : 24,
	radius: [3, 10],
	rise: 2
};
const touchdownPuffs = createPuffs(TOUCHDOWN_DUST);
const touchdownView = createSmokeView(game.scene, touchdownPuffs);
/**
 * A Scout's own touchdown (#4501): the opening's lander and a wave's Scouts (#3431)
 * kick up a brief, low puff at the feet, never the wave ring's billows (#4333 keeps
 * those for the larger Invid). Taste call (colour-lighting, pacing): a guess.
 */
const SCOUT_LANDS_SMOKE: SmokeTuning = {
	lifeMs: 800,
	spacing: 0,
	capacity: isLowPower() ? 8 : 16,
	radius: [0.25, 0.9],
	rise: 0.5
};
const scoutLandsPuffs = createPuffs(SCOUT_LANDS_SMOKE);
const scoutLandsView = createSmokeView(game.scene, scoutLandsPuffs);
/** Its ring: this many puffs, this far out from its centre on plan, metres. */
const TOUCHDOWN_RING = { puffs: 6, radius: 7 } as const;
/** ...an Enforcer's body, all 9.7 m of it, hitting the ground (#4167)... */
const ENFORCER_CRASH_DUST = { puffs: 8, radius: 5 } as const;
/** ...an Invid's (#3431), a twelfth the weight, and a crowd of them one on another's heels. */
const INVID_LANDS_DUST = { puffs: 2, radius: 1.5 } as const;
/** ...and the body of one that was killed (#4333), by its size. Taste call (pacing): a guess. */
const INVID_CRASH_DUST = {
	scout: INVID_LANDS_DUST,
	soldier: INVID_LANDS_DUST,
	shockTrooper: { puffs: 4, radius: 2.5 },
	royalCommand: { puffs: 6, radius: 4 }
} as const;
/** So many puffs in a ring this wide (m). */
interface Dust {
	readonly puffs: number;
	readonly radius: number;
	/** Its own small pool, low at the feet (#4501). */
	readonly small?: boolean;
}
/** A Scout's (#4501): a low ring of small puffs right at its feet, in its own small pool. */
const SCOUT_LANDS_DUST: Dust = { puffs: 4, radius: 0.5, small: true };
function touchdownDust(feet: Vec3, { puffs, radius, small }: Dust = TOUCHDOWN_RING) {
	const pool = small ? scoutLandsPuffs : touchdownPuffs;
	const lift = small ? 0.2 : 1.5;
	for (let i = 0; i < puffs; i++) {
		const a = (i / puffs) * Math.PI * 2;
		pool.last = null;
		emitPuff(
			pool,
			{ x: feet.x + Math.cos(a) * radius, y: feet.y + lift, z: feet.z + Math.sin(a) * radius },
			run.clock
		);
	}
}
/** Ms since the damaged hull's last spark (#441). */
let sparkMs = 0;
/** How long the lost Veritech's wreck smokes (#451), ms of the run. */
const WRECK_SMOKE_MS = 25_000;
/** The bay doors' view (#451), made the first time a bay opens. */
let bayView: BayView | null = null;
/** The U.N. Spacy hangar (#1258), made the first time a run has its lift. */
let spacyView: SpacyHangarView | null = null;
/** `?shotdrive=ram` (#1510): how far off the car's nose the parked Guardian's leg stands, m. */
const SHOT_RAM_AHEAD = 30;
/**
 * The capture and test poses a new run is staged with (core/net/start), in
 * the order they are applied: `?spare=bay` (#451), `?repairpose=` (#754,
 * #920), `?beaconpose=` (#927, #1030), `?trampose=` (#1016), and
 * `?shotpilot=`, `?shotfoes=` (#1315), `?shotholes=` (#1398), `?shotdrive=` (#810), `?shotlift=` (#1478), all but the first with `?at=chase` only. Any other run has none.
 */
function spareStage(): StartStage[] {
	const deck = spareDeckStaged(search);
	if (deck) return [{ kind: 'spareDeck', aboard: deck === 'aboard' }];
	return spareStaged(search) ? [{ kind: 'spare' }] : [];
}
/**
 * `?shotcarside=N` (#2356, capture only; `sim`): a Battloid stood up by
 * `?at=backtohull` moved N m across the nearest car, to lift it. On the title's
 * start, not `?at=chase` (no Battloid stands there).
 */
function carSideStage(): StartStage[] {
	const ahead = shotCarSide(search);
	return ahead ? [{ kind: 'carside', ahead }] : [];
}
/** `?shotgrab=<m>` (#2395, capture only; `sim`): one grunt that far in front of the craft, to grab, on any start. */
function grabStage(): StartStage[] {
	const ahead = shotGrab(search);
	return ahead === null ? [] : [{ kind: 'foes', count: 1, ahead }];
}
/** The Dev section's Start with Alpha Fighter (#4509, core/startAlpha): in it, before its hangar; a new run too. */
function alphaStage(): StartStage[] {
	return startInAlpha ? [{ kind: 'hangar', state: 'apron' }] : [];
}
function chaseStages(): StartStage[] {
	if (startInAlpha) return alphaStage();
	// Off `?at=chase`, the one pose that needs a Battloid already stood up (#2356).
	if (onEarth) {
		// Its one stage (#2889): the pilot at a spot, `?shotpilot=`, as the city's below.
		const asked = pickShotPilot(search);
		const layout = cityHere()?.layout;
		const spot = asked && layout ? shotPilotSpot(layout, asked) : null;
		// `?shotgarage=on` (#2902, capture only; `sim`): the Cyclone blows as the run starts, and a garage opens.
		const lost: StartStage[] =
			new URLSearchParams(search).get('shotgarage') === 'on' ? [{ kind: 'garage' }] : [];
		// `?shottruck=N` (#2903, capture only; `sim`): stopped behind truck N with a full tank.
		const truck = new URLSearchParams(search).get('shottruck');
		if (truck !== null) lost.push({ kind: 'truck', truck: Number(truck) || 0 });
		// `?shotflower=N:ripe|torn|bare|growing` (#3227, capture only; `sim`): before Flower of Life N, as it stands then.
		const flower = pickShotFlower(search);
		if (flower) lost.push(flower);
		// `?shotscrap=<kind>[:<state>]` (#3438, capture only; `sim`): before a part of that kind.
		const part = pickShotScrap(search);
		if (part) lost.push(part);
		// `?shothangar=<state>` (#4362, capture only; `sim`): at the Alpha Fighter's hangar.
		const jet = pickShotHangar(search);
		if (jet) lost.push(jet);
		// `?shotpeek=<house>:<side>` (#3237, capture only; `sim`): a Scout just come to look in there.
		const peek = pickShotPeek(search);
		if (peek) lost.push(peek);
		// `?shotbleed=<x>:<z>:<yaw>` (#3236, capture only; `sim`): a Scout just badly hurt there, and one dead.
		const bled = pickShotBleed(search);
		if (bled) lost.push(bled);
		// `?shotbunch=<n>` (#3417, capture only; `sim`): on the Cyclone, `n` Scouts bunched ahead and coming.
		const bunch = pickShotBunch(search);
		if (bunch) lost.push(bunch);
		// `?shotsoldier=<m>` (#3424, capture only; `sim`): on foot, a Soldier that far off with a few Scouts.
		const soldier = pickShotSoldier(search);
		if (soldier) lost.push(soldier);
		// `?shottrooper=<m>` (#3425, capture only; `sim`): on foot before a yard, a Shock Trooper that far off under it.
		const trooper = pickShotTrooper(search);
		if (trooper) lost.push(trooper);
		// `?shotenforcer=<m>` (#3426, capture only; `sim`): on foot in the street, an Enforcer that far down it.
		const enforcer = pickShotEnforcer(search);
		if (enforcer) lost.push(enforcer);
		// `?shotroyal=<m>` (#3432, capture only; `sim`): on foot, a Royal Command Battloid that far up the street.
		const royal = pickShotRoyal(search);
		if (royal) lost.push(royal);
		// `?shotsky=<s>` (#3431, capture only; `sim`): the wave it opens on, that far down out of the sky.
		const sky = pickShotSky(search);
		if (sky) lost.push(sky);
		// `?shotswarm=<scene>:<n>` (#3511, capture only; `sim`): the Invid swarm comparison's own starts.
		const swarm = pickShotSwarm(search);
		if (swarm) lost.push(swarm);
		// `?shotcolony=<scene>:<n>` (#4070, capture only; `sim`): short playable starts for the v2 colony comparison.
		const colonyShot = pickShotColony(search);
		if (colonyShot) lost.push(colonyShot);
		// `?shotregis=<kind>:<m>` (#3916, capture only; `sim`): on foot, one Invid that far off with the Regis in it.
		const regis = pickShotRegis(search);
		if (regis) lost.push(regis);
		// `?shotkills=N` (#1589, #3411, capture only; `sim`): N kills already down, for Earth score shots.
		const kills = shotKills(search);
		if (kills) lost.push({ kind: 'tally', kills });
		// `?shothurt=<0..1>` (#4072, capture only; `sim`): the rider that much hurt, on foot or in the saddle.
		const harm = shotHurt(search);
		const hurt: StartStage[] = harm ? [{ kind: 'hurt', harm }] : [];
		if (spot) return [...lost, { kind: 'pilot', at: spot.at, yaw: spot.yaw }, ...hurt];
		if (lost.length) return [...lost, ...hurt];
		// `?shotdrive=whole` (#2894, capture only; `view`): in the saddle of the Cyclone beside the start.
		const riding = new URLSearchParams(search).get('shotdrive') === 'whole';
		return riding ? [{ kind: 'drive', dying: false }, ...hurt] : hurt;
	}
	if (!startChase) return carSideStage();
	const stages: StartStage[] = [];
	const repair = repairPoseKind(search);
	if (repair) {
		const layout = cityHere()?.layout;
		const out = repair === 'rack' && layout ? depotsOf(layout)[0]?.out : undefined;
		stages.push({ kind: 'repair', pose: repair, out: out ? { x: out.x, z: out.z } : null });
	}
	const beacon = beaconPoseKind(search);
	if (beacon)
		stages.push({
			kind: 'beacon',
			pose: beacon,
			fireIn: beaconFireIn(search),
			shot: beaconCutShot(search)
		});
	const tram = tramPoseKind(search);
	if (tram) stages.push({ kind: 'tram', pose: tram });
	// `npm run shot`'s moments (#1315): the pilot at a spot, then pods round the beacon or the craft.
	const shotPilot = pickShotPilot(search);
	const shotLayout = cityHere()?.layout;
	const spot = shotPilot && shotLayout ? shotPilotSpot(shotLayout, shotPilot) : null;
	if (spot) stages.push({ kind: 'pilot', at: spot.at, yaw: spot.yaw });
	const foes = shotFoes(search);
	if (foes) stages.push({ kind: 'foes', count: foes });
	// `?shotholes=N` (#1398, capture only; `view`): raid holes already blasted, space through them.
	const holes = shotHoles(search);
	if (holes) stages.push({ kind: 'holes', count: holes });
	// `?shotdrive=whole|dying|hit|last|ram` (#810, #1497, capture only; `view`): at the wheel of
	// the nearest car, whole, dying, one hit in, or on its last hit; `ram` (#1510), the parked
	// Guardian across its way, a leg 30 m off its nose.
	const shotDrive = new URLSearchParams(search).get('shotdrive');
	if (shotDrive === 'whole' || shotDrive === 'dying')
		stages.push({ kind: 'drive', dying: shotDrive === 'dying' });
	else if (shotDrive === 'hit' || shotDrive === 'last')
		stages.push({ kind: 'drive', dying: false, hurt: shotDrive === 'hit' ? 'one' : 'last' });
	if (shotDrive === 'ram') stages.push({ kind: 'drive', dying: false, ahead: SHOT_RAM_AHEAD });
	// `?shotwrecks=N` (#1497, capture and perf only; `view`): the cars round the craft hurt or dead.
	const wrecks = shotWrecks(search);
	if (wrecks) stages.push({ kind: 'wrecks', count: wrecks });
	// `?shotlift=<0..1>` (#1478, capture only; `sim`): on the hangar's lift, that far down, riding on down.
	const lift = pickShotLift(search);
	if (lift !== null) stages.push({ kind: 'lift', deck: lift });
	// `?shotstore=<seconds>[:<dolls>[:<levels>]]` (#1616, #1822, capture only; `sim`): the countdown on, dolls in hand.
	const store = shotStore(search);
	if (store)
		stages.push({
			kind: 'store',
			left: store.left,
			dolls: store.dolls,
			...(store.levels ? { levels: store.levels } : {})
		});
	// `?shothull=N` (#1823, capture only; `sim`): the hull N hits in, for the HUD's hull ticks.
	const hull = shotHull(search);
	if (hull) stages.push({ kind: 'hull', hits: hull });
	// `?shotkills=N` (#1589, capture only; `sim`): N grunts already down, for the score.
	const kills = shotKills(search);
	if (kills) stages.push({ kind: 'tally', kills });
	return stages;
}
/**
 * `?shotcam=` (#1315, capture and debug only; `view`): the eye that draws aimed
 * at a thing in the game for `npm run shot`. Only looks: the run never reads it.
 */
const shotCam = pickShotCam(search);
/** The Invid pose viewer (#4054), once its word has fetched it: its eye draws unless `?shotcam=` aims one. */
let poseViewer: PoseViewer | null = null;
function shotCamView(
	alpha: number,
	pilot: { position: Vec3; yaw: number } | null
): ChaseView | null {
	if (!shotCam) return poseViewer?.view() ?? null;
	const t = shotCam.target;
	const lift = shotCam.lift ?? 0;
	const cam = () => absoluteYaw(shotCam, heading);
	const lifted = (p: Vec3 | null | undefined, by = lift): Vec3 | null =>
		p ? { x: p.x, y: p.y + by, z: p.z } : null;
	let at: Vec3 | null = null;
	// Its heading on plan (radians, 0 = +z), for a `~` yaw.
	let heading: number | null = null;
	const headingOf = (q: Quat) => {
		const f = rotateVector(q, { x: 0, y: 0, z: 1 });
		return Math.atan2(f.x, f.z);
	};
	switch (t.kind) {
		case 'craft':
			at = lifted(run.craft.position);
			heading = headingOf(run.craft.orientation);
			break;
		case 'pilot':
			at = lifted(pilot?.position, shotCam.lift ?? PILOT_EYE);
			heading = pilot?.yaw ?? null;
			break;
		case 'foe': {
			const foes = allFoes(run);
			const foe = t.index === null ? foes.find((f) => f && leadAlive(f)) : (foes[t.index] ?? null);
			at = lifted(foe?.position);
			heading = foe ? headingOf(foe.orientation) : null;
			break;
		}
		case 'beacon':
			at = lifted(run.beacon?.planted?.at ?? rules.beacon?.site.at);
			break;
		case 'destroid': {
			const s = run.beacon?.strike;
			const planted = run.beacon?.planted;
			const br = rules.beacon;
			const pose =
				s && planted && br
					? strikePose(s, planted.at, run.clock + alpha * STEP_MS, br.cut?.tuning, br.tuning)
					: null;
			// Its body over its soles: the Monster stands about 13 m.
			at = lifted(pose?.at, shotCam.lift ?? 8);
			heading = pose?.yaw ?? null;
			break;
		}
		case 'building': {
			const layout = cityHere()?.layout;
			if (!layout) break;
			const id = t.id === 'near' ? nearestBuilding(layout, bodyAt(run)) : t.id;
			const b = layout.buildings[id];
			if (!b?.parts.length) break;
			at = facadePoint(
				{
					lot: b.lot,
					ground: b.parts[0]!.y0,
					top: Math.max(...b.parts.map((p) => p.y1))
				},
				cam()
			);
			break;
		}
		case 'point':
			at = lifted(t.at);
			break;
	}
	return at && shotCamEye(cam(), at);
}
/** Post-run stamp has landed and no menu, entry, or co-op wait holds it (#441, #447). */
function retryReady(): boolean {
	return stampReady({
		menuOpen: menu.open,
		entryOpen: nameEntry.open || earthEnding.open,
		downed: !!downed,
		canGoAgain: canGoAgain(run.waves, rules.waves),
		canRetry: !!rules.death && canRetry(run.death, run.clock, rules.death, collapseShotPlays())
	});
}
/** MIA (#441): one press goes again once the stamp has landed and no score offer is pending (#3939). */
function retryDue(): boolean {
	return isRetryDue({
		menuOpen: menu.open,
		entryOpen: nameEntry.open || earthEnding.open,
		downed: !!downed,
		scoreHolding: scoreOffer.holding,
		earthPending: !!earthOverPending,
		canGoAgain: canGoAgain(run.waves, rules.waves),
		canRetry: !!rules.death && canRetry(run.death, run.clock, rules.death, collapseShotPlays())
	});
}
// The MIA screen (#441): a tap on it goes again.
const inkPanel = createInkPanel(game.scene);
const frameClock = createFrameClock(engine, game.scene);
const miaScreen = createMia(
	hud,
	() => {
		if (downed) downed.next();
		else if (retryDue()) reset(true);
		canvas.focus({ preventScroll: true });
	},
	() => input.releaseLook()
);
// The shared high-score board for the current biome (#1589, #2906, #3750).
const scoresUrl = onEarth ? scoresUrls.earth : scoresUrls.city;
// Capture-only speedrun preview (`?shotspeed=<ms>`, `view`): only with `?scores=off` or a local relay,
// never against the live production relay, and `cleanSpeedrunLink` rejects it.
const rawShotSpeed = Number(new URLSearchParams(search).get('shotspeed'));
const localOrOffScores = (url: string | null) =>
	url === null || /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(url);
const shotSpeedMs =
	Number.isFinite(rawShotSpeed) && rawShotSpeed > 0 && localOrOffScores(scoresUrls.speed8)
		? Math.round(rawShotSpeed)
		: null;
// The high score's name entry (#1589): at a run's end, when the score makes the board's
// top 100, once the stamp has landed. Render only reads: it opens on the run over's score.
const nameEntry = createNameEntry(hud, {
	saved: (name) => saveScore(name),
	skipped: () => canvas.focus({ preventScroll: true }),
	onOpen: () => input.releaseLook()
});
// Earth's ending (#3411, #3750): Victory -> Finish -> credits roll (silent until #3471) -> Earth scores (+ Fastest runs) -> title;
// or dying / End run on Earth -> Earth scores -> title.
const earthEnding = createEarthEnding(hud, {
	// A run opened on a later wave (#4045) or in the Alpha (#4509) from the Dev section is a test: its score goes on no board.
	scoresUrl: startInAlpha || (stagedSearch !== placedSearch && !continued) ? null : scoresUrl,
	speedScoresUrl: scoresUrls.speed8,
	fetch: pageFetch,
	fetchCredits: async () => {
		try {
			const res = await pageFetch('/credits.txt', { cache: 'no-store' });
			return res.ok ? await res.text() : null;
		} catch {
			return null;
		}
	},
	buildLabel: () => buildLabel(runningBuild()),
	onOpen: () => input.releaseLook(),
	onSilence() {
		soundtrack.silence();
		engineSound.stopDoors();
		engineSound.film.stop();
		armourChange.stop();
		riderLaser.stop();
		shieldSound.stop();
	},
	onTitle: returnToTitle
});
/** The name entry and Earth's ending hold the menu shut, and the frame Start closed them (#3222, #3411). */
const entryGate = createEntryGate({
	get open() {
		return nameEntry.open || earthEnding.open;
	},
	pollPads(pads) {
		nameEntry.pollPads(pads);
		earthEnding.pollPads(pads);
	}
});
/** An Earth run-over waiting for the MIA / Run over stamp to land before opening Earth's scores (#3411). */
let earthOverPending: RunOver | null = null;
/** The run over the name entry is for (#1589): what its Save posts. */
let scoreFor: RunOver | null = null;
/** Posts the run over's score to the board under `name` (#1589): null once it is on, else what to say. */
async function saveScore(name: string): Promise<string | null> {
	const over = scoreFor;
	if (!over || !scoresUrl) return null;
	const answer = await postScore(
		scoresUrl,
		{
			name,
			kills: over.kills,
			scouts: over.scouts,
			worth: over.worth,
			ms: over.ms,
			wave: over.wave,
			build: buildLabel(runningBuild()).slice(0, 40)
		},
		pageFetch
	);
	if (!answer) return "Couldn't reach the board. Save to try again, or Skip";
	if ('throttled' in answer) return 'One score at a time. Try again in a moment';
	if ('refused' in answer) {
		const why = answer.refused;
		return why === 'empty' || why === 'long' || why === 'vulgar'
			? REFUSAL_TEXT[why]
			: 'The board refused this run';
	}
	rememberMine(pageStore(), answer.id);
	canvas.focus({ preventScroll: true });
	return null;
}
/** A run over with a score (#1589, #3939): asks the board and holds retry until settled. */
const scoreOffer = createScoreOffer({
	scoresUrl,
	fetch: pageFetch,
	timeoutMs: OFFER_BOARD_TIMEOUT_MS
});
// The waves (#447): a pip each on the HUD, and the victory stamp after the boss.
const waveHud = createWaveHud(hud);
// The barrage warning (#1618): its alert, ring and siren (render/city/barrage.wire).
const barrage = wireBarrage({ hud, scene: game.scene, engineSound, search });
// The economy's store (#1616), the Victory choice (#1590) and the waves' HUD each frame (ui/hud/waves.wire).
const waves = wireWaves({
	hud,
	waveHud,
	run: () => run,
	rules: () => rules,
	device: hudDevice,
	retryDue,
	again: () => reset(true),
	nextBiome: () => {
		const to = nextBiome({ canLeave, from: biome, shared: sharedWorld || !!joinedCity });
		return to && biomeName(to).name;
	},
	onward: goOnward,
	earth: onEarth && !!rules.invid,
	finish: () => {
		const over = wonOver(run);
		if (!over) return;
		if (shotSpeedMs !== null) {
			const { kills, scouts } = fullRun('speed8');
			const worth = Math.max(over.worth, kills * TIERS.grunt);
			earthEnding.startFinish(
				{
					...over,
					kills,
					scouts,
					worth,
					ms: shotSpeedMs,
					score: scoreOf({ kills, scouts, worth, ms: shotSpeedMs })
				},
				hudDevice(),
				true
			);
			return;
		}
		const speedrun = isSpeedrunEligible({
			// A run whose tank was kept full (#4044, debug) is no speedrun, though it is off by now.
			fromNormalStart: !!continued?.speedrun && run.fullTank === undefined,
			search: speedrunCheckSearch,
			multiplayer: sharedWorld || !!joinedCity,
			why: over.why,
			endless: over.endless,
			wave: over.wave,
			hasWreck: hasWreck(run, rules)
		});
		earthEnding.startFinish(over, hudDevice(), speedrun);
	},
	endingActive: () => earthEnding.open,
	act: actOn,
	refocus: () => canvas.focus({ preventScroll: true }),
	input
});
/** Whether the next level's mark can be left (#2907): with storage blocked, its button stays hidden. */
const canLeave = canMark(sessionStore());
/** Continue to next level was pressed (#2907): the page is on its way out. */
let leaving = false;
/**
 * Continue to next level (#2907, core/continue): the card up, then the reload.
 * The picture's memory is let go by hand, not left for the browser to find
 * while Earth is already loading: a phone may not have room for both.
 */
function goOnward() {
	const fullRunEligible =
		speedrunLinkOk && !sharedWorld && !joinedCity && biome === 'space' && !!rules.arrival;
	const carried = fullRunEligible ? { ...carriedOf(run), speedrun: true as const } : carriedOf(run);
	if (leaving || !markContinue(sessionStore(), carried)) return;
	leaving = true;
	worldCover.leave();
	// This frame is the last: none after it takes the card down again.
	engine.stopRenderLoop();
	requestAnimationFrame(() => {
		cardView.name(biomeName('earth'));
		cardView.show(1, SLOW_MS);
		// Two more: the card is on the glass before the picture behind it goes.
		requestAnimationFrame(() =>
			requestAnimationFrame(() => {
				canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
				location.reload();
			})
		);
	});
}
/**
 * Return to the title screen as a fresh visit (#3411): releases GPU memory and
 * clears session marks so the next run starts from the beginning with nothing carried over.
 */
function returnToTitle() {
	if (leaving) return;
	leaving = true;
	clearForTitle(sessionStore());
	worldCover.leave();
	engine.stopRenderLoop();
	const url = titleReturnUrl(location.pathname, location.search);
	requestAnimationFrame(() =>
		requestAnimationFrame(() => {
			canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
			location.assign(url);
		})
	);
}
let holeShown: boolean | null = null;
const frame = createReadySignal(window);
/**
 * `?at=arrival` (#215) opens, and restarts, on the arrival: `?at=song` (#761)
 * on Minmei's song's stage, `?at=doors` (#594) where the arrival ends, turned
 * back to the way in.
 */
function arrivalStart(stages: readonly StartStage[]): RunStart {
	const pose: StartStage[] = startSong ? [{ kind: 'song' }] : startDoors ? [{ kind: 'doors' }] : [];
	return { from: startChase ? 'chase' : 'arrival', speed: 150, stages: [...pose, ...stages] };
}
const opening: RunStart = {
	...(startArriving
		? arrivalStart([...spareStage(), ...chaseStages(), ...grabStage()])
		: { from: 'title', speed: 0, stages: [...spareStage(), ...chaseStages(), ...grabStage()] }),
	// From space, the city's run has it as the page gets there.
	...(supplyDraw && onGround(biome) ? { draw: supplyDraw } : {}),
	// The last run's wreck (#4018), in the town it was lost in.
	...(waiting && waiting.seed === cityHere()?.seed ? { wreck: waiting.wreck } : {})
};
// ...and this one's, kept for the next page: every way out of a run on Earth is a reload.
window.addEventListener('pagehide', () => {
	const seed = cityHere()?.seed;
	if (seed !== undefined && !sharedWorld && !joinedCity && !startInAlpha)
		keepWreck(sessionStore(), run, rules, seed);
});
// With the score of the level before, when this one was continued to (#2907).
let run = begin(continued ? { ...opening, carried: continued } : opening);
// With no title the boot itself raises the card (#1756), on the run (#2426).
if (cardOn && !intro)
	run = netClient.act(run, { kind: 'card', entry: 'start', cut: cardCut }, rules);
dollsOut = (p) => dollShown(run, p);
let camera: ChaseView | null = null;
/** The boom's reach last frame, craft to eye (#864); null after a cut. */
let boomReach: number | null = null;
/** Open ground with no walls or ceiling (#4567): for the Alpha Fighter on Earth, which flies past the town's ground edge. */
const openGroundHold: HullVolume = floorVolume();
/** The city's solids filed for the boom's cast (#864), made the first frame in each city. */
let boomCast: {
	solid: readonly unknown[];
	cast: BoomCast;
	footCast: BoomCast;
	openCast: BoomCast;
} | null = null;
/** `of`'s, made once a city. */
function cityCast(of: CityBiome, foot = false, open = false): BoomCast {
	if (boomCast?.solid !== of.solid) {
		const boxes = boxCaster(of.solid);
		const hold = holdOf(of);
		boomCast = {
			solid: of.solid,
			// The hold's faces as well as its boxes (#954): the eye keeps the lens's clearance off them.
			cast: nearestCast(boxes, hullCast(hold, HOLD_CLEARANCE.craft)),
			footCast: nearestCast(boxes, hullCast(hold, HOLD_CLEARANCE.foot)),
			openCast: nearestCast(boxes, hullCast(openGroundHold, HOLD_CLEARANCE.craft))
		};
	}
	return foot ? boomCast.footCast : open ? boomCast.openCast : boomCast.cast;
}
/** The player's Veritech is not drawn: it went with them, and they watch a teammate (#3032). */
let craftGone = false;
/** The SDF-1's hold as a volume (#954), for a city that hands over none; a place hands over its own (#2807). */
const holdShape: HullVolume = holdVolume(cityHold());
/** The hold the camera keeps inside: the city's own, with its tunnel's air (#671) when it has one. */
const holdOf = (c: { readonly holdVolume: HullVolume } | null | undefined): HullVolume =>
	c?.holdVolume ?? holdShape;
/** The camera let go of the fighter for the arrival (#200, #343), set as the hold starts. */
let holdAt: Hold | null = null;
/** The camera zoom as drawn, eased frame by frame toward `liveCameraZoom()` (#4584). */
let drawnZoom: EasedCameraZoom = drawnCameraZoom(undefined);
let lean = 0;
let accumulator = createAccumulator();
let discardDelta = true;
// Target acquire (#266, standard since #1326; `?acquire=off` kills it): the brackets fly in at first contact, with the seeker's pips.
const marker = createTargetMarker(hud, {
	acquire: pickAcquire(search),
	motion: () => !prefersReducedMotion(),
	onSnap: () => engineSound.acquireTick()
});
const lockReticle = createLockReticle(hud);
const missionLine = createMissionLine(hud, marker.element);
const hangarRaidAlert = createHangarRaidAlert(hud);
const tankWords = createTankWords(document, hud);
const lookPrompt = createLookPrompt(document, hud);
// The Veritech's telemetry (#552): the meters, the marker and the lock are the
// cockpit's, gone on foot and booting up on the way back in (`?telemetry=always` keeps them).
const telemetry = createTelemetry(document.body, { hide: pickTelemetry(search) });
const alertMarkEls = createAlertMarks(hud);
const alertMarkAges = createMarkAges();
// The pink note over every Zentraedi Minmei's song holds (#761); `?songnote=off` the kill switch.
const songNoteOn = pickSongNote(search);
const songMarks = createSongMarks(songMarkElement(hud));
const machineMarker = createMachineMark(hud);
// Minmei's disc and the stereo while you fly (#690); `?shopmark=off` the debug kill switch.
const shopMarker = createShopMarks(pickShopMarks(search) ? shopMarkElement(hud) : () => null);
/**
 * First contact this pass (#221 review): the Missiles button waits for it, so
 * free flight's first seconds are as they were. It carries on into the city
 * and is forgotten on a restart.
 */
let contact = false;
let prevVoicedKey: number | 'lead' | 'intruder' | null = null;
let prevVoicedDist: number | null = null;
const ending = createEnding(hud);
// Hit-stop and the ink impact frame (#263, standard since David's call of
// 2026-12-09): a hard shield hit freezes everything for an instant.
const impactFrame = createImpactFrame(document.body);
// Hand-drawn speed lines at full boost (#270, kept by David 2026-12-09).
const speedLines = createSpeedLines(hud);
let hitStop = createHitStop();
/** The eye of the last frame drawn before a hit-stop's hold (#1604), for the view to ease back from. */
let heldEye: { eye: Vec3; target: Vec3; up: Vec3 } | null = null;
/**
 * The eye a frame draws through around a hit-stop (#1604): the live one, kept
 * as the held eye while nothing holds; through the hold the held eye stays as
 * it was; after it, `back` (hitStopCatchUp) of the way from the live eye to the
 * held one, so the view makes up the sim's lead over a few frames, no jump.
 */
function caughtUp<V extends ChaseView>(live: V, back: number, holding: boolean): V {
	if (holding) return live;
	if (back <= 0 || !heldEye) {
		heldEye = { eye: { ...live.eye }, target: { ...live.target }, up: { ...live.up } };
		return live;
	}
	const mix = (p: Vec3, q: Vec3): Vec3 => ({
		x: p.x + (q.x - p.x) * back,
		y: p.y + (q.y - p.y) * back,
		z: p.z + (q.z - p.z) * back
	});
	const up = mix(live.up, heldEye.up);
	const n = Math.hypot(up.x, up.y, up.z) || 1;
	return {
		...live,
		eye: mix(live.eye, heldEye.eye),
		target: mix(live.target, heldEye.target),
		up: { x: up.x / n, y: up.y / n, z: up.z / n }
	};
}
const padReplay = createPadReplay();
/**
 * What draws on foot (#222): the pilot, the inside of the building at hand,
 * the open door, and the shoulder camera. Made the first time the pilot gets
 * out in a city; put away with it.
 */
let footStage: FootStage | null = null;
/** Out of the Veritech or into it since the last frame (#4084), for the climb to be drawn. */
let climbs: Way | null = null;
/** The local pilot's helmet stripe (#2343): the seat's colour in multiplayer, else red. */
let ownLivery: Livery = 'red';
/** The local Veritech's accent colour (#3649): the seat's colour in multiplayer, else null (original yellow). */
let ownCraftColour: string | null = null;
function syncOwnCraftColour(colour: string | null): void {
	if (colour === ownCraftColour) return;
	ownCraftColour = colour;
	game.setCraftColour(colour);
}
/** The supplies' view (#443): the city's, once a run has supplies in it. */
let supplyView: SupplyView | null = null;
/** The loot beams (#556), made the first time the run is in the city. */
let lootBeams: LootBeams | null = null;
/** Every pickup still to take (#556): the last list gathered, kept while nothing in it changed (#1400). */
let lootPoints: readonly LootPoint[] = [];
/** Every item's beam (#840): standard; `?beams=all-off` is the set before. */
const everyBeam = pickEveryBeam(search);
/**
 * Every pickup still to take in the city (#556), for the radar and the
 * beams, read off the records that hold them every frame (core/onfoot/lootNow,
 * #1400): a new list whenever any pickup is gone, moved or new, so a beam
 * never outlives its pickup, or stands where it used to lie.
 */
function lootFrame(eye: Vec3, inCity: boolean) {
	const kit = cityHere();
	if (!kit || !inCity) {
		lootBeams?.frame([], eye);
		return;
	}
	const down = kit.ruins?.ruins;
	lootPoints = freshLoot(
		lootPoints,
		lootNow(
			run,
			{ racks: rules.repair?.racks, beaconShelf: rules.beacon?.site.at },
			{
				protoculture: kit.foot?.protoculture ?? null,
				buildings: kit.layout.buildings.length,
				// The rubble's protoculture too, and none over a fallen building's floors (#840).
				fallen: (id) => down?.fallen(id) ?? false,
				every: everyBeam,
				// The stereo is used in place, so it gets no beam (#896).
				cassette: kit.cassette.targets()
			}
		)
	);
	kit.loot.show(lootPoints);
	lootBeams = kit.loot.beams();
	lootBeams?.frame(lootPoints, eye);
	const count = String(lootPoints.length);
	if (document.body.dataset['loot'] !== count) document.body.dataset['loot'] = count;
}
/**
 * Breaking glass (#363, Options > Experimental): the city's glass while the
 * run is in the city with the toggle on, else null.
 */
function glassNow(): GlassKit | null {
	if (rules === spaceRules) return null;
	return cityHere()?.glass ?? null;
}
/**
 * City breakables (#224, Options > Experimental): the cars and poles of the
 * city while the run is in the city with the toggle on, else null.
 */
function breakablesNow(): BreakablesKit | null {
	if (rules === spaceRules) return null;
	return cityHere()?.breakables ?? null;
}
/** The city's air conditioners (#1060) while the run is in the city, else null: they take fire (#1124). */
function acUnitsNow(): AcUnitView | null {
	if (rules === spaceRules) return null;
	return cityHere()?.acUnits ?? null;
}
/** The shotengai's paper lanterns (#1056) while the run is in the city, else null: every shake swings them. */
function lanternsNow(): LanternView | null {
	if (rules === spaceRules) return null;
	return cityHere()?.lanterns ?? null;
}
/** Car hop (#2404) while the run is in the city and `?carhop=off` is not set, else null: every mecha footfall hops the parked cars. */
function carHopNow(): CarHopView | null {
	if (rules === spaceRules) return null;
	return cityHere()?.carHop ?? null;
}
/** The shop shelves (#1061, Options > Experimental > Shelves shake) while the run is in the city, else null. */
function shelvesNow(): ShelfGoodsView | null {
	if (rules === spaceRules) return null;
	return cityHere()?.shelfGoods ?? null;
}
/** The rounds of this step an air conditioner stopped (#1124): they hit nothing behind it. */
let acStopped: ReadonlySet<Shot> = new Set();
/**
 * Building destruction (#454, standard since #619): the city's buildings'
 * damage and fall while the run is in the city, else null (`?buildings=off`).
 */
function ruinsNow(): RuinKit | null {
	if (rules === spaceRules) return null;
	return cityHere()?.ruins ?? null;
}
/**
 * Ceiling dust (#806, Options > Experimental > Ceiling dust): the building
 * round the pilot on foot shook by `amp` (the graze jolt's metres), so dust
 * sifts from its ceiling ahead of them, by how hard. Outdoors or in a
 * machine, nothing.
 */
function siftCeiling(amp: number) {
	const feet = run.foot?.position;
	if (!feet || rules === spaceRules) return;
	// The same shake knocks goods off a shop's shelves round the pilot (#1061).
	shelvesNow()?.shake(feet, amp);
	const dust = cityHere()?.ceilingDust;
	if (!dust) return;
	dust.shake(feet, cameraFacing(), amp);
}
/** Where the camera looks on the ground plane (radians, x toward z), from its view matrix: no Ray needed. */
function cameraFacing(): number {
	const m = game.scene.activeCamera?.getViewMatrix().m;
	return m ? Math.atan2(m[10]!, m[2]!) : 0;
}
/** Seconds to the next sift while the building the pilot is in rumbles (#806, #581). */
let rumbleDustIn = 0;
/**
 * A headless check's hand on the dust (#806, tools): the building round the
 * camera shaken by `amp`, as if the pilot stood under it. Dev and test builds only.
 */
if (import.meta.env.MODE !== 'production')
	(
		globalThis as {
			__robotechCeilingDust?: (
				amp: number,
				eye?: number
			) => {
				spots: readonly Vec3[];
				at: Vec3;
				facing: number;
				drawn: number;
				foot: boolean;
				doors: readonly {
					id: number;
					a: readonly number[];
					b: readonly number[];
					out: readonly number[];
				}[];
			} | null;
		}
	).__robotechCeilingDust = (amp, eye = 1.6) => {
		const dust = cityHere()?.ceilingDust;
		const camera = game.scene.activeCamera;
		if (!dust || !camera) return null;
		const p = camera.globalPosition;
		const at = run.foot?.position ?? { x: p.x, y: p.y - eye, z: p.z };
		const facing = cameraFacing();
		const spots = amp > 0 ? dust.shake(at, facing, amp) : [];
		// The street doors nearest, for a check to walk the pilot in by.
		const near = cityHere()?.foot?.world.interiors?.doorsNear(at.x, at.z, 120);
		const doors = (near ?? []).slice(0, 6).map((n) => ({ id: n.id, ...n.door }));
		const drawn = dust.meshes[0]?.thinInstanceCount ?? 0;
		return { spots, at, facing, drawn, foot: !!run.foot, doors };
	};
/**
 * A headless check's hand on the shop shelves (#1061, tools): stocks the shops
 * round `at` (the camera's feet by default) and shakes them by `amp`. Dev and
 * test builds only.
 */
if (import.meta.env.MODE !== 'production')
	(
		globalThis as {
			__robotechShelves?: (
				amp?: number,
				at?: Vec3
			) => {
				at: Vec3;
				knocked: number;
				drawn: { drawCalls: number; triangles: number };
				stocks: {
					building: number;
					floor: number;
					shelves: number;
					goods: number;
					down: number;
					falling: number;
					first: { x: number; y: number; z: number; yaw: number } | null;
				}[];
			} | null;
		}
	).__robotechShelves = (amp = 0, at) => {
		const shelves = shelvesNow();
		const camera = game.scene.activeCamera;
		if (!shelves || !camera) return null;
		// The interior view's eye (#217, `?at=inside`), else the camera's.
		const p = cityHere()?.interior?.view(0)?.eye ?? camera.globalPosition;
		const feet = at ?? { x: p.x, y: p.y - 1.6, z: p.z };
		const world = cityHere()?.foot?.world;
		shelves.goods.visit(feet, 3, (id) => world?.interior(id) ?? null);
		shelves.step(0, feet);
		const knocked = amp > 0 ? shelves.shake(feet, amp) : 0;
		const stocks = [...shelves.goods.all()].map((s) => ({
			building: s.building,
			floor: s.floor,
			shelves: s.shelves.length,
			goods: s.goods.length,
			down: s.goods.filter((g) => g.phase === 'down').length,
			falling: s.goods.filter((g) => g.phase === 'judder' || g.phase === 'fall').length,
			first: s.shelves[0]
				? { x: s.shelves[0].x, y: s.shelves[0].y, z: s.shelves[0].z, yaw: s.shelves[0].yaw }
				: null
		}));
		return { at: feet, knocked, stocks, drawn: shelves.stats() };
	};
// The city's marks (#414, #483, #788, #804): scorch, holes and cracks (render/city/marks.wire).
const marks = wireCityMarks({
	scene: game.scene,
	search,
	city: () => cityHere(),
	run: () => run,
	rules: () => rules,
	inSpace: () => rules === spaceRules,
	jets: (into, burst) => game.jets(into, burst),
	ruins: () => ruinsNow(),
	muzzle: (now) => muzzleOf(now) ?? earAt
});
type CityHit = (
	// A driven car's ram (#1343) and the boost wake (#2403) are the glass's and the props'
	// alone, core's (city/glassSim): no building, lantern or thud.
	cause: Exclude<GlassCause, 'ram' | 'wake'>,
	at: Vec3,
	strength?: number,
	delayMs?: number,
	/** A round a tree stopped (#480): it sounds on the tree (#561). */
	onTree?: boolean
) => void;
/**
 * What a hit on the street shows: it shakes what hangs near, and always sounds
 * on the buildings it lands on (#225); null when the run is not in the city.
 * What it does to the glass, to the street's props and to the buildings is the
 * step's own (#2425, core/city/glassSim, street, ruinSim).
 */
/** The pilot's footsteps (#416), fetched the first time the pilot gets out. */
let stepAudio: StepAudio | null = null;
// Earth and Cyclone sounds (#3721): each registers from its own `*Audio.wire.ts`
// beside its sound; the ones with extra hooks in this file join the same lifecycle.
const earthSoundDeps = { engine: engineSound, search, onEarth, lowPower: isLowPower };
const armourChange = wireArmourChangeAudio(engineSound);
const armourJets = wireArmourJetsAudio(earthSoundDeps);
const riderLaser = wireRiderLaserAudio(earthSoundDeps);
const rustle = wireRustleAudio(engineSound);
const invidVoiceWire = wireInvidAudio(earthSoundDeps);
const invidMoments = wireInvidMomentAudio(earthSoundDeps);
const invidStepWire = wireInvidStepAudio(earthSoundDeps);
const earthCells = wireEarthCellAudio(earthSoundDeps);
const pilotDown = wirePilotDownAudio(earthSoundDeps);
const regisVoice = wireRegisAudio(earthSoundDeps);
const earthSounds = wireSounds(earthSoundDeps, [
	armourChange,
	armourJets,
	riderLaser,
	rustle,
	invidVoiceWire,
	invidMoments,
	invidStepWire,
	earthCells,
	pilotDown,
	regisVoice
]);
// The opening's own, behind its card (#4500): her line, and the patrol's feet.
if (run.opening?.phase === 'land') engineSound.film.wantFootsteps(ONFOOT_STEP.take.clip);
void Promise.allSettled([regisVoice.ready(run), engineSound.loaded()]).then(openingHeard);
/** The driven car's sounds (#810, ui/driveAudio): loaded the first time the toggle's rules are on. */
let driveAudio: DriveAudio | null = null;
let driveAudioAsked = false;
function driveAudioWanted(): void {
	if (driveAudioAsked) return;
	driveAudioAsked = true;
	void import('./ui/driveAudio')
		.then(({ createDriveAudio }) => {
			driveAudio = createDriveAudio(engineSound);
			driveAudio.warm();
		})
		.catch((error: unknown) => console.error('Car sounds could not load', error));
}
/** The landing gear's sounds (#1513, ui/gearAudio): loaded the first time a run has the gear. */
let gearAudio: GearAudio | null = null;
let gearAudioAsked = false;
function gearAudioWanted(): void {
	if (gearAudioAsked) return;
	gearAudioAsked = true;
	void import('./ui/gearAudio')
		.then(({ createGearAudio }) => {
			gearAudio = createGearAudio(engineSound);
			gearAudio.warm();
		})
		.catch((error: unknown) => console.error('Landing gear sounds could not load', error));
}
/** The shop's purchase sounds (#2178, ui/shopAudio): loaded when a run has the economy. */
let shopAudio: ShopAudio | null = null;
let shopAudioAsked = false;
function shopAudioWanted(): void {
	if (shopAudioAsked) return;
	shopAudioAsked = true;
	void import('./ui/shopAudio')
		.then(({ createShopAudio }) => {
			shopAudio = createShopAudio(engineSound);
			shopAudio.warm();
		})
		.catch((error: unknown) => console.error('Shop sounds could not load', error));
}
const jumpSfxOn = pickJumpSfx(search);
let stepAudioAsked = false;
/** The shutters' sounds (#420), fetched with the footsteps. */
let doorAudio: DoorAudio | null = null;
/** The blast doors' sound (#658), loaded with the first doors. */
let blastDoorAudio: BlastDoorAudio | null = null;
let blastDoorAsked = false;
/** The spare bay & U.N. Spacy hangar lift hydraulic sound (#2228), loaded when enabled. */
let liftDeckAudio: LiftDeckAudio | null = null;
let liftDeckAsked = false;
// Whether each raid hole's shutter was wanted open last frame (#834): a slam sounds as one shuts (#850).
let shuttersOpen: readonly boolean[] = [];
// Air rushing out of the last raid's hole (#2583, standard since #2669): `?airrush=off`, `view`.
const airRushOn = pickAirRush(search);
let airRush: AirRush | null = null;
let airRushAudio: AirRushAudio | null = null;
let airRushAsked = false;
/** A broken pane's glitter this near (m) a foot crunches under it. */
const GLASS_UNDERFOOT_M = 0.6;
/**
 * A foot of the pilot's came down at `at`: the floor's step, deep sand's (#3463), or glass's; heavier for a landing.
 * On metal (#1257) in a lift car or `aboard` a tram car, indoors on a building's floors.
 */
function pilotStep(
	at: Vec3,
	landed?: number,
	aboard = false,
	from?: { gain: number; pan: number }
) {
	const kit = cityHere();
	if (!kit) return;
	const surface = glassNow()?.underfoot(at, GLASS_UNDERFOOT_M)
		? 'glass'
		: footSurface(kit.layout, at, aboard || (footStage?.inCar ?? -1) >= 0);
	if (earthSounds.footstep({ at, surface, rules, landed, from })) return;
	stepAudio?.step(surface, landed, from);
}
/**
 * A landing's speed as the footstep reads it (#1008): scaled so the feel's
 * heaviest landing (`landFull`: 12 m/s, against the 8 it was before #1008) sounds
 * as LANDING_FULL does. Quake's gravity lands every hop harder; a plain hop
 * should still sound like one.
 */
function landingHeard(landed: number | null | undefined): number | undefined {
	if (landed == null) return undefined;
	const full = rules.foot?.tuning.landFull ?? LANDING_FULL;
	return (landed * LANDING_FULL) / full;
}
/**
 * The view turned every rendered frame (#1008, as Quake does): the mouse's and
 * the look thumb's travel since the last step, on top of the step's look. The
 * step takes the same travel when it runs, so nothing is counted twice; the
 * body, the reticle's ray and the run still read the stepped look.
 */
function lookNow(pilot: Pilot): Pilot {
	const tuning = rules.foot?.tuning;
	if (!tuning) return pilot;
	const look = input.pendingLook();
	if (look.turn === 0 && look.tilt === 0) return pilot;
	return {
		...pilot,
		yaw: pilot.yaw + look.turn,
		pitch: Math.min(tuning.pitchMax, Math.max(tuning.pitchMin, pilot.pitch + look.tilt))
	};
}
function cityHit(): CityHit | null {
	if (rules === spaceRules) return null;
	const kit = cityHere();
	if (!kit) return null;
	const ac = acUnitsNow();
	const parts = buildingParts(kit.layout);
	const lanterns = lanternsNow();
	return (cause, at, strength, delayMs, onTree = false) => {
		// Every shake that reaches the street swings the shotengai's lanterns (#1056).
		lanterns?.kick(cause, at, strength ?? 1, delayMs);
		// And the White Dragon's, indoors (#1318), while its room is drawn.
		roomLanterns.kick(cause, at, strength ?? 1, delayMs);
		// A burst or a heavy foot close by shakes the air conditioners loose (#1124); rounds are `shoot`'s.
		ac?.hit(cause, at, strength, delayMs);
		// The concrete, the roof and the heavy slam (#225): always on, no toggle.
		// And where a round lands off the buildings (#561), the player's or the foe's:
		// the street, a lawn, a tree, from its side of the ear.
		if (!cityAudio || cause === 'burner') return;
		// One of Earth's wooden homes splinters instead (#3454).
		const timber = onTree ? null : timberHit(kit.layout, cause, at);
		const surface = surfaceAt(parts, at);
		const event = timber
			? timber.event
			: impactSound
				? impactEvent(cause, surface, groundSurface(kit.layout, at), onTree)
				: surface && buildingEvent(cause, surface);
		if (event) hearHit(event, at, (strength ?? 1) * (timber?.force ?? 1), delayMs);
	};
}
/** A hit on the city, heard from where it landed: how far, from which side, and through whose walls. */
function hearHit(event: CityEvent, at: Vec3, force: number, delayMs?: number) {
	const ear = earAt ?? run.craft.position;
	cityAudio?.hear(
		[
			{
				event,
				distance: Math.hypot(at.x - ear.x, at.y - ear.y, at.z - ear.z),
				force,
				...(impactSound ? { pan: alarmVoice(at, heardFrom()).pan } : {}),
				// On the building the pilot hides in (#719): a thump through it, not muffled.
				...(muffleHome && landsOn(muffleHome.world.buildings[muffleHome.building]!, at)
					? { inside: true }
					: {})
			}
		],
		delayMs
	);
}
/** The city's sounds (#225): fetched the first time the run is in the city; the ear's place, and the clock (ms of play). */
let cityAudio: CityAudio | null = null;
let cityAudioAsked = false;
let casingsAudio: CasingsAudio | null = null;
let casingsAudioAsked = false;
let casingShots = 0;
/** The GU-11's spent brass (#2310), made on the first frame in a city (on unless `?gunbrass=off`). */
let brass: {
	pool: CasingPool;
	view: CasingView | null;
	random: () => number;
	lastPort: Vec3 | null;
	/** What it lay on last frame (#4491): how fast a lift's deck under it moves, and that it just stopped. */
	floor: BrassFloor | null;
} | null = null;
/** Rounds sound where they land off the buildings, and from their side (#561); `?impactsfx=off` (debug) for as before. */
const impactSound = pickImpactSound(search);
let cityClock = 0;
let earAt: Vec3 | null = null;
/**
 * The observer (#971 S5, core/playerMode): the eye this frame draws and hears
 * from, the chase seat in the machine, the pilot's shoulder on foot. Null
 * before the first frame; `heardFrom()` falls back to the chase camera.
 */
let observerView: ChaseView | null = null;
const heardFrom = (): ChaseView | null => observerView ?? camera;
/**
 * Ship hits outside (#743): the timer, the last building's rumble or fall
 * (cityClock ms: none lands until it is over), the boom once asked for, and
 * the hits so far for a headless check.
 */
let shipHits: ShipHitState = startShipHits(Math.random);
let shipCollapseAt = -Infinity;
let shipHitAudio: ShipHitAudio | null = null;
let shipHitAudioAsked = false;
let shipHitsFired = 0;
let shipLightsLit = false;
/** A headless check's hit, placed where it asks (dev and test builds). */
let shipHitForcedAt: { x: number; z: number } | null = null;
/**
 * The city foes' guns and joints (#482, core/audio/foes): what they did since
 * the last frame, heard at the frame. `?foesound=off` (debug) silences them.
 */
const foeSoundLevel = pickFoeSound(search);
/** A battle pod's step, lower and heavier than the Guardian's (#647); `?podstep=off` plays it plain. */
const podStep = pickPodStep(search);
/** Which effects play (#728): David's cleaner set; `?newsfx=off` the previous. */
const filmSet = pickFilmSet(search);
/**
 * A Zentraedi or Invid heard or spotted you (#449, #1007, #3692): every alert
 * sounds through here, whatever spotted you, wherever, on foot or flying.
 * David's clip, or the synthesised sting under `?alertsfx=off`, `?newsfx=off`
 * or `?film=off`. Zentraedi alerts play at full level; Invid alerts pass their
 * distance-attenuated `scale` and `pan`.
 */
const alertBy = alertSound(filmSet, pickFilmLevel(search));
function soundAlert(scale = 1, pan = 0): void {
	if (alertBy === 'clip') engineSound.film.alert(scale, pan);
	else shieldSound.sting(scale);
}
let invidAlert = INVID_ALERT_IDLE;
/** A Shock Trooper (#3425, #3732): taking off, its ridge going by, the ground growling as it swells, it breaking out and digging in: the ridge and the breaking out only till David's own load (#3956). Its footsteps go through core/audio/invidSteps (#3746); its discs play David's shot (#3747). Stand-ins, till #3433. Guesses (taste:audio). */
const TROOPER_LOUD = {
	lift: 0.3,
	ridge: 0.45,
	growl: 0.9,
	breaks: 1.4,
	digs: 0.8
} as const;
/** A Royal Command Battloid (#3432): its engine, over and over; its missile pods opening, which may be behind you; a missile leaving it, and going off. Stand-ins, till #3433, the engine and the pods only till David's own load (#3956); its arm gun plays David's sounds (#3747). Guesses (taste:audio). */
const ROYAL_LOUD = { hums: 0.35, warns: 2, launches: 0.5 } as const;
/** Its ball of thrust as it swells (#3301): a pod's jump, quiet, till it has a sound of its own. */
const SCOUT_LIFT_LOUD = 0.3;
/** An Invid out of the sky coming down on the sand (#3431), a few hundred metres off: as loud as a pod's foot there. A guess (taste:audio). */
const INVID_LANDS_LOUD = 1.5;
const foeHeard: FoeHeard[] = [];
let foeSound = FOE_SOUND_IDLE;
/** Earth's walking Invid steps (#3746, core/audio/invidSteps): Zentraedi step clips scaled by size, paced for packs. */
const invidStepHeard: InvidStepHeard[] = [];
let invidSteps = INVID_STEPS_IDLE;
/** The other players' guns and feet since the last frame, and their engines (#3034, core/audio/mates). */
const mateHeard: MateHeard[] = [];
let mateSound = MATES_IDLE;
const mateEngines = createMateEngines();
const foeEvents = { heard: 0, played: 0, nearest: Infinity };
// A round that just misses cracks past the ear (#3130); `?nearmiss=off`, the kill switch: `view`.
const nearMissOn = pickNearMiss(search);
let nearMiss = NEAR_MISS_IDLE;
let nearMisses = 0;
let nearMissAudio: NearMissAudio | null = null;
if (nearMissOn)
	void import('./ui/nearMissAudio')
		.then(({ createNearMissAudio }) => {
			nearMissAudio = createNearMissAudio(engineSound);
		})
		.catch((error: unknown) => console.warn('The near-miss sound is unavailable:', error));
// The big blasts coming back off the SDF-1's hull (#3129); `?hullecho=off`, the kill switch: `view`. Those since the last tick, and the echoes to come.
const hullEchoOn = pickHullEcho(search);
const hullBangs: Bang[] = [];
let hullEcho = HULL_ECHO_IDLE;
let hullEchoes = 0;
/** Fly-bys heard this page (#1382), for a headless check: body data-flyby. */
let flybys = 0;
/** Car alarms (#430): on in Options, and their voices, fetched the first time a city has alarms. */
const carAlarmsOn = pickCarAlarm(search);
let carAlarmAudio: CarAlarmAudio | null = null;
let carAlarmAudioAsked = false;
/** The glass's sound, fetched the first time there is glass to break; its clock, ms of play. */
let glassAudio: GlassAudio | null = null;
/** The hive's pods that broke since the last frame, as the ear has them (#4502). */
const podsBroke: GlassHeard[] = [];
let glassAudioAsked = false;
let glassClock = 0;
/** The player's own hits on the city this step, shown (`cityHit`): a slam or scrape, the lit burner, a round, a missile. */
function showHits(
	hit: CityHit,
	step: ReturnType<typeof stepRun>,
	shots: readonly Shot[] = step.gun?.shots ?? []
) {
	const now = step.run;
	if (now.foot) return;
	if (step.contact) {
		const { cause, strength } = slamOf(step.contact.impactSpeed);
		hit(cause, step.contact.point, strength);
	}
	if (now.boost) hit('burner', now.craft.position);
	// A thrown foe into a building's face (#2355): core said where, on the tick; the
	// city takes a slam there.
	const wallHit = rules.guardian?.tuning.grapple?.wallHit ?? 1;
	for (const s of step.slammed ?? []) if (s.wall) hit('slam', s.wall, wallHit);
	// A round a tree stopped (#480) sounds on the tree (#561).
	// A round an air conditioner stopped (#1124) clanks on it alone.
	for (const shot of shots)
		if (shot.lands === 'world' && !acStopped.has(shot))
			hit('round', shot.to, 1, shot.travelMs, !!shot.tree);
	for (const burst of step.missiles?.bursts ?? [])
		if (burst.dumb) hit('dumbfire', burst.at);
		else if (!burst.onTarget && burst.met === undefined) hit('missile', burst.at);
}
/** The Cyclone's armour (#2915), as core says it happens: booms, shake and shared sounds; its own are armourAudio.wire's (#3448). */
const armourWire: ArmourWireDeps = {
	change: (ms, way) => armourChange.change(ms, way, rules.drive!.code.ARMOUR.changeMs),
	jump: (strength, shake) => {
		if (!armourJets.jump(Math.round(run.clock / STEP_MS))) engineSound.film.hop(strength);
		graze.jolt(shake);
	},
	land: (shake, strength, speed) => {
		graze.jolt(shake);
		if (!run.drive || !rules.drive?.code.standsArmoured(run.drive)) return;
		const { id, x, y, z } = run.drive;
		cityHere()?.dust?.land({ x, y, z }, strength, fxNow());
		cityHere()?.drive?.landed(id, speed);
	},
	launch: () => engineSound.missileLaunch(),
	empty: () => shieldSound.emptyMissiles(),
	burst: (at, size, struck) => {
		boom(at, { size: BOOM_SIZE.missile * size });
		engineSound.film.missileBurst();
		if (!struck) cityHit()?.('missile', at);
	},
	blow: (shake) => graze.jolt(shake),
	gun: (blaster) =>
		blasterView?.step(blaster, { weapon: 'armour', level: truckLevel(run.trucks, 'gun') })
};
/** Whether the saddle gun (#3270) has heat to show. */
const saddleHot = (gun: NonNullable<Run['drive']>['saddle']): boolean =>
	!!gun && (!!gun.gunLocked || gun.gun.level < gun.gun.max);
/** Core's word that the pilot got on or off the Cyclone, for the leg they swing over it (#4086). */
const cycloneSwung = (did: NonNullable<ReturnType<typeof stepRun>['drive']>, was: Run) => {
	const view = cityHere()?.drive;
	const [kit, foot] = [rules.drive, rules.foot];
	if (!view || !kit || !foot) return;
	if (did.in?.bike && run.drive && was.foot) {
		const world = kit.code.carsWorld(foot.world, kit.cars, run.cars, run.drive.id);
		view.gotOn(run.drive, was.foot.position, world, foot.tuning, did.in.fell);
	} else if (did.out && !did.thrown && was.drive) view.gotOff(was.drive.id);
};
/** The Cyclone being ridden, where its class folds into armour (#2915); and its armour's numbers. */
const ridesArmour = () => {
	const t = run.drive && rules.drive?.tuning.classes[run.drive.cls];
	return run.drive && t?.armour ? { drive: run.drive, health: t.health, armour: t.armour } : null;
};
/**
 * A driven car's collisions (#1343, core/drive): a car it shoved hard sparks
 * and clangs where they met, as one rammed hard into the parked Veritech or an
 * intruder does (#1510). Core decided all of it; this only hands it to the
 * kits that draw and sound it.
 */
function carRams(step: NonNullable<ReturnType<typeof stepRun>['drive']>['step']) {
	if (!step) return;
	// Dragged along a wall, a parked car or the Veritech (#2175): core says where, each step.
	// Boots skidding (#3372) strike them off a paved street only: on sand they raise dust (dustView).
	if (step.scrape && (!step.skid || cityHere()?.dust?.paved(step.scrape.at))) {
		metalSparks.scrape(step.scrape, STEP_MS);
		// Steps scraped, and sparks alive, for a headless check.
		scrapeSteps++;
		document.body.dataset['scrapes'] = `${scrapeSteps}:${metalSparks.live()}`;
	}
	for (const s of [...(step.shoved ?? []), ...(step.struck ?? []).filter((b) => b.hard)]) {
		graze.spark(s.at, CAR_BLAST.sparkSize);
		const ear = earAt ?? s.at;
		const distance = Math.hypot(s.at.x - ear.x, s.at.y - ear.y, s.at.z - ear.z);
		cityAudio?.hear([{ event: 'carHit', distance }]);
	}
}
/**
 * The Battloid's grapple felt and heard (#2355): the hands' clang on the grab,
 * the Battloid's weight shifting on each press of the mash, the throw's whoosh,
 * the slam's thud and shake where a thrown foe comes down (and one it knocked
 * over). Core decided each on the tick (`RunStep.grapple`, `slammed`); this
 * only answers it, with clips the game already has (a taste guess, Taste.md).
 * Counted for a headless check: body data-grapple, data-slams.
 */
let slams = 0;
function grappleFelt(step: ReturnType<typeof stepRun>) {
	const g = step.grapple;
	const ear = bodyAt(run);
	const far = (at: Vec3) => Math.hypot(at.x - ear.x, at.y - ear.y, at.z - ear.z);
	if (g) {
		if (g.kind === 'grab' || g.kind === 'broke' || g.kind === 'shoved')
			cityAudio?.hear([{ event: 'carHit', distance: far(g.at) }]);
		else if (g.kind === 'strain') engineSound.film.footfall(GRAPPLE_FELT.strain, false);
		else engineSound.flyby();
		thud = kick(thud, GRAPPLE_FELT.shake[g.kind]);
		document.body.dataset['grapple'] = g.kind;
	}
	for (const s of step.slammed ?? []) {
		const d = far(s.at);
		cityAudio?.hear([{ event: 'heavy', distance: d, force: s.bowled ? 0.7 : 1 }]);
		thud = kick(thud, slamShake(d, !!s.bowled));
		slams++;
		document.body.dataset['slams'] = String(slams);
	}
}
/**
 * The Battloid and the foe it grips straining against each other (#2418,
 * core/guardian/grapple `gripStrain`): both pushed along its facing toward
 * whoever is losing the ring, shaking across it and twisting, each the other
 * way. Only where they are drawn; core's bodies stay put. Read only.
 */
function strainNow(alpha: number): {
	foe: object;
	craft: Vec3;
	at: Vec3;
	twist: number;
} | null {
	const grip = run.mode?.grip;
	const tuning = rules.guardian?.tuning.grapple;
	if (!grip || !tuning) return null;
	const foe = foeById(run, grip.foe);
	if (!foe) return null;
	const h = craftHeading(run.craft);
	const s = gripStrain(grip, grip.ms + alpha * STEP_MS, tuning, prefersReducedMotion() ? 0 : 1);
	const f = { x: Math.sin(h), z: Math.cos(h) };
	const right = { x: f.z, z: -f.x };
	return {
		foe,
		craft: { x: f.x * s.push + right.x * s.shake, y: 0, z: f.z * s.push + right.z * s.shake },
		at: { x: f.x * s.push - right.x * s.shake, y: 0, z: f.z * s.push - right.z * s.shake },
		twist: s.twist
	};
}
/** `q` turned `angle` radians about up (#2418: the strain's twist). */
function twisted(q: Quat, angle: number): Quat {
	return angle ? multiply({ x: 0, y: Math.sin(angle / 2), z: 0, w: Math.cos(angle / 2) }, q) : q;
}
/** `p` moved by `by`. */
const shifted = (p: Vec3, by: Vec3): Vec3 => ({ x: p.x + by.x, y: p.y + by.y, z: p.z + by.z });
/**
 * The Battloid's hand on the foe it grips (#2355): the reach's arm (#701) out
 * to the foe where core holds it, closing as the grip starts. Read only. The
 * strain (#2418) moves the foe where it is drawn, and the hand with it.
 */
function gripReach(grip: Grip, tuning: GrappleTuning, strain: ReturnType<typeof strainNow>) {
	const foe = foeById(run, grip.foe);
	if (!foe) return null;
	const target = strain && strain.foe === foe ? shifted(foe.position, strain.at) : foe.position;
	return { amount: gripHands(grip, tuning), target, lean: 0 };
}
const lowered = <P extends { readonly position: Vec3 }>(pilot: P, down: number): P => {
	if (!down) return pilot;
	const { x, y, z } = pilot.position;
	return { ...pilot, position: { x, y: y - down, z } };
};
/** Whoever is on foot or riding as drawn in the storm's soft sand (#3445): a little way down in it, and the eye with them. */
const sunk = <P extends { readonly position: Vec3 }>(pilot: P): P =>
	lowered(pilot, rules.storm?.sinkAt(pilot.position) ?? 0);
/**
 * The run's cars as drawn between steps (#2843): the one in the Battloid's
 * hand by the machine's own drawn pose, so the hand and the car move as one.
 * Core's stay where they are. Read only.
 */
function carsShown(pose: Parameters<typeof craftHeading>[0], alpha: number) {
	const carry = run.mode && shownThrow(run.mode, (1 - alpha) * STEP_MS).carry;
	if (!carry) return rules.drive?.code.rollingShown(run.cars, alpha, STEP_MS) ?? run.cars;
	const at = carriedCar(pose.position, craftHeading(pose), carry);
	return run.cars?.map((c) => (c.id === carry.car ? stoodAt(c, at) : c));
}
/**
 * The car lifted, set down, hurled or let fall (#2356): the metal's clang,
 * the hurl's whoosh, and the camera's kick. Core decided each on the tick
 * (`RunStep.carried`); a car's landing thuds through `slammed` with the
 * grapple's. Counted for a headless check: body data-carried.
 */
function carryFelt(step: ReturnType<typeof stepRun>) {
	const c = step.carried;
	if (!c) return;
	const ear = bodyAt(run);
	const d = Math.hypot(c.at.x - ear.x, c.at.y - ear.y, c.at.z - ear.z);
	if (c.kind === 'hurl') engineSound.flyby();
	else cityAudio?.hear([{ event: 'carHit', distance: d }]);
	thud = kick(thud, c.kind === 'hurl' ? GRAPPLE_FELT.shake.throw : GRAPPLE_FELT.shake.grab);
	document.body.dataset['carried'] = c.kind;
}
/** Since the last frame (#813): the cars that blew up, and the buildings' changes, for the frame's star and sound. */
const carBlasts: Vec3[] = [];
const ruinEvents: RuinEvent[] = [];
/** What the buildings did under MIA's freeze (#460): shown once the world runs on, if it does. */
let ruinsHeld: RuinStep[] = [];
/** How long the MIA screen has run on the blow, ms, or null (core/death). */
const miaScreenMs = (): number | null => msIntoMia(run.death, run.clock, collapseShotPlays());
/**
 * ...as the effects and the city's picture both slow and hold by it
 * (`miaFxScale`): null too while a teammate is watched (#3032), whose fight runs on.
 */
const miaMs = (): number | null => (downed?.watching ? null : miaScreenMs());
/**
 * One fixed step of the destructible city shown (#813): its glass, the street
 * and the buildings as core stepped them (#2425). Nothing on frame time. The
 * city runs on in core whatever the screen does; its picture holds with the
 * frame at MIA's freeze (#460), by the effects' own rule.
 */
function stepCity({ street: said, ruins: fell, glass: broke }: ReturnType<typeof stepRun>) {
	const ms = miaFxScale(miaMs()) > 0 ? STEP_MS : 0;
	const feet = run.foot?.position ?? null;
	glassNow()?.step(ms, broke, run.clock);
	// The lanterns swing on (#1056), view-only, on the step's clock.
	lanternsNow()?.step(ms);
	// The parked cars hopping under a mecha's feet (#2404): the same.
	const hop = carHopNow();
	if (hop) {
		hop.step(ms);
		// Counted for a headless check (#2404): footfalls felt, cars hopped.
		document.body.dataset['carHops'] = `${hop.counts.kicks}:${hop.counts.cars}`;
	}
	roomLanterns.step(ms);
	// The shop shelves (#1061): stocked as the pilot comes to a shop, their knocked goods falling.
	shelvesNow()?.step(ms, feet);
	// Held with the frame at MIA's freeze (#460): the screen's alone, core's street runs on.
	const street = ms > 0 ? breakablesNow() : null;
	if (street) {
		street.step(run.street, said, run.clock);
		const blasts = (said?.blasts ?? []).map((b) => b.at);
		if (blasts.length) {
			const streetHit = cityHit();
			for (const at of blasts) streetHit?.('missile', at, CAR_BLAST.knockStrength);
			carBlasts.push(...blasts);
			marks.carsDown.push(...blasts);
		}
	}
	const ruins = ruinsNow();
	if (!ruins) return;
	if (fell) ruinsHeld.push(fell);
	if (ms <= 0) return;
	const events = ruinsHeld.flatMap((r) => r.events ?? []);
	const torn = ruinsHeld.flatMap((r) => r.torn ?? []);
	ruinsHeld = [];
	for (const id of ruins.step(run.ruins, { events, torn }, run.clock)) unmark(id);
	// The four damage stages' smoke and fire (#1632): render reacting to the step's events.
	cityHere()?.ruinStages?.step(run.clock, events, ruins.ruins);
	// Inside a hurt building (#1709): render reading the building the pilot's feet are in.
	cityHere()?.ruinInside?.step(ms, events, ruins.ruins, feet, cameraFacing());
	ruinEvents.push(...events);
}
/**
 * Ship hits outside (#743, core/city/shipHits): steps the timer by `dtMs`
 * while `armed`; a hit that lands booms (ui/shipHitAudio) and sets the
 * ceiling's lights blinking (render/city/shader SHIP_DIP). Returns the seconds
 * since the last hit while its effects run, else null.
 */
function shipHitsFrame(armed: boolean, dtMs: number): number | null {
	if (!shipHitsOn) return null;
	if (armed && !shipHitAudioAsked) {
		shipHitAudioAsked = true;
		void import('./ui/shipHitAudio')
			.then(({ createShipHitAudio }) => {
				shipHitAudio = createShipHitAudio(engineSound);
				shipHitAudio.warm();
			})
			.catch((error: unknown) => console.error('The ship hit sound could not load', error));
	}
	const blocked = cityClock - shipCollapseAt < SHIP_HITS.collapseQuietS * 1000;
	const when = { armed, blocked };
	const step = hullHits
		? stepWorldHits(shipHits, dtMs / 1000, when, hullHits(run.clock))
		: stepShipHits(shipHits, dtMs / 1000, when, Math.random);
	shipHits = step.state;
	if (step.fired && shipHitForcedAt) {
		shipHits = { ...shipHits, hit: { ...step.fired, ...shipHitForcedAt } };
		shipHitForcedAt = null;
	}
	if (step.fired) {
		shipHitAudio?.boom();
		// Every lantern on the shop streets swings, all together (#1056).
		if (shipHits.hit) lanternsNow()?.shipHit(shipHits.hit.x, shipHits.hit.z);
		// The White Dragon's lanterns indoors swing with them (#1318).
		if (shipHits.hit) roomLanterns.shipHit(shipHits.hit.x, shipHits.hit.z);
		// A light sprinkle from the ceiling, indoors on foot (#806).
		siftCeiling(CEILING_DUST.shipHit);
		shipHitsFired++;
		document.body.dataset['shipHits'] = String(shipHitsFired);
	}
	const hit = shipHits.hit;
	if (hit || shipLightsLit) cityHere()?.view.shipHit?.(hit);
	shipLightsLit = !!hit;
	// A headless check's hand on it (tools): the next hit due now. Dev and test builds only.
	if (import.meta.env.MODE !== 'production')
		(
			globalThis as { __robotechShipHit?: (at?: { x: number; z: number }) => void }
		).__robotechShipHit = (at) => {
			shipHits = { ...shipHits, nextS: shipHits.armedS, quietS: Infinity };
			shipHitForcedAt = at ?? null;
		};
	return hit?.s ?? null;
}
/** The view shivers with a hit outside (#743): an angle, so a near eye shivers as a far one. */
function shipShiver<V extends ChaseView | null>(v: V, s: number | null): V {
	if (!v || s === null) return v;
	const angle = shiverAt(s) * (prefersReducedMotion() ? 0.25 : 1);
	if (angle === 0) return v;
	const reach = Math.hypot(v.target.x - v.eye.x, v.target.y - v.eye.y, v.target.z - v.eye.z);
	return shakeView({ amplitude: angle * reach, time: s * 1000 }, v) as V;
}
/** Building `id` heard at a stage of its ruin, `d` metres off: concrete, or a home's timber (core/audio/timber). */
function hearRuin(id: number, stage: Parameters<typeof ruinSounds>[2], d: number, pan = 0) {
	for (const { event, force, delayMs } of ruinSounds(cityHere()?.layout, id, stage))
		cityAudio?.hear([{ event, distance: d, force, pan }], delayMs);
}
/**
 * A building's stage changed (#454): its rumble is heard and felt, and asks
 * for the sound of its collapse; its fall, as it starts to shudder and sink
 * (#581), is David's building_collapse from where it stands (a wooden home's
 * is timber, #3454), stars over the
 * dust, a jolt by how near, every mark on its walls gone with them (bullet
 * holes, scorch: none left in the air). Heard and seen at the frame, after
 * the step that changed it. Its settle, the swap to rubble, is the kit's alone.
 */
function ruinEvent(kit: RuinKit, e: RuinEvent, ear: Vec3, feet: Vec3 | null) {
	if (e.kind === 'settle' || e.kind === 'stage') return;
	if (e.kind === 'tremor') {
		tremor(kit, e.building, ear, feet);
		return;
	}
	// A building rumbling or coming down (#581): no hit on the hull outside over it (#743).
	if (e.kind === 'rumble' || e.kind === 'fall') {
		shipCollapseAt = cityClock;
		collapsing.add(e.building);
	}
	const at = kit.centre(e.building);
	const d = Math.hypot(at.x - ear.x, at.y - ear.y, at.z - ear.z);
	if (e.kind === 'fall') timings.live?.fell(d);
	if (e.kind === 'wounded') {
		hearRuin(e.building, 'wounded', d);
		return;
	}
	if (e.kind === 'rumble') {
		hearRuin(e.building, 'rumble', d);
		cityAudio?.prime('collapse');
		// A car feels it too (#1628): the city's big moments reach it.
		const jolt = worldJolt(run, 'rumble', shieldTuning.downShake * Math.max(0, 0.6 - d / 300));
		graze.jolt(jolt);
		siftCeiling(jolt);
		return;
	}
	const layout = cityHere()?.layout;
	const b = layout?.buildings[e.building];
	if (!layout || !b) return;
	const f = footprintOf(b);
	// The boom (#1303), big and mostly dust, and two smaller down its sides.
	boom(at, { size: BOOM_SIZE.collapse, dust: 0.75 });
	for (const [u, v] of [
		[0.25, 0.3],
		[0.75, 0.7]
	] as const)
		boom(
			{ x: f.x0 + (f.x1 - f.x0) * u, y: at.y * 0.6, z: f.z0 + (f.z1 - f.z0) * v },
			{ size: BOOM_SIZE.collapse * 0.45, dust: 0.85 }
		);
	engineSound.film.buildingBlast(
		blastFalloff(d) * (isTimber(layout, e.building) ? HOME_BLAST : 1),
		0
	);
	hullBangs.push({ of: 'buildingBlast', at });
	hearRuin(e.building, 'fall', d, alarmVoice(at, heardFrom()).pan);
	const jolt = worldJolt(run, 'collapse', shieldTuning.downShake * Math.max(0.15, 1.3 - d / 150));
	graze.jolt(jolt);
	siftCeiling(jolt);
	unmark(e.building);
	// The pilot inside killed, and what stood in it gone, was the step's (core/city/ruinSim).
	document.body.dataset['fallen'] = String(Number(document.body.dataset['fallen'] ?? 0) + 1);
}
/** Every mark on a fallen building's walls, roof and mast goes with them (#581, #1748, the record #1762): nothing left in the air. */
function unmark(id: number) {
	const layout = cityHere()?.layout;
	if (!layout) return;
	const record = attachmentsOf(layout);
	marks.drop((m) => record.carries(id, m));
}
/** The buildings whose rumble or fall (#1869) still shakes the view: named by their core events. */
const collapsing = new Set<number>();
/**
 * The collapse shake (#1869): kept up every frame from the buildings in
 * `collapsing`, each by where it is in its fall on the steps' clock and how
 * near the eye is to its walls (core/city/collapseShake). The strongest wins
 * through `kick`; the graze feedback quarters it under reduced motion. View
 * only: it reads the ruins and decides nothing.
 */
function collapseShakeFrame(kit: RuinKit, eye: Vec3) {
	if (!collapsing.size) return;
	const layout = cityHere()?.layout;
	if (!layout) return;
	for (const id of collapsing) {
		const clock = kit.collapse(id);
		if (collapseDone(clock) || (clock.rumbleT === null && clock.fallT === null))
			collapsing.delete(id);
	}
	const amp = collapseShakeAt(
		{
			clockOf: (id) => kit.collapse(id),
			footprint: (id) => footprintOf(layout.buildings[id]!),
			height: (id) => buildingHeight(layout.buildings[id]!)
		},
		collapsing,
		eye
	);
	if (amp > 0) graze.jolt(worldJolt(run, 'collapse', amp));
}
/** The rocks come loose over the way into the Earth town (#2905): their dust, their roar, and the ground under it. */
function rocksDown(at: Vec3) {
	const ear = heardFrom()?.eye ?? at;
	const d = Math.hypot(at.x - ear.x, at.y - ear.y, at.z - ear.z);
	// Low, to either side of the mouth: the rocks are seen coming down between.
	for (const side of [-1, 1])
		boom({ x: at.x + 2, y: 0.8, z: at.z + 6 * side }, { size: BOOM_SIZE.collapse * 0.09, dust: 1 });
	cityAudio?.hear([{ event: 'collapse', distance: d, pan: alarmVoice(at, heardFrom()).pan }]);
	graze.jolt(worldJolt(run, 'collapse', shieldTuning.downShake * Math.max(0.15, 1.3 - d / 150)));
}
/**
 * A hurt building shaking (#1632): felt by anyone inside it or on its roof
 * (never sat in a car, #1498), as the impact shake is, with dust off its
 * ceilings; heard as a low groan nearby. With `?ruinstages=off` (view), none.
 */
function tremor(kit: RuinKit, id: number, ear: Vec3, feet: Vec3 | null) {
	const here = cityHere();
	if (!here?.ruinStages) return;
	const at = kit.centre(id);
	const d = Math.hypot(at.x - ear.x, at.y - ear.y, at.z - ear.z);
	hearRuin(id, 'tremor', d);
	if (run.drive) return;
	// The pilot's feet on foot, else the machine (landed on the roof).
	if (!feelsTremor(here.layout, id, feet ?? run.craft.position, feet ? 1 : 8)) return;
	const last = kit.health(id).level === 4;
	const jolt = RUIN_STAGES.tremorShake[last ? 'lastLeg' : 'heavy'];
	graze.jolt(jolt * (prefersReducedMotion() ? 0.25 : 1));
	siftCeiling(jolt * 1.6);
}
/** Seconds to the next sift inside a hurt building (#1632). */
let stageDustIn = 0;
/**
 * A headless check's line-up on the space intruder (#903, tools): the craft
 * `back` metres short of it, nose on it, so the next steps ram it. Dev and
 * `vite build --mode test` only: production never sets it. False with no
 * intruder in view.
 */
if (import.meta.env.MODE !== 'production')
	(globalThis as { __robotechRamCourse?: (back?: number) => boolean }).__robotechRamCourse = (
		back = 120
	) => {
		const before = run;
		actOn({ kind: 'ramCourse', back });
		return (
			run.craft.position.x !== before.craft.position.x ||
			run.craft.position.z !== before.craft.position.z
		);
	};
type Steer = (pilot: Pilot | null) => FootIntent | null;
/**
 * A headless check's hand on the stick (tools): it steers the pilot instead of
 * the devices. Dev and `vite build --mode test` only: production drops it.
 */
function footSteer(pilot: Pilot | null): FootIntent | null {
	if (import.meta.env.MODE === 'production') return null;
	return (globalThis as { __robotechFootSteer?: Steer }).__robotechFootSteer?.(pilot) ?? null;
}
/**
 * A capture's hand on the song (#761, tools): every foe held by Minmei's
 * song, where it stands or, given `ahead` (m), lined up that far before the
 * machine, for a shot of its note. Dev and `vite build --mode test` only:
 * production never sets it.
 */
if (import.meta.env.MODE !== 'production')
	(globalThis as { __robotechTransfix?: (ahead?: number) => number }).__robotechTransfix = (
		ahead
	) => {
		actOn({ kind: 'transfix', ahead: ahead ?? null });
		return allFoes(run).filter(songNoted).length;
	};
/** Minmei's cassette's cutscene (#450, #4582): its camera while it runs for this player, else null. */
function cassetteShot(alpha: number) {
	return cassetteShotView(run, alpha, rules.cassette?.tuning);
}
/**
 * A raid's cutscene (#834): its camera while it runs, else null. It watches
 * the new hole, then follows the wave's lead down (core/waves/raid raidView).
 */
function raidShot(alpha: number) {
	// A world that plays no cut scenes (#1599): no eye, so no letterbox, no zoom, the HUD kept.
	if (!raidCut(run.raid, rules)) return null;
	const scene = run.raid?.scene;
	const hole = scene && run.raid!.holes[scene.hole];
	if (!scene || !hole) return null;
	const lead = run.lead && {
		x: run.lead.before.x + (run.lead.position.x - run.lead.before.x) * alpha,
		y: run.lead.before.y + (run.lead.position.y - run.lead.before.y) * alpha,
		z: run.lead.before.z + (run.lead.position.z - run.lead.before.z) * alpha
	};
	// The boss's moment (#1471): the eye pushes in on her as she clears the hole (`?bosszoom=off`).
	const moment = bossZoom ? bossMoment(run.lead, FLIGHT, alpha) : null;
	const { eye, target } = raidView(hole, scene.to, lead, scene.ms + alpha * STEP_MS, RAID, moment);
	return shotView(eye, { x: target.x, y: target.y - 4, z: target.z });
}
/**
 * The Destroid's cutscene (#1030): its camera while it runs, else null. Each
 * shot's stand is core/beacon/cutscene cutView's; the impact shot shakes.
 */
function destroidShot(alpha: number) {
	const b = run.beacon;
	const s = b?.phase === 'planted' ? b.strike : null;
	const cut = rules.beacon?.cut;
	if (!s?.cut || !b?.planted || !cut) return null;
	const clock = run.clock + alpha * STEP_MS;
	const v = cutView(s, b.planted.at, clock, cut.tuning, rules.beacon!.tuning);
	if (!v) return null;
	const shot = shotView(v.eye, { x: v.target.x, y: v.target.y - 4, z: v.target.z });
	return cutShot(s, clock, cut.tuning, rules.beacon!.tuning) === 'impact'
		? graze.shake(shot)
		: shot;
}
/**
 * The punch-in cut (#1483): its camera while it runs, else null. Inside the
 * room behind the doll, looking out at the window (core/guardian/windowCut).
 */
function windowShot(alpha: number) {
	const v = windowCutView(run.windowCut, run.clock + alpha * STEP_MS);
	return v ? shotView(v.eye, { x: v.target.x, y: v.target.y - 4, z: v.target.z }) : null;
}
/** The near plane the lens was last given (core/camera/lens). */
let lensAt: number = CAMERA_NEAR;
// Window dolls (#1483): their glints and the doll in the fist, each frame (render/city/windowGlint.wire).
const windowGlint = wireWindowGlint({
	scene: game.scene,
	run: () => run,
	rules: () => rules,
	city: () => cityHere(),
	fist: () => game.fist(),
	pixelAngle
});
// Scrap on Earth (#3438): what shines, what flies to the pilot, and the count (render/city/scrap.wire).
const scrap = wireScrap({
	scene: game.scene,
	run: () => run,
	rules: () => rules,
	meters: document.querySelector<HTMLElement>('#meters'),
	say: (word, to) => {
		if (announce) pickupWord?.show(word, to);
	}
});
let depotView: DepotView | null = null;
/** The kit hangs from the pilot's right fist (#862); `?carrypose=off`, at the side as #446 had it. */
const carryPose = pickCarryPose(search);
/** Who carries the kit this frame: from the fist the stage drew, hidden with the pilot (a lift ride). */
function carrierNow(pilot: typeof run.foot, toolkit: boolean): Carrier | null {
	if (!pilot || !toolkit) return null;
	const at = { ...pilot.position, facing: pilot.facing };
	// In the MIA guard (#1102) the fists are up before the helmet: what was held is let fall beside the pilot.
	if (!carryPose || !footStage || footStage.guard > 0) return at;
	const grip = footStage.grip;
	return grip ? { ...at, grip } : null;
}
// The repair kit (#620): while one is carried, its drawing and name in the
// disc's row over the panel, on foot too. `?kithud=off` is its kill switch;
// `?kitshow=1` shows it for a capture.
const kitEl = pickKitHud(search) ? document.querySelector<HTMLElement>('#kit') : null;
const kitMark = createDiscMark(kitEl);
const kitShow = kitForced(search);
// The repair radial (#754): centred, round the Use key's letter; `?repairhud=old`
// brings back #446's plain ring.
const repairHud = pickRepairHud(search);
const repairRing = bindRepairRing(
	repairHud === 'old' ? document.querySelector<SVGElement>('#repair-ring') : null
);
// In the new scheme (#920) the same element is the Use prompt, whatever `?repairhud` says.
const repairRadialEl = document.querySelector<HTMLElement>('#repair-radial');
const repairRadial = bindRepairRadial(
	repairHud === 'radial' || useScheme === 'new' ? repairRadialEl : null
);
// On touch the prompt is the button (#920): a tap, or a hold to repair, as the key.
const usePresses =
	useScheme === 'new' && repairRadialEl && !chips ? bindExitPresses(repairRadialEl, input) : null;
// Input prompts (#1480): the hold's chip under the tap's, and both chips press as the key.
const useHoldEl = document.querySelector<HTMLElement>('#use-hold');
const useHold = bindRepairRadial(chips ? useHoldEl : null);
let centreChips: ChipView[] = [];
const useChipPresses = {
	press: () => input.pressExit(),
	hold: (on: boolean) => input.holdExit(on)
};
const chipPresses = !chips
	? []
	: [
			repairRadialEl &&
				bindChipPresses(repairRadialEl, () => centreChips[0]?.role ?? 'none', useChipPresses),
			useHoldEl && bindChipPresses(useHoldEl, () => centreChips[1]?.role ?? 'none', useChipPresses)
		];
/** The Use prompt was up last frame (#920): hidden, it lets go of a finger it holds. */
let useShown = false;
/** David's repair sound (#754), fetched the first time a repair is on offer. */
let repairAudio: RepairAudio | null = null;
let repairAudioAsked = false;
/** The hold can repair now (#754): the on-foot hint names it. */
let repairOffered = false;
/** Repair (#446), each frame: the depots' fittings, the toolkit carried, the radial. */
function depotFrame(eye: Vec3, live: boolean) {
	const kit = cityHere()?.depots ?? null;
	const r = run.repair;
	const ended = msSinceEnd(run) !== null || runSoundEnded(run, rules) || earthEnding.open;
	if (!kit || !r || !rules.repair) {
		kitMark.update(kitShown(false, { ended, forced: kitShow }));
		repairRing.show(null);
		if (useScheme === 'old') repairRadial.show(null);
		repairAudio?.frame(false, 0);
		repairOffered = false;
		return;
	}
	depotView ??= kit.view();
	const ruins = ruinsNow()?.ruins ?? null;
	const pilot = run.foot;
	// A rack holds one kit (#925): empty while its kit is in hand or lying dropped.
	const out = racksOut(run);
	// The economy's countdown (#1616, #2177): brighten every depot's blue beacon during the break.
	const bright = pickBreakBeacon(location.search) && (countdownLeft(run, rules) ?? 0) > 0;
	depotView?.frame(
		(id) => !(ruins?.fallen(id) ?? false),
		carrierNow(pilot, r.toolkit),
		eye,
		lyingOf('kit'),
		(id) => !out.includes(id),
		bright
	);
	kitMark.update(kitShown(r.toolkit, { ended, forced: kitShow }));
	const offered = live && repairNow(run, rules) === 'repair';
	// The shared hold's ring (#1764): drawn from core's one hold record.
	const fill = holdProgress(activeHold(run, rules));
	// Held beside the damaged Veritech with a kit: the ring fills and the sound plays.
	const held = offered && useHeld() && !run.cells?.deaf;
	repairOffered = offered;
	repairRing.show(offered ? fill : null);
	// The new scheme's prompt (#920) is drawn with the other Use actions, in useFrame.
	if (useScheme === 'old')
		repairRadial.show(offered ? { fill, held, key: repairKey(input.device) } : null);
	if (offered && !repairAudioAsked) {
		repairAudioAsked = true;
		void import('./ui/repairAudio')
			.then(({ createRepairAudio }) => {
				repairAudio = createRepairAudio(engineSound);
				repairAudio.warm();
			})
			.catch((error: unknown) => console.error('Repair sound could not load', error));
	}
	repairAudio?.frame(held && fill < 1, r.heldMs);
	if (document.body.dataset['repairSound'] !== String(!!repairAudio?.playing))
		document.body.dataset['repairSound'] = String(!!repairAudio?.playing);
	const said = `${r.toolkit ? 'kit' : ''}:${Math.round(repairFill(r) * 100)}`;
	if (document.body.dataset['toolkit'] !== said) document.body.dataset['toolkit'] = said;
}
/**
 * The items of `kind` put down in the street this run (#918, core/hand): where
 * each lies. In its last 10 s before it goes home it blinks (#924): off-beats are left out.
 */
function lyingOf(kind: HeldKind) {
	return (run.hand?.dropped ?? [])
		.filter(
			(d) =>
				d.item.kind === kind &&
				shownAt(d, run.clock, homeStands(run, rules, d.item), rules.hand?.tuning)
		)
		.map((d) => ({
			x: d.at.x,
			y: d.at.y,
			z: d.at.z,
			yaw: d.yaw,
			// Off a Flower of Life (#3227).
			...(d.item.kind === 'cell' && d.item.pod ? { pod: true } : {})
		}));
}
/** Minmei's tape out of its shop (#918): in the pilot's fist, or where it was put down; else null. */
function looseTape() {
	const c = run.cassette;
	if (c?.phase === 'dropped') return lyingOf('tape')[0] ?? null;
	// In another player's hand (#3037) it is drawn with them (render/mp/remoteHeld).
	if (!carriedHere(c)) return null;
	const carrier = carrierNow(run.foot, true);
	return carrier ? carriedTape(carrier) : null;
}
let tramAudio: TramAudio | null = null;
let tramAudioAsked = false;
/** The trains as last heard (#1016): each frame's against the last, for the chimes. */
let tramHeard: readonly TramState[] = [];
/**
 * The trams' sounds (#1016), each frame: each moving train's running loop
 * from where it is, and David's chime from a train arriving or, its doors
 * starting to close, leaving.
 */
function tramSoundFrame(ear: Ear | null, live: boolean) {
	const view = cityHere()?.view;
	const line = cityHere()?.layout.levels?.tram ?? null;
	const states = live && view?.trams ? view.trams() : [];
	if (!line || !states.length) {
		tramAudio?.frame([], TRAM.speed, null);
		tramHeard = [];
		return;
	}
	const heard = states.map((s, k) => ({
		at: { x: s.x, y: line.y + 2, z: trackZ(line, k as Track) },
		speed: s.v
	}));
	if (!tramAudioAsked) {
		tramAudioAsked = true;
		void import('./ui/tramAudio')
			.then(({ createTramAudio }) => {
				tramAudio = createTramAudio(engineSound);
			})
			.catch((error: unknown) => console.error('The tram sound could not load', error));
	}
	tramAudio?.frame(heard, TRAM.speed, ear);
	// Each train's place, speed and doors, and its voices, for a headless check.
	const said = `${states.map((s) => `${s.x.toFixed(1)}:${s.v.toFixed(2)}:${s.doors.toFixed(2)}`).join('|')}:${tramAudio?.playing ?? 0}`;
	if (document.body.dataset['trams'] !== said) document.body.dataset['trams'] = said;
	states.forEach((s, k) => {
		const was = tramHeard[k];
		if (!was || !ear || !tramEvent(was, s)) return;
		const at = heard[k]!.at;
		const d = Math.hypot(at.x - ear.eye.x, at.y - ear.eye.y, at.z - ear.eye.z);
		engineSound.film.tramChime(tramChimeFalloff(d), tramChimePan(at, ear));
	});
	tramHeard = states;
}
/** The opening on Earth (#2913): its camera, and the light of an Invid's eye. With the rules' first frame, so it is in before the card lifts. */
const openingWire =
	onEarth && rules.opening
		? await import('./render/opening.wire')
				.then(({ wireOpening }) => wireOpening(game.scene))
				.catch((error: unknown) => failLoad('The opening could not load. Reload to retry.', error))
		: null;
/**
 * The Invid pose viewer (#4054, `?invidpose=`, debug only; `view`): bodies of its own in
 * the street, in before the first frame so a capture is the same each time. It is given no
 * run and no rules, and without its word nothing of it is fetched.
 */
const posed = onEarth ? pickInvidPose(search) : null;
const posedTown = posed && cityHere();
poseViewer = posedTown
	? await import('./render/invidPoses')
			.then(({ createPoseViewer }) => {
				const { layout, sim } = posedTown;
				const { x, z } = sim.spawn.position;
				const start = { x, z, heading: Math.PI / 2 };
				const town = { start, seed: layout.seed, search, lowPower: isLowPower() };
				return createPoseViewer(game.scene, town, posed);
			})
			.catch((error: unknown) => {
				console.error('The Invid pose viewer could not load', error);
				return null;
			})
	: null;
/** The Earth town's Scouts drawn (#2895), once their view is in. */
let scoutView: ScoutView | null = null;
// `?shotinvid=off` (#4089, capture only; `view`): the Scouts fight unseen, for a picture with no Invid in it.
if (onEarth && new URLSearchParams(search).get('shotinvid') !== 'off')
	void import('./render/city/scoutView')
		.then(({ createScoutView }) => (scoutView = createScoutView(game.scene)))
		.catch((error: unknown) => console.error('The Scout could not be drawn', error));
/** ...and its Soldiers (#3424), where any may come. */
let soldierView: SoldierView | null = null;
if (onEarth && rules.scouts?.soldiers)
	void import('./render/city/soldierView')
		.then(({ createSoldierView }) => (soldierView = createSoldierView(game.scene)))
		.catch((error: unknown) => console.error('The Soldier could not be drawn', error));
/** ...and its Shock Troopers (#3425), and the ground over them. */
let trooperView: ShockTrooperView | null = null;
let ridgeView: RidgeView | null = null;
if (onEarth && rules.scouts?.troopers) {
	const lowPower = isLowPower();
	void import('./render/city/shockTrooperView')
		.then(
			({ createShockTrooperView }) =>
				(trooperView = createShockTrooperView(game.scene, { lowPower }))
		)
		.catch((error: unknown) => console.error('The Shock Trooper could not be drawn', error));
	void import('./render/city/ridgeView')
		.then(({ createRidgeView }) => (ridgeView = createRidgeView(game.scene, { lowPower })))
		.catch((error: unknown) => console.error('Its ridge could not be drawn', error));
}
/** ...and its Enforcer (#3426). */
let enforcerView: EnforcerView | null = null;
if (onEarth && rules.scouts?.enforcers)
	void import('./render/city/enforcerView')
		.then(({ createEnforcerView }) => (enforcerView = createEnforcerView(game.scene)))
		.catch((error: unknown) => console.error('The Enforcer could not be drawn', error));
/** The sign over the one the Regis speaks through (#3916). */
let regisView: RegisView | null = null;
if (onEarth && rules.scouts?.regis)
	void import('./render/city/regisView')
		.then(({ createRegisView }) => (regisView = createRegisView(game.scene)))
		.catch((error: unknown) => console.error('The Regis’s sign could not be drawn', error));
/** ...and its Royal Command Battloids (#3432), with their missiles. */
let royalView: RoyalView | null = null;
if (onEarth && rules.scouts?.royals)
	void import('./render/city/royalView')
		.then(({ createRoyalView }) => (royalView = createRoyalView(game.scene)))
		.catch((error: unknown) =>
			console.error('The Royal Command Battloid could not be drawn', error)
		);
/** Who carries what Earth's pilot holds, if `held`: nobody from the saddle. */
const inFist = (held: boolean) => (run.drive ? null : carrierNow(run.foot, held));
/** The Earth town's mines (#2901): lying, planted, and the one in the pilot's fist. */
let mineView: MineView | null = null;
if (onEarth)
	void import('./render/city/mineView')
		.then(({ createMineView }) => (mineView = createMineView(game.scene)))
		.catch((error: unknown) => console.error('The mines could not be drawn', error));
function mineFrame(eye: Vec3) {
	const m = run.mines;
	if (!mineView || !m) return;
	const mines: MineShown[] = [
		...lyingOf('mine'),
		...m.set.map((mine) => ({
			...mine.at,
			yaw: mine.yaw,
			lit: mineArmed(mine, run.clock, rules.mines?.tuning)
		}))
	];
	// The one just set, on its way down in the hand (#4083).
	if (handItems && footStage?.hands?.how === 'mine' && m.set.length)
		mines.push(handItems.mineFrom(mines.pop()!, footStage.hands, mineView));
	const carrier = inFist(m.held);
	if (carrier) mines.push(mineView.carried(carrier));
	mineView.frame(mines, eye);
	// What is in hand and what is planted, for a headless check.
	const said = `${m.held ? 'held' : ''}:${m.set.length}`;
	if (document.body.dataset['mines'] !== said) document.body.dataset['mines'] = said;
}
/** The Earth town's cells of Protoculture (#2897): lying about, on the pilot's belt, and a pod in their fist; and the loose droplets (#3436). */
let cellView: CellView | null = null;
let dropletView: DropletView | null = null;
/** What is in the hands while they do a job (#4083): where each thing is drawn. */
let handItems: typeof import('./render/city/handItems') | null = null;
let throwsFrom: ReturnType<typeof import('./render/city/handItems').createHandThrows> | null = null;
let dropletsSaid: NonNullable<typeof run.cells>['droplets'];
let beltCells: typeof import('./render/city/cellView').beltCells = () => [];
let beadsShown: typeof import('./render/city/dropletView').beadsShown = () => [];
let flownTo: typeof import('./render/city/dropletView').flownTo = (f) => f.at;
if (onEarth)
	void Promise.all([
		import('./render/city/cellView'),
		import('./render/city/dropletView'),
		import('./render/city/handItems')
	])
		.then(([cell, droplet, items]) => {
			({ beltCells } = cell);
			handItems = items;
			throwsFrom = items.createHandThrows();
			({ beadsShown, flownTo } = droplet);
			dropletView = droplet.createDropletView(game.scene);
			cellView = cell.createCellView(game.scene);
		})
		.catch((error: unknown) => console.error('The cells could not be drawn', error));
function cellFrame(eye: Vec3, alpha: number) {
	if (!cellView || !run.cells) return;
	const { thrown } = cellView;
	// Those thrown (#2900): flying, calling or spent.
	const hands = footStage?.hands ?? null;
	const now = run.clock - STEP_MS + alpha * STEP_MS;
	const loose = (run.cells.thrown ?? []).map((c) => {
		const shown = thrown(c, run.clock, alpha);
		return throwsFrom?.from(shown, c, now, hands) ?? shown;
	});
	const cells: CellShown[] = [...lyingOf('cell'), ...loose];
	// In the hand (#4083): drawn back to be thrown, or held over the tank.
	const inHand = handItems?.canisterIn(hands) ?? null;
	const carrier = inHand ? null : inFist(!!run.cells.pod);
	if (inHand) cells.push(run.cells.pod ? { ...inHand, pod: true } : inHand);
	if (carrier) cells.push({ ...cellView.carried(carrier), pod: true });
	// What is on their belt (#3436), on foot, in the saddle and in armour.
	const { belt, droplets, flying = [] } = run.cells;
	const worn = run.drive
		? cityHere()?.drive?.hips(run.drive.id)
		: (footStage?.hips ?? cityHere()?.drive?.leavingHips());
	const onBelt = inHand && handItems && !run.cells.pod ? handItems.beltLeft(belt) : belt;
	if (worn && onBelt > 0) cells.push(...beltCells(onBelt, worn));
	// ...and on its way to them.
	for (const f of flying) {
		if (f.downAt !== undefined) continue;
		cells.push({ ...flownTo(f, alpha), yaw: 0, tip: ((run.clock - f.since) / 1000) * 12 });
	}
	// Stolen canisters carried in plain sight by Invid hangar thieves (#4369).
	for (const s of run.scouts ?? []) {
		const stolen = thiefCanAt(s, alpha);
		if (stolen) cells.push({ ...stolen, lit: 1, scale: 2.2 });
	}
	dropletView?.frame(beadsShown(droplets, flying, run.clock, alpha), eye);
	cellView.frame(cells, eye);
	// The tank, whether a pod is in hand, what is on the belt and how many droplets lie about, for a headless check.
	const said = `${run.tank?.level.toFixed(1)}:${run.cells.pod ? 'pod' : ''}:${belt.toFixed(1)}:${droplets?.length ?? 0}`;
	// ...where those droplets are, as they come and go.
	if (droplets !== dropletsSaid) {
		dropletsSaid = droplets;
		document.body.dataset['droplets'] = (droplets ?? [])
			.map(({ at }) => `${at.x.toFixed(1)},${at.z.toFixed(1)}`)
			.join('|');
	}
	// ...and what each one thrown is at.
	const decoys = loose.map(({ lit }) => (lit === undefined ? 'flying' : lit ? 'calling' : 'spent'));
	if (decoys.length || document.body.dataset['decoy'])
		document.body.dataset['decoy'] = decoys.join(' ');
	if (document.body.dataset['tank'] !== said) document.body.dataset['tank'] = said;
}
/** The Earth town's Flowers of Life (#3227), each leaning to the nearest pilot or Invid by it (#3228), and heard as they turn. */
function flowerFrame(eye: Vec3, ear: Ear | null, live: boolean, clock: number) {
	const flowers = cityHere()?.flowers;
	if (!flowers) return;
	const invid = (run.scouts ?? []).filter((s) => s.health.left > 0);
	const warm = [bodyAt(run), ...invid.map((s) => s.position)];
	flowers.frame(run.flowers, run.cells?.pull, clock, eye, warm);
	rustle.frameTurning(live && ear ? flowers.turning() : null, ear);
}
let strikeView: StrikeView | null = null;
/** The cutscene's rounds (#1030): times their size, and the beads trailing each, this many ms apart. Taste guess. */
const CUT_TRACER = { size: 3, beads: 6, everyMs: 45 } as const;
/** The Destroid's smoking barrels (#1030): the hull smoke (#441) from each muzzle in turn, its own pool. */
let gunSmoke: {
	puffs: ReturnType<typeof createPuffs>;
	view: ReturnType<typeof createSmokeView>;
} | null = null;
const GUN_SMOKE_MS = 70;
const gunSmokeSpacing = createSpacing(GUN_SMOKE_MS);
let gunSmokeTurn = 0;
/** A cutscene holds the player now (#834, #1030): a press or a tap skips it. */
let cutPlaying = false;
let cutSkip = false;
let beaconAudio: BeaconAudio | null = null;
let beaconAudioAsked = false;
/**
 * The targeting beacon and the Destroid strike (#927), each frame: the beacon
 * on its shelf, lying, in the fist or planted, its lamp; the Destroid on its
 * stride; the rounds in flight; the marks; and the beacon's pulse, from the
 * planted beacon or quieter from the pilot carrying it.
 */
function beaconFrame(eye: Vec3, ear: Ear | null, live: boolean, alpha: number) {
	const b = run.beacon;
	const br = rules.beacon;
	if (!b || !br) {
		strikeView?.frame({
			eye,
			ms: 0,
			beacons: [],
			lamp: null,
			destroid: null,
			rounds: [],
			marks: [],
			hatch: null
		});
		beaconAudio?.frame(null, false, null);
		if (document.body.dataset['beacon'] !== undefined) delete document.body.dataset['beacon'];
		return;
	}
	strikeView ??= createStrikeViewNow();
	const clock = run.clock + alpha * STEP_MS;
	const beacons: BeaconShown[] = [];
	if (b.phase === 'shelf') beacons.push({ ...br.site.at, yaw: br.site.yaw });
	for (const d of lyingOf('beacon')) beacons.push(d);
	// In this pilot's hand, not another player's (#3037).
	const carried = carriedHere(b);
	const carrier = carried ? carrierNow(run.foot, true) : null;
	if (carrier) beacons.push(carriedBeacon(carrier));
	const planted = b.planted && (b.phase === 'planted' || b.phase === 'spent') ? b.planted : null;
	if (planted) {
		// On its way down in the hand of whoever plants it (#4083), this pilot or another player's.
		const own = footStage?.hands;
		const mine = planted.by === undefined || planted.by === run.you;
		const by = mine
			? own?.how === 'beacon' && { ...own, grip: own.palm.at }
			: run.clock - planted.clock < 2000 && mpTabs?.planting();
		if (!by || by.ms >= 0) beacons.push(beaconFrom(planted.at, by || null));
	}
	const s = b.phase === 'planted' ? b.strike : null;
	const ct = br.cut?.tuning;
	const pose = s && planted ? strikePose(s, planted.at, clock, ct, br.tuning) : null;
	// The cutscene's hatch (#1030), and the Monster's barrels smoking from its first round until it is down.
	const hatch = s && ct ? hatchAt(s, clock, ct, br.tuning) : null;
	if (s?.cut && pose && ct && live) {
		const k = cutTimes(s, ct, br.tuning);
		if (
			s.rounds.length &&
			run.clock >= k.fire &&
			run.clock < k.lowered &&
			gunSmokeSpacing.due(0, run.clock)
		) {
			gunSmoke ??= (() => {
				const puffs = createPuffs(isLowPower() ? HULL_SMOKE_LOW_POWER : HULL_SMOKE);
				return { puffs, view: createSmokeView(game.scene, puffs) };
			})();
			const muzzles = cutMuzzles(pose);
			const m = muzzles[gunSmokeTurn++ % muzzles.length]!;
			gunSmoke.puffs.last = null;
			emitPuff(gunSmoke.puffs, m, run.clock);
		}
	}
	// In the cutscene (#1030) the rounds glow larger, each trailing tracer beads, to be seen across the city.
	const trail = s?.cut ? CUT_TRACER : null;
	const rounds = (s?.rounds ?? [])
		.filter((r) => r.launchAt <= clock && clock < r.landAt)
		.flatMap((r) => {
			const beads = trail ? trail.beads : 0;
			return Array.from({ length: beads + 1 }, (_, k) => {
				const when = Math.max(r.launchAt, clock - k * (trail?.everyMs ?? 0));
				const at = roundAt(r, when);
				const next = roundAt(r, when + 16);
				return {
					kind: k ? ('shell' as const) : r.kind,
					at,
					heading: { x: next.x - at.x, y: next.y - at.y, z: next.z - at.z },
					size: trail ? trail.size * (1 - k / (beads + 1)) : 1
				};
			});
		});
	const marks =
		b.phase === 'planted'
			? b.marked.flatMap((id) => {
					const f = foeById(run, id);
					return leadAlive(f) ? [f.position] : [];
				})
			: [];
	strikeView?.frame({
		eye,
		ms: performance.now(),
		beacons,
		lamp: b.phase === 'planted' && planted ? planted.at : null,
		destroid: pose ? { pose, gait: destroidGait(pose, br.tuning) } : null,
		rounds,
		marks,
		hatch
	});
	if (!beaconAudioAsked && (b.phase === 'carried' || b.phase === 'planted')) {
		beaconAudioAsked = true;
		void import('./ui/beaconAudio')
			.then(({ createBeaconAudio }) => {
				beaconAudio = createBeaconAudio(engineSound);
			})
			.catch((error: unknown) => console.error('The beacon sound could not load', error));
	}
	const sounding = live && (b.phase === 'planted' || (carried && !!run.foot));
	const from = b.phase === 'planted' && planted ? planted.at : (run.foot?.position ?? null);
	beaconAudio?.frame(sounding ? from : null, carried, ear);
	const drawn = strikeView?.stats().triangles ?? 0;
	const said = `${b.phase}:${b.marked.length}:${s?.landed ?? 0}:${pose ? 'out' : ''}:${beaconAudio?.playing ? 'pulse' : ''}:${drawn}`;
	if (document.body.dataset['beacon'] !== said) document.body.dataset['beacon'] = said;
}
/** The strike's view (#927), in the scene the city draws in. */
function createStrikeViewNow(): StrikeView | null {
	if (!strikeViewMod) {
		void askStrikeView();
		return null;
	}
	return strikeViewMod.createStrikeView(game.scene);
}
/** Its code, asked for once; a join waits for it (#3221). Never rejects. */
function askStrikeView(): Promise<void> {
	return (strikeViewAsked ??= import('./render/city/strikeView')
		.then((m) => void (strikeViewMod = m))
		.catch((error: unknown) => console.error('The strike view could not load', error)));
}
let strikeViewMod: typeof import('./render/city/strikeView') | null = null;
let strikeViewAsked: Promise<void> | null = null;
let cassetteView: CassetteView | null = null;
/**
 * Where the targeting beacon's mark sits while flying (#998): a little over
 * it on its shelf, lying where it was dropped, or planted on its roof; null
 * carried, spent, or with no beacon.
 */
function beaconPoint(): Vec3 | null {
	const b = run.beacon;
	const at =
		b?.phase === 'shelf'
			? (rules.beacon?.site.at ?? null)
			: b?.phase === 'dropped'
				? (lyingOf('beacon')[0] ?? null)
				: b?.phase === 'planted'
					? (b.planted?.at ?? null)
					: null;
	return at ? { x: at.x, y: at.y + 6, z: at.z } : null;
}
/**
 * Where a shop's mark sits while flying (#690): over its billboard, or over
 * its door without one. With three of each (#1482), the nearest to `from` of
 * those still open: a record store with its disc, a standing boombox.
 * Taste call (taste:ui): one mark per kind, the nearest, a guess.
 */
function shopPoint(
	kind: Exclude<ShopMarkKind, 'beacon'>,
	sites: CassetteSites,
	boards: readonly ShopBoard[],
	c: Cassette | null | undefined,
	from: Vec3
): Vec3 | null {
	const disc = kind === 'disc';
	const open = (disc ? sites.stores : sites.stereos).filter((_, i) =>
		disc ? !!c?.stores[i]?.disc : !!c?.stereos[i]?.standing
	);
	let shop: Shop | null = null;
	let gap = Infinity;
	for (const o of open) {
		const d = Math.hypot(o.at.x - from.x, o.at.z - from.z);
		if (d < gap) {
			gap = d;
			shop = o;
		}
	}
	if (!shop) return null;
	const b = boards.find((x) => x.building === shop.building);
	// Just over its top edge, clear of its lettering.
	if (b) return { x: b.x, y: b.y + b.height + 4, z: b.z };
	return { x: shop.at.x, y: shop.at.y + 6, z: shop.at.z };
}
/** Where the song was last heard from (#1482): the boombox that played it last. */
let songFrom: Vec3 | null = null;
const radioShow = pickRadioShow(search);
let cassetteAudio: CassetteAudio | null = null;
let cassetteAudioAsked = false;
/** Core said the song played out in full (#1969), not cut off: the next frame fades it out (#3581). */
let discSongEnded = false;
/** The disc just went into the boombox (#881): its click plays at the next frame, heard from the camera. */
let discInserted = false;
// Minmei's disc (#548, #555): while it is carried, its drawing and name just
// above the instruments' panel, on foot too. `?dischud=off` is its kill
// switch; `?discshow=1` shows it for a capture.
const discEl = pickDiscHud(search) ? document.querySelector<HTMLElement>('#disc') : null;
const discMark = createDiscMark(discEl);
// A headless capture's hand (tools only, #840): a pickup's word, raised as its pickup raises it;
// `full:<kind>` a full supply's word (#868).
(
	globalThis as {
		__robotechSay?: (what: SupplyKind | 'disc' | 'kit' | `full:${SupplyKind}`) => void;
	}
).__robotechSay = (what) => {
	if (what === 'disc') sayMarked(DISC_NAME, discMark, discEl);
	else if (what === 'kit') sayMarked(KIT_WORD, kitMark, kitEl);
	else if (what.startsWith('full:')) pickupWord?.full(FULL_WORD[what.slice(5) as SupplyKind]);
	else if (announce) saySupply(what as SupplyKind);
};
const discShow = discForced(search);
const instrumentsPanel = document.querySelector<HTMLElement>('#instruments');
if ((discEl || kitEl) && instrumentsPanel)
	trackPanelHeight(instrumentsPanel, document.documentElement);
/** Minmei's cassette (#450), each frame: the tape, the stereo and the signs, the song, the tape in hand. How loud its song is heard. */
function cassetteFrame(eye: Vec3, ear: Ear | null, live: boolean): number {
	const c = run.cassette;
	const kit = cityHere()?.cassette ?? null;
	const sites = rules.cassette?.sites ?? null;
	const ended = msSinceEnd(run) !== null || runSoundEnded(run, rules) || earthEnding.open;
	kit?.show(c && sites ? c : null);
	if (!c || !kit || !sites) {
		discMark.update(discShown(null, { ended, forced: discShow }));
		return 0;
	}
	cassetteView ??= kit.view();
	// A shop's building fallen (#531): its fittings and signs go with it.
	const ruins = ruinsNow();
	// Destroyed, the stereo stays, dark and smoking (#787): `played` tells a destroyed one from one never played.
	// `?radioshow=` (capture only) draws it destroyed or playing whatever the tape does.
	// The tape in the hand or on the ground (#918) is drawn where it is.
	const shown = cassetteShown(c);
	cassetteView?.frame(
		radioShow ? { ...shown, stereos: shown.stereos.map(() => radioShow.phase) } : shown,
		eye,
		ruins ? (id) => ruins.ruins.fallen(id) : undefined,
		run.clock,
		looseTape()
	);
	// The shops' rooftop billboards (#690), each gone with its building.
	const boards = kit.boardView();
	boards?.frame(ruins ? (id) => ruins.ruins.fallen(id) : undefined);
	const boardsSaid = boards ? String(boards.stats().drawCalls) : '';
	if ((document.body.dataset['shopBoards'] ?? '') !== boardsSaid)
		document.body.dataset['shopBoards'] = boardsSaid;
	// What it drew, for a headless check.
	const drawn = cassetteView?.stats();
	const said = drawn ? `${drawn.drawCalls}:${drawn.triangles}` : '';
	if (document.body.dataset['cassetteDrawn'] !== said)
		document.body.dataset['cassetteDrawn'] = said;
	// Another player's disc (#3037) is not in this one's hand.
	const inHand = c.phase !== 'carried' || carriedHere(c);
	discMark.update(discShown(inHand ? c.phase : null, { ended, forced: discShow }));
	// David's recording (#569): fetched once the tape is picked up, never at boot.
	if (!cassetteAudioAsked && (c.phase === 'carried' || c.phase === 'playing')) {
		cassetteAudioAsked = true;
		void import('./ui/cassetteAudio')
			.then(({ createCassetteAudio }) => {
				const discUrl = customMusic.urlFor('disc');
				cassetteAudio = createCassetteAudio(engineSound, {
					verb: songVerbOn,
					...(discUrl
						? {
								override: {
									url: discUrl,
									onBroken: () => customMusic.reportUnplayable('disc')
								}
							}
						: {})
				});
			})
			.catch((error: unknown) => console.error("Minmei's cassette could not load", error));
	}
	// The disc going in (#881): David's click once, at the boombox; the song starts when it ends.
	// The boombox playing (#1482), else the one that played last, else the first.
	const playing = playingStereo(c, sites);
	songFrom = playing?.at ?? songFrom ?? sites.stereos[0]?.at ?? null;
	const mia = run.death.mia !== null;
	if (discInserted && songFrom) {
		discInserted = false;
		if (live && !mia) {
			const click = insertVoice(songFrom, ear);
			engineSound.film.discInsert(click.scale, click.pan);
		}
	}
	const playingNow = live && songOn(c, run.clock);
	const heard =
		(songFrom && cassetteAudio?.frame(songFrom, playingNow, ear, discSongEnded, mia)) ?? 0;
	discSongEnded = false;
	return heard;
}
/** The thumb buttons that show their key (#920 item 7). */
const keyedButtons = {
	transform: transformButton,
	battloid: battloidButton,
	fire: fireButton,
	missile: document.querySelector<HTMLButtonElement>('#missile'),
	hop: document.querySelector<HTMLButtonElement>('#hop'),
	drop: document.querySelector<HTMLButtonElement>('#drop'),
	exit: document.querySelector<HTMLButtonElement>('#exit'),
	drive: document.querySelector<HTMLButtonElement>('#drive')
};
/** What the Alpha Fighter's repair still asks for (#4362), for its prompt. */
/** Whether the player is in the Alpha Fighter (#4473). */
const inAlphaNow = () => !!rules.alphaHangar?.flight.inAlpha(run);
/** The level of its guns for whoever is in it (#4368), else 0. */
const alphaGuns = () => (inAlphaNow() ? (run.alphaHangar?.levels?.guns ?? 0) : 0);
/** The Alpha out of its stall, as it is drawn: the player's own where their frame has it, anybody else's or nobody's where it is. */
function flownJet(pose: FlightState, thrust: number): FlownJet | null {
	const flight = rules.alphaHangar?.flight;
	if (!flight) return null;
	if (flight.inAlpha(run)) {
		const { position, orientation } = pose;
		const burn = run.alphaFlight!.phase === 'stall' ? 0.42 : 0.6 + 0.4 * Math.min(1, thrust);
		return { position, orientation, gear: run.gear?.extension ?? 1, burn };
	}
	const jet = flight.elsewhere(run.alphaHangar, youOf(run));
	if (!jet || jet.home) return null;
	const flies = jet.by !== undefined;
	return { ...jet, gear: flies ? 0 : 1, burn: flies ? 0.9 : 0.1 };
}
/** What the Alpha's pilot has to be told (#4473): to turn back, or that its tank is dry. */
function alphaWords(): string | null {
	const flight = rules.alphaHangar?.flight;
	const left = flight?.backIn(run) ?? null;
	if (left !== null) return `Return to the area · ${Math.ceil(left)}`;
	if (flight?.stormbound(run)) return 'No getting out in the storm';
	return flight?.fuelOf(run) === 0 ? 'Protoculture empty · Land at the hangar' : null;
}
/** Over the storm (#4473): in the air there is none, so it is drawn for an eye that much nearer town. */
function stormEye(eye: Vec3): Vec3 {
	const up = inAlphaNow() ? smoothstep(25, 90, eye.y) : 0;
	const out = Math.hypot(eye.x, eye.z);
	if (!up || out < CLEAR_OF_STORM) return eye;
	const k = 1 + (CLEAR_OF_STORM / out - 1) * up;
	return { x: eye.x * k, y: eye.y, z: eye.z * k };
}
const CLEAR_OF_STORM = 500;
/** How much further one sees from up there: as far as the town is to be read from. */
const skyClear = (eye: Vec3): number => (inAlphaNow() ? 1 + Math.max(0, eye.y - 40) / 150 : 1);
const mendPriceNow = () => rules.alphaHangar?.code.hangarOfferPrice(run.alphaHangar) ?? null;
/** ...and what its parts would cost to make better, out of the canisters stored by it (#4368). */
const pileNow = () => {
	const code = rules.alphaHangar?.code;
	return code ? { stored: code.pileCans(run.alphaHangar), part: code.partNow(run, rules) } : null;
};
/**
 * The Use prompt (#920), each frame in the new scheme: the glyph, what a press
 * does, and the ring while the repair's hold fills; the thumb buttons' keys.
 */
function useFrame(
	offer: ExitOffer,
	fighter: boolean,
	drive: DriveOffer = null,
	armour = false,
	live = true
) {
	// The shared hold's ring (#1764): the repair's, the lift's or the beacon's, from core's one hold record,
	// the lift's and the beacon's over the press too (#1842, #1868: the press's share before `held`).
	// A Use still down from something else (earth/cells `deaf`) is no press toward a hold (#4332).
	const press = run.cells?.deaf ? 0 : pressFill(run.presses?.exit, rules.useAtOnce);
	const fill = holdProgress(pressHold(activeHold(run, rules), press));
	const held = holdOffer(offer) && useHeld();
	const device = hudDevice();
	labelThumbButtons(keyedButtons, device, fighter, armour);
	// The grapple's ring (#2418): the mash's meter, core's grip, the whole grip long.
	// ...and a Shock Trooper's claw's (#4073).
	const mash = live
		? (run.mode?.grip?.fill ?? rules.scouts?.troopers?.struggleOf(run) ?? null)
		: null;
	if (chips) return chipFrame(offer, drive, device, fill, mash);
	const view = useView(offer, device, held, fill, mash, mendPriceNow(), pileNow());
	repairRadial.show(view);
	repairRadialEl?.classList.toggle('tap', !!view && input.device === 'touch');
	repairRadialEl?.classList.toggle('corner', !!view && cornerOffer(offer));
	if (useShown && !view) usePresses?.release();
	useShown = !!view;
}
/**
 * Input prompts' frame (#1480): the centre's chips, top first (a hold under
 * its tap), and Transform's two chips in the column, their words where a tap
 * and a hold take you and the hold's ring filling as it is held.
 */
function chipFrame(
	offer: ExitOffer,
	drive: DriveOffer,
	device: InputDevice,
	fill: number,
	mash: number | null
) {
	const held = useHeld();
	const bike = !!drive && offersBike(run, rules);
	centreChips = useChips(offer, drive, device, held, fill, mash, bike, mendPriceNow(), pileNow());
	const touch = input.device === 'touch';
	const views = [centreChips[0], centreChips[1]];
	[repairRadial, useHold].forEach((radial, i) => {
		const chip = views[i];
		radial.show(chip ? chipRadial(chip) : null);
		if (!chip) chipPresses[i]?.release();
	});
	repairRadialEl?.classList.toggle('tap', !!views[0] && touch);
	useHoldEl?.classList.toggle('tap', !!views[1] && touch);
	// A canister's Throw (#3820) stands in the bottom right, clear of the reticle; its tap chip with it.
	const corner = cornerOffer(offer);
	repairRadialEl?.classList.toggle('corner', !!views[0] && corner);
	repairRadialEl?.classList.toggle('above', !!views[0] && !!views[1] && corner);
	useHoldEl?.classList.toggle('corner', !!views[1] && corner);
	const form = run.mode?.form ?? 'fighter';
	const transformFill = pressFill(run.presses?.transform);
	const chips = transformChips(form, !battloidButton.hidden, device, transformFill);
	// The Cyclone's (#2915) says what it does, not where it goes: it has two forms, not three.
	if (run.drive) chips.tap.word = 'Transform';
	if (transformButton.textContent !== chips.tap.word) transformButton.textContent = chips.tap.word;
	const hold = chips.hold;
	battloidButton.classList.toggle('hold', !!hold);
	if (hold) {
		if (battloidButton.textContent !== hold.word) battloidButton.textContent = hold.word;
		const ring = String(Math.round(hold.fill * 100) / 100);
		if (battloidButton.style.getPropertyValue('--fill') !== ring)
			battloidButton.style.setProperty('--fill', ring);
		battloidButton.classList.toggle('held', hold.fill > 0);
	}
}
/** The Get out / Get in button (#222): which, if either, the run allows now (core/run useOffer). */
function exitOffer(): ExitOffer {
	return useOffer(run, rules);
}
/**
 * The run a replay starts (core/net/start): `back`, straight down through the
 * breach again at the speed it last crossed; else the arrival a capture opens
 * on, or the deck.
 */
function replayStart(back: boolean): RunStart {
	// It draws on from where the run before it stopped (#1980): new supplies, as every retry.
	const draw = run.draw ?? 0;
	// Earth's opening (#2913) once a visit: past it, a new run starts where it left off.
	const opened = rules.opening && !run.opening ? { opened: true as const } : {};
	// Your last wreck (#4018, #4343, earth/lastWreck): what this run leaves the next.
	const wreck = rules.scrap?.code.lastWreck(run, rules);
	const left = wreck ? { wreck } : {};
	if (back) return { from: 'arrival', speed: entrySpeed, stages: spareStage(), draw };
	if (startArriving)
		return { ...arrivalStart([...chaseStages(), ...spareStage(), ...grabStage()]), draw };
	const stages = [...spareStage(), ...alphaStage(), ...grabStage()];
	return { from: 'deck', speed: 0, stages, draw, ...opened, ...left };
}
/**
 * A new pass. `again`, the retry after MIA (#441): straight back down through
 * the ceiling breach of the city it died in, at base bars, with no launch and
 * no space chase. Lost in the chase itself (#2611), it goes again from the deck.
 */
function reset(again = false, inWorld = false) {
	// A shared world starts again for nobody but whoever is MIA in it (#1597, #2434);
	// with waves for nobody: the end of the wave does it, the run then theirs already (`inWorld`, #3032).
	if (!inWorld && sharedWorld && (downed || !run.death.mia)) return;
	// Continued to (#2907): the mark is spent, so the page's own link says where a new run starts.
	if (continued) return location.reload();
	flightLog?.select();
	const back = again && !!rules.arrival;
	// Only a run that arrived goes back to space: `?biome=city` stays in the city.
	if (!back) arrivalFlow.reset();
	// A card raised for an arrival is done with: a retry's arrival has its own black (#2006).
	if (!inWorld) run = begin(replayStart(back));
	if (!inWorld) accumulator = createAccumulator();
	if (!inWorld) netClient.clear();
	delete document.body.dataset['runOver'];
	scoreOffer.clear();
	earthOverPending = null;
	nameEntry.close();
	earthEnding.close();
	input.reset();
	input.setFoot(false);
	thud = createShake();
	camera = null;
	holdAt = null;
	lean = 0;
	hitStop = createHitStop();
	heldEye = null;
	notice = quietNotice();
	graze.reset();
	shield?.reset();
	foeShieldView?.reset();
	hullBoomAt = -Infinity;
	barrier?.reset();
	shieldSound.stop();
	// Every restart path (the Restart button, R, the pad) starts the music over (#181).
	musicDirector.reset();
	soundtrack.restart();
	// And Minmei's song from its top, when the tape goes in again (#569).
	// A shared world's song keeps playing for everyone when one player returns (#3759).
	if (!inWorld && !sharedWorld) {
		cassetteAudio?.rewind();
		discInserted = false;
		discSongEnded = false;
	}
	hallucinationAudio.reset();
	game.hallucination(0, 0, prefersReducedMotion());
	// The doors' slam must not play on into the new run (#234 review).
	engineSound.stopDoors();
	engineSound.film.stop();
	earthSounds.reset();
	gunView.reset();
	blasterView?.reset();
	intruderGunView.reset();
	nearMiss = NEAR_MISS_IDLE;
	hullEcho = HULL_ECHO_IDLE;
	invidAlert = INVID_ALERT_IDLE;
	invidSteps = INVID_STEPS_IDLE;
	invidStepHeard.length = 0;
	hullBangs.length = 0;
	missileView.reset();
	wingtipTrails.reset();
	if (wingSweep !== null) wingSweep = 0;
	if (feetSteer) feetSteer = FEET_LEVEL;
	clearTrail(leadTrail);
	clearPuffs(smokePuffs);
	clearPuffs(touchdownPuffs);
	clearPuffs(scoutLandsPuffs);
	clearPuffs(woundPuffs);
	woundSpacing.reset();
	gunSmokeSpacing.reset();
	if (gunSmoke) clearPuffs(gunSmoke.puffs);
	if (bigBoom) {
		clearBooms(bigBoom.booms);
		clearBooms(bigBoom.small);
	}
	if (hullSmoke) clearPuffs(hullSmoke.puffs);
	mpTabs?.clearSmoke();
	sparkMs = 0;
	marks.reset();
	climbs = null;
	footStage?.climb(null, null);
	footStage?.frame(null, 0);
	// A shared world's city stays as everybody has left it (#2434).
	if (!sharedWorld) wholeCity();
	contact = false;
	if (!inWorld) discardDelta = true;
}
/** The city's picture as a new run finds it: nothing broken, nothing taken. */
function wholeCity() {
	// Breaking glass (#363): a new run, every pane whole.
	cityHere()?.glass?.reset();
	// City breakables (#224): and every car and pole stands again.
	cityHere()?.breakables?.reset();
	// Building destruction (#454): and every building stands again.
	cityHere()?.ruins?.reset();
	cityHere()?.ruinStages?.reset();
	cityHere()?.ruinInside?.reset();
	ruinsHeld = [];
	collapsing.clear();
	// Ceiling dust (#806): none left in the air.
	cityHere()?.ceilingDust?.reset();
	// The lanterns (#1056): every one still, and hung again.
	cityHere()?.lanterns?.reset();
	// Car hop (#2404): every car still.
	cityHere()?.carHop?.reset();
	// Dust trails (#3238): none left in the air.
	cityHere()?.dust?.reset();
	roomLanterns.reset();
	// The shop shelves (#1061): every shop stocked again.
	cityHere()?.shelfGoods?.reset();
	// Protoculture (#361): a new run, they are all back.
	cityHere()?.foot?.protoculture?.reset();
}
resetButton.addEventListener('click', () => {
	reset();
	canvas.focus({ preventScroll: true });
});
if (import.meta.env.DEV || import.meta.env.VITE_FLIGHT_REVIEW === '1') {
	void import('./ui/tuning/flightPanel').then(({ mountPanel, mountGrazePanel }) => {
		mountPanel(flightTuning, rules.mission);
		mountGrazePanel(grazeTuning, graze.showProxies);
	});
}
if (aiEditorOn) {
	void import('./ui/aiEditor/panel').then(({ mountAiEditor, recorder }) => {
		const log = recorder();
		flightLog = log;
		roamMade = null;
		const space = liveIntruderAi && {
			label: 'In space',
			actions: ACTIONS,
			initial: liveIntruderAi.behaviour,
			shipped: shippedBehaviour,
			onChange: (behaviour: Behaviour) => {
				if (liveIntruderAi) liveIntruderAi = { ...liveIntruderAi, behaviour };
			},
			persist: (behaviour: Behaviour | null) =>
				behaviour ? saveBehaviour(browserStore(), behaviour) : clearBehaviour(browserStore()),
			brain: () => {
				const brain = run.mission.tactics?.brain;
				return brain
					? { mode: brain.mode ?? 'idle', action: brain.action, scores: brain.scores }
					: null;
			},
			idle: 'The intruder is not flying yet'
		};
		// The city intruder at large (#411): its own table, read the next decision.
		const cityTable = {
			label: 'In the city',
			actions: CITY_ACTIONS,
			initial: liveCityBehaviour,
			shipped: shippedCityBehaviour,
			onChange: (behaviour: typeof liveCityBehaviour) => {
				liveCityBehaviour = behaviour;
			},
			persist: (behaviour: typeof liveCityBehaviour | null) =>
				behaviour
					? saveBehaviour(browserStore(), behaviour, CITY_BEHAVIOUR_KEY)
					: clearBehaviour(browserStore(), CITY_BEHAVIOUR_KEY),
			brain: () => {
				const brain = log.selected(allFoes(run))?.roam?.brain;
				return brain
					? { mode: brain.mode ?? 'idle', action: brain.action, scores: brain.scores }
					: null;
			},
			idle: 'The intruder is not loose in the city yet'
		};
		aiEditor = mountAiEditor({
			monitor: {
				log,
				foes: () => allFoes(run),
				metadata: () => ({
					build: buildLabel(runningBuild()),
					commit: runningBuild().commit,
					seed: cityHere()?.seed,
					policy: learnedOn ? 'motor' : (regultTrial?.generation ?? 'rules'),
					gen2: regultTrial?.gen2?.id ?? null
				})
			},
			...(!learnedOn && {
				lab: {
					asked: regultAsked,
					initial: regultTrial,
					set(trial) {
						regultTrial = trial;
						roamMade = null;
					}
				}
			}),
			sheets: space ? [space, cityTable] : [cityTable],
			returnFocus: () => canvas.focus({ preventScroll: true }),
			copy: async (text) => {
				try {
					await navigator.clipboard.writeText(text);
					return true;
				} catch {
					return false;
				}
			}
		});
	});
}
/** The stick and every press let go, on the page and in the world. */
function letGo() {
	input.clear();
	netClient.clear();
	actOn({ kind: 'suspend' });
}
function suspend() {
	letGo();
	if (document.hidden || paused) mpTabs?.client?.suspend();
	accumulator = createAccumulator();
	discardDelta = true;
}
// The settings menu (#128) pauses the run while it is open. Not on the title or
// during the launch: the first ten seconds stay as they were. A shared world stops
// for nobody (#3029): there the page steps on, hands off, and `paused` stays false.
let paused = false;
let aiEditor: { update(): void } | null = null;
const menu = createSettingsMenu({
	saved: savedPrefs,
	overrides: prefOverrides,
	defaults: prefDefaults,
	// The switch's click is a gesture: turning tilt on may ask iOS for motion (#182).
	onPrefs: applyPrefs(input, (saved) => savePrefs(browserStore(), saved)),
	scheme: () => input.touchScheme,
	touch: () => isPhone() || input.device === 'touch',
	tiltUnavailable: () => input.tiltUnavailable,
	slideRolls: () => input.slideRolls,
	blaster: () => !!rules.blaster,
	guardian: () => !!rules.guardian,
	foot: () => !!rules.foot,
	repair: () => !!rules.repair,
	hand: () => !!rules.hand,
	fighterKeys,
	drive: () => !!rules.drive,
	gasButton: () => rules.drive?.tuning.gasButton ?? true,
	canOpen: (via) =>
		!worldCover.on &&
		menuMayOpen(document.body.dataset['intro'], msSinceEnd(run) !== null, via, entryGate.up()),
	// The shared high-score boards (#1589, #3750): City Section 2, Earth, and Fastest runs, asked of the relay when shown.
	hiscores: {
		source: { urls: scoresUrls, initial: onEarth ? 'earth' : 'city' },
		fetch: pageFetch
	},
	// End run (#1590): in an endless run not yet over.
	endRun: {
		shown: () =>
			!!run.waves?.endless &&
			// Nobody's to end in a shared world (#3034).
			!rules.waves?.onward &&
			!run.waves.over &&
			!run.waves.quit &&
			!run.death.mia,
		end: () => actOn({ kind: 'quit' })
	},
	// Skip opening (#2913): for whoever has seen Earth's before.
	skipOpening: {
		shown: () => !!run.opening,
		skip: () => actOn({ kind: 'skipOpening' })
	},
	graphics: {
		link: location.search,
		search: experimentWords,
		lowPower: isLowPower(),
		booted: bootGraphics,
		save: (off) => saveGraphics(browserStore(), off),
		reload: () => {
			markSkipIntroOnce(sessionStore());
			location.reload();
		}
	},
	experiments: {
		unlocked: deviceUnlocked,
		lock: () => {
			lockDevice(browserStore());
			timings.forget();
			markSkipIntroOnce(sessionStore());
			location.reload();
		},
		registry: EXPERIMENTS,
		search: location.search,
		booted: bootExperiments,
		save: (stored) => saveExperiments(browserStore(), stored),
		reload: () => {
			markSkipIntroOnce(sessionStore());
			location.reload();
		}
	},
	customMusic: {
		shown: customMusicShown(deviceUnlocked),
		controller: customMusic
	},
	dev: {
		unlocked: deviceUnlocked,
		search: location.search,
		booted: bootStartBiome,
		save: (biome) => saveStartBiome(browserStore(), biome),
		waveBooted: bootStartWave,
		saveWave: (wave) => saveStartWave(browserStore(), wave),
		alphaBooted: bootStartAlpha,
		saveAlpha: (on) => saveStartAlpha(browserStore(), on),
		perfBooted: bootPerfCapture,
		savePerf: (on) => savePerfCapture(browserStore(), on),
		timings,
		fullTank: {
			on: () => keepFull,
			set: (on) => {
				keepFull = on;
				saveFullTank(browserStore(), on);
				tellFullTank();
			}
		},
		reload: () => {
			markSkipIntroOnce(sessionStore());
			location.reload();
		}
	},
	onOpen() {
		paused = !sharedWorld;
		if (sharedWorld) {
			letGo();
			netClient.away?.(true);
		} else suspend();
		// The pointer is the menu's (#397): a click on the canvas locks it again on foot.
		input.releaseLook();
	},
	onClose() {
		paused = false;
		netClient.away?.(false);
		if (sharedWorld) input.clear();
		else suspend();
		// Resuming hands control back: tilt centres on the device as it is held now.
		input.recentre();
		// Flight keys listen on the canvas (flightInput.ts), and focus left in the
		// closed dialog would leave W/S and the arrows dead until a click.
		canvas.focus({ preventScroll: true });
	},
	onResume() {
		if (!livePlay(menu.open)) return;
		canvas.focus({ preventScroll: true });
		input.requestLook();
	}
});
/** Live play where the canvas may hold pointer lock and show "Click to look" (#4585). */
function livePlay(menuBlocking: boolean): boolean {
	return (
		!menuBlocking &&
		!nameEntry.open &&
		!earthEnding.open &&
		!worldCover.on &&
		!(mpChat?.open ?? false) &&
		!cutPlaying &&
		!run.intro &&
		(!run.opening || run.opening.phase === 'yard') &&
		arrivalOver(run.arrival) &&
		msSinceEnd(run) === null &&
		!waveSoundEnded(run, rules) &&
		!run.death.mia &&
		!document.querySelector('dialog[open]')
	);
}
// Losing pointer lock without the game asking (e.g. Esc on foot, #4585) opens the pause menu in
// single player; in a shared world it leaves play running and "Click to look" shows instead.
input.setOnLookLost(() => {
	if (
		openMenuOnLookLost({
			onFoot: input.onFoot,
			enabled: mouseAim,
			pointer: input.device === 'touch' ? 'touch' : 'mouse',
			shared: sharedWorld,
			live: livePlay(menu.up)
		})
	)
		menu.show('key');
});
// No browser menu, callout or selection wherever a finger goes in play (#324).
guardPlaySurface(document, () => !menu.open);
// Mouse-wheel camera zoom (#3396, #4584) runs only in active third-person gameplay, never over menus or overlays.
input.setCanZoom(
	() =>
		!menu.up &&
		!nameEntry.open &&
		!earthEnding.open &&
		!worldCover.on &&
		!(mpChat?.open ?? false) &&
		!cutPlaying &&
		zoomLive(run) &&
		msSinceEnd(run) === null &&
		!waveSoundEnded(run, rules) &&
		!run.death.mia &&
		!document.querySelector('dialog[open]')
);
window.addEventListener('blur', suspend);
window.addEventListener('focus', suspend);
document.addEventListener('visibilitychange', suspend);
// Instant replay (spec, "Settled after the builder check"): the Use key (#3683) once the prompt shows,
// never while the Victory or Run over choice screen is up (#3756).
// eslint-disable-next-line robotech/input-through-presses -- the replay key restarts the run from the page, outside the sim
window.addEventListener('keydown', (event) => {
	const action = replayAction({
		pressed: !event.repeat && (KEYS.replay as readonly string[]).includes(event.code),
		menuUp: menu.open,
		entryOpen: nameEntry.open || earthEnding.open,
		choosing: waves.victoryScreen.choosing || canGoAgain(run.waves, rules.waves),
		canReplay: canReplay(run),
		retryDue: retryDue()
	});
	if (action === 'replay') reset();
	else if (action === 'retry') reset(true);
	else if (action === 'next') downed?.next();
});
// The title has the focus while it is up: its campaign button (#4495).
if (!overlay) canvas.focus({ preventScroll: true });
/**
 * Aiming the gun with the mouse (#397): in Guardian or Battloid with the gun
 * ready, the cursor is the gun's reticle, clamped to the aim cone (`mouseAim`
 * above). Touch and the pad have no cursor, so they aim as they did.
 *
 * Here, the model's turn toward the aim (radians, plus right), eased frame by frame.
 */
let bodyYaw = 0;
/** The Battloid's arms at ease while it stands idle (#2885), eased frame by frame; and a round fired since the last. */
let armRest = ARMS_OUT;
let armFired = false;
/** Both the Battloid's hands on the gun as it fires (#4077; `?takeaim=off`): `view`. The rounds fired since the last frame, and where the gun was last pointed. */
const takesAim = pickTakeAim(search);
let takenAim = NO_AIM;
let aimRounds = 0;
let aimedAt: Vec3 | null = null;
/** How its body carries the way it moves (#4078; `?weight=off`): `view`. The lean, the way the legs step, a Guardian's hover. */
const weighs = pickWeight(search);
let weight = UPRIGHT;
/** How much of the ground its legs have found (#4347): its feet keep their places on it. Null before it has any. */
let planted: number | null = null;
/** What its body does as it lands, slides in, is hit and goes down (#4079; `?battloidmoves=off`): `view`. What the steps since the last frame say of the first and the third. */
const movesOn = pickBattloidMoves(search);
let moves = UNMOVED;
let landedAt = 0;
let struckBy: ShieldHit | null = null;
let shotBlow = pickShotBlow(search);
/** The Battloid's airborne sideways leg pose (#3657), eased frame by frame (-1 left .. +1 right). */
let airStrafe = 0;
/** The Battloid's head follows the reticle (#2603; `?headlook=off`): `view`. */
const headLookOn = pickHeadLook(search);
/** The wings back on boost (#2978), 0 spread .. 1 swept, as drawn; null with `?wingsweep=off` (`view`). */
let wingSweep: number | null = pickWingSweep(search) ? 0 : null;
/** The crouch before the catapult (#2980; `?crouch=off`): `view`. */
const catapultCrouch = pickCatapultCrouch(search);
/** The feet as the stick has them (#2979), as drawn; null with `?feetsteer=off`. */
let feetSteer = pickFeetSteer(search) ? FEET_LEVEL : null;
/**
 * The point under the reticle at `at` (-1..1, y down), in the world (#2603):
 * down the gun's own line from the street seat, whatever eye is drawing. A pad
 * shows no reticle, so there it is the line its rounds take.
 */
/** Mouse-wheel camera zoom (#3396, #4584) during live gameplay; undefined during composed intros, arrivals and door holds. */
function liveCameraZoom(): CameraZoom | undefined {
	return liveCameraZoomOf(run, input.cameraZoom);
}
function headTarget(at: { x: number; y: number }): Vec3 | null {
	if (!guardianCode || !run.mode) return null;
	const point = input.device === 'mouse' ? screenToAim(at, lens()) : null;
	const line = guardianCode.view.gunAim(
		run.craft,
		run.mode.stand,
		point,
		run.look ?? 0,
		liveCameraZoom()
	);
	const world = rules.occluders ?? rules.roam?.world.occluders ?? null;
	const hit = world
		? rayDistance(world, line.origin, line.direction, GUN.range, 'playerRound')
		: null;
	return lookPoint(line, hit, GUN.range);
}
/** The camera's lens now, as core/gun/aim reads it. */
function lens(zoom?: number): Lens {
	const w = engine.getRenderWidth();
	const h = engine.getRenderHeight();
	const fov = zoom !== undefined ? CAMERA_FOV / zoom : (game.scene.activeCamera?.fov ?? CAMERA_FOV);
	return { fov, aspect: h > 0 ? w / h : 1, vertical: w >= h };
}
/**
 * Where the player's rounds leave (#220): the pod's muzzle as last drawn. In
 * Fighter (#547) the core's own, on the craft this step: at flight speed the
 * drawn bone is a frame behind, metres back along the line.
 */
/**
 * A small explosion on a foe's body (#796), its shield down: a burst's star a
 * few metres off its centre, so a stream of rounds pocks it all over. The
 * gun's are a few a second; a missile's always shows.
 */
function hullBoom(at: Vec3, atMs: number, always: boolean) {
	if (!always && atMs - hullBoomAt < HULL_BOOM_MS) return;
	hullBoomAt = atMs;
	const r = () => (Math.random() - 0.5) * 2 * HULL_BOOM_SPREAD;
	boom({ x: at.x + r(), y: at.y + r(), z: at.z + r() }, { size: BOOM_SIZE.hull });
}
/** The gap between the gun's small explosions on a bare hull (#796), ms, and how far off the body's centre they pop, metres. */
const HULL_BOOM_MS = 110;
const HULL_BOOM_SPREAD = 3.5;
/** Where the gun's barrels end as drawn: what the flash, the tracers and the sound leave. */
function muzzleOf(now: Run, craft = now.craft): Vec3 | null {
	// In space (#905), with or without Guardian, the Fighter's line is space's gun.
	const fighterLine =
		!rules.guardian || rules.guardian.space ? rules.spaceGun : rules.guardian.fighterAim;
	return playerModeOf(now) === 'fighter' && fighterLine
		? fighterMuzzle(craft, FIGHTER_BARRELS)
		: game.muzzle(craft.position);
}
/** The mouse's sight, clamped, when the gun is ready and the mouse is what the player uses. */
function sightNow(): Sight | null {
	if (!mouseAim || !rules.guardian?.aim || !capsOf(run).gun || !gunReady(run.mode)) return null;
	const at = input.cursor;
	if (!at) return null;
	const l = lens();
	// Inside the play area (#983), then inside the gun's arc (#929), with the
	// reach that leaves each way, which the edge turn and tilt read (#1025).
	return heldSight(at, l, playNow(), arcHold(aimLimits(l), liveCameraZoom()), mouseTurn);
}
/** The aim held inside the gun's arc (#929), on the seat and tilt the gun fires from. */
function arcHold(limits: AimPoint, zoom?: CameraZoom): ((p: AimPoint) => AimPoint) | null {
	const mode = run.mode;
	if (!aimArc || !guardianCode || !guardianTuning || !mode) return null;
	const foot = tuningAt(guardianTuning, mode.stand).footHeight;
	const g = guardianCode.view.gunner(run.craft, mode.stand, run.look ?? 0, foot, zoom);
	return (p) => arcAim(p, limits, g);
}
/** The reticle's half size, CSS pixels (#837's size). */
let rootRem = 0;
function reticleHalf(): number {
	rootRem ||= parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
	return (OLD_RETICLE_REM * reticleScale * rootRem) / 2;
}
/**
 * The play area (#983, David's green box): the canvas between the HUD's top
 * bar and its bottom band. The HUD's edges are measured twice a second, not
 * every frame: reading them forces a layout.
 */
const HUD_TOP = ['nav', '#fps'];
/** The bottom band: the instruments. */
const HUD_BOTTOM = ['#instruments'];
/** The thumb column up the right edge (#1472): it never sets the floor (core/gun/reticleDepth hudEdges). */
const HUD_COLUMN = ['#fire', '#transform', '#battloid', '#missile', '#hop', '#exit', '#drop'];
let play: PlayArea | null = null;
let playAt = -Infinity;
function playNow(): PlayArea {
	const now = performance.now();
	if (play && now - playAt < 500) return play;
	playAt = now;
	const box = canvas.getBoundingClientRect();
	const boxes = (selectors: readonly string[], column = false): HudBox[] =>
		selectors.flatMap((selector) => {
			const r = document.querySelector(selector)?.getBoundingClientRect();
			return r && r.width > 0 && r.height > 0
				? [
						{
							left: r.left - box.left,
							top: r.top - box.top,
							right: r.right - box.left,
							bottom: r.bottom - box.top,
							column
						}
					]
				: [];
		});
	play = playArea(
		box,
		hudEdges(box, boxes(HUD_TOP), [...boxes(HUD_BOTTOM), ...boxes(HUD_COLUMN, true)]),
		reticleHalf()
	);
	return play;
}
/** The HUD's reticle is hidden through the title, the deck and the launch (intro.css): so is the world's. */
function reticleVisible(): boolean {
	return !['title', 'deck', 'launch'].includes(document.body.dataset['intro'] ?? '');
}
const worldReticle = reticleDepthOn ? game.reticle : null;
const reticleInverse = new Matrix();
const reticleRay = new Vector3();
/**
 * The reticle in the world (#983): at the screen point `at` (-1..1, y down),
 * where the camera's ray through it meets what the gun's rounds stop on,
 * else far out. Drawn on this frame's render.
 */
function placeReticle(at: { x: number; y: number }) {
	const camera = game.scene.activeCamera;
	if (!worldReticle || !camera) return;
	const l = lens();
	const aim = screenToAim(at, l);
	const h = canvas.clientHeight || 1;
	const half = Math.abs(screenToAim({ x: 0, y: (2 * reticleHalf()) / h }, l).y);
	camera.getViewMatrix().invertToRef(reticleInverse);
	Vector3.TransformNormalFromFloatsToRef(aim.x, aim.y, 1, reticleInverse, reticleRay);
	reticleRay.normalize();
	const world = rules.occluders ?? rules.roam?.world.occluders ?? null;
	const far = Math.min(GUN.range, camera.maxZ * 0.5);
	const eye = camera.globalPosition;
	const hit = world ? rayDistance(world, eye, reticleRay, far, 'playerRound') : null;
	worldReticle.place(aim, half, reticleDepth(aim, hit, far));
}
/**
 * The Fighter's reticle in the world (#4581): placed directly at the projected
 * `aim` and view `depth` of `fighterAim(pose)` through this frame's final
 * camera `drawn`, with no playArea clamp so a hard pull stays on the gun line.
 */
function placeFighterReticle(aim: AimPoint, depth: number, zoom?: number) {
	const camera = game.scene.activeCamera;
	if (!worldReticle || !camera) return;
	const l = lens(zoom);
	const h = canvas.clientHeight || 1;
	const half = Math.abs(screenToAim({ x: 0, y: (2 * reticleHalf()) / h }, l).y);
	const far = Math.min(GUN.range, camera.maxZ * 0.5);
	worldReticle.place(aim, half, clamp(depth, NEAREST, far));
}
/** Radians a pixel spans, down the middle of the screen: tracers keep a visible width. */
function pixelAngle(): number {
	const camera = game.scene.activeCamera;
	const h = engine.getRenderHeight();
	const w = engine.getRenderWidth();
	if (!camera || h <= 0) return 0;
	// The fov is vertical on a landscape screen, horizontal on a portrait one (render/scene).
	const across = w >= h ? h : w;
	return (2 * Math.tan(camera.fov / 2)) / across;
}
engine.runRenderLoop(() => {
	if (document.hidden) return;
	firstFrameAt ??= Math.round(performance.now());
	// A hit-stop (#263) holds the player's screen for an instant: the last frame drawn
	// stays up and the VFX hold, while the sim steps on at 60 Hz under it (#1604).
	// The bench's hold (#795, `?perf=hold`) freezes the run, and the VFX with it.
	// Paused: the scene still draws, frozen, behind the menu.
	const held = !!perf?.held;
	// Paused frames are not play: the capture drops them (#1993).
	if (frameCapture) frameCapture.paused = paused;
	if (timings.live)
		timings.live.idle = paused || held || document.body.dataset['intro'] === 'title';
	const flags = { paused, held, discard: discardDelta };
	const screen = screenFrame(hitStop, engine.getDeltaTime(), flags);
	hitStop = screen.stop;
	const { holdFrame, frozen, simMs: dt } = screen;
	discardDelta = false;
	if (!menu.up) input.pollFrame();
	// A touch screen that is not a phone shows Battloid's button from its first touch.
	showBattloidButton();
	// Polled every frame so a held button never counts as a fresh press.
	const pads = gamepads();
	// The Victory choice (#1590) takes the pad's A for its buttons while it is up.
	// The name entry (#1589) takes the pad whole while it is up: A saves, B skips. So does Earth's ending (#3411).
	const padPressed = padReplay.pressed(pads);
	const padChoosing = waves.victoryScreen.choosing || canGoAgain(run.waves, rules.waves);
	const padEntryOpen = nameEntry.open || earthEnding.open;
	// The entry polls first, the menu gets the real pads: Start that closed it is not the menu's (#3222).
	entryGate.frame(pads, menu);
	waves.victoryScreen.pollPads(nameEntry.open || earthEnding.open ? [] : pads);
	earthEnding.step(dt, hudDevice());
	overlay?.pollPads(pads);
	// A pad can never be stuck in the chat field (#2239): any new press closes it.
	mpChat?.pollPads(pads);
	const padAct = replayAction({
		pressed: padPressed,
		menuUp: menu.up,
		entryOpen: padEntryOpen,
		choosing: padChoosing,
		canReplay: canReplay(run),
		retryDue: retryDue()
	});
	if (padAct === 'replay') reset();
	else if (padAct === 'retry') reset(true);
	else if (padAct === 'next') downed?.next();
	// MIA (#460): the killing blow plays out slowly on screen, then the frame holds;
	// the sim runs at full rate under it (#1604), so the frame's time is the sim's.
	accumulator = advance(accumulator, dt);
	for (let i = 0; i < accumulator.steps; i++) {
		// Before the other players' word on it below: `footBefore` is from then too (#2676).
		driveBefore = run.drive;
		// The renderer's word that the biome is in (#1756) goes to the run's card once (#2426).
		if (biomeIn && run.card?.phase === 'black' && !run.card.shown) {
			// Its first steps compile here, in the black, not as the cover lifts (#3180). A shared
			// world does not wait behind the card, so there is nothing of it to rehearse.
			if (!sharedWorld) rehearse(run, rules);
			run = netClient.act(run, { kind: 'shown' }, rules);
		}
		// The cars the other players moved or drive (#2489): this run's from now on.
		const others = mpTabs?.cars(run, rules.drive?.cars);
		if (others) run = netClient.act(run, others, rules);
		// A new run hears of it too (#4044).
		tellFullTank();
		// What this page's player hears of the step (#2428, core/players/events): the world's
		// events, the foes' and their own, by id. Every kick, chime and word below answers it.
		const step = netClient.step(run, runInput, rules);
		// The biome card held the run (#1756, #2426): only the card moved, so nothing to answer.
		if (step.held === 'card') {
			run = step.run;
			if (worldCover.on) input.dropPresses();
			continue;
		}
		// The run over (#1590): its score's inputs, for the high scores (#1589) and the checks.
		if (step.over) {
			document.body.dataset['runOver'] =
				`${step.over.why}:${step.over.kills}:${step.over.ms}:${step.over.score}`;
			// On Earth (#3411): dying or ending endless goes to Earth's scores screen (no credits), then the title.
			if (onEarth && rules.invid && !sharedWorld) earthOverPending = step.over;
			// A shared world's score is nobody's own: its board comes with phase 6 (#3030).
			else if (step.over.score > 0 && !sharedWorld) scoreOffer.ask(step.over);
			if (sharedWorld) sharedOver = step.over;
		}
		const prev = run;
		lookBefore = run.look ?? 0;
		// The kick: the sound's hit lands on the shudder's jolt (#168).
		if (step.catapult) engineSound.catapult();
		if (step.doors) engineSound.doors();
		// The autopilot takes the craft in: fetch Guardian for the city now (#302).
		if (step.run.autopilot && !run.autopilot && step.run.arrives) void guardianLoad.start();
		// Control is the player's now: tilt's neutral is how they hold the device
		// (#182); the HUD powers up on its own, with no words (#187).
		if (step.controls) {
			input.recentre();
		}
		run = step.run;
		// The sandstorm turned them round (#2899): what they ride was there a step ago too, as they were.
		if (step.storm) driveBefore = run.drive;
		// Back in through the doors after the wave (#3032): the picture starts over, as on a retry.
		if (downed && prev.death.mia && !run.death.mia) {
			reset(true, true);
		}
		// Another player's Veritech lost with them in it (#3032).
		for (const at of step.fallen ?? []) {
			boom(at, { size: BOOM_SIZE.kill });
			engineSound.film.kill();
		}
		if (step.mates) mateHeard.push(...step.mates);
		if (step.rocks) rocksDown(step.rocks);
		else if (step.storm && run.mesa?.shutAt === null) cityAudio?.prime('collapse');
		if (flightLog) flightLog.tick(run.clock, allFoes(run), regultTrial?.generation ?? 'rules');
		// The frame capture (#1993) notes the step's clock and events, to name what a hitch fell on.
		frameCapture?.step(run.clock, step);
		perf?.play.step(run, step);
		timings.live?.step(run.clock, step);
		// The launch press left the title: the card goes up before the deck moves (#1756).
		if (cardArmed && prev.intro?.phase === 'title' && run.intro?.phase !== 'title') {
			cardArmed = false;
			run = netClient.act(run, { kind: 'card', entry: 'start', cut: cardCut }, rules);
		}
		// The barrage's warning (#1618): what the step said of it, for the ring, the siren and the alert.
		barrage.heard(step.barrage ?? null);
		// The intruder's wake (#226, #1475): one fixed step of it, from the lead as stepped, on the run clock.
		const waking = leadAlive(run.lead) ? run.lead : null;
		if (waking)
			layWake(leadTrail, waking, waking.position.x, waking.position.y, waking.position.z, fxNow());
		else clearTrail(leadTrail);
		// The tracer (#1556) relays the record this step took and the body the player is in
		// after it: the craft, or the pilot on foot (#1607).
		mpTabs?.step(netClient.record, run, netClient.tick, rules.drive?.cars);
		// Minmei's cassette (#450): taken, the pickup chime; put on, or the stereo gone, for a headless check.
		if (step.cassette) {
			if (step.cassette.taken) {
				shieldSound.chime();
				// MINMEI'S DISC flies onto the disc's mark over the panel (#548), shown at once
				// to land on: on foot too, where the meters it would fly to are gone (#552).
				discMark.update(true);
				sayMarked(DISC_NAME, discMark, discEl);
			}
			// A new disc (#1969): its song plays from the top, once in full.
			if (step.cassette.played) {
				discInserted = true;
				discSongEnded = false;
				cassetteAudio?.rewind();
			}
			// Played out in full (#1969): a longer song of the player's own fades out (#3581).
			if (step.cassette.ended) discSongEnded = true;
			document.body.dataset['cassette'] = run.cassette?.phase ?? '';
		}
		// Protoculture picked up on the step (#2425): walked into, a Battloid's hand closed
		// on it (#701) or a rooftop doll set down beside (#1822). It chimes and flies its word;
		// the pickup kit mirrors the run's picks for what it draws.
		heardPickups(step);
		cityHere()?.foot?.protoculture?.mirror(run.collected ?? [], run.ruins?.thrown);
		if (step.reached) document.body.dataset['reached'] = step.reached.id;
		// A window doll's glass (#1483): the fist went through it, for a headless check.
		if (step.punched) document.body.dataset['punched'] = step.punched.pane;
		// Repair (#446): a repair kit taken, the pickup chime; the hull mended, the chime again.
		if (step.repair) {
			shieldSound.chime();
			// REPAIR KIT flies onto its mark in the disc's row (#620), shown at once to land on.
			if (step.repair.taken) {
				kitMark.update(true);
				sayMarked(KIT_WORD, kitMark, kitEl);
			}
			document.body.dataset['repair'] = step.repair.repaired ? 'repaired' : 'kit';
		}
		// The pilot's hand (#918): what was put down or picked up, for a headless check.
		if (step.hand) {
			// A swap (#1254) puts one down and picks one up: both, put down first.
			document.body.dataset['hand'] = [
				step.hand.dropped && `dropped:${step.hand.dropped}`,
				step.hand.picked && `picked:${step.hand.picked}`
			]
				.filter(Boolean)
				.join(' ');
			if (step.cassette === undefined)
				document.body.dataset['cassette'] = run.cassette?.phase ?? '';
		}
		// Protoculture on Earth (#2897, #3457): David's canister/droplet/pour/throw/crack clips.
		// A full tank keeps the city's chime; a Flower's pod has its own snap (#3459).
		const cellsLeft = earthCells.stepCells(step, Math.round(step.run.clock / STEP_MS), heardFrom());
		if (step.hand?.picked === 'cell' || cellsLeft.chime) shieldSound.chime();
		// ...and what flies to the pilot (#3436): the synth gather until David's clips decode.
		if (cellsLeft.cans) shieldSound.gather(true);
		if (cellsLeft.beads) shieldSound.gather(false);
		// ...seen going in, under the lid (#2910).
		if (step.cells?.poured) cityHere()?.drive?.filled(footStage?.handy);
		// On it with nothing in the tank (#4095): the bar says so, and each try of the throttle clicks.
		if (step.drive?.in?.dry) meterHud.refuse('empty');
		if (step.drive?.clicked) shieldSound.earthOverheat();
		// A supply picked up (#443): the pickup chime, and what it was for a headless check.
		if (step.supplied?.length) {
			shieldSound.chime();
			if (announce) saySupply(step.supplied[step.supplied.length - 1]!.kind);
			document.body.dataset['supplied'] = step.supplied.map((s) => `${s.kind}:${s.id}`).join(' ');
		}
		// One left lying, its bar full (#868): SHIELD FULL, once on contact; never over a pickup's word.
		if (fullMsg) {
			const next = fullNotice(notice, step.full, run.clock);
			notice = next.state;
			if (next.say && !step.supplied?.length) {
				pickupWord?.full(FULL_WORD[next.say]);
				document.body.dataset['full'] = `${next.say}:${run.clock}`;
			}
		}
		// The pilot's feet (#416): each footfall, and a landing from a jump or a fall.
		// A fatal fall (#1127) lands at the heaviest, whatever its speed.
		if (step.foot && run.foot && (step.foot.footfall || step.foot.landed || step.foot.fatal))
			pilotStep(
				run.foot.position,
				landingHeard(
					step.foot.fatal
						? Math.max(step.foot.landed ?? 0, rules.foot?.tuning.landFull ?? LANDING_FULL)
						: step.foot.landed
				),
				!!step.foot.aboard
			);
		// David's pilot_jump (#757) on the push off, into the Veritech too (#4490); `?jumpsfx=off` is its kill switch.
		if (jumpSfxOn) stepAudio?.hops(step.foot, step.run.clock);
		// Drivable cars (#810): the door, the key, the revs, the squeal, the scrape, the sputter.
		if (step.drive && rules.drive) {
			driveAudioWanted();
			const pick = Math.round(step.run.clock / STEP_MS);
			driveAudio?.step(step.drive, pick, rules.drive.tuning.crash);
			carRams(step.drive.step);
			cycloneSwung(step.drive, prev);
			// The rider folds as the Cyclone's wheels come down (#4085).
			const down = step.drive.step?.landed;
			if (down && run.drive && !run.drive.armour?.k) cityHere()?.drive?.landed(run.drive.id, down);
		}
		carRams(step.bolted);
		// The landing gear (#1513): its whine going down and up, the screech on a touchdown.
		gearStepWarm(gearAudio, !!step.run.gear, gearAudioWanted);
		if (step.landing) gearAudio?.step(step.landing, Math.round(step.run.clock / STEP_MS));
		// The shop (#2178): distinct cues for a completed purchase and insufficient Protoculture.
		if ((rules.economy && step.run.wallet) || rules.trucks) shopAudioWanted();
		if (step.store) shopAudio?.step(step.store);
		if (step.scrap) scrap.step(step);
		// A car the player moved and left, under fire (#810, core/drive/fire): each hit's
		// spark and clang where it struck, as a parked car's (#890). Dying, it dents (driveView).
		for (const struck of step.cars ?? []) {
			graze.spark(struck.at, CAR_BLAST.sparkSize);
			const a = struck.at;
			const ear = earAt ?? a;
			const distance = Math.hypot(a.x - ear.x, a.y - ear.y, a.z - ear.z);
			cityAudio?.hear([{ event: 'carHit', distance }]);
		}
		// A driven or moved car whose fuse burnt down (#1853, core/drive/fuse): it blows as a
		// street car does (#479), its fireball in the fire that burnt on it, the boom, the knock
		// on the street round it and its scorch.
		for (const blew of step.carBlasts ?? []) {
			cityHere()?.drive?.blew(blew.id, blew.at);
			const at = { x: blew.at.x, y: blew.at.y + 1, z: blew.at.z };
			cityHit()?.('missile', at, CAR_BLAST.knockStrength);
			carBlasts.push(at);
			marks.carsDown.push(at);
		}
		// A mine going off (#2901): seen, heard and scorched as a car's blast is.
		for (const at of step.mines?.blew ?? []) {
			cityHit()?.('missile', at);
			carBlasts.push(at);
			marks.carsDown.push(at);
		}
		// A pod's cover in the hive's wall (#4502) breaks as a big pane does.
		for (const at of step.pods?.shattered ?? []) {
			const ear = earAt ?? at;
			podsBroke.push({
				distance: Math.hypot(at.x - ear.x, at.y - ear.y, at.z - ear.z),
				shop: true
			});
		}
		// A round that struck a standing tree (#480) landed on it: core's word, `shot.tree`.
		const treeShots = step.gun?.shots ?? [];
		// Air conditioners (#1124): a round that strikes one stops on it, and wears it down.
		const ac = acUnitsNow();
		const from = step.gun?.muzzle ?? step.gun?.from;
		const gunShots = ac && from && treeShots.length ? ac.shoot(from, treeShots) : treeShots;
		acStopped =
			gunShots === treeShots ? new Set() : new Set(gunShots.filter((s, i) => s !== treeShots[i]));
		const streetHit = cityHit();
		if (streetHit) showHits(streetHit, step, gunShots);
		// The Invid's claws on a wooden home (#3454).
		const timbers = streetHit && cityHere()?.layout;
		if (timbers)
			for (const s of timberStrikes(step, timbers)) streetHit(s.cause, s.at, 1, s.delayMs);
		// The rider's shots on Earth, on a wall, the ground or a tree (#3451).
		if (onEarth && timbers && impactSound)
			for (const s of shotLandings(step, timbers, cityHere()?.street?.placements ?? [], rules))
				hearHit(s.event, s.at, 1, s.delayMs);
		// Bullet holes (#483): where this step's rounds will land; not those a tree stopped.
		marks.holeShots(step, gunShots);
		// What the machine ran over slowed it (#413, core/city/street): the jolt.
		if (step.street?.lost) thud = kick(thud, joltOf(step.street.lost));
		// A foe turning sharply (#482): its actuator.
		if (foeSoundLevel !== null)
			for (const at of step.foeTurns ?? []) foeHeard.push({ kind: 'actuator', at });
		// What every foe's body did (#971 S4, core/body/events): one log, a
		// handler for each kind, by the foe's model data and never by its kind or slot.
		const stomps: Stomp[] = [];
		let stung = false;
		const ear = bodyAt(run);
		dispatch(step.events, {
			// A battle pod's feet (#448): each footfall, at the pod, as loud as it is heavy.
			step: (e) => {
				foeHeard.push({ kind: 'step', at: e.at, loud: stompLoud(e) });
				stomps.push(e);
			},
			// A landing: louder by its speed; heavy, it is heard on the buildings round its feet,
			// cracks the street (with the cracks on, #804) and kicks the cockpit.
			land: (e) => {
				foeHeard.push({ kind: 'step', at: e.at, loud: stompLoud(e) });
				stomps.push(e);
				const feet = { ...e.at, y: e.at.y - (FOE_LOOKS[e.who.model].stand ?? 0) + 1 };
				// A wave's touchdown (#1033): dust kicked up round its feet on the street.
				if (foeById(run, e.who.foe)?.drop?.stage === 'landed')
					touchdownDust({ ...e.at, y: e.at.y - standOf(e.who.model) });
				const glass = stompGlass(e);
				if (glass > 0) streetHit?.('landing', feet, glass);
				if (stompCracks(e)) marks.foeCracks(feet, e.speed);
				if (capsOf(run).body === 'machine') thud = kick(thud, cockpitShake(ear, e));
				document.body.dataset['foeLandings'] = String(
					Number(document.body.dataset['foeLandings'] ?? 0) + 1
				);
			},
			// A hit through its shield: sparks off its body.
			hit: (e) => graze.spark(e.at, FOE_HIT_SPARK),
			// Wounded to half: a gout of smoke now; it trails smoke from here on (below).
			smoking: (e) => woundPuff(e.who.model, e.at),
			// Down (#220, #221, #788): the kill's star, its explosion and its wreck's scorch,
			// whatever brought it down.
			down: (e) => {
				intruderDown(e.at);
				marks.wrecksDown.push(e.at);
			},
			// It heard or spotted you (#449): the alert (#1007), once a step, as its model says.
			alert: (e) => {
				if (stung || !stings(FOE_LOOKS[e.who.model].sting, e.level)) return;
				stung = true;
				soundAlert();
			},
			// It called to the others (#1257): the Zentradi chatter, at it (core/audio/foes paces it).
			// Miriya's voice (#1462): core says which clip a caller of this model calls out in.
			call: (e) => {
				if (foeSoundLevel !== null)
					foeHeard.push({
						kind: 'chatter',
						at: e.at,
						clip: chatterClip(e.who.model)
					});
			},
			// The boss locked on (#1395): counted, for a headless check; the warning reads her bay (below).
			lock: () => {
				document.body.dataset['bossLocks'] = String(
					Number(document.body.dataset['bossLocks'] ?? 0) + 1
				);
			},
			// Its swarm left (#1395): counted too; the missiles sound as its shells do.
			salvo: () => {
				document.body.dataset['bossSalvos'] = String(
					Number(document.body.dataset['bossSalvos'] ?? 0) + 1
				);
			},
			// Its guns (#482 plays their sound from the rounds): counted, for a headless check.
			fire: () => {
				document.body.dataset['foeFire'] = String(
					Number(document.body.dataset['foeFire'] ?? 0) + 1
				);
			}
		});
		// The Earth town's Scout (#2895): its feet, light and quick, the sting as it finds you,
		// and the kill's burst where it went down.
		// ...or, with a voice picked (#3433), its own for all of that.
		const voiced = invidVoiceWire.stepVoiced(step);
		if (step.scouts) {
			// Every walking Invid on Earth uses the Zentraedi step clips, scaled by size,
			// whatever Options > Experimental > Invid voice is set to (#3746).
			for (const at of unvoicedScoutSteps(step.scouts.steps ?? [], voiced, step.scouts.touched))
				invidStepHeard.push({ kind: 'scout', at });
			for (const at of (!voiced && step.scouts.lifts) || [])
				foeHeard.push({ kind: 'jump', at, loud: SCOUT_LIFT_LOUD });
			// A Soldier's feet (#3746, #4382: invid_step walking, Zentraedi on flight landing) and its arm going up with its call (#3424); its laser plays David's sounds (#3747).
			for (const h of classifyInvidSteps(
				'soldier',
				step.scouts.walks ?? [],
				step.scouts.touched,
				step.tremors
			))
				invidStepHeard.push(h);
			for (const at of step.scouts.calls ?? []) foeHeard.push({ kind: 'actuator', at, loud: 2 });
			for (const beam of step.scouts.beams ?? []) soldierView?.fire(beam);
			// A Shock Trooper (#3425, #3732), heard from the side it is on: never a shake of the view.
			// Its feet on foot (#4382: invid_step), and landing from a flight (retains existing landing audio).
			for (const h of classifyInvidSteps(
				'shockTrooper',
				step.scouts.stomps ?? [],
				step.scouts.touched,
				step.tremors
			))
				invidStepHeard.push(h);
			for (const at of step.scouts.takeoffs ?? [])
				foeHeard.push({ kind: 'jump', at, loud: TROOPER_LOUD.lift });
			// Its digging and bursting out are David's own once loaded (#3956), in place of these.
			for (const at of (!invidMoments.plays('dig') && step.scouts.ridges) || [])
				foeHeard.push({ kind: 'step', at, loud: TROOPER_LOUD.ridge });
			for (const at of step.scouts.swells ?? [])
				foeHeard.push({ kind: 'jump', at, loud: TROOPER_LOUD.growl });
			for (const at of step.scouts.breaks ?? []) {
				if (!invidMoments.plays('burst'))
					foeHeard.push({ kind: 'step', at, loud: TROOPER_LOUD.breaks });
				touchdownDust(at, INVID_LANDS_DUST);
			}
			for (const at of step.scouts.digs ?? []) {
				foeHeard.push({ kind: 'step', at, loud: TROOPER_LOUD.digs });
				touchdownDust(at, INVID_LANDS_DUST);
			}
			for (const d of step.scouts.discs ?? []) if (!d.hit) graze.spark(d.at, 3);
			// An Enforcer (#3426): its feet (#3746) and its beam's impact sparks; charge and beam play David's sounds (#3747).
			const { heavy } = step.scouts;
			for (const at of heavy?.steps ?? []) invidStepHeard.push({ kind: 'enforcer', at });
			/** A body hitting the ground: its crash and its dust together, by the one event. */
			const crashed = (at: Vec3, event: 'giantFalls' | 'invidFalls', force: number, dust: Dust) => {
				const distance = length(sub(at, ear));
				const { pan } = alarmVoice(at, heardFrom());
				cityAudio?.hear([{ event, distance, pan, force }]);
				touchdownDust(at, dust);
			};
			// Killed, its body hits the ground (#4167), and its tremor shakes the view (below).
			for (const at of heavy?.crash ?? []) {
				crashed(at, 'giantFalls', 1, ENFORCER_CRASH_DUST);
				document.body.dataset['enforcerCrash'] = String(
					Number(document.body.dataset['enforcerCrash'] ?? 0) + 1
				);
			}
			// Any other's body (#4333): a Battloid's as heavy as it looks, the rest lighter.
			for (const { who, at } of step.scouts.crashes ?? []) {
				crashed(
					at,
					who === 'royalCommand' ? 'giantFalls' : 'invidFalls',
					who === 'royalCommand' ? 0.4 : 1,
					INVID_CRASH_DUST[who]
				);
				document.body.dataset['invidCrash'] = String(
					Number(document.body.dataset['invidCrash'] ?? 0) + 1
				);
			}
			// What it burns into the ground stays there (#4290).
			if (heavy?.beam) marks.beamBurns(heavy.beam);
			if (heavy?.beam && Math.floor(run.clock / 100) !== Math.floor(prev.clock / 100)) {
				graze.spark(heavy.beam.to, FLASH_SIZE);
			}
			// A Royal Command Battloid (#3432): heard before it is seen; and its swarm, each one as it goes off.
			// Its engine and its pods opening are David's own once loaded (#3956), in place of these.
			for (const at of (!invidMoments.plays('engine') && step.scouts.hums) || [])
				foeHeard.push({ kind: 'jump', at, loud: ROYAL_LOUD.hums });
			for (const at of (!invidMoments.plays('pods') && step.scouts.warns) || [])
				foeHeard.push({ kind: 'actuator', at, loud: ROYAL_LOUD.warns });
			for (const at of step.scouts.launches ?? [])
				foeHeard.push({ kind: 'gun', at, loud: ROYAL_LOUD.launches });
			for (const at of step.scouts.bursts ?? []) armourWire.burst(at, ARMOUR_FELT.boom, true);
			// One of a wave down on the sand out there (#3431), or a big one from a flight (#4393): a thud, and what it throws up. A stand-in sound.
			for (const at of step.scouts.touched ?? []) {
				foeHeard.push({ kind: 'step', at, loud: INVID_LANDS_LOUD });
				// Only a Scout's is the small puff (#4501): the bigger Invid keep theirs.
				const scout = (step.tremors ?? []).some(
					(t) =>
						t.kind === 'land' && t.who === 'scout' && Math.hypot(t.at.x - at.x, t.at.z - at.z) < 0.5
				);
				touchdownDust(at, scout ? SCOUT_LANDS_DUST : INVID_LANDS_DUST);
			}
			// An Enforcer or a Battloid goes down in David's own sound once loaded (#3956).
			const big = (invidMoments.plays('bigDown') && step.scouts.bigDown) || [];
			for (const at of step.scouts.down ?? [])
				intruderDown(
					{ ...at, y: at.y + 1 },
					!!voiced?.some((a) => a.what === 'down' && length(sub(a.at, at)) < 0.01) ||
						big.some((b) => length(sub(b, at)) < 0.01),
					// The Enforcer's blast keeps its size; every other Invid's is smaller (#4295).
					step.scouts.enforcerDown?.some((e) => length(sub(e, at)) < 0.01)
						? BOOM_SIZE.invid
						: BOOM_SIZE.invidSmall
				);
			if (step.scouts.bled) marks.bleed(step.scouts.bled);
		}
		// Chips off whoever was hurt, where the blow landed (#4333).
		for (const blow of step.invidStruck ?? []) hitDebris?.burst(blow);
		// Grouped, distance-attenuated Invid alerts (#3692): paced on the sim clock,
		// outside `if (step.scouts)` so a coalesced alert flushes even on quiet ticks.
		if (run.death.mia) {
			invidAlert = INVID_ALERT_IDLE;
			invidSteps = INVID_STEPS_IDLE;
			invidStepHeard.length = 0;
		} else {
			const spotted = unvoicedSpotted(step.scouts?.spotted ?? [], voiced);
			if (spotted.length || invidAlert.pending) {
				const alerted = stepInvidAlert(invidAlert, run.clock, spotted, ear, heardFrom());
				invidAlert = alerted.state;
				if (alerted.play) soundAlert(alerted.play.scale, alerted.play.pan);
			}
		}
		// The opening's (#2913), coming down out of the sky past the crates: its weight, and the sand it throws.
		if (step.opening?.landed) {
			foeHeard.push({ kind: 'step', at: step.opening.landed, loud: 1 });
			touchdownDust(step.opening.landed, SCOUT_LANDS_DUST);
		}
		// The one right behind on the ride (#4337): each foot as it comes down, and its last disc on the mouth, which brings the rocks down.
		if (step.opening?.footfall)
			invidStepHeard.push({ kind: 'scout', at: step.opening.footfall, chases: true });
		if (step.opening?.mouth) {
			boom(step.opening.mouth, { size: BOOM_SIZE.invidSmall, dust: 1 });
			graze.spark(step.opening.mouth, FLASH_SIZE);
		}
		// Every foe's footfall swings the shotengai's lanterns near it, by its weight (#1056).
		const lanterns = lanternsNow();
		if (lanterns) for (const e of stomps) lanterns.kick('step', e.at, stompScale(e));
		// And hops the parked cars near its feet (#2404), by the same weight.
		const hop = carHopNow();
		if (hop)
			for (const e of stomps)
				hop.kick({ ...e.at, y: e.at.y - standOf(e.who.model) }, stompScale(e));
		// And shakes dust from the ceiling over a player underground, under its feet (#2460).
		if (stomps.length && rules !== spaceRules) {
			const fell = cityHere()?.ceilingDust?.footfalls(ear, stomps) ?? 0;
			// Counted for a headless check: the showers since the page opened.
			if (fell)
				document.body.dataset['overheadDust'] = String(
					Number(document.body.dataset['overheadDust'] ?? 0) + fell
				);
		}
		// On foot (#791): the ground shakes under the pilot for a building near them hit
		// and for each footfall nearby, one kick per step, never stacked on the other shakes.
		if (run.foot && footShakeScale > 0) {
			const fire = step.intruderFire;
			// Sat in a car (#810) none of it reaches the camera (#1498).
			const amp = pilotGroundShake(
				!!run.drive,
				run.foot.position,
				{
					hits: (fire?.shots ?? []).filter((s) => s.lands === 'world').map((s) => s.to),
					blasts: [...(fire?.blasts ?? []), ...(step.mines?.blew ?? [])],
					steps: [],
					// The Destroid's feet (#927), felt blocks away.
					giants: step.beacon?.footfall ? [step.beacon.footfall] : []
				},
				[
					// Every foe's footfall and landing, by its weight (#971 S4).
					...stomps.map((e) => stompShake(run.foot!.position, e)),
					// A fatal fall (#1127): the ground knocks as a close blast does.
					step.foot?.fatal ? fallShake() : 0
				]
			);
			if (amp > 0) graze.jolt(amp * footShakeScale);
			// And dust from the ceiling, indoors (#806): by the shake itself, not the eased view.
			if (amp > 0) siftCeiling(amp);
		}
		// What the Invid do to the ground (#3421): on foot, in the Cyclone's armour, and a beam on the Cyclone.
		const tremor = tremorFelt(run, ear, step.tremors) * footShakeScale;
		if (tremor > 0) {
			graze.jolt(tremor);
			siftCeiling(tremor);
		}
		// A battle pod pushing off into a jump (#728): its thrusters.
		for (const at of step.foeJumps ?? []) foeHeard.push({ kind: 'jump', at });
		// The city intruder's fire (#411): its tracers, and where it lands the
		// street shows it as it does the player's: the lanterns, the buildings' sound.
		// The parked Veritech (#451): the alarm from the first round at it, sparks
		// where it is hit, and where it is lost the kill's burst; the spare comes up.
		if (step.parked) {
			if (step.parked.hit && !step.parked.lost) {
				graze.spark(prev.craft.position, 5);
				// Its armour ringing under the rounds (#561), heard from where the pilot stands.
				if (impactSound) {
					const at = prev.craft.position;
					const ear = earAt ?? run.foot?.position ?? at;
					cityAudio?.hear([
						{
							event: 'carHit',
							distance: Math.hypot(at.x - ear.x, at.y - ear.y, at.z - ear.z),
							pan: alarmVoice(at, heardFrom()).pan
						}
					]);
				}
			}
			if (step.parked.lost) {
				boom(step.parked.lost, { size: BOOM_SIZE.kill });
				// The last one is MIA: its own kill plays below.
				if (!step.death?.mia) engineSound.film.kill();
				document.body.dataset['spare'] = run.death.mia ? 'lost' : 'rising';
			}
		}
		// The Alpha Fighter (#4473): lost, or hit.
		if (step.alphaFlight?.lost) {
			boom(step.alphaFlight.at, { size: BOOM_SIZE.kill });
			engineSound.film.kill();
		} else if (step.alphaFlight?.hurt) {
			graze.spark(prev.craft.position, 4);
			thud = kick(thud, 0.5);
		}
		// The pilot climbs out of the Veritech (#728).
		if (step.foot?.exited) engineSound.film.exit();
		if (step.foot?.exited || step.foot?.boarded) climbs = step.foot.exited ? 'out' : 'in';
		if (step.foot?.boarded && untouched(prev.hangar)) document.body.dataset['spare'] = 'boarded';
		if (step.intruderFire) {
			const { shots, blasts } = step.intruderFire;
			// Each gun's rounds from its own muzzle, flash and all (#1331): a pair
			// leaves both forearms, and two foes firing in one step each their own.
			for (const from of new Set(shots.map((s) => s.from)))
				intruderGunView.fire(
					shots.filter((s) => s.from === from),
					from
				);
			// Each burst's first round starts its sound, at the foe that fired it (#482).
			if (foeSoundLevel !== null)
				for (const shot of shots) {
					if (shot.opens) foeHeard.push({ kind: 'gun', at: shot.from });
					// Its impact cannon's pair (#728): the heavy beam, once a pair.
					if (shot.kind === 'cannon') foeHeard.push({ kind: 'cannon', at: shot.from });
				}
			for (const shot of shots)
				if (shot.kind === 'pulse' && shot.lands !== 'none')
					streetHit?.('round', shot.to, 1, shot.travelMs);
			if (blasts.length) {
				for (const at of blasts) boom(at, { size: BOOM_SIZE.missile });
				engineSound.film.missileBurst();
				for (const at of blasts) streetHit?.('missile', at);
			}
		}
		// The rounds going by (#3130, core/audio/nearMiss), followed on the tick; the crack only
		// answers. Counted, with the side it passed, for a headless check.
		if (nearMissOn && rules.death) {
			const body = capsOf(run).body === 'pilot' ? 'pilot' : 'machine';
			const who = run.death.mia ? null : ({ body, at: bodyAt(run) } as const);
			const passed = stepNearMiss(
				nearMiss,
				step.intruderFire?.shots ?? [],
				who,
				rules.death,
				STEP_MS
			);
			nearMiss = passed.state;
			const ear = passed.miss && heardFrom();
			if (passed.miss && ear) {
				const voice = crackVoice(passed.miss, ear);
				nearMissAudio?.crack(voice);
				document.body.dataset['nearMiss'] = `${++nearMisses}:${voice.pans[4]!.toFixed(2)}`;
			}
		}
		// The gun pod (#220): the rounds go out from the muzzle, each one kicks
		// the camera; the one that brings the intruder down blooms where it fell.
		if (step.gun) {
			if (gunShots.length) {
				gunView.fire(gunShots, muzzleOf(step.run));
				armFired = true;
				aimRounds += gunShots.length;
				// The Alpha's better guns kick harder (#4368).
				thud = kick(thud, GUN.kick * (1 + alphaGuns()) * gunShots.length);
				if (gunBrassOn) casingShots += gunShots.length;
			}
			// A foe's shield down (#796): its hull takes the rounds in small explosions on its body.
			for (const at of step.gun.hull ?? []) hullBoom(at, step.run.clock, false);
			// The overheat lock (#799): the pod ran out, or a press met it locked.
			if (step.gun.cue === 'overheat') shieldSound.overheat();
			else if (step.gun.cue === 'dry') shieldSound.dry();
		}
		// The pilot's hand blaster (#2896) and Cyclone's saddle gun (#3270); level follows Lunk's truck (#3469).
		blasterView?.step(
			step.blaster,
			step.blaster?.saddle
				? { weapon: 'saddle', level: 0 }
				: { weapon: 'blaster', level: truckLevel(step.run.trucks, 'blaster') }
		);
		armourSeen(step.armour, armourWire);
		// Anybody's missile and one of theirs met in the air (#4532): both go up there.
		for (const { at, to } of step.intercepts ?? []) {
			if (to) intruderGunView.cut(to);
			boom(at, { size: BOOM_SIZE.missile * (onEarth ? 0.8 : 1.3) });
		}
		if (step.intercepts?.length) engineSound.film.missileBurst();
		// The missiles (#221): the salvo's rush as it leaves, a star and a small
		// explosion for each that bursts, and the big one if they bring it down.
		if (step.missiles) {
			if (step.missiles.salvo) engineSound.missileLaunch();
			// Out of missiles (#989): the press met an empty bay.
			if (step.missiles.empty) shieldSound.emptyMissiles();
			const alone = step.missiles.bursts.filter((b) => b.met === undefined);
			if (alone.length) {
				for (const b of alone) boom(b.at, { size: BOOM_SIZE.missile });
				engineSound.film.missileBurst();
			}
			// A dumbfire (#445): one big blast, the heaviest boom, and a shake by how near it was.
			for (const burst of step.missiles.bursts) {
				if (!burst.dumb) continue;
				gunView.kill(burst.at);
				boom(burst.at, { size: BOOM_SIZE.dumbfire });
				for (const at of blastPoints(burst.at).slice(1)) boom(at, { size: BOOM_SIZE.missile });
				engineSound.film.kill();
				hullBangs.push({ of: 'kill', at: burst.at });
				const ear = bodyAt(run);
				const d = Math.hypot(burst.at.x - ear.x, burst.at.y - ear.y, burst.at.z - ear.z);
				graze.jolt(shieldTuning.downShake * Math.max(0.2, 1.5 - d / 120));
				document.body.dataset['dumbfire'] = String(
					Number(document.body.dataset['dumbfire'] ?? 0) + 1
				);
			}
			for (const at of step.missiles.hull ?? []) hullBoom(at, step.run.clock, true);
		}
		// The hull's echo (#3129, core/audio/hullEcho), counted down on the tick. Counted for a headless check.
		if (hullEchoOn) {
			const hold = rules === spaceRules ? null : cityHere();
			const inHold = !!hold && localeOf(hold.layout).shell;
			const back = stepHullEcho(hullEcho, hullBangs, inHold, heardFrom(), STEP_MS);
			hullEcho = back.state;
			for (const echo of back.echoes) {
				engineSound.film.hullEcho(echo);
				document.body.dataset['hullEcho'] = String(++hullEchoes);
			}
		}
		hullBangs.length = 0;
		// The targeting beacon (#927): taken, the pickup chime; the Destroid's feet heard
		// where they come down; its volley leaving; each round a dumbfire's blast that
		// wrecks the street round it; and the wrecks of what it killed.
		if (step.beacon) {
			const b = step.beacon;
			if (b.taken) shieldSound.chime();
			if (b.footfall) foeHeard.push({ kind: 'step', at: b.footfall });
			// The Destroid's feet (#927) swing the lanterns blocks away (#1056).
			if (b.footfall) lanternsNow()?.kick('giant', b.footfall);
			// And hop the parked cars round them (#2404): 378 t, felt further than a pod's step.
			if (b.footfall) carHopNow()?.kick(b.footfall, CAR_HOP.giant);
			if (b.launched?.length) {
				engineSound.missileLaunch();
				for (const at of b.launched.slice(0, 1)) boom(at, { size: BOOM_SIZE.hull });
			}
			const blastHit = b.landed?.length ? cityHit() : null;
			for (const at of b.landed ?? []) {
				gunView.kill(at);
				boom(at, { size: BOOM_SIZE.dumbfire });
				for (const p of blastPoints(at).slice(1)) boom(p, { size: BOOM_SIZE.missile });
				engineSound.film.kill();
				blastHit?.('dumbfire', at);
				const ear = bodyAt(run);
				const d = Math.hypot(at.x - ear.x, at.y - ear.y, at.z - ear.z);
				// In a car (#1735), only a round landing within its blast of the car rocks the seat.
				graze.jolt(
					worldJolt(run, 'strike', shieldTuning.downShake * Math.max(0.15, 1.2 - d / 160), at)
				);
			}
		}
		if (step.guardian && rules.guardian && guardianCode) {
			const { landingThud, footfallThudAt } = guardianCode.view;
			const footfallThud = footfallThudAt(run.mode?.stand ?? 0);
			const landed =
				step.guardian.landed === null
					? null
					: landingThud(step.guardian.landed, rules.guardian.tuning);
			const hit = landed ?? (step.guardian.footfall ? footfallThud : null);
			// A foot coming down, or a landing, is heard on what is close by (#225).
			const glass = hit && cityHit();
			if (glass && hit) {
				// Its own soles (#966 §2.4): Battloid's are lower than Guardian's.
				const foot = {
					...run.craft.position,
					y: run.craft.position.y - machineBody(run, rules.guardian.tuning).below + 1
				};
				if (landed) glass('landing', foot, (landed.sound - 0.55) / 0.45);
				else glass('stomp', foot, hit.sound);
			}
			// The parked cars by its feet hop (#2404): Guardian's and Battloid's both.
			const hop = hit && carHopNow();
			if (hop)
				hop.kick(
					{
						...run.craft.position,
						y: run.craft.position.y - machineBody(run, rules.guardian.tuning).below
					},
					craftHopWeight(landed ? landed.sound : null)
				);
			if (hit) {
				thud = kick(thud, hit.shake);
				// David's film footstep (#310), heavier for a landing.
				engineSound.film.footfall(hit.sound, landed !== null);
			}
			// Battloid's thruster hop (#705): the push off, on David's jump (#742);
			// the landing's thud is above.
			// Hop cracks (#804): the hop's landing cracks the ground under its feet.
			if (marks.cracksOn) marks.hopCracks(step.guardian);
			// Guardian's hard landing (#1243): the concrete cracks too, scaled with the impact.
			if (marks.cracksOn) marks.guardianCracks(step.guardian);
			if (step.guardian.hopped) {
				thud = kick(thud, footfallThud.shake);
				engineSound.film.hop();
				document.body.dataset['hops'] = String(Number(document.body.dataset['hops'] ?? 0) + 1);
			}
		}
		// The film clips' triggers (#310): the transform's and the gear's actuator, the SDF-1's alarm.
		if (step.form) {
			engineSound.film.transform();
			// Back to Fighter (#728): the takeoff's thrust under the transform.
			if (step.form.tookOff) engineSound.film.takeoff();
			// The form the craft heads for, on the page for tests and capture (#324).
			document.body.dataset['form'] = step.form.to;
		}
		// The actuator answers the same core gear event as the landing_gear clip (#1850 review).
		if (gearActuated(step.landing)) engineSound.film.gear();
		// The U.N. Spacy hangar's deck left a stop (#2419): David's lift, at the deck, both ways.
		if (step.spacyRide) {
			const ear = heardFrom();
			engineSound.film.hangarLift(
				hangarLiftFalloff(step.spacyRide.at, ear?.eye),
				alarmVoice(step.spacyRide.at, ear).pan
			);
		}
		if (step.siren) engineSound.film.alarm();
		// The breach torn open (#390): the explosion, the double alarm, and the heavy smoke.
		if (step.breach) {
			engineSound.film.breachTorn();
			game.mission.breachBurst();
			// The intruder's boom (#1303), the wound's size, and three round its lip.
			const { center: c, normal: nm, up } = run.mission.ship.breach;
			const side = {
				x: nm.y * up.z - nm.z * up.y,
				y: nm.z * up.x - nm.x * up.z,
				z: nm.x * up.y - nm.y * up.x
			};
			const out = (u: number, v: number) => ({
				x: c.x + nm.x * 10 + side.x * u + up.x * v,
				y: c.y + nm.y * 10 + side.y * u + up.y * v,
				z: c.z + nm.z * 10 + side.z * u + up.z * v
			});
			boom(out(0, 0), { size: BOOM_SIZE.tear });
			for (const [u, v] of [
				[-30, 12],
				[28, 8],
				[4, -24]
			] as const)
				boom(out(u, v), { size: BOOM_SIZE.breach });
		}
		// The waves (#447): the hold's rumble warns, then the next wave comes in: through
		// the doors high on the end wall (#594), which open for it (above); or, with
		// `?entry=ceiling`, tearing through the ceiling. Felt in a car too (#1628).
		if (step.waves && rules.arrival) {
			const { hole, half } = rules.arrival;
			if (step.waves.rumble) {
				engineSound.film.alarm();
				graze.jolt(worldJolt(run, 'wave', shieldTuning.downShake * 0.35));
			}
			const blasted = run.raid?.scene && run.raid.holes[run.raid.scene.hole];
			if (step.waves.newHole && blasted) {
				// A raid (#834): a wall tears open in an explosion somewhere new.
				const { hole: at, half: size, heading: h } = blasted;
				const on = (u: number, v: number) => ({
					x: at.x + h.x * 8 - h.z * u * size.z,
					y: at.y + v * (size.y ?? 0),
					z: at.z + h.z * 8 + h.x * u * size.z
				});
				// The intruder's boom (#1303), and smaller ones round the tear.
				gunView.kill(on(0, 0));
				boom(on(0, 0), { size: BOOM_SIZE.breach });
				for (const p of [on(-0.7, 0.3), on(0.6, -0.4), on(0.1, 0.8), on(-0.3, -0.7), on(0.8, 0.5)])
					boom(p, { size: BOOM_SIZE.breachEdge });
				engineSound.film.breachTorn();
				graze.jolt(worldJolt(run, 'wave', shieldTuning.downShake));
			} else if (step.waves.breach !== null && throughWall(rules.arrival)) {
				graze.jolt(worldJolt(run, 'wave', shieldTuning.downShake * 0.2));
			} else if (step.waves.breach !== null) {
				const below = (u: number, v: number) => ({
					x: hole.x + u * half.x,
					y: hole.y - 6,
					z: hole.z + v * half.z
				});
				gunView.kill(below(0, 0));
				boom(below(0, 0), { size: BOOM_SIZE.breach });
				for (const at of [below(-0.6, 0.2), below(0.5, -0.4), below(0.1, 0.7), below(-0.3, -0.6)])
					boom(at, { size: BOOM_SIZE.breachEdge });
				engineSound.film.breachTorn();
				graze.jolt(worldJolt(run, 'wave', shieldTuning.downShake));
			}
		}
		// The destructible city moves on with the step (#813), after every hit it took:
		// the glass due bursts, the cars due blow and the buildings due come down.
		stepCity(step);
		// Earth and Cyclone sounds (#3721): each `*Audio.wire.ts` reacts to the step.
		earthSounds.step({
			step,
			run,
			rules,
			stepMs: STEP_MS,
			ear: heardFrom(),
			layout: cityHere()?.layout ?? null
		});
		// Music moments (#3719): picked in core on the 60 Hz tick; render only switches tracks.
		musicDirector.step({ biome, run, step, rules, stepMs: STEP_MS });
		if (step.contact) graze.contact(step.contact);
		// The damage warning (#1173, #1269, core/death/alarm): David's clip, once per
		// burst on the sim clock, for a shield-down hit, the hull falling to one hit
		// from MIA (#441) and the parked Veritech under fire with the pilot out (#451).
		if (step.alarm) shieldSound.warn();
		// First contact (#266): the target brackets fly in once the intruder is in view.
		if (step.acquired) marker.acquire();
		// The grapple (#2313, #2355): core decided each moment on the tick; this only hears and shakes it.
		grappleFelt(step);
		// The car carried and hurled (#2356): the same, for its own moments.
		carryFelt(step);
		// A fly-by (#1382, core/flight/flyby): the fighter fast past a building's side,
		// decided on the tick; the whoosh only answers it. Counted for a headless check.
		if (step.flyby) {
			engineSound.flyby();
			flybys++;
			document.body.dataset['flyby'] = String(flybys);
		}
		// Rammed the intruder (#903): its hit flash and sparks where they touched, a jolt by
		// how hard. The player's shield flashes and sounds through step.hit, below.
		if (step.ram) {
			boom(step.ram.at, { size: BOOM_SIZE.missile });
			graze.spark(step.ram.at, 3 + 4 * step.ram.strength);
			graze.jolt(shieldTuning.downShake * 0.6 * step.ram.strength);
			document.body.dataset['rams'] = String(Number(document.body.dataset['rams'] ?? 0) + 1);
		}
		// Death (#441): a hull hit throws sparks; a surviving Earth swipe jolts (#3739); the killing blow bursts and stops the world.
		if (step.death?.hull && capsOf(run).body === 'machine') graze.spark(run.craft.position, 5);
		if (step.death?.pilot) graze.jolt(ARMOUR_FELT.blow);
		if (step.death?.mia) {
			if (capsOf(run).body === 'machine') boom(run.craft.position, { size: BOOM_SIZE.kill });
			// On foot on Earth (#3461) David's take plays instead, or under the blast that did it.
			if (!pilotDown.killed(step) || step.pilotDown?.blast) engineSound.film.kill();
			graze.jolt(shieldTuning.downShake * 1.5);
			hitStop = startHitStop(
				hitStop,
				{ strength: 1 },
				defaultHitStopTuning,
				prefersReducedMotion()
			);
			continue;
		}
		if (step.pilotDown) {
			pilotDown.killed(step);
			if (step.pilotDown.blast && !collapseShotPlays()) engineSound.film.kill();
		}
		landedAt = Math.max(landedAt, step.guardian?.landed ?? 0);
		if (step.hit && !(struckBy && struckBy.strength > step.hit.strength)) struckBy = step.hit;
		if (step.hit) {
			// The shield absorbed it (#720): David's shield hit. Down, the hull took it: the warning alone.
			if (shieldSfxOn && shieldAbsorbed(step.hit)) shieldSound.hit(step.hit.strength);
			// The shield is down (#227): the hit lands hard. The run knocked the nose.
			// Its damage warning sounds through step.alarm, above.
			if (step.hit.down) graze.jolt(shieldTuning.downShake);
			// A hard hit holds the frame (#263), the screen's only (#1604): the steps run on.
			hitStop = startHitStop(hitStop, step.hit, defaultHitStopTuning, prefersReducedMotion());
		}
		// The kill is a hard hit too (#220 on #263): the ink frame.
		if (step.gun?.events.includes('killed') || step.missiles?.events.includes('killed'))
			hitStop = startHitStop(
				hitStop,
				{ strength: 1 },
				defaultHitStopTuning,
				prefersReducedMotion()
			);
	}
	const impact = hitStopFlash(hitStop);
	impactFrame.show(impact);
	// What is still in the air when MIA (#460): slowed, then frozen with the
	// frame; the sounds keep the real time. Alive, both are the frame's own.
	// A headless check's hand on the trigger (tools/dev only, #771): an intruder's killing shot from `__robotechKill` metres off.
	if (import.meta.env.MODE !== 'production' && rules.death && !run.death.mia) {
		const kill = (globalThis as { __robotechKill?: Vec3 }).__robotechKill;
		if (kill) actOn({ kind: 'kill', from: { x: kill.x, y: kill.y, z: kill.z } });
	}
	// `?shotblow=down` (#4079, capture only): the killing blow, once a Battloid stands.
	if (shotBlow === 'down' && run.mode && standsIdle(run.mode)) {
		shotBlow = null;
		actOn({ kind: 'kill', from: { x: 0, y: 5, z: 60 } });
	}
	// Down in a shared world (#3032): a teammate's fight, from behind them, until the wave is over.
	const watchEye =
		downed?.frame(
			run,
			miaScreenMs(),
			performance.now(),
			dt,
			camClipOn && joinedCity ? cityCast(joinedCity) : null,
			camClipOn && joinedCity ? cityCast(joinedCity, true) : null
		) ?? null;
	// Lost with their Veritech, there is none hanging where it went.
	const wreckGone = !!watchEye && !run.death.mia?.afoot;
	if (wreckGone !== craftGone) game.showCraft(!(craftGone = wreckGone));
	// Into the MIA screen (#460), after a collapse's shot of the building coming down (#1518).
	const down = miaScreenMs();
	/** ...as the picture and the sound hold by it. */
	const fxDown = miaMs();
	// MIA silences the world (#637): the killing blow's explosion aside, until the next run.
	// Earth's credits and post-run scores stay silent too (#3411, #3791).
	const hushed = miaHushed(miaHushOn, fxDown) || earthEnding.open;
	engineSound.hush(hushed);
	shieldSound.hush(hushed);
	const fxDt = dt * miaFxScale(fxDown);
	const fxClock = fxNow();
	inkPanel.set(miaInk(fxDown));
	// The arrival's city (#215): fetched as the craft crosses, built under the
	// black, then entered; a failure offers the replay (core/arrival/flow).
	const handoff = arrivalFlow.frame(run, paused);
	run = handoff.run;
	// The build is half a second of main-thread work: not time to fly through.
	if (handoff.slow) discardDelta = true;
	// Into the city (#2006): the card goes up on the arrival's black with the city's name,
	// and holds the run until the city is ready, as at the start (core/biomeCard).
	const raised = cardOnEntry(cardOn, handoff.entered, null, cardCut);
	if (raised) {
		run = netClient.act(run, { kind: 'card', entry: raised.entry, cut: raised.cut }, rules);
		cardView.name(biomeName('city'));
		void awaitBiome(true);
	}
	// The biome card (#1756): only read here, as black as its step left it.
	if (cardOn && !joinCover.up) {
		const card = run.card ?? null;
		// The doors are shut and the city is not in (#3015): its loading screen, before the build blocks the page.
		const loadingCover = loadingCovers(handoff.loading, card);
		if (loadingCover) {
			loadingSince ??= performance.now();
			if (!loadingNamed) cardView.name(biomeName('city'));
			loadingNamed = true;
		} else {
			loadingSince = null;
			loadingNamed = false;
		}
		cardView.show(
			loadingCover ? 1 : cardCover(card, cardTuningOf(card)),
			loadingCover
				? performance.now() - loadingSince!
				: card?.phase === 'black'
					? // Continued to (#2907), it has said "Loading…" since the first paint.
						card.phaseMs + (continued ? SLOW_MS : 0)
					: 0
		);
		const cardSaid = card?.phase ?? 'armed';
		if (document.body.dataset['card'] !== cardSaid) document.body.dataset['card'] = cardSaid;
	}
	// Everything that covers the world has moved for this frame: the one answer, before the picture (#3304).
	const covers = {
		title: document.body.dataset['intro'] === 'title',
		joining: joinCover.up,
		loading: !!handoff.loading,
		card: run.card ?? null,
		black: run.arrival ? arrivalBlack(run.card ?? null, arrivalCover(run.arrival)) : 0
	};
	worldCover.frame(covers);
	// How long the player waits for a place (#3864): over once nothing covers it and the run moves.
	if (timings.live) {
		timings.live.covered = worldCover.on;
		const cardUp = cardHolds(covers.card);
		timings.live.frame({
			title: covers.title,
			joining: covers.joining,
			loading: covers.loading || cardUp,
			playable: !worldCover.on && !cardUp,
			paused
		});
	}
	// Under the victory stamp (#3204) the clock holds, so its last step is drawn whole:
	// between steps, whatever is placed by it (the trams) would shake back and forth.
	const stampDown = clockHeld(run, rules);
	const alpha = stampDown ? 1 : accumulator.carry / STEP_MS;
	/** One moment for every look at the other players this frame: a car in a hand is drawn with it (#3006). */
	const othersAt = performance.now();
	// What is left of the server's last correction (#2432); none in single player.
	const eased = netClient.ease?.(alpha) ?? null;
	const pose = easePose(interpolatePose(run.craftBefore, run.craft, alpha), eased);
	// The impact frame inks the fighter; the bubble's flare would swallow it whole.
	if (impact) shield?.reset();
	else shield?.frame(pose.position, run.shield, fxClock);
	// The pinpoint barrier (#265): in space only, never in a joined world's city (#2510).
	barrier?.frame(dt, barrierAllowed({ run, rules, spaceRules }));
	// A reset clears the chase camera: the motes take the jump as a cut (#154).
	game.motes.frame(fxDt, camera === null);
	// ...and the boom's pull-in (#864) takes it as a cut.
	if (camera === null) boomReach = null;
	// Slipstream (#267): the streaks lengthen with the wake.
	const wake = rules.slipstream ? (run.wake ?? 0) : 0;
	if (rules.slipstream) game.motes.stretch(stretchedBy(wake, prefersReducedMotion()));
	const liveZoom = liveCameraZoom();
	{
		const zoomSaid = liveZoom?.firstPerson ? 'fp' : (liveZoom?.scale ?? 1).toFixed(2);
		if (document.body.dataset['camZoom'] !== zoomSaid) document.body.dataset['camZoom'] = zoomSaid;
	}
	drawnZoom =
		camera === null ? drawnCameraZoom(liveZoom) : easeCameraZoom(drawnZoom, liveZoom, fxDt);
	const ended = msSinceEnd(run);
	const holding = !!(run.doors && (run.autopilot || ended !== null));
	const prevCamera = camera;
	const baseChase = holding ? chaseCamera(pose, prevCamera, fxDt, flightTuning.lag) : null;
	camera =
		(run.intro && introCamera(run.intro, rules.intro!)) ||
		// Down through the ceiling, then round into the chase seat (#215).
		(run.arrival &&
			rules.arrival &&
			arrivalCamera(
				run.arrival,
				rules.arrival,
				pose,
				chaseCamera(pose, null, fxDt, flightTuning.lag)
			)) ||
		chaseCamera(pose, prevCamera, fxDt, flightTuning.lag, drawnZoom);
	// The autopilot flies the craft in; the camera eases to a halt in space to
	// watch it go and the doors close (#200, #343). Before the street seat and
	// the orbit, which build on it: held after them, it never reached the eye.
	// Continuous world and vehicle loops also fall silent under Victory, End run, and Earth's ending (#3791).
	const audioEnded = ended !== null || runSoundEnded(run, rules) || earthEnding.open;
	if (holding && baseChase) {
		const now = run.clock - STEP_MS + alpha * STEP_MS;
		const breach = run.mission.ship.breach;
		holdAt ??= startHold(baseChase, pose, breach, now);
		const zoomOffset = isDefaultCameraZoom(drawnZoom) ? undefined : sub(camera.eye, baseChase.eye);
		camera = heldView(camera, breach, holdAt, now, zoomOffset);
	}
	// On foot (#222): the pilot, drawn between steps, and the shoulder camera.
	// Not the arrival's city once Restart pass is back in space (#3192).
	const cityNow = pageCity({
		boot: city,
		arrival: arrivalCity?.city ?? null,
		joined: joinedCity,
		arrived: rules !== spaceRules || !!run.arrival
	});
	// What the player is (#971 S5): one mode, one row of MODE_CAPS, for every system below.
	const playerMode = playerModeOf(run);
	const caps = MODE_CAPS[playerMode];
	input.setMode(playerMode);
	if (modeNow !== playerMode || alphaNow !== inAlphaNow()) {
		modeNow = playerMode;
		alphaNow = inAlphaNow();
		showBattloidButton();
	}
	// Watching a teammate (#4565, #4566): whether their body is on foot/in a car, for near clip,
	// hold clearance, and foot-scale interior/door streaming.
	const watchFoot = !!watchEye && isFootPose(downed?.who?.pose);
	const watchedPose = watchEye ? (downed?.who?.pose ?? null) : null;
	if ((run.foot || watchFoot) && cityNow && rules.foot)
		footStage ??= cityNow.foot?.stage(rules.foot.tuning, ownLivery) ?? null;
	// The Cyclone's armour lost off the ground (#4089): down with it, and the eye further, to its knees.
	const fell = cityHere()?.drive?.fell(run, rules, fxClock);
	const pilotNow =
		run.foot && run.footBefore
			? lowered(
					sunk(easePilot(lookNow(lerpPilot(run.footBefore, run.foot, alpha)), eased)),
					fell?.body ?? 0
				)
			: null;
	// Whatever the pilot holds (#918), in the right fist (#862): the arm takes it.
	footStage?.carry(carryPose && !!pilotNow && !!heldBy(run, rules));
	// The hand blaster (#2896), in the hand that is free: held out a moment after a shot.
	footStage?.blaster(
		playerMode === 'foot' && rules.blaster && rules.foot && !run.opening
			? {
					side: heldBy(run, rules) ? 'L' : 'R',
					out: rules.foot.code.blasterOut(run.blaster, rules.blaster),
					fired: run.blaster?.fired ?? 0
				}
			: null
	);
	// How hurt they are (#4072): the Earth rider's suit wears it, here and in the saddle.
	const riderHarm = pilotHarm(run);
	footStage?.hurt(riderHarm);
	// The train drawn on the run's clock (#932), between steps as the pilot is,
	// so the car a rider stands in is the car drawn; under MIA its own clock slows it (#460).
	if (cityNow && fxDown === null)
		cityNow.view.tramAt?.((run.clock - STEP_MS + alpha * STEP_MS) / 1000, run.tramHolds);
	// The trams' cars (#1016) are walls to the camera too, where they are drawn.
	if (footStage && pilotNow && rules.foot?.tram && rules.foot.tramRide !== 'classic') {
		const code = rules.foot.code;
		const frame = code.tramFrame(
			rules.foot.tram,
			(run.clock - STEP_MS + alpha * STEP_MS) / 1000,
			run.tramHolds ?? code.NO_HOLDS
		);
		const p = pilotNow.position;
		footStage.movers(code.boxesOfMovers(frame, p.x, p.z, 6, LAYER.MOVING, p.y - 2, p.y + 5));
	}
	// In the tram (#932), the camera at the pilot's eyes, as in a lift car.
	footStage?.tram(!!run.foot && !!run.tramRide);
	// Riding a building's lift (#634): the car under their feet, its doors shut.
	footStage?.ride(run.lift ?? null);
	// Driving (#810): the chase seat behind the car, the pilot put away.
	// In a car (#810), the pilot sat in the seat they took (#1333): core's seat, the car's size.
	const driveCar = run.drive && rules.drive ? rules.drive.cars[run.drive.id] : undefined;
	// Its body between steps, as the pilot is (#2676): the car and whoever sits in it are drawn by this one.
	const driven =
		run.drive && rules.drive ? rules.drive.code.bodyBetween(driveBefore, run.drive, alpha) : null;
	footStage?.drive(
		driven && driveCar && rules.drive
			? {
					seat: driven.seat,
					...rules.drive.code.seatSpot(driveCar, driven.seat),
					// Tipped with the car's body as drawn (#2461, #2568): up a ramp, round a turn, down in a wreck.
					tilt: cityNow?.drive?.stance(driven, fxClock),
					// A Cyclone is drawn with its rider on it (#2910).
					hidden: cityNow?.drive?.rides(driven.id) ?? false,
					// Folding into armour (#2915), the camera goes to its shoulder.
					armour:
						driven.armour && rules.drive.code.inArmour(driven)
							? {
									k: driven.armour.k,
									legs: rules.drive.code.ARMOUR.legs,
									air: !!driven.air,
									aloft: driven.armour.aloft ?? 0
								}
							: undefined
				}
			: null
	);
	// Downed on foot (#1102): the pilot takes the guard under the MIA stamp and holds still.
	footStage?.downed(playerMode === 'foot' && down !== null);
	// Every cutscene's eye kept inside the hold (#1126), pulled toward what it
	// frames; a new cutscene's camera goes through here too. `?camclip=off` lets it out.
	const inHold = <V extends ChaseView>(shot: V | null): V | null =>
		shot && camClipOn && cityNow
			? keepCutInHull(shot, holdOf(cityNow), HOLD_CLEARANCE.craft)
			: shot;
	// Minmei's cassette put on (#450): the cutscene's eye, behind the Zentraedi it took.
	const tapeShot = inHold(cassetteShot(alpha));
	// A raid's cutscene (#834): its eye, wherever the player is.
	const raidEye = inHold(raidShot(alpha));
	// The Destroid's cutscene (#1030) under the same letterbox.
	const windowEye = raidEye ? null : inHold(windowShot(alpha));
	const destroidEye = inHold(destroidShot(alpha));
	// MIA under a collapsing building (#1518): the eye out on the street, watching it come down,
	// held there under the MIA screen. Reads only the MIA's building (view).
	const fallenOn = rules.death && collapseShotPlays() ? (run.death.mia?.building ?? null) : null;
	const fallenLayout = cityNow?.layout ?? null;
	if (fallenOn === null || !fallenLayout || !cityNow) collapseEyeMade = null;
	else if (collapseEyeMade?.[0] !== fallenLayout || collapseEyeMade[1] !== fallenOn)
		collapseEyeMade = [
			fallenLayout,
			fallenOn,
			inHold(collapseShot(fallenLayout, fallenOn, holdOf(cityNow)))
		];
	const collapseEye = collapseEyeMade?.[2] ?? null;
	// In first person (#3396) the player's own body or car is put away for their own eyes only: any
	// other eye that draws this frame (a cut, a teammate's fight, a debug camera) sees it.
	const ownEyes =
		drawnZoom.firstPerson &&
		seat === null &&
		!(
			watchEye ??
			tapeShot ??
			raidEye ??
			destroidEye ??
			windowEye ??
			collapseEye ??
			openingWire?.view(run, alpha, null) ??
			(shotOn(run.regis?.shot, run.clock) || null) ??
			shotCamView(alpha, pilotNow) ??
			city?.interior ??
			city?.kitViewer
		);
	// Stood where they got off the Cyclone, they are drawn getting off it (#4086): armed, down or in
	// first person, on their own feet.
	const gunOut = !!rules.blaster && !!rules.foot?.code.blasterOut(run.blaster, rules.blaster);
	const onFeet = playerMode === 'foot' && !ownEyes && down === null && !gunOut;
	const getsOff = cityHere()?.drive?.leaving(onFeet ? pilotNow : null, run.cars, fxClock) ?? false;
	footStage?.leaving(getsOff);
	const boarded = down === null ? run.mode : null;
	footStage?.climb(
		boarded && { at: pose.position, turn: pose.orientation, stand: boarded.stand },
		climbs
	);
	climbs = null;
	const footPilot = pilotNow && lowered(pilotNow, fell?.eye ?? 0);
	const streamFocus = interiorFocusOf(
		watchedPose,
		footPilot,
		pose.position,
		run.mode,
		rules.foot?.tuning
	);
	const footFrame =
		footStage?.frame(
			footPilot,
			dt,
			drawnZoom,
			ownEyes,
			watchedPose ? (streamFocus.kind === 'foot' ? streamFocus : null) : undefined
		) ?? null;
	// On foot too, the shoulder camera stays inside the hold (#954).
	const footView =
		footFrame && camClipOn && arrivalOver(run.arrival) && !run.intro
			? keepInHull(footFrame, holdOf(cityNow), HOLD_CLEARANCE.foot)
			: footFrame;
	// The observer (#971 S5, #966 §2): on foot, the pilot's shoulder draws, is
	// shaken and is heard from; in the machine (or a debug seat on the machine)
	// whichever chase rig the consumer reads, `camera` or the clipped `view`.
	const observe = <V extends ChaseView>(chase: V): V | NonNullable<typeof footView> =>
		caps.observer === 'shoulder' && seat === null && footView ? footView : chase;
	// Down and watching a teammate (#3193), heard as them: their eye, and the walls round them.
	const listener = listenerOf(watchEye, downed?.who ?? null, {
		ear: observe(camera),
		at: pilotNow?.position ?? run.craft.position,
		soles: pilotNow?.position ?? null
	});
	observerView = listener.ear;
	// Drivable cars (#810): the car driven, where the pilot sits between steps, and every car moved.
	const ownCar =
		run.drive && pilotNow
			? { id: run.drive.id, position: pilotNow.position, facing: pilotNow.facing }
			: null;
	// The ungated city: it also clears the driven cars when the page is back in space (#3192).
	// One another player drives, where they are drawn (#2489); whoever shares ours, in it (#2490).
	const carsDrawn = mpTabs
		? mpTabs.drawnCars(othersAt, carsShown(pose, alpha), rules.drive?.cars, ownCar)
		: carsShown(pose, alpha);
	cityHere()?.drive?.frame(
		driven,
		carsDrawn,
		ownCar,
		observerView.eye,
		// The effects' clock: the burning car plays slowly through MIA's slow blow (#1604).
		fxClock,
		// Whose driver has stalled or dropped (#3049), as `drawnCars` above has just found.
		mpTabs?.fadedCars,
		pilotNow,
		ownEyes && caps.observer === 'shoulder',
		riderHarm
	);
	// ...and its idle (#810): the car's or the van's, climbing with its speed, into the red flooring
	// it (#1393, the car record's boost); quiet paused, over or dead.
	if (rules.drive && run.foot) driveAudioWanted();
	driveAudio?.frame(
		run.drive && rules.drive && !paused && !audioEnded && run.drive.cls !== 'cyclone'
			? idleVoice(
					run.drive.cls,
					Math.hypot(run.drive.vx, run.drive.vz),
					// The roof car's own top (#1857): its engine climbs to the red at its speed, not past it.
					rules.drive.tuning.classes[run.drive.cls].top *
						(rules.drive.cars[run.drive.id]?.topScale ?? 1),
					rules.drive.code.engineOn(run.drive),
					run.drive.boost
				)
			: null
	);
	// Muffled indoors (#719): on foot under a roof (the roam brain's check), the world outside goes dull.
	if (muffleOn) {
		const world = listener.soles && cityNow ? roamWorldOf(cityNow) : null;
		const building = world && listener.soles ? shelterOf(world, listener.soles) : -1;
		muffleHome = world && building >= 0 ? { world, building } : null;
		engineSound.muffle(!!muffleHome);
		// The building the pilot hides in, or -1, for a headless check.
		const said = String(muffleHome?.building ?? -1);
		if (document.body.dataset['muffle'] !== said) document.body.dataset['muffle'] = said;
	}
	// Boulevard tunnel acoustics (#2225): shift engine, gunfire, footsteps, and car audio inside the tunnel.
	{
		const tunnel = cityNow ? tunnelOf(cityNow.layout) : null;
		const inside = !!(tunnel && inTunnel(tunnel, listener.at));
		engineSound.tunnel(inside);
		const said = inside ? '1' : '0';
		if (document.body.dataset['tunnelAudio'] !== said) document.body.dataset['tunnelAudio'] = said;
	}
	// The opening on Earth (#2913), while it holds the player.
	const openingEye = openingWire?.view(run, alpha, footView) ?? null;
	// The Regis's first line (#4164): on the one she is in and those that hear it, and back to the player's own eye.
	const regisEye =
		ended === null && !run.death.mia
			? regisShotView(run.regis?.shot, run.scouts ?? [], run.clock, alpha, observe(camera))
			: null;
	const cutEye = raidEye ?? destroidEye ?? windowEye ?? openingEye?.shot ?? regisEye;
	{
		// For the capture and the checks: the building the shot watches, and from where.
		const e = collapseEye?.eye;
		const said = e ? `${fallenOn}:${e.x.toFixed(0)}:${e.y.toFixed(0)}:${e.z.toFixed(0)}` : '';
		if ((document.body.dataset['collapseShot'] ?? '') !== said)
			document.body.dataset['collapseShot'] = said;
	}
	// The punch-in cut (#1483) is shot in a room: a near plane to suit, as is the opening's look at the
	// engine (#2913). Watching a teammate (#4565) uses their body's near plane, not the dead player's.
	// Otherwise the pilot's on foot, or the machine's (#4331).
	const shotNear = watchEye
		? null
		: windowEye && cutEye === windowEye
			? WINDOW_CUT.near
			: (openingEye?.near ?? null);
	const near = lensNear(shotNear, watchEye ? watchFoot : !!footFrame);
	const cam = game.scene.activeCamera;
	// Only as it changes: a debug viewer (the kit's, a room's) has its own.
	if (cam && near !== lensAt) {
		cam.minZ = near;
		lensAt = near;
	}
	cutPlaying = cutEye !== null && ended === null;
	if (!cutPlaying) cutSkip = false;
	// The bars and the hidden HUD only for a cut that holds the player (#849); the Regis's shot does not (#4408).
	letterbox.frame(cutPlaying && !keepsControl(cutEye, regisEye));
	// The shutters that started up or down this frame (#420).
	for (const sound of footStage?.sounds ?? []) doorAudio?.play(sound.kind, sound.d);
	// A lift opening on the pilot's floor (#867): David's chime, at its doors.
	for (const chime of footStage?.chimes ?? [])
		engineSound.film.liftChime(chimeFalloff(chime.d), alarmVoice(chime.at, listener.ear).pan);
	// Every building inside (#629): round the Veritech too, standing or flying
	// low, each drawn whole behind its windows. Watching a teammate (#4566) streams round them.
	const footStreamed = !!footStage && streamFocus.kind === 'foot';
	if (!footStreamed && rules.foot && cityNow?.foot?.around)
		cityNow.foot.around.frame(streamFocus.x, streamFocus.y, streamFocus.z);
	// The insides round a Veritech standing on the street (#410), built ahead a
	// slice a frame, so the pilot getting out never waits on one.
	else if (
		!footStreamed &&
		streamFocus.kind === 'craft' &&
		streamFocus.groundedWalker &&
		cityNow?.foot
	) {
		const stream = cityNow.foot.world.interiors;
		stream.focus(streamFocus.x, streamFocus.z);
		stream.step(1.5);
	}
	// Every building inside (#629): what is drawn and held, for a headless check.
	if (cityNow?.foot?.around) {
		const said = cityNow.foot.around.said();
		if (document.body.dataset['insides'] !== said) document.body.dataset['insides'] = said;
	}
	// Where the pilot is, its look and the building it is at, for a headless check.
	const footSaid = pilotNow
		? `${pilotNow.position.x.toFixed(2)},${pilotNow.position.y.toFixed(2)},${pilotNow.position.z.toFixed(2)},${pilotNow.yaw.toFixed(3)},${footStage?.building ?? -1}`
		: 'in';
	if (document.body.dataset['foot'] !== footSaid) document.body.dataset['foot'] = footSaid;
	// The lift car the pilot stands in, stopped, and the button the reticle is on (#577): for a headless check.
	const liftSaid = pilotNow && footStage ? `${footStage.inCar},${footStage.aimed}` : '';
	if (document.body.dataset['lift'] !== liftSaid) document.body.dataset['lift'] = liftSaid;
	// The suit's radar button (#1158): its sound on each press the step counted.
	const suitPresses = pilotNow?.radar?.presses ?? 0;
	if (suitPresses > suitPressesHeard) shieldSound.suitButton();
	suitPressesHeard = suitPresses;
	radarHud.frame(
		cityNow?.foot ?? null,
		pilotNow,
		run.autopilot || ended !== null ? null : run.craft.position,
		paused ? 0 : dt,
		// On Earth, only the last Invid of a wave that has gone on a while (#2906).
		radarFoes && pilotNow
			? (rules.invid?.code.strays(run, rules) ??
					allFoes(run).flatMap((f) => (leadAlive(f) ? [f.position] : [])))
			: [],
		veritechOnRadar({
			enabled: radarSpare && !run.noMachine,
			onFoot: !!pilotNow,
			mia: !!run.death.mia,
			craft: run.craft.position
		}) ??
			(radarSpare && pilotNow ? (rules.garages?.code.earthBikeOnRadar(run, rules) ?? null) : null),
		// The other players in multiplayer (#1592): a white ring each with their colour as the dot.
		pilotNow ? (mpTabs?.players(othersAt, rules.places) ?? []) : [],
		// Their names on the enlarged map (#3004): on foot, never in a car.
		!run.drive,
		// Salvage still to take (#4098), on Earth.
		pilotNow ? (rules.scrap?.code.salvageOnRadar(run, rules) ?? []) : [],
		// The Alpha Fighter's hangar (#4362), once its cloth is off.
		pilotNow ? (rules.alphaHangar?.code.hangarOnRadar(run, rules) ?? null) : null
	);
	// Guardian (#218): the street seat, and its feet's jolts.
	thud = settle(thud, fxDt, 0.18);
	const street =
		run.mode && guardianCode
			? shakeView(
					calmed(thud, prefersReducedMotion()),
					guardianCode.view.streetView(
						camera,
						pose,
						run.mode.progress,
						run.mode.stand,
						lookBefore + ((run.look ?? 0) - lookBefore) * alpha,
						drawnZoom
					)
				)
			: camera;
	const eye =
		seat === null || !guardianCode
			? street
			: guardianCode.view.pull(
					guardianCode.view.orbit(street, pose.position, seat),
					pose.position,
					seatDist
				);
	arrivalCity?.frame(run.arrival);
	// The doors high on the end wall (#594): open for whatever is still to come
	// through, shut behind it; open at once under the arrival's black.
	if (arrivalCity && rules.arrival) {
		const foes = allFoes(run);
		// ...another player of a shared world among them (#3030).
		const crafts = Object.values(run.machines ?? {}).map((m) => m.craft.position);
		const others = outside(rules.arrival, crafts);
		const want = doorsWanted(rules.arrival, run.arrival, run.craft.position, foes, others);
		const open = arrivalCity.doors(want, dt, !!run.arrival && arrivalCover(run.arrival) >= 1);
		// David's blast doors (#658): heard from the doorway as they open, on the engine's bus.
		if (open !== null && blastDoorsOn) {
			if (!blastDoorAsked) {
				blastDoorAsked = true;
				void import('./ui/blastDoorAudio')
					.then(({ createBlastDoorAudio }) => {
						blastDoorAudio = createBlastDoorAudio(engineSound);
					})
					.catch((error: unknown) => console.error('Blast door sound could not load', error));
			}
			blastDoorAudio?.frame(open, rules.arrival.hole, listener.ear);
		}
		// A raid's holes (#834): torn open, space through them, shutters shut behind each wave.
		// The new one only once its explosion covers it (#1476): core's open time, read here.
		const holes = openHoles(run.raid);
		const wanted = holes.map((_, i) => shutterWanted(holes, i, foes));
		arrivalCity.holes(holes, wanted, dt);
		// David's airlock close (#850 C) at each hole whose shutter starts down, heard from the cutscene's eye.
		const ear = raidEye ?? listener.ear;
		for (const i of shutterSlams(shuttersOpen, wanted)) {
			const at = holes[i]!.hole;
			const d = ear ? Math.hypot(at.x - ear.eye.x, at.y - ear.eye.y, at.z - ear.eye.z) : NaN;
			engineSound.film.shutterSlam(slamFalloff(d), alarmVoice(at, ear).pan);
		}
		shuttersOpen = wanted;
		if (airRushOn) {
			airRush = stepAirRush(airRush, run.raid, wanted, fxClock, !!run.waves?.over);
			if (airRush && !airRushAsked) {
				airRushAsked = true;
				void import('./ui/airRushAudio')
					.then(({ createAirRushAudio }) => {
						airRushAudio = createAirRushAudio(engineSound);
					})
					.catch((error: unknown) => console.error('Air rush sound could not load', error));
			}
			const howls =
				airRush && ear && !frozen && !paused && !audioEnded && airRushing(airRush, fxClock);
			const at = howls ? airRush!.hole.hole : null;
			airRushAudio?.frame(
				at ? slamFalloff(Math.hypot(at.x - ear!.eye.x, at.y - ear!.eye.y, at.z - ear!.eye.z)) : 0,
				at ? alarmVoice(at, ear).pan : 0
			);
			// For a headless check (#2583): the air is going out.
			document.body.dataset['airRush'] = howls ? 'on' : 'off';
		}
	} else if (airRush) {
		// Out of the city (Restart pass): the rush, and its howl, stay behind (#2583).
		airRush = null;
		airRushAudio?.frame(0, 0);
		document.body.dataset['airRush'] = 'off';
	}
	// The HUD rides the descent hidden and powers up at the handover, as it
	// does off the catapult (ui/intro.css, #180).
	const arrivalHud = run.arrival && (run.arrival.phase === 'descent' ? 'launch' : 'flight');
	if (arrivalHud && document.body.dataset['intro'] !== arrivalHud) {
		document.body.dataset['intro'] = arrivalHud;
	}
	if (run.doors) game.mission.doors(ended === null ? 0 : doorsClosed(ended));
	lean = stepLean(lean, run.roll, dt);
	if (run.intro) overlay!.update(run.intro.phase, input.device);
	game.deckStrobes(run.intro?.phase ?? null, run.intro?.phaseMs ?? 0);
	// The intruder leading the way in (#226), and its wake; else the mission's.
	// Shot down (#220), it is gone: no model, no wake, no voice, no marker.
	const lead = leadAlive(run.lead) ? run.lead : null;
	const leadAt = lead && {
		x: lead.before.x + (lead.position.x - lead.before.x) * alpha,
		y: lead.before.y + (lead.position.y - lead.before.y) * alpha,
		z: lead.before.z + (lead.position.z - lead.before.z) * alpha
	};
	// The foe in the Battloid's grip strains against it (#2418), where it is drawn.
	const strain = strainNow(alpha);
	const strained = (foe: object) => (strain && strain.foe === foe ? strain : null);
	const leadStrain = lead && strained(lead);
	if (lead)
		game.mission.lead(
			leadStrain ? shifted(lead.before, leadStrain.at) : lead.before,
			leadStrain ? shifted(lead.position, leadStrain.at) : lead.position,
			leadStrain ? twisted(lead.orientation, -leadStrain.twist) : lead.orientation,
			alpha,
			lead.moving,
			foeLook(lead, pods, podWalk, alpha, rauRig)
		);
	else game.mission.update(run.missionBefore, run.mission, alpha);
	// The foes' shields (#796): each one a hit has lit, on its body where it is drawn.
	if (foeShieldView) {
		const lit: FoeShieldDraw[] = [];
		for (const foe of allFoes(run)) {
			if (!foe?.shield || !leadAlive(foe)) continue;
			lit.push({
				position: {
					x: foe.before.x + (foe.position.x - foe.before.x) * alpha,
					y: foe.before.y + (foe.position.y - foe.before.y) * alpha,
					z: foe.before.z + (foe.position.z - foe.before.z) * alpha
				},
				shield: foe.shield,
				model: foeModel(foe, pods)
			});
		}
		foeShieldView.frame(lit, fxClock);
	}
	// The wave's other foes (#447), each a copy of the intruder's model.
	game.mission.escorts(
		(run.waves?.escorts ?? [])
			.filter((foe) => leadAlive(foe))
			.map((foe) => {
				const st = strained(foe);
				return {
					before: st ? shifted(foe.before, st.at) : foe.before,
					now: st ? shifted(foe.position, st.at) : foe.position,
					orientation: st ? twisted(foe.orientation, -st.twist) : foe.orientation,
					moving: foe.moving,
					look: foeLook(foe, pods, podWalk, alpha, rauRig)
				};
			}),
		alpha
	);
	// Plain hull until the breach is torn open (#390); with ?wounded=off it is always there, as before.
	const holeOpen = run.mission.opened || !rules.intruderAi?.woundedBreak;
	if (holeOpen !== holeShown) {
		holeShown = holeOpen;
		game.mission.breachOpen(holeOpen);
		game.spaceDressBreach(holeOpen);
	}
	// The wreckage out of it (#2456), where it is between the two steps, as the craft is.
	const { openedMs } = run.mission;
	const openedWas = run.missionBefore.openedMs ?? openedMs;
	game.spaceWreckage(openedMs === null ? null : openedWas! + (openedMs - openedWas!) * alpha);
	// The wounded intruder trails smoke from the first hit until it is through the breach.
	const flier = run.mission.intruder;
	if (
		rules.intruderAi?.woundedBreak &&
		flier &&
		smoking(intruderWounded(run), flier.visible, run.mission.phase === 'ended')
	) {
		const was = run.missionBefore.intruder ?? flier;
		emitPuff(
			smokePuffs,
			{
				x: was.position.x + (flier.position.x - was.position.x) * alpha,
				y: was.position.y + (flier.position.y - was.position.y) * alpha,
				z: was.position.z + (flier.position.z - was.position.z) * alpha
			},
			run.clock
		);
	}
	smokeView.frame(fxClock);
	// Every wounded foe trails smoke (#971 S4), the lead and the wave's foes alike.
	if (!paused && !frozen)
		allFoes(run).forEach((foe, k) => {
			if (!foe || !leadAlive(foe) || !isSmoking(foe.health)) return;
			woundPuff(foeModel(foe, pods), between(foe.before, foe.position, alpha), foe.id ?? k);
		});
	woundView.frame(fxClock);
	touchdownView.frame(fxClock);
	scoutLandsView.frame(fxClock);
	gunSmoke?.view.frame(fxClock);
	// A damaged hull (#441), with no bar: smoke once hit, and one hit from MIA
	// sparks too (its alarm repeats through step.alarm, #1173). Not once MIA: the world holds.
	if (hullSmoke && rules.death) {
		// Armour plating (#1822) adds hull hits: one from MIA is counted from the plated hull.
		const warning = hullWarning(run.death, deathTuningOf(run, rules) ?? rules.death);
		const live = !run.death.mia && !paused && !frozen;
		if (warning > 0 && live) emitPuff(hullSmoke.puffs, pose.position, run.clock);
		hullSmoke.view.frame(fxClock);
		if (warning === 2 && live) {
			sparkMs += dt;
			if (sparkMs >= 220) {
				sparkMs = 0;
				const r = () => (Math.random() - 0.5) * 6;
				graze.spark(
					{ x: pose.position.x + r(), y: pose.position.y + r() / 2, z: pose.position.z + r() },
					1.5 + Math.random() * 1.5
				);
			}
		} else sparkMs = 0;
		const said = `${run.death.hits}${run.death.mia ? (run.death.mia.afoot ? ':mia-foot' : ':mia') : ''}`;
		if (document.body.dataset['hull'] !== said) document.body.dataset['hull'] = said;
		// The lost Veritech's wreck burns a while where it fell (#451).
		const wreck = run.hangar?.wreck;
		if (wreck && !run.death.mia && !paused && !frozen && run.clock - wreck.atMs < WRECK_SMOKE_MS)
			emitPuff(hullSmoke.puffs, wreck.at, run.clock);
	}
	// The wake is laid on the fixed tick, after each step (#1475); the view only reads it.
	trailView.frame(leadAt, observe(camera).eye, fxClock);
	aiEditor?.update();
	// What the tactical intruder is doing, for a headless check or a bug report.
	if (rules.intruderAi) {
		const brain = run.mission.tactics?.brain;
		const doing = brain ? `${brain.mode}:${brain.action ?? '-'}` : '';
		if (document.body.dataset['intruder'] !== doing) document.body.dataset['intruder'] = doing;
	}
	// ...and the city one at large (#411): what it is doing, and where.
	{
		const loose = leadAlive(run.lead) ? run.lead : null;
		const tell = loose && tellOf(loose);
		const doing =
			tell && loose
				? `${tell.action ?? '-'}:${loose.position.x.toFixed(0)},${loose.position.y.toFixed(0)},${loose.position.z.toFixed(0)}`
				: '';
		if (document.body.dataset['roam'] !== doing) document.body.dataset['roam'] = doing;
		// The song's held (#786): each one's state and soles, `;` apart, for a headless check.
		const held = allFoes(run)
			.filter((f) => f?.transfix && leadAlive(f))
			.map((f) => {
				const p = f!.position;
				const soles = p.y - (f!.walker?.stand ?? CASSETTE.armourStand);
				return `${f!.transfix!.state}:${p.x.toFixed(0)},${soles.toFixed(1)},${p.z.toFixed(0)}${f!.walker?.grounded ? ':feet' : ''}`;
			})
			.join(';');
		if (document.body.dataset['song'] !== held) document.body.dataset['song'] = held;
	}
	const thrust = runThrust(run, input.throttle, wake);
	// The spare waiting for its pilot is dark and silent (#730, `?sparethrust=on` lets it idle).
	const enginesLit = engineLit(run, spareTuning);
	// Wave endings silence the jet and distant battle, leaving space's flight through the doors lit (#4395).
	const waveEnded = waveSoundEnded(run, rules);
	engineSound.update(thrust, dt, engineSoundLit(run, rules, { enginesLit, craftGone }));
	engineSound.ambience(!waveEnded);
	// Boost's ignition and the battle's distant fire (#310).
	engineSound.film.frame(run.boost && !waveEnded, dt, !waveEnded);
	// The gun pod (#220): ready in Guardian or Battloid on its legs, and in
	// Fighter folded (#547). The pad's trigger is the walker's gun then (in
	// Fighter it stays the throttle, and B fires), its button shows, and the
	// fire sounds while held. MIA (#441): the run is over as far as the buttons go.
	// In space (#855) the Fighter's gun, while the missiles may fire.
	// Guardian in space (#905) arms by space's rules, so the deck's first screen stays as it was.
	const disarmed = hallucinationDisarms(run.hallucination);
	// Out of the machine (#222): no Transform; Get out at rest on its feet, Get in beside it.
	// In space (#905) it waits for free flight: the title, the deck and the launch stay as they were.
	// On the Cyclone (#2915) it folds it into armour and back.
	const live = !audioEnded && down === null && !paused;
	// The Alpha Fighter's (#4473) are quiet on the ground, and with its tank dry.
	const alphaQuiet = inAlphaNow() && !rules.alphaHangar!.flight.armed(run);
	const armed = gunPodArmed(run, rules, live) && !alphaQuiet;
	const rider = ridesArmour();
	const armoured = !!rider && live && rules.drive!.code.standsArmoured(rider.drive);
	const armourArmed = armoured && !disarmed;
	const transformHidden =
		// The Alpha Fighter has one form so far (#4473).
		inAlphaNow() ||
		// Gone with the run (#4562), not with a pause: the chips stay drawn behind the menu.
		audioEnded ||
		(!modeShows(playerMode, 'transform') && !(rider && live)) ||
		(!!rules.guardian?.space &&
			['title', 'deck', 'launch'].includes(document.body.dataset['intro'] ?? ''));
	if (guardianOffered && transformButton.hidden !== transformHidden) {
		transformButton.hidden = transformHidden;
		showBattloidButton();
	}
	// Battloid's Jump (#705): on touch, standing up with the pilot in; before
	// Get out, which sits over whatever of the column shows. On foot (#416,
	// #971 S5) the same button is the pilot's jump, and Crouch, held, ducks.
	// In Battloid Crouch sits over Jump too, and kneels it (#1108).
	// In a car (#810) the pilot neither jumps nor ducks: only the car's Get out (#1383).
	const touching = (isPhone() || input.device === 'touch') && live;
	const thumbs = touching && !run.drive;
	// What they have instead (#3294): the button that drives it, not while the opening does.
	const wheel = rules.drive;
	// In its yard they have the Cyclone, dry, to try (#4095).
	const theirs = !run.opening || run.opening.phase === 'yard';
	gasButton.show(touching && !!wheel && theirs && wheel.code.offersGas(run.drive, wheel.tuning));
	hopButton.show(
		// In the Cyclone's armour (#3299) it is its thrusters'.
		(thumbs || (touching && armoured)) &&
			caps.input.touchJump &&
			(caps.body === 'pilot' ||
				(guardianOffered && !!rules.guardian?.tuning.hop && (run.mode?.stand ?? 0) >= 1))
	);
	// Battloid's Crouch (#1108): held, it kneels, standing up with the pilot in, unless `?crouch=off`.
	crouchButton.show(
		thumbs &&
			caps.input.touchCrouch &&
			modeShows(playerMode, 'crouch') &&
			(caps.body === 'pilot' ||
				(guardianOffered && !!rules.guardian?.tuning.cover && (run.mode?.stand ?? 0) >= 1))
	);
	const useOffer = live ? exitOffer() : null;
	const drive = live ? driveOffer(run, rules) : null;
	if (useScheme === 'old') exitButton.show(useOffer);
	else {
		// Get out is always there in the Veritech (#942): a side button, not the centred prompt.
		const use = pickUse(useOffer, caps.side);
		exitButton.show(use.side);
		useFrame(use.centre, caps.input.map === 'flight', drive, armoured, live);
	}
	// The Drop button (#918, #924): on foot while the pilot holds something; in the Veritech hidden.
	dropButton.show(live && modeShows(playerMode, 'drop') && !!heldBy(run, rules));
	// The car's button (#810, #1383): beside a parked car on foot, Get in; in one, Get out (nothing while too fast, #1473).
	// Input prompts (#1480): getting in is centred with the other context actions; getting out stays here.
	// Off the ground there is no getting off, but the button stays for the mine its hold drops (#4017).
	const offers = drive === 'slow' && mineRideNow(run, rules) ? 'out' : drive;
	driveButton.show(
		chips && (offers === 'in' || offers === 'dead') ? null : offers,
		!!drive && offersBike(run, rules)
	);
	input.setArmed(armed || armourArmed, caps.input.map === 'flight');
	input.setChanges(!!rider && live);
	// In space (#855) the click and Q fire it; the button is for touch, once
	// the intruder is there, as the Missiles button waits: the first screen stays as it was.
	// The hand blaster (#2896), on foot on Earth: on touch the same button, a press a shot.
	const handArmed =
		live &&
		!!rules.blaster &&
		// Put away in the opening (#2913).
		!run.opening &&
		!disarmed &&
		playerMode === 'foot' &&
		!run.drive &&
		!run.tramRide &&
		!run.lift;
	// The Cyclone's saddle gun (#3270) is the same press.
	const saddled = live && !!rules.drive?.code.saddled(run, rules);
	input.setLeftFires(!!rules.blaster);
	input.setBlaster(handArmed || saddled);
	if (rules.blaster && !blasterAsked) {
		blasterAsked = true;
		void import('./render/blaster.wire').then((m) => {
			blasterView = m.wireBlaster({
				scene: game.scene,
				gunFx,
				sound: {
					blaster: (shotSound) => {
						if (!riderLaser.fire(shotSound?.weapon, shotSound?.level)) shieldSound.blaster();
					},
					overheat: () => (onEarth ? shieldSound.earthOverheat() : shieldSound.overheat()),
					dry: () => shieldSound.dry()
				}
			});
		});
	}
	fire.show(
		armourArmed ||
			(handArmed && thumbs) ||
			(saddled && (isPhone() || input.device === 'touch')) ||
			(armed &&
				modeShows(playerMode, 'fire') &&
				((!!rules.guardian && (!rules.guardian.space || playerMode !== 'fighter')) ||
					((isPhone() || input.device === 'touch') && contact)))
	);
	// The mouse's gun reticle (#397): the OS cursor hides over the canvas while
	// it aims, and the model turns toward it, a little.
	const sight = armed ? sightNow() : null;
	const cursorStyle = sight ? 'none' : '';
	if (canvas.style.cursor !== cursorStyle) canvas.style.cursor = cursorStyle;
	// Carrying or throwing a car (#2843) it squares up to the throw: the torso's turn is the pitch's.
	const pitching = !!run.mode?.carry || !!run.mode?.threw;
	bodyYaw = bodyYawToward(bodyYaw, pitching ? null : (sight?.point ?? null), dt);
	// The reticle (#983): where the HUD would put it, inside the play area, in
	// the world behind the craft where the craft is nearer, in every form.
	// On touch and gamepad in Guardian/Battloid (#4580), draw it on the gun's
	// real line so the mark and rounds agree at level, up, down and turning.
	const walkerLine =
		!sight && input.device !== 'mouse' && caps.input.map === 'walker' && run.mode && guardianCode
			? guardianCode.view.gunLineAim(
					pose,
					run.mode.stand,
					lookBefore + ((run.look ?? 0) - lookBefore) * alpha,
					drawnZoom
				)
			: null;
	let reticleAt = inPlay(
		sight
			? aimToScreen(sight.point, lens())
			: walkerLine
				? aimToScreen(walkerLine, lens())
				: input.reticle,
		playNow()
	);
	let reticleBehind = false;
	const reticleHow = reticleDraw({
		mode: playerMode,
		device: input.device,
		depth: !!worldReticle
	});
	const reticleShown = reticleHow === 'world' && !watchEye && !audioEnded && reticleVisible();
	engineSound.film.gun(gunPodSoundOn(run, rules, { armed, firing: input.firing, audioEnded }));
	// Rounds fired, and the intruder's hits left, for a headless check or a bug report.
	if (run.gun) {
		const said = `${run.gun.fired}:${run.lead ? run.lead.health.left : '-'}`;
		if (document.body.dataset['gun'] !== said) document.body.dataset['gun'] = said;
	}
	// The missiles (#221): ready in the fighter the player flies. The button
	// shows, filling as the pods reload; the seeker pips as the lock builds.
	const missiles = run.missiles;
	// Never where the pilot's place says not (#1731, #1763): the hangar.
	const launchable =
		live && !!missiles && missileReady(run) && !alphaQuiet && !disarmed && canShootNow(run.places);
	contact = contactMade(contact, run);
	missileButton.show(
		armourArmed || (launchable && (contact || alphaNow) && modeShows(playerMode, 'missile'))
	);
	if (rider) missileButton.name('Missiles');
	// Counted (#442): with the bay empty the button stays, empty, and nothing locks.
	const bayEmpty = !!run.meters && !salvoLoaded(run.meters);
	if (run.meters) missileButton.bay(run.meters.bay);
	const filled = missilesLoaded(
		rider && armourLoaded(rider.drive, rider.armour),
		missiles,
		bayEmpty
	);
	if (filled !== null) missileButton.loaded(filled);
	const lockState =
		!launchable || !missiles || bayEmpty
			? 'off'
			: missiles.lock.locked
				? 'locked'
				: missiles.lock.progress > 0
					? 'seeking'
					: 'off';
	engineSound.lockTone(audioEnded ? 'off' : lockState, dt);
	// The boss's lock on the player (#1395): the seeker's locked pips, from its lock to its salvo.
	engineSound.warnTone(lockWarned(run) && !audioEnded && down === null, dt);
	// Salvos, missiles launched and on target, the lock, and the intruder's hits
	// left, for a headless check or a bug report.
	if (missiles) {
		const left = run.lead ? run.lead.health.left : run.intruderHealth.left;
		const said = `${missiles.salvos}:${missiles.launched}:${missiles.hits}:${lockState}:${left}`;
		if (document.body.dataset['missiles'] !== said) document.body.dataset['missiles'] = said;
	}
	// Heard from the camera, where the player's eye is (#145).
	// The nearest foe still up (#971 S4): the lead or any escort, as its model's voice says.
	const hearer = listener.ear;
	const voiced = nearestVoiced(run, alpha, hearer.eye);
	const activeAt = voiced
		? voiced.at
		: run.mission.intruder?.visible && run.mission.phase !== 'ended'
			? between(
					run.missionBefore.intruder?.position ?? run.mission.intruder.position,
					run.mission.intruder.position,
					alpha
				)
			: null;
	const voicedKey: number | 'lead' | 'intruder' | null = voiced
		? (voiced.foe.id ?? 'lead')
		: activeAt
			? 'intruder'
			: null;
	const voicedDist = activeAt
		? Math.hypot(activeAt.x - hearer.eye.x, activeAt.y - hearer.eye.y, activeAt.z - hearer.eye.z)
		: null;
	if (voicedKey !== prevVoicedKey) prevVoicedDist = null;
	const radial = paused || voicedDist === null ? 0 : closingSpeed(prevVoicedDist, voicedDist, dt);
	prevVoicedKey = voicedKey;
	prevVoicedDist = voicedDist;
	engineSound.intruder(
		audioEnded
			? { gain: 0, pan: 0 }
			: voiced
				? podVoice(voiceAt(voiced.at, hearer, intruderRolloff, radial), voiced.foe, voiced.model)
				: intruderVoice(run.missionBefore, run.mission, alpha, hearer, intruderRolloff, radial)
	);
	// The city foes' guns and joints (#482), heard from the camera: on foot (#960),
	// the shoulder camera by the pilot, not the chase seat by the parked machine,
	// and a footfall is the loud on-foot one.
	if (foeHeard.length) {
		const heard = hearFoes(
			foeSound,
			performance.now(),
			foeHeard,
			hearer,
			foeSoundLevel ?? 0,
			Math.random,
			podStep,
			filmSet,
			listener.soles !== null
		);
		foeSound = heard.state;
		foeEvents.heard += foeHeard.length;
		for (const h of foeHeard)
			foeEvents.nearest = Math.min(
				foeEvents.nearest,
				Math.round(Math.hypot(h.at.x - hearer.eye.x, h.at.y - hearer.eye.y, h.at.z - hearer.eye.z))
			);
		foeEvents.played += heard.plays.length;
		foeHeard.length = 0;
		if (heard.plays.length) engineSound.film.foes(heard.plays, isLowPower());
		// What the foes did, what was heard of it and the nearest (m), for a headless check.
		document.body.dataset['foeSound'] =
			`${foeEvents.heard}:${foeEvents.played}:${foeEvents.nearest}`;
	}
	// Earth's walking Invid footsteps (#3746, #4382): Scouts and flight landings play
	// Zentraedi step clips; non-Scout walkers (Soldier, Shock Trooper, Enforcer) play
	// David's invid_step, scaled by size, paced on the sim clock, through the outside bus.
	if (invidStepHeard.length) {
		if (audioEnded || paused) {
			if (audioEnded) invidSteps = INVID_STEPS_IDLE;
			invidStepHeard.length = 0;
		} else {
			const heard = hearInvidSteps(invidSteps, run.clock, invidStepHeard, hearer, {
				level: foeSoundLevel ?? 0,
				random: Math.random,
				podStep,
				set: filmSet,
				afoot: listener.soles !== null,
				lowPower: isLowPower()
			});
			invidSteps = heard.state;
			foeEvents.heard += invidStepHeard.length;
			for (const h of invidStepHeard)
				foeEvents.nearest = Math.min(
					foeEvents.nearest,
					Math.round(
						Math.hypot(h.at.x - hearer.eye.x, h.at.y - hearer.eye.y, h.at.z - hearer.eye.z)
					)
				);
			foeEvents.played += heard.plays.length + heard.ownPlays.length;
			invidStepHeard.length = 0;
			if (heard.plays.length) engineSound.film.foes(heard.plays, isLowPower());
			if (heard.ownPlays.length) invidStepWire.play(heard.ownPlays);
			document.body.dataset['foeSound'] =
				`${foeEvents.heard}:${foeEvents.played}:${foeEvents.nearest}`;
		}
	}
	// The other players' (#3034), each from where they are.
	if (sharedWorld) {
		if (audioEnded) {
			mateHeard.length = 0;
			engineSound.mates([]);
		} else {
			const heard = hearMates(mateSound, performance.now(), mateHeard, hearer);
			mateSound = heard.state;
			mateHeard.length = 0;
			if (heard.plays.length) engineSound.film.foes(heard.plays, isLowPower());
			for (const { at, gain, pan } of heard.feet) pilotStep(at, undefined, false, { gain, pan });
			const theirs = mpTabs?.drawn ?? [];
			engineSound.mates(mateEngines.step(theirs, hearer, isLowPower() ? 1 : undefined));
		}
	}
	// Ship hits outside (#743): in the city, the arrival over, the run on and the
	// pilot alive; held while a building rumbles or comes down (#581).
	const shipHitS = shipHitsFrame(
		shipHitsArmed({
			inCity: rules !== spaceRules && !!cityHere(),
			arrival: run.arrival,
			// Victory and End run too (#4189), not only the space mission's end.
			ended: audioEnded,
			mia: fxDown !== null
		}),
		frozen || paused ? 0 : fxDt
	);
	const shaken = graze.frame(
		shipShiver(shakeView(catapultShudder(run.intro, accumulator.carry, shudder), eye), shipHitS),
		fxDt
	);
	// The chase camera kept out of the city's walls, ceiling and decks (#864), in
	// every form; not on the arrival's way down through the ceiling, nor on foot.
	let view = shaken;
	// In the Alpha Fighter on Earth (#4473, #4567), there are no hold walls or ceiling — only
	// the town's solids and the flat ground under it, wherever it flies.
	const openSky = inAlphaNow();
	if (camClipOn && cityNow && arrivalOver(run.arrival) && !run.intro && caps.observer === 'chase') {
		const clip = clipBoom(
			shaken,
			pose.position,
			cityCast(cityNow, false, openSky),
			boomReach,
			fxDt
		);
		// And never out of the hold (#954), whatever the boom's nearest reach or a seat asked.
		view = keepInHull(clip.view, openSky ? openGroundHold : holdOf(cityNow), HOLD_CLEARANCE.craft);
		boomReach = clip.reach;
	} else boomReach = null;
	// Riding the U.N. Spacy hangar's lift (#2419): the camera eases up overhead,
	// looking straight down on the machine down the shaft's middle, and back to
	// the chase seat as the deck stops; the seat's own state is untouched.
	const liftWeight = caps.observer === 'chase' && seat === null ? liftOverheadWeight(run.spacy) : 0;
	if (liftWeight > 0) {
		const lifted = liftOverhead(view, pose.position, pose.orientation, liftWeight);
		view =
			camClipOn && cityNow ? keepInHull(lifted, holdOf(cityNow), HOLD_CLEARANCE.craft) : lifted;
	}
	// Tracers, stars, booms, missiles and pickups face and size for the eye that draws (#966 §2.3).
	const eyeNow = (watchEye ?? observe(view)).eye;
	// The damage upgrade's rounds (#1822): a colour a level.
	if (rules.economy) {
		const t = DAMAGE_TRACERS[levelOf(run.wallet, 'damage')] ?? DAMAGE_TRACERS[0]!;
		gunView.tint(t.rim, t.core);
	}
	// ...and on Earth the Alpha's, by its guns' (#4368).
	else if (rules.alphaHangar) {
		const t = DAMAGE_TRACERS[[0, 1, 3][alphaGuns()] ?? 0]!;
		gunView.tint(t.rim, t.core);
	}
	gunView.frame(frozen || paused ? 0 : fxDt, eyeNow, pixelAngle(), muzzleOf(run, pose));
	// In armour (#2915) the same sight reads its gun; shot colour follows the weapon's bought level (#3439).
	const shotLevel = armoured
		? truckLevel(run.trucks, 'gun')
		: saddled
			? 0
			: truckLevel(run.trucks, 'blaster');
	blasterView?.frame(
		armoured
			? { blaster: rider!.drive.armour!.gun }
			: saddled
				? // In the saddle (#3270) it fires ahead of the bike, not where the eye looks: only its heat shows, while it is hot.
					run.drive!.saddle
					? { blaster: run.drive!.saddle }
					: {}
				: run,
		rules.blaster,
		(handArmed || armourArmed || (saddled && saddleHot(run.drive!.saddle))) && reticleVisible(),
		frozen || paused ? 0 : fxDt,
		eyeNow,
		pixelAngle(),
		armoured ? (cityHere()?.drive?.muzzle() ?? null) : saddled ? null : (footStage?.muzzle ?? null),
		shotLevel
	);
	intruderGunView.frame(frozen || paused ? 0 : fxDt, eyeNow, pixelAngle());
	bigBoom?.view.frame(fxClock, eyeNow, airRush);
	arrivalCity?.airRush?.frame(airRush, fxClock, eyeNow);
	bigBoom?.smallView.frame(fxClock, eyeNow, airRush);
	// Capture and test only (#797): `?boomat=<metres>` sets off one boom that far ahead of the eye.
	if (boomAt > 0 && run.clock >= 500) {
		const { eye: e, target: t } = view;
		const len = Math.hypot(t.x - e.x, t.y - e.y, t.z - e.z) || 1;
		const f = { x: (t.x - e.x) / len, y: (t.y - e.y) / len, z: (t.z - e.z) / len };
		// A little right of the line of sight, so the craft does not hide it.
		const side = Math.hypot(f.x, f.z) || 1;
		const r = { x: -f.z / side, z: f.x / side };
		intruderDown({
			x: e.x + f.x * boomAt + r.x * boomAt * 0.3,
			y: e.y + f.y * boomAt,
			z: e.z + f.z * boomAt + r.z * boomAt * 0.3
		});
		boomAt = 0;
	}
	// Breaking glass (#363): what is due breaks, the glass falls, and it sounds.
	const glass = glassNow();
	if (glass) {
		const glassDt = frozen || paused ? 0 : fxDt;
		glassClock += glassDt;
		// From behind its wall a broken pane draws only into the building whose inside is drawn (#438).
		const cityGlass = cityHere();
		const inside =
			footStage && footStage.building >= 0
				? footStage.building
				: (cityGlass?.interior?.building ?? -1);
		const heard: readonly GlassHeard[] = [...glass.frame(eyeNow, inside), ...podsBroke.splice(0)];
		if (!glassAudioAsked) {
			glassAudioAsked = true;
			void import('./ui/glassAudio')
				.then(({ createGlassAudio }) => {
					glassAudio = createGlassAudio(engineSound, { lowPower: isLowPower() });
				})
				.catch((error: unknown) => console.error('Glass sounds could not load', error));
		}
		// The panes of the building the pilot hides in break clear (#719).
		const home = muffleHome?.building;
		glassAudio?.frame(
			glassClock,
			home === undefined || !heard.length
				? heard
				: heard.map((h) => (h.building === home ? { ...h, inside: true } : h))
		);
		// A headless check's hand on the glass (tools): dev and test builds only.
		if (import.meta.env.MODE !== 'production')
			(globalThis as { __robotechGlass?: GlassKit }).__robotechGlass = glass;
	}
	// The city's sounds (#225): its bed under the run, and the breaks heard.
	const inCity = rules !== spaceRules && !!cityHere();
	earAt = eyeNow;
	if (inCity && !cityAudioAsked) {
		cityAudioAsked = true;
		void import('./ui/cityAudio')
			.then(({ createCityAudio }) => {
				// On Earth (#3689, #3368 A), David's earth_ambiance_loop plays in place of Macross City's bed.
				cityAudio = createCityAudio(engineSound, { lowPower: isLowPower(), bed: !onEarth });
				// Its wooden homes' splinters (#3454): a hit gives no warning, so they come with the rest.
				if (onEarth) cityAudio.prime('timber');
			})
			.catch((error: unknown) => console.error('City sounds could not load', error));
	}
	if (gunBrassOn && inCity && !casingsAudioAsked) {
		casingsAudioAsked = true;
		void import('./ui/casingsAudio')
			.then(({ createCasingsAudio }) => {
				casingsAudio = createCasingsAudio(engineSound, { lowPower: isLowPower() });
			})
			.catch((error: unknown) => console.error('Gun pod brass sounds could not load', error));
	}
	// ...or another player's, who may be out while this one flies (#3034).
	if ((run.foot || sharedWorld) && !stepAudioAsked) {
		stepAudioAsked = true;
		void import('./ui/stepAudio')
			.then(({ createStepAudio }) => {
				stepAudio = createStepAudio(engineSound);
			})
			.catch((error: unknown) => console.error('Footsteps could not load', error));
		void import('./ui/doorAudio')
			.then(({ createDoorAudio }) => {
				doorAudio = createDoorAudio(engineSound);
			})
			.catch((error: unknown) => console.error('Door sounds could not load', error));
	}
	if (run.foot || watchFoot) {
		stepAudio?.warm();
		doorAudio?.warm();
	}
	cityClock += frozen || paused ? 0 : fxDt;
	if (gunBrassOn) {
		// The GU-11's spent brass (#2310): out of the pod's side with each round
		// in Guardian or Battloid, arcing to the floor below, heard as it strikes.
		const activeCity = cityHere();
		const mode = playerModeOf(run);
		const held = mode === 'guardian' || mode === 'battloid';
		if (!inCity || !activeCity) {
			if (brass?.view) {
				for (const c of brass.pool.casings) c.live = false;
				brass.view.draw(brass.pool);
			}
			if (brass) brass.floor = null;
			mpTabs?.brass(null);
		} else {
			brass ??= {
				pool: createCasingPool(isLowPower() ? CASING.cap.lowPower : CASING.cap.desktop),
				view: null,
				random: seeded(2310),
				lastPort: null,
				floor: null
			};
			brass.view ??= createCasingView(game.scene, brass.pool.casings.length);
			const muzzle = held ? game.muzzle(pose.position) : null;
			const barrel = held ? game.barrel() : null;
			const dtS = frozen || paused ? 0 : fxDt / 1000;
			// Where the buildings that came down are now (#2721): none, and lying brass need not look.
			const kit = ruinsNow();
			const fallT: FallT | undefined = kit?.ruins.fallenIds().length
				? (id) => (kit.ruins.fallen(id) ? kit.collapse(id).fallT : null)
				: undefined;
			// What it lies on (#4491): the roofs and ground, the ramps and stairs, the hangar's lift as drawn.
			const was = brass.floor;
			const floor = brassFloor({ layout: activeCity.layout, fallT, lift: run.spacy ?? null }, was);
			brass.floor = floor;
			const { floorAt } = floor;
			let port: Vec3 | null = null;
			if (muzzle && barrel) {
				const pod = podPort({ muzzle, barrel, size: game.gunSize() });
				port = pod.port;
				const last = brass.lastPort;
				const carry =
					last && dtS > 0
						? clampCarry({
								x: (port.x - last.x) / dtS,
								y: (port.y - last.y) / dtS,
								z: (port.z - last.z) / dtS
							})
						: undefined;
				const floorY = floorAt(port.x, port.z, port.y);
				for (let i = 0; i < casingShots; i++)
					ejectCasing(brass.pool, port, pod.right, floorY, brass.random, carry);
			}
			brass.lastPort = port;
			const strikes = stepCasings(brass.pool, dtS, [], floorAt, floor.moving);
			// The other players' (#3007), seen and not heard, as their guns are.
			const theirs = mpTabs?.brass({
				dtS,
				cap: brass.pool.cap,
				floorAt,
				floorsMove: floor.moving,
				eye: eyeNow
			});
			brass.view.draw(brass.pool, ...(theirs ?? []));
			if (casingsAudio && strikes.length) {
				const pos = run.craft.position;
				const floorY = roofOrGroundUnder(activeCity.layout, pos, fallT);
				casingsAudio.strikes(
					strikes,
					groundSurface(activeCity.layout, { x: pos.x, y: floorY, z: pos.z }),
					held ? Math.max(0, pos.y - floorY) : Infinity
				);
			}
		}
	}
	casingShots = 0;
	// City breakables (#224): the props that are breaking move on.
	const breakables = breakablesNow();
	if (breakables) {
		cityAudio?.hear(breakables.frame(eyeNow));
		// A round striking a car (#890): its spark, so every hit reads as one.
		for (const at of breakables.takeSparks()) graze.spark(at, CAR_BLAST.sparkSize);
		// A utility pole's transformer popping (#1055): its blue-white arc, from the spark pool.
		for (const at of breakables.takePops()) graze.arc(at);
		// A car going up (#479): the star and the bang from where it stood. Its blast on the street was the step's.
		if (carBlasts.length) {
			for (const at of carBlasts) boom(at, { size: BOOM_SIZE.car });
			for (const at of carBlasts) {
				const heard = alarmVoice(at, hearer);
				engineSound.film.carBlast(
					blastFalloff(Math.hypot(at.x - eyeNow.x, at.y - eyeNow.y, at.z - eyeNow.z)),
					heard.pan
				);
			}
		}
		// What is broken and burning, for a headless check: dev and test builds only.
		if (import.meta.env.MODE !== 'production')
			(globalThis as { __robotechBreakables?: BreakablesKit }).__robotechBreakables = breakables;
	}
	// Ceiling dust (#806): what is sifting falls and fades.
	if (rules !== spaceRules) cityHere()?.ceilingDust?.frame(frozen || paused ? 0 : fxDt);
	// A ceiling panel going dark in a hurt building (#2175): a short burst straight down.
	if (rules !== spaceRules)
		for (const d of cityHere()?.ceilingLights?.takeDarkened() ?? [])
			metalSparks.burst(d.at, { x: 0, y: -1, z: 0 }, METAL_SPARKS.light);
	// `?shotsparks=1` (debug, shots only, `view`): a scrape's stream and, each second, a
	// dying light's burst beside the parked craft, so the two looks sit side by side.
	if (shotSparks && !(frozen || paused)) {
		const c = run.craft.position;
		shotSparkMs += fxDt;
		metalSparks.scrape(
			{ at: { x: c.x + 3, y: c.y + 0.6, z: c.z }, nx: 0, nz: 1, ax: 1, az: 0, speed: 10 },
			fxDt
		);
		if (shotSparkMs >= 1000) {
			shotSparkMs -= 1000;
			metalSparks.burst(
				{ x: c.x - 3, y: c.y + 3.5, z: c.z },
				{ x: 0, y: -1, z: 0 },
				METAL_SPARKS.light
			);
		}
	}
	metalSparks.frame(frozen || paused ? 0 : fxDt);
	hitDebris?.frame(frozen || paused ? 0 : fxDt);
	// Goods off a shop's shelves hitting the floor (#1061), in the building the pilot is in.
	cityAudio?.hear(shelvesNow()?.heard(eyeNow) ?? []);
	// Building destruction (#454): what was hit lands, and what was finished off comes down.
	const ruins = ruinsNow();
	if (ruins) {
		// The pilot's feet (#531): inside a badly hurt building, smoke pools under the ceiling round them.
		const feet = run.foot?.position ?? null;
		ruins.frame(feet);
		cityHere()?.ruinStages?.draw();
		cityHere()?.ruinInside?.draw();
		for (const e of ruinEvents) ruinEvent(ruins, e, eyeNow, feet);
		// A building coming down shakes the view hard nearby (#1869), for as long as it falls.
		// Hold when the run ended, paused, or froze (#4564): run.clock freezes RuinKit mid-fall.
		if (!audioEnded && !frozen && !paused && fxDt > 0) collapseShakeFrame(ruins, eyeNow);
		// An air conditioner smashing on the sidewalk (#1060): its crunch from where it lands.
		cityAudio?.hear(cityHere()?.acUnits?.heard(eyeNow) ?? []);
		// A round striking one (#1124): the car hit's spark, so every hit reads as one.
		for (const at of acUnitsNow()?.takeSparks() ?? []) graze.spark(at, CAR_BLAST.sparkSize);
		// The building the pilot is in rumbling (#581): heavier dust, again and again (#806).
		const layout = cityHere()?.layout;
		const inside = feet && layout ? buildingAt(layout, feet.x, feet.z) : -1;
		if (
			inside >= 0 &&
			ruins.ruins.stage(inside) === 'rumbling' &&
			!audioEnded &&
			!frozen &&
			!paused &&
			fxDt > 0
		) {
			rumbleDustIn -= fxDt / 1000;
			if (rumbleDustIn <= 0) {
				rumbleDustIn = CEILING_DUST.rumbleEvery;
				siftCeiling(CEILING_DUST.rumble);
			}
		} else rumbleDustIn = 0;
		// Inside a hurt building (#1632): dust sifts from its ceilings, perpetually, more as it worsens.
		const level =
			inside >= 0 && cityHere()?.ruinStages && ruins.ruins.standing(inside)
				? (ruins.ruins.health(inside).level ?? 0)
				: 0;
		if (level >= 2 && !audioEnded && !frozen && !paused && fxDt > 0) {
			const dust = RUIN_STAGES.dust[level >= 4 ? 'lastLeg' : level === 3 ? 'heavy' : 'medium'];
			stageDustIn -= fxDt / 1000;
			if (stageDustIn <= 0) {
				stageDustIn = dust.every;
				siftCeiling(dust.shake);
			}
		} else stageDustIn = 0;
		if (import.meta.env.MODE !== 'production') {
			(globalThis as { __robotechRuins?: RuinKit }).__robotechRuins = ruins;
			// Where the machine stands, for a headless check to pick a building in view.
			(globalThis as { __robotechCraft?: Vec3 }).__robotechCraft = run.craft.position;
		}
	}
	// Drivable cars (#810): a headless check's view of them, to walk to one and drive it. Dev and test builds only.
	if (import.meta.env.MODE !== 'production' && rules.drive)
		(globalThis as { __robotechDrive?: unknown }).__robotechDrive = {
			drive: run.drive ?? null,
			cars: run.cars ?? [],
			offer: driveOffer(run, rules),
			eye: observerView?.eye ?? null,
			pilot: pilotNow ? { ...pilotNow.position, yaw: pilotNow.yaw } : null,
			near: (x: number, z: number, n = 5) =>
				[...rules.drive!.cars]
					.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))
					.slice(0, n)
		};
	carBlasts.length = 0;
	ruinEvents.length = 0;
	cityAudio?.frame(cityClock, inCity, audioEnded);
	// Car alarms (#430, standard since #545, `?caralarm=off`): heard from the camera.
	if (breakables && carAlarmsOn && !carAlarmAudioAsked) {
		carAlarmAudioAsked = true;
		void import('./ui/carAlarmAudio')
			.then(({ createCarAlarmAudio }) => {
				carAlarmAudio = createCarAlarmAudio(engineSound);
			})
			.catch((error: unknown) => console.error('Car alarms could not load', error));
	}
	if (carAlarmAudio)
		carAlarmAudio.frame(
			breakables?.alarms() ?? [],
			breakables?.takeChoked() ?? [],
			hearer,
			!!breakables && carAlarmsOn && inCity && !audioEnded && !paused
		);
	// From the eye that drew: on foot the pilot's shoulder, not the parked machine's seat;
	// in ?interior='s debug look (#217), its free eye (held still: a step of 0).
	let seenEar: Ear | null = null;
	let cassetteHeard: number;
	{
		const seen =
			city?.interior?.view(0) ??
			watchEye ??
			collapseEye ??
			cutEye ??
			tapeShot ??
			(seat === null ? footView : null) ??
			camera;
		seenEar = seen;
		cassetteHeard = cassetteFrame(seen?.eye ?? view.eye, seen, inCity && !audioEnded && !paused);
		depotFrame(seen?.eye ?? view.eye, inCity && !audioEnded && !paused && down === null);
		// High in the sky (#3431) one is a light and no more: its body comes out of that.
		const shapes = shapesOf(run.scouts ?? []);
		// What the Regis says through one of them (#3916).
		const said = run.regis?.speaks;
		// Where the colony keeps a mind (#4060, `?colony=reference`), they show what they notice and are told.
		// What of it shows comes worked out on each (#4065, earth/colony/shown): the page has no tick of it, and needs none.
		const mind = rules.scouts?.colony?.curious ? 0 : undefined;
		scoutView?.frame(
			shapes.filter((s) => !s.kind),
			alpha,
			fxClock,
			said,
			mind === undefined ? null : scoutView.minds(mind, rules.scouts?.world)
		);
		regisView?.frame(shapes, said, alpha, fxClock);
		soldierView?.frame(shapes, alpha, fxClock, said, mind);
		royalView?.frame(shapes, run.swarm, alpha, fxClock, mind, said);
		trooperView?.frame(
			shapes,
			run.discs,
			alpha,
			fxClock,
			[...(royalView?.balls() ?? []), ...(scoutView?.balls() ?? [])],
			said,
			mind
		);
		ridgeView?.frame(run.scouts ?? [], alpha, fxClock);
		enforcerView?.frame(shapes, alpha, fxClock, said, mind);
		// The balls of thrust they fly on (#3301), and the light those throw under them.
		cityHere()?.thrust?.frame(run.scouts ?? [], alpha, (p) => {
			const world = rules.scouts?.world;
			return world ? floorUnder(world, p, rules.ruins?.fallen) : 0;
		});
		// Dust trails (#3238, Experimental): behind the Cyclone where it is drawn, and the Invid.
		// ...and any that rolls on with nobody on it, where the Invid go by its dust: they see none that is not there (#4065).
		const dust = cityHere()?.dust;
		const loose =
			mind === undefined
				? undefined
				: dust?.loose(run.cars, (id) => rules.drive?.cars[id]?.cls, run.drive?.id);
		dust?.frame(run.drive, ownCar, run.scouts ?? [], alpha, fxClock, eyeNow, {
			...(loose ? { loose } : {}),
			ride: run.opening?.phase === 'ride'
		});
		// The light one peeks in with (#3237), on the walls of the house the pilot is in.
		cityHere()?.searchLight?.frame(
			run.scouts ?? [],
			rules.scouts?.world,
			footStage?.building ?? -1,
			alpha
		);
		openingWire?.frame(run, alpha);
		mineFrame((shotCamView(alpha, pilotNow) ?? seen ?? view).eye);
		cellFrame(seen?.eye ?? view.eye, alpha);
		if (run.scouts) {
			// Where each Scout is and what it knows, for a headless check.
			const said = run.scouts
				.map(({ alert, position: p }) => `${alert.state}:${p.x.toFixed(1)},${p.z.toFixed(1)}`)
				.join('|');
			if (document.body.dataset['scouts'] !== said) document.body.dataset['scouts'] = said;
		}
		beaconFrame(seen?.eye ?? view.eye, seen, inCity && !audioEnded && !paused, alpha);
		barrage.frame(seen, inCity && !audioEnded && !paused);
		tramSoundFrame(seen, inCity && !audioEnded && !paused);
		flowerFrame(eyeNow, seen, inCity && !audioEnded && !paused, fxClock);
		scrap.frame(eyeNow, fxClock);
	}
	// Flowers of Life hallucination music (#3713): plays swap-in track once, fades on escape.
	{
		// All of it dips under the Regis (#4164), and Minmei's song and the soundtrack under each other.
		const under = regisVoice.duck();
		engineSound.duck(under);
		shieldSound.duck(under);
		const heard = hallucinationAudio.frame({
			state: run.hallucination,
			frameMs: dt,
			paused: paused || document.hidden,
			ended: audioEnded,
			mia: run.death.mia !== null,
			muted: soundtrack.isMuted(),
			duck: soundtrack.soundMuted() ? 1 : under,
			hive: { ...musicDirector.hive(), playing: soundtrack.playing() }
		});
		// The soundtrack dips under it, under Minmei's song near the stereo and under the Regis (#4164): one call a frame for all.
		soundtrack.duck(
			Math.min(musicDuck(cassetteHeard), under),
			Math.min(musicDuck(heard), hallucinationAudio.leaves())
		);
		// Real time, paused or not: a fade never hangs half done behind the menu (#4101).
		soundtrack.frame(Math.min(100, engine.getDeltaTime()));
	}
	// Those its rider got off it with still in the air (#3298) first: no more leave before they are gone.
	const smallOnes = (run.aloft ?? run.drive?.armour)?.missiles;
	missileView.frame(
		smallOnes ?? run.missiles,
		alpha,
		frozen || paused ? 0 : fxDt,
		eyeNow,
		pixelAngle(),
		smallOnes ? ARMOUR_FELT.missile : 1
	);
	// The supplies lying about the city (#443), made the first time a run has some.
	const suppliesNow = cityHere()?.supplies ?? null;
	if (suppliesNow && run.supplies) supplyView = suppliesNow.view();
	supplyView?.frame(run.supplies, eyeNow);
	// Every pickup's loot beam (#556), and the list the radar marks.
	lootFrame(eyeNow, inCity);
	if (run.supplies) {
		const said = String(run.supplies.length);
		if (document.body.dataset['supplies'] !== said) document.body.dataset['supplies'] = said;
	}
	// The Earth corporate office's exterior stair (#3444), hidden once the office has fallen.
	const stairBuilding = cityHere()?.layout.officeStair?.building;
	if (stairBuilding !== undefined)
		cityHere()?.officeStair?.frame(
			eyeNow,
			cityHere()?.ruins?.health(stairBuilding).stage === 'fallen'
		);
	cityHere()?.gasStations?.frame(eyeNow);
	// The hangar with the Alpha Fighter in it (#4362, Experimental).
	cityHere()?.alphaHangar?.frame(
		run.alphaHangar,
		run.hangarHold,
		fxClock,
		eyeNow,
		flownJet(pose, thrust),
		bodyAt(run)
	);
	// The Earth town's garages (#2902, #3435), their opening sound played by earthDoorAudio (#3460),
	// and their roadside repair kits (racks, carried in fist, and lying dropped).
	const garageRepair = run.repair;
	const garageRacksOut = garageRepair ? racksOut(run) : [];
	cityHere()?.garages?.frame(
		run.garages,
		fxClock,
		eyeNow,
		garageRepair ? inFist(garageRepair.toolkit) : null,
		lyingOf('kit'),
		(k) => !garageRacksOut.includes(k)
	);
	// The Cyclone's model on show there (#3068, Experimental).
	cityHere()?.cycloneShow?.frame(fxClock);
	// ...and the Invid Scout's (#3119, Experimental).
	cityHere()?.scoutShow?.frame(fxClock);
	// ...and whichever new model "Model preview" has there (#3246, Experimental).
	cityHere()?.modelPreview?.frame(fxClock);
	// ...and the Invid pose viewer's (#4054, debug only), on time of its own.
	poseViewer?.frame(engine.getDeltaTime());
	// ...and the birds on its roofs (#3239, standard since #3598).
	cityHere()?.birds?.frame(run.birds, fxClock, eyeNow);
	// ...and its houses' doors (#3366).
	cityHere()?.swingDoors?.frame(run.swingDoors, eyeNow);
	// ...and its trucks (#2903), their tailgates played by earthDoorAudio (#3460).
	cityHere()?.trucks?.frame(run.trucks, eyeNow);
	// The mesa on the way into the Earth town (#2905), and its rocks.
	cityHere()?.mesa?.frame(run.mesa, fxClock, eyeNow);
	// The Invid hive (#4365), its light up as a wave is on its way.
	cityHere()?.hive?.frame(run.hive, run.waves, fxClock, eyeNow, run.clock);
	// The spare's bay doors (#451), made the first time a bay opens.
	const bay = run.hangar?.bay ?? null;
	const spareKit = cityHere()?.spare ?? null;
	if (bay && spareKit) bayView ??= spareKit.view();
	const bayRise = bay && spareTuning ? riseOf(bay, fxClock, spareTuning) : null;
	bayView?.frame(bay, bayRise, eyeNow);
	// The U.N. Spacy hangar (#1258): its door, lamps, lift and hall, as the run's lift stands.
	const spacyKit = cityHere()?.spacy ?? null;
	if (spacyKit && run.spacy) spacyView ??= spacyKit.view();
	spacyView?.frame(run.spacy ?? null, eyeNow);
	// #2228's synthesised groan, now for Macross City's spare street bay alone:
	// David's recordings cover the U.N. Spacy hangar lift (#2419) and Earth's
	// garage door and truck tailgates (#3460).
	// With none, once more: a new run begun while one moves stops its groan.
	if (liftDeckAudioOn && (bay || liftDeckAudio)) {
		if (!liftDeckAsked) {
			liftDeckAsked = true;
			void import('./ui/liftDeckAudio')
				.then(({ createLiftDeckAudio }) => {
					liftDeckAudio = createLiftDeckAudio(engineSound);
				})
				.catch((error: unknown) => console.error('Spare bay lift sound could not load', error));
		}
		const activeLift = pickActiveLiftDeck([spareBaySample(bay, bayRise)], hearer.eye);
		liftDeckAudio?.frame(activeLift, hearer, !audioEnded && !paused);
	}
	if (run.spacy) {
		// For the capture and the checks: the lift's door, deck, light and ride.
		const l = run.spacy;
		const said = `${l.door.toFixed(2)}:${l.deck.toFixed(2)}:${l.light}:${l.ride ?? ''}`;
		if (document.body.dataset['hangar'] !== said) document.body.dataset['hangar'] = said;
	}
	// MIA (#771): the seat swings about the dead machine to face whoever fired the killing shot.
	const miaProgress = miaTurnOn ? miaTurnProgress(fxDown, prefersReducedMotion()) : 0;
	// Still inside the hold once swung (#954): the turn is about the wreck, which may lie by a wall.
	const miaHold =
		camClipOn && miaProgress > 0 && !!cityNow && arrivalOver(run.arrival) && !run.intro;
	// And out of the buildings (#3090): each seat's swing keeps clear of what its own boom does.
	const miaView = <V extends ChaseView>(v: V, seat: 'craft' | 'foot' | null): V => {
		const mia = run.death.mia;
		const reach =
			!miaHold || seat === null
				? null
				: seat === 'foot'
					? footStage && wallReach(footStage.walls)
					: caps.observer === 'chase' &&
						boomCast &&
						miaBoom(openSky ? boomCast.openCast : boomCast.cast);
		const turned = reach
			? clearTurn(
					v,
					mia,
					miaProgress,
					reach,
					MIA_CLEAR[seat === 'foot' && run.drive ? 'car' : (seat ?? 'craft')]
				)
			: turnToKiller(v, mia, miaProgress);
		if (!miaHold || turned === v) return turned;
		const clearance = caps.observer === 'shoulder' ? HOLD_CLEARANCE.foot : HOLD_CLEARANCE.craft;
		const hold = openSky && seat === 'craft' ? openGroundHold : holdOf(cityNow);
		return { ...turned, eye: keepInHull(turned, hold, clearance).eye };
	};
	// The draw's own clocks (the city's smoke, the tram) slow and freeze with MIA (#460).
	frameClock.scaled(miaFxScale(fxDown), () => {
		// ?interior= (#217): a free eye inside one building instead of the chase seat.
		// On foot (#222), the shoulder camera.
		// ?seat= (debug) keeps the machine in view with the pilot out, for a capture.
		// ?kit= (#436): a free eye on a kit's items.
		const footDrawn =
			seat === null && !tapeShot ? shipShiver(footView && graze.shake(footView), shipHitS) : null;
		const freeEye = city?.interior?.view(dt) ?? city?.kitViewer?.view(dt) ?? null;
		const seen =
			freeEye ??
			watchEye ??
			collapseEye ??
			cutEye ??
			(seat === null ? (tapeShot ?? footDrawn) : null) ??
			view;
		// The last gate (#1401): whatever eye draws the game, chase, orbit, look-back,
		// foot, car, a transform's blend or a cut, keeps the lens's clearance inside the
		// hold, pulled in toward what it frames. Each camera's own clip above eases it
		// first, so here it is a no-op unless a camera missed one. Not the debug eyes
		// (?interior=, ?kit=, ?shotcam=), nor the arrival and launch's composed shots.
		const miaSeat = footDrawn && seen === footDrawn ? 'foot' : seen === view ? 'craft' : null;
		const gateFoot =
			(!!footDrawn && seen === footDrawn) || (!!watchEye && seen === watchEye && watchFoot);
		const gateHold = openSky && seen === view ? openGroundHold : holdOf(cityNow);
		const gated =
			camClipOn &&
			cityNow &&
			freeEye === null &&
			arrivalOver(run.arrival) &&
			!run.intro &&
			// The opening's (#2913) are composed too, and lower than a machine's eye may go.
			seen !== openingEye?.shot &&
			seen !== regisEye
				? keepInHull(miaView(seen, miaSeat), gateHold, holdClearance(gateFoot))
				: miaView(seen, miaSeat);
		// After a hit-stop's held frame (#1604) the eye eases from the held view back onto the sim.
		const drawn = caughtUp(
			shotCamView(alpha, pilotNow) ?? gated,
			hitStopCatchUp(hitStop),
			holdFrame
		);
		// Window dolls (#1483): their glints and the dolls, faced to the eye that draws.
		windowGlint.frame(drawn, frozen || paused ? 0 : fxDt, inCity);
		// The battle over the skyline (#1013): in the city, tipped up over the roofs
		// ahead of the eye, wherever it is; `?skybattle=low` keeps it on the
		// horizon. It sits at infinity (#1234): it holds its tilt through the bob and
		// the shake, and re-seats (easing) where the roofs or the sill would hide it.
		// It holds still (#1511, card #1532 B): it never re-seats while any of
		// the window can be on screen, only while the eye looks away, and then at once.
		// Into or out of the city is a cut (under the arrival's black): it snaps.
		if (inCity !== skyInCity) skyTilt = skyHeld = null;
		skyInCity = inCity;
		const skyGaze: SkyGaze = {
			forward: {
				x: drawn.target.x - drawn.eye.x,
				y: drawn.target.y - drawn.eye.y,
				z: drawn.target.z - drawn.eye.z
			},
			reach: screenReach(lens().fov, engine.getRenderWidth(), engine.getRenderHeight())
		};
		const skySky =
			inCity && !onEarth && cityNow && skyBattle === 'high' ? skylineFor(cityNow.layout) : null;
		skyHeld = skySky ? cityTilt(skySky, drawn.eye, skyHeld, skyGaze) : null;
		skyTilt = easeTilt(
			skyTilt,
			skyHeld?.tilt ?? 0,
			!glassInView(skyGaze) ? Infinity : (frozen || paused ? 0 : fxDt) / 1000
		);
		game.tiltBattle(skyTilt);
		// The sun (#4264), before the storm lays its dust over the haze.
		game.sunDown?.frame(run.waves, run.clock);
		// The sandstorm (#2899) round the eye that draws, and its wind.
		if (stormView) {
			stormView.frame(stormEye(drawn.eye), frozen || paused ? 0 : fxDt, skyClear(drawn.eye));
			// The radar is lost in the thick of it (style.css).
			const thick = stormView.thick ? 'thick' : '';
			if ((document.body.dataset['storm'] ?? '') !== thick) document.body.dataset['storm'] = thick;
		}
		// Earth and Cyclone sounds (#3721): each `*Audio.wire.ts` updates from this frame's state.
		const soundTown = cityHere();
		earthSounds.frame({
			run,
			rules,
			inCity,
			paused,
			ended: audioEnded ? (ended ?? 0) : null,
			frozen,
			ear: hearer,
			seenEar,
			layout: soundTown?.layout ?? null,
			placements: soundTown?.street?.placements ?? [],
			ruins: ruinsNow()?.ruins ?? null,
			carsDrawn: carsDrawn ?? [],
			stormWind: stormView ? stormView.wind : null
		});
		// The city's shadows centre on what a cutscene frames (#1244): a raid's wave lands far off.
		const cutDrawn =
			seen === cutEye ||
			(watchEye !== null && seen === watchEye) ||
			(collapseEye !== null && seen === collapseEye) ||
			(tapeShot !== null && seen === tapeShot);
		setShadowFocus(game.scene, cutDrawn ? drawn.target : null);
		// Else on the pilot while out of the machine (#1512): the parked machine stays behind.
		setPlayerFocus(game.scene, pilotNow?.position ?? null);
		// The body the eye follows fades as walls bring it close (#1090): the pilot on foot, else the machine.
		footStage?.see(footDrawn && seen === footDrawn ? drawn.eye : null, dt);
		// The other windows' craft and names (#1556), drawn 100 ms behind the room's newest.
		// Down in a hangar (#1771), its own: nobody below is drawn, and from below nobody at all.
		// Their tags fade with distance from the eye (#2241).
		// Keep the local Veritech's accent colour aligned with this seat's colour across re-seats (#3649).
		if (mpTabs?.client) {
			const colour = seatColour(mpTabs.client);
			if (colour) syncOwnCraftColour(colour);
			// And the pilot's helmet (#4430).
			ownLivery = syncOwnLivery(mpTabs.client, ownLivery, footStage);
		}
		const gearSurface = mpTabs && rules.gear ? gearGround(run.mission, rules.gear) : null;
		mpTabs?.draw(
			othersAt,
			game.project,
			{ world: rules.places, mine: run.places?.[SOLO_PILOT] },
			drawn.eye,
			// Their landing gear (#2501), by the height over what this page's own is measured from.
			gearSurface && ((p) => heightAbove(gearSurface, p)),
			// Their damaged hulls smoke (#3038) by the clocks this page's own does.
			{ clock: run.clock, fxClock, live: (!run.death.mia || !!watchEye) && !paused && !frozen }
		);
		// The chat log, "Slow down", the phone's button and a pad's way out of the field (#2239).
		mpChat?.frame(performance.now());
		// The pause menu's roster (#2241): redrawn only when someone comes, goes or is muted.
		mpRoster?.redraw();
		// A hit-stop's held frame (#1604): nothing draws, so the last frame stays up.
		const drawnOrientation = leanOrientation(
			pose.orientation,
			wake ? lean + (prefersReducedMotion() ? 0 : wakeShiver(wake, run.clock)) : lean
		);
		const formNow = run.foot ? 'foot' : (run.mode?.form ?? 'fighter');
		// The wings back on boost (#2978); a machine with no transform's hinges keeps them spread.
		if (wingSweep !== null) {
			const back = wingsBack({
				inCity: inCity && ended === null && !!run.mode && !!guardianCode,
				form: formNow,
				onWheels: !!run.wheels,
				boost: run.boost
			});
			wingSweep = stepWingSweep(wingSweep, back, frozen || paused ? 0 : fxDt);
		}
		// The feet with the stick (#2979): only a Fighter the player has the controls of, in the air.
		if (feetSteer) {
			const flying =
				ended === null &&
				formNow === 'fighter' &&
				!run.wheels &&
				!run.intro &&
				!run.autopilot &&
				(!run.arrival || arrivalOver(run.arrival));
			const want = feetWant(flying, netClient.record?.stick?.intent ?? null);
			feetSteer = stepFeet(feetSteer, want, frozen || paused ? 0 : fxDt);
			game.steerFeet(feetSteer);
		}
		const sweep = sweepAngle(wingSweep ?? 0);
		wingtipTrails.frame({
			inCity: inCity && ended === null,
			form: formNow,
			arriving: !!run.arrival && !arrivalOver(run.arrival),
			speed: Math.abs(run.craft.speed),
			roll: run.roll,
			boost: run.boost,
			reducedMotion: prefersReducedMotion(),
			position: pose.position,
			orientation: drawnOrientation,
			sweep,
			dtMs: frozen || paused ? 0 : fxDt,
			eye: eyeNow,
			pixel: pixelAngle()
		});
		// The Battloid's arms (#2885): at ease while it stands idle, out ahead for anything else.
		armRest = stepArmRest(armRest, {
			idle: !!run.mode && standsIdle(run.mode),
			fired: armFired,
			dtMs: frozen || paused ? 0 : fxDt
		});
		armFired = false;
		// Where the player aims, for its head (#2603) and the gun in both hands (#4077).
		const stoodUp = !!run.mode && run.mode.stand >= 1;
		if (takesAim)
			takenAim = stepTakeAim(takenAim, {
				ready: handsFree(run.mode),
				still: !!run.mode && standsIdle(run.mode),
				rounds: aimRounds,
				dtMs: frozen || paused ? 0 : fxDt
			});
		aimRounds = 0;
		const aimPoint =
			armed && stoodUp && (headLookOn || takenAim.amount > 0) ? headTarget(reticleAt) : null;
		aimedAt = aimPoint ?? (takenAim.amount > 0 ? aimedAt : null);
		// The Battloid's legs while strafing in the air (#3657).
		airStrafe = stepAirStrafe(
			airStrafe,
			battloidAirStrafeTarget(run.mode),
			frozen || paused ? 0 : fxDt,
			!!run.mode?.grounded
		);
		// Its lean and which way its legs step (#4078), from how it moves.
		weight =
			weighs && run.mode
				? stepWeight(
						weight,
						weightCue(
							run.mode,
							run.craft.speed,
							run.boost && inCity,
							bodyYaw,
							frozen || paused ? 0 : fxDt
						),
						rules.guardian?.tuning
					)
				: UPRIGHT;
		planted = run.mode
			? stepPlanted(planted, {
					grounded: run.mode.grounded,
					progress: run.mode.progress,
					stand: run.mode.stand,
					boost: run.boost && inCity,
					dtMs: frozen || paused ? 0 : fxDt
				})
			: null;
		// A Battloid's landing, slide and blows (#4079), off the same motion and what the steps said.
		const walks = run.mode ? run.mode.gait * (1 - run.mode.park) : 0;
		if (movesOn && run.mode) {
			const cue = weightCue(
				run.mode,
				run.craft.speed,
				run.boost,
				bodyYaw,
				frozen || paused ? 0 : fxDt
			);
			const staged = shotBlow !== 'down' && standsIdle(run.mode) ? shotBlow : null;
			if (staged) shotBlow = null;
			const blow = staged ?? (struckBy && blowFrom(struckBy, craftHeading(pose) + bodyYaw));
			moves = stepMoves(moves, movesCue(run.mode, cue, landedAt, blow));
			// Held by a hit's own freeze, they are still to be felt once it moves.
			if (cue.dtMs > 0) {
				landedAt = 0;
				struckBy = null;
			}
		} else {
			moves = UNMOVED;
			landedAt = 0;
			struckBy = null;
		}
		// The pilot out on foot (#398): the seat empty, every thruster dark.
		const pilotOut = !!run.foot;
		// The crouch before the catapult (#2980), timed between steps as the craft's pose is.
		const crouch =
			catapultCrouch && run.intro && rules.intro && run.gear
				? crouchAngle(
						run.intro.phase,
						run.intro.phaseMs - (1 - alpha) * STEP_MS,
						rules.intro.deckSeconds * 1000,
						prefersReducedMotion()
					)
				: 0;
		// Flowers of Life hallucination visuals (#3713): pink ripples, afterimages, petals, breathing warp.
		{
			const visual = hallucinationShow ?? hallucinationVisual(run.hallucination);
			game.hallucination(visual, run.clock, prefersReducedMotion());
			const said = run.hallucination
				? `${run.hallucination.phase}:${Math.round(visual * 100)}`
				: hallucinationShow !== null
					? `show:${Math.round(visual * 100)}`
					: '';
			if ((document.body.dataset['hallucination'] ?? '') !== said)
				document.body.dataset['hallucination'] = said;
		}
		// Place the reticle after `drawn` is final (#4581): in Fighter, project
		// `fighterAim(pose)` through `drawn` without playArea clamping so the
		// screen edge never pushes the brackets off the gun's line.
		if (playerMode === 'fighter') {
			const fighter = fighterReticle(pose, drawn, {
				occluders: occludersOf(rules),
				targets: fighterTargets(run, alpha),
				windows: gunWindows(run, rules)
			});
			if (fighter) {
				const drawnZoom = 'zoom' in drawn && typeof drawn.zoom === 'number' ? drawn.zoom : 1;
				reticleAt = aimToScreen(fighter.aim, lens(drawnZoom));
				if (reticleShown) placeFighterReticle(fighter.aim, fighter.depth, drawnZoom);
				else worldReticle?.hide();
			} else {
				reticleBehind = true;
				worldReticle?.hide();
			}
		} else if (reticleShown) placeReticle(reticleAt);
		else worldReticle?.hide();
		if (!holdFrame)
			game.render(
				{
					...crouchedPose({ ...pose, orientation: drawnOrientation }, crouch),
					// Straining against the foe it grips (#2418): pushed, shaken and twisted where it is drawn.
					...(strain
						? {
								position: shifted(pose.position, strain.craft),
								orientation: twisted(drawnOrientation, strain.twist)
							}
						: {})
				},
				drawn,
				thrust,
				run.gear && { ...gearPose(run.gear.extension), noseLift: noseLegLift(crouch) },
				run.mode &&
					rules.guardian &&
					guardianCode && {
						progress: run.mode.progress,
						stand: run.mode.stand,
						park: run.mode.park,
						crouch: run.mode.crouch ?? 0,
						// The left hand out to the opening (#701), or on the foe it grips (#2355).
						reach:
							run.mode.grip && rules.guardian.tuning.grapple
								? gripReach(run.mode.grip, rules.guardian.tuning.grapple, strain)
								: run.mode.reach && rules.guardian.tuning.reach
									? {
											amount: reachArm(run.mode.reach, rules.guardian.tuning.reach),
											target: run.mode.reach.target.hand,
											lean: reachLean(
												run.mode.reach,
												pose.position,
												rotateVector(pose.orientation, { x: 0, y: 0, z: 1 }),
												rules.guardian.tuning.reach
											)
										}
									: // Under the car it holds, and on through the throw (#2843).
										throwReach(
											shownThrow(run.mode, (1 - alpha) * STEP_MS),
											pose.position,
											craftHeading(pose)
										),
						rest: easedRest(armRest),
						airStrafe,
						aim: aimPose(takenAim, aimedAt, frozen || paused ? 0 : fxDt),
						// Its head toward the reticle (#2603); home while the gun is away.
						look: headLookOn
							? {
									target: aimPoint,
									dtMs: frozen || paused ? 0 : fxDt
								}
							: null,
						sweep,
						canopy: run.mode.canopy,
						out: pilotOut,
						climbing: footStage?.climbsIn ?? false,
						plume: guardianCode.core.footThrust(
							run.mode,
							run.boost,
							run.craft.speed,
							pilotOut,
							rules.guardian.tuning
						),
						// Forward thrust in the air (#2245): the step's input record, read only.
						upper: guardianCode.core.upperThrust(
							run.mode,
							netClient.record?.stick?.intent ?? null,
							pilotOut
						),
						gait: answeredGait(
							{
								...carriedGait(
									guardianCode.core.gait(run.mode, rules.guardian.tuning),
									run.mode.stride,
									walks,
									run.mode.stand,
									weight
								),
								planted: plantedAmount(planted ?? 0, Math.max(walks, weight.skim), run.mode.stand)
							},
							moves,
							{
								stand: run.mode.stand,
								crouch: run.mode.crouch ?? 0,
								walk: walks,
								grounded: run.mode.grounded,
								// Destroyed with its pilot in it: down by the time the MIA picture holds still.
								downMs: movesOn && !run.death.mia?.afoot ? miaScreenMs() : null
							},
							rules.guardian.tuning
						),
						turn: bodyYaw
					},
				enginesLit,
				// Not on the launch's deck move nor the way down into the city: their shots are composed.
				craftFades(seen === view, run),
				// The hangar lift's camera (#2419) looks down on it from outside.
				ownEyes && seen === view && liftWeight === 0
			);
		// How much of the pilot and of the machine drew (#1090), for a headless check.
		const shown = `${(footStage?.shown ?? 1).toFixed(2)}:${game.craftShown.toFixed(2)}`;
		if (document.body.dataset['bodyShown'] !== shown) document.body.dataset['bodyShown'] = shown;
	});
	frame();
	{
		// Where Battloid's left fist is while it reaches in (#701), for a headless check.
		const fist = game.fist();
		const said = fist ? `${fist.x.toFixed(1)},${fist.y.toFixed(1)},${fist.z.toFixed(1)}` : '';
		if ((document.body.dataset['fist'] ?? '') !== said) document.body.dataset['fist'] = said;
		if (headLookOn) {
			// Its head's turn (#2603), degrees right and up.
			const h = game.head();
			const deg = (r: number) => ((r * 180) / Math.PI).toFixed(0);
			const turned = h ? `${deg(h.yaw)}:${deg(h.pitch)}` : '';
			if (document.body.dataset['head'] !== turned) document.body.dataset['head'] = turned;
		}
		const hand = run.mode?.reach?.target.hand;
		const aimed = hand ? `${hand.x.toFixed(1)},${hand.y.toFixed(1)},${hand.z.toFixed(1)}` : '';
		if ((document.body.dataset['reachHand'] ?? '') !== aimed)
			document.body.dataset['reachHand'] = aimed;
	}
	// Scorch marks (#414): the jets just drawn scorch what they reach.
	marks.scorchFrame(inCity, frozen || paused ? 0 : fxDt);
	// Wreck scorch (#788): where this frame's kills came down, on the same clock.
	marks.wreckScorchFrame(inCity);
	// The Enforcer's beam's (#4290): on the same clock.
	marks.beamScorchFrame(inCity);
	// Bullet holes (#483): drawn on the same clock.
	marks.holesFrame(inCity, frozen || paused ? 0 : fxDt);
	// Hop cracks (#804): on the same clock.
	marks.cracksFrame(inCity, frozen || paused ? 0 : fxDt);
	{
		const on =
			!audioEnded &&
			!paused &&
			speedLinesActive(run.boost, run.craft.speed, flightTuning.boostSpeed, prefersReducedMotion());
		// Where the fighter is heading, through the camera that just drew.
		const heading = rotateVector(pose.orientation, { x: 0, y: 0, z: 1 });
		const ahead = on
			? game.project({
					x: pose.position.x + heading.x * 1000,
					y: pose.position.y + heading.y * 1000,
					z: pose.position.z + heading.z * 1000
				})
			: null;
		speedLines.frame(on, ahead && !ahead.behind ? ahead : null);
	}
	const sensors = telemetry.update(!!run.foot);
	marker.update(
		!sensors
			? null
			: lead
				? game.mission.intruderTarget()
				: game.mission.markerTarget(run.mission, run.nudge?.way?.at),
		dt
	);
	// Mission text (#3829): the line core has up, clear of the marker just placed.
	// In the yard on Earth (#3830) they are on foot: no telemetry of a machine's to wait for.
	const speaks = (sensors || !!run.opening) && !audioEnded;
	missionLine.update(speaks ? (run.nudge?.line ?? null) : null, hudDevice());
	hangarRaidAlert.update(
		!audioEnded && !run.death.mia
			? (rules.alphaHangar?.code.hangarRaidAlert(run.alphaHangar, run.clock) ?? null)
			: null
	);
	tankWords.update(!audioEnded && !run.death.mia ? (alphaWords() ?? emptyWords(run)) : null);
	lookPrompt.update(
		showLookPrompt({
			onFoot: input.onFoot,
			enabled: mouseAim,
			device: input.device,
			locked: input.lookLocked,
			live: livePlay(menu.up)
		})
	);
	// The pink note over each Zentraedi the song holds (#761), till it wakes, and its countdown (#1969).
	const noted = songNoteOn ? allFoes(run).filter(songNoted) : [];
	const marked = !audioEnded ? noted : [];
	songMarks.update(
		marked.map((foe) =>
			game.project({
				x: foe.before.x + (foe.position.x - foe.before.x) * alpha,
				y: foe.before.y + (foe.position.y - foe.before.y) * alpha + SONG_NOTE_OVER,
				z: foe.before.z + (foe.position.z - foe.before.z) * alpha
			})
		),
		marked.map((foe) => raptureCountdown(foe))
	);
	const notesSaid = String(songMarks.shown());
	if (document.body.dataset['songNotes'] !== notesSaid)
		document.body.dataset['songNotes'] = notesSaid;
	const countsSaid = songMarks.counts().join(',');
	if ((document.body.dataset['songCounts'] ?? '') !== countsSaid)
		document.body.dataset['songCounts'] = countsSaid;
	// The ? or ! over its head (#449), while it is on screen; the note instead while the song holds it.
	// Over the lead and each escort that noticed you (#2086).
	const overHead = (was: Vec3, now: Vec3, up: number) =>
		game.project({
			x: was.x + (now.x - was.x) * alpha,
			y: was.y + (now.y - was.y) * alpha + up,
			z: was.z + (now.z - was.z) * alpha
		});
	alertMarkAges.frame();
	alertMarkEls.update([
		...alertMarks(run, noted, alertMarkAges, run.clock).map(({ foe, glyph }) => ({
			glyph,
			at: overHead(foe.before, foe.position, 13)
		})),
		// ...and over the Earth town's Scout (#2895), just clear of its back, unless dust hides it (#2899).
		...scoutMarks(
			run.scouts,
			(s) => !!rules.storm?.stormHides(s.position, eyeNow),
			alertMarkAges,
			run.clock
		).map(({ scout, glyph }) => ({
			glyph,
			at: overHead(
				scout.before.position,
				scout.position,
				scout.enforcer ? 10.6 : scout.royal ? ROYAL_SIZE.y + 0.9 : 3.4
			)
		}))
	]);
	// Your Veritech while you are out (#451): under attack, or the spare up across the city.
	// ...or, on Earth, the Cyclone the mission text asks for (#3830), over its saddle.
	const asked = run.nudge && 'bike' in run.nudge ? run.nudge.bike : null;
	const askedBike = asked && { ...asked, y: asked.y + 1.9 };
	const spares = run.hangar && spareTuning && !run.death.mia;
	const attacked = !!spares && underAttack(run.hangar!, run.clock, spareTuning!);
	const machine = machineMark(!!run.foot, attacked, !!spares, !!askedBike);
	// The spare down on its hangar's deck is marked over its depot from the street (#2335).
	const machineAt =
		machine === 'spare'
			? spareAnchor(
					pose.position,
					run.hangar?.deck,
					rules.spacy?.hangars,
					(i) => cityHere()?.layout.buildings[i]?.bunker,
					run.foot?.position ?? null
				)
			: (askedBike ?? pose.position);
	machineMarker.update(machine, machine ? game.project(machineAt) : null);
	// Minmei's disc and the stereo while you fly (#690): over their shops' billboards.
	// The targeting beacon too (#998), over where it lies or stands: every kind the radar always shows.
	const shopKit = cityHere()?.cassette ?? null;
	const shopSites = rules.cassette?.sites ?? null;
	const shopsShown = shopMarks(shopKit && shopSites ? run.cassette?.phase : null, {
		flying: caps.body === 'machine' && !run.autopilot,
		ended: audioEnded,
		beacon: rules.beacon ? (run.beacon?.phase ?? null) : null,
		hangar: inAlphaNow()
	}).flatMap((kind) => {
		const at =
			kind === 'alpha'
				? { ...rules.alphaHangar!.at, y: 16 }
				: kind === 'beacon'
					? beaconPoint()
					: shopPoint(kind, shopSites!, shopKit!.boards(), run.cassette, pose.position);
		return at
			? [
					{
						kind,
						at: game.project(at),
						...(kind === 'alpha' && run.alphaHangar?.raid ? { alert: true } : {})
					}
				]
			: [];
	});
	shopMarker.update(shopsShown);
	const shopsSaid = shopsShown.map((m) => m.kind).join(' ');
	if ((document.body.dataset['shopMarks'] ?? '') !== shopsSaid)
		document.body.dataset['shopMarks'] = shopsSaid;
	// The lock (#221) round the intruder, where it is drawn: the one the sim
	// picked this step, with its occluders (#1978), never a second pick here.
	const lockAt = launchable && sensors ? lockedAt(run) : null;
	// On a wave's escort (#447), where it is; on the lead, where it was drawn.
	const lockOnLead = !!lockAt && !!run.lead && lockAt === run.lead.position;
	lockReticle.update(
		lockAt
			? lockOnLead || !run.waves
				? game.mission.intruderTarget()
				: game.mission.project(lockAt)
			: null,
		launchable && sensors ? (missiles?.lock ?? null) : null,
		lockAt ? length(sub(lockAt, run.craft.position)) : null,
		lockOnLead || !run.waves
	);
	// The name entry (#1589) once the stamp has landed and the board check has answered (#3939).
	if (retryReady()) {
		const over = scoreOffer.take();
		if (over) {
			scoreFor = over;
			nameEntry.show(over);
		}
	}
	// Earth's post-run scores (#3411) once the MIA / Run over stamp has landed.
	if (earthOverPending && retryReady()) {
		earthEnding.startOver(earthOverPending);
		earthOverPending = null;
	}
	const waiting = downed?.wait(run) ?? null;
	if (sharedWorld) sharedOver ??= lostOver(run);
	miaScreen.update(
		down,
		input.device,
		retryDue(),
		waiting && sharedOver ? { ...waiting, score: scoreLine(sharedOver) } : waiting
	);
	// Restart pass (#1597): David's devices only, never in a shared world; a locked
	// device shows it only while the ending prompt says to tap it.
	const restart = restartShown({
		unlocked: deviceUnlocked,
		multiplayer: sharedWorld && !canReplay(run),
		replayDue: canReplay(run)
	});
	if (resetButton.hidden === restart) resetButton.hidden = !restart;
	// The waves (#447): the pips while the run goes on, the stamp after the boss; the store (#1616).
	waves.frame({ ended, down });
	if (run.waves) {
		const standing = allFoes(run).filter((f) => leadAlive(f)).length;
		const said = `${run.waves.index}:${run.waves.phase}:${standing}`;
		if (document.body.dataset['wave'] !== said) document.body.dataset['wave'] = said;
	}
	ending.update(ended, input.device, run.doors, {
		arrives: run.arrives,
		// Under a card raised for the arrival, the card's black is the arrival's (#2006).
		cover: run.arrival ? arrivalBlack(run.card ?? null, arrivalCover(run.arrival)) : 0,
		failed: arrivalFlow.failed
	});
	// The run's meters (#442): the bars while the run goes on; the shield's from its own state.
	meterHud.update(
		run.meters && !audioEnded && sensors
			? meterBars(
					run.meters,
					rules.shield ? shieldFraction(run.shield, fxClock, rules.shield) : 1,
					// Protoculture raises it for the run (#444).
					shieldCapacity(run.shield, rules.shield ?? shieldTuning),
					// The hull's hits left, ahead of the shield in its row (#1823).
					rules.death && hullRow
						? // Armour plating (#1822): the hull's maximum is the plated one.
							hullBar(run.death, deathTuningOf(run, rules) ?? rules.death)
						: null,
					// The gun's capacity is the pilot's (#1981): the wallet's ticks on the machine's bar.
					podTicks(run.wallet, rules.economy)
				)
			: // The Cyclone's own, in armour (#2915, #3439).
				rider && live
				? cycloneBars(
						rider.drive,
						rider.health,
						rider.armour,
						armourSalvoOf(run.trucks, rider.armour.missiles.salvo, rules.trucks?.tuning)
					)
				: // The Alpha Fighter's hull (#4473).
					!audioEnded
					? alphaBars(rules.alphaHangar?.flight.hullOf(run) ?? null)
					: null,
		// What the Cyclone has left (#2897), on foot too: it is what the pilot plans by.
		// ...and in the Alpha Fighter its own (#4473).
		(!audioEnded && down === null && (rules.alphaHangar?.flight.tankOf(run) ?? run.tank)) || null,
		// ...and what they carry for it (#3436), in canisters.
		run.cells ? { level: run.cells.belt / CELLS.cell, max: PICKUP.cans } : null
	);
	if (run.meters) {
		const { missiles: bay, gun } = run.meters;
		const said = `${bay.level}:${gun.level.toFixed(2)}:${run.meters.bay}`;
		if (document.body.dataset['meters'] !== said) document.body.dataset['meters'] = said;
	}
	instruments.update({
		speed: Math.abs(run.craft.speed),
		throttle: input.throttle,
		device: input.device,
		scheme: input.touchScheme,
		tiltUnavailable: input.tiltUnavailable,
		slideRoll: input.slideRolls,
		blaster: handArmed || saddled,
		armour: armoured,
		driving: run.drive?.seat === 'driver',
		deadDrive: deadDriveState(
			run.drive,
			!!run.drive && !!rules.drive?.code.slowEnoughToLeave(run.drive),
			rules.drive?.tuning.deadBrake ?? true
		),
		passenger: run.drive?.seat === 'passenger',
		bike: !!run.drive && offersBike(run, rules),
		gasButton: rules.drive?.tuning.gasButton ?? true,
		reticle: reticleAt,
		worldReticle: reticleHow === 'world',
		hideReticle: reticleBehind,
		guardian: !!rules.guardian && !alphaNow,
		foot: !!run.foot,
		machine: !run.noMachine,
		lift: !!run.foot && (footStage?.inCar ?? -1) >= 0,
		// Beside the damaged Veritech with a kit (#754): the hint says to hold the Use key.
		repair: !!run.foot && repairOffered,
		fighterKeys,
		// Something in hand (#918): the hint names the drop key.
		holding: !!run.foot && !!heldBy(run, rules),
		form: run.mode?.form,
		// Down in the hangar (#1774) the lift's prompt offers the ride up; the takeoff line waits for the street.
		takeoff: takeoffHintOn && waitingOnBrakes(run.wheels) && !machineBelow(run.spacy),
		// The hint's time on a phone (#687) counts only while the HUD is up.
		hudShown:
			!audioEnded && !['title', 'deck', 'launch'].includes(document.body.dataset['intro'] ?? '')
	});
	// The raw delta, not the game's: a paused menu still draws frames (#167).
	fps.frame(engine.getDeltaTime());
	if (netClient.drift) showDrift(document, driftLine(netClient.drift));
});
window.addEventListener('resize', () => {
	fitDrawing();
	engine.resize();
});
