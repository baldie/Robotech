import { removeCdnDependencies } from './render/decoders';
import { Engine } from '@babylonjs/core/Engines/engine';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { advance, createAccumulator, frameDelta, STEP_MS } from './core/loop';
import { defaultTuning } from './core/flight/model';
import { createArcadeModel } from './core/flight/arcade';
import { createGraze, defaultGrazeTuning } from './core/collision/graze';
import { CITY_FLOOR } from './core/guardian/floor';
import { pickFighterShape } from './core/collision/fighterShape';
import { hullProxies } from './core/collision/sdf1b';
import { pickSpawn } from './core/sdf1';
import {
	interpolatePose,
	boxCaster,
	chaseCamera,
	clipBoom,
	pickCamClip,
	type BoomCast,
	type ChaseView
} from './core/camera/chase';
import { leanOrientation, stepLean } from './core/camera/roll';
import { keepCutInHull } from './core/camera/cut';
import {
	cityHold,
	HOLD_CLEARANCE,
	holdVolume,
	hullCast,
	keepInHull,
	nearestCast,
	type HullVolume
} from './core/camera/hull';
import {
	canReplay,
	catapultFired,
	collectProtoculture,
	racksOut,
	repairNow,
	beaconNow,
	tapeNow,
	handNow,
	heldBy,
	homeStands,
	controlHandedOver,
	createRun,
	doorsShut,
	contactMade,
	reachNow,
	intruderWounded,
	spaceGunReady,
	missileReady,
	missileTarget,
	msSinceEnd,
	raiseSpare,
	runThrust,
	engineLit,
	stageSong,
	stepRun,
	suspendRun,
	tramNow,
	type Run,
	type RunInput,
	type RunRules
} from './core/run';
import { createFlightInput } from './render/devices/flightInput';
import { isLowPower, isPhone } from './render/devices/phone';
import {
	gearRules,
	missionRules,
	pickBiome,
	pickFoot,
	pickTramRide,
	wantsChase,
	wantsDoors,
	wantsSong
} from './core/city/pick';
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
import {
	roamEnabled,
	roamRules,
	roamWhim,
	roamWorld,
	shelterOf,
	type LearnedRules,
	type RoamRules
} from './core/guide/roam';
import { learnedDrives } from './core/mind/enabled';
import type { createLearned as createLearnedType } from './core/mind/learned';
import type { Net } from './core/mind/net';
import { ALERT, alertEnabled } from './core/guide/alert';
import { skillEnabled } from './core/guide/skill';
import { tacticsEnabled } from './core/guide/tactics';
import { footworkEnabled } from './core/guide/footwork';
import { fallbackEnabled } from './core/guide/fallback';
import { routesEnabled } from './core/guide/wayfind';
import {
	CASSETTE,
	cassetteEnabled,
	cassetteTuning,
	cutsceneOn,
	songOn,
	shotView,
	transfix
} from './core/cassette/cassette';
import { insertVoice, musicDuck } from './core/audio/cassetteSong';
import { pickRadioShow } from './core/cassette/deadRadio';
import { songVerbEnabled } from './core/audio/songVerb';
import type { CassetteAudio } from './ui/cassetteAudio';
import type { CassetteView } from './render/city/cassetteView';
import type { CassetteSites } from './core/cassette/sites';
import { clearLine, songRunEnabled } from './core/cassette/songRun';
import { BEACON, beaconEnabled, destroidPost, roundAt } from './core/beacon/beacon';
import {
	cutMuzzles,
	cutShot,
	cutTimes,
	cutView,
	DESTROID_CUT,
	destroidCutOn,
	hatchAt,
	strikePose
} from './core/beacon/cutscene';
import { carsOnHatch, hatchSites, pickHatch, type HatchSite } from './core/beacon/hatch';
import { destroidGait } from './core/beacon/gait';
import { beaconCutShot, beaconFireIn, beaconPose, beaconPoseKind } from './core/beacon/pose';
import type { BeaconAudio } from './ui/beaconAudio';
import type { TramAudio } from './ui/tramAudio';
import { tramChimeFalloff, tramChimePan } from './core/audio/tram';
import { tramEvent, type TramState } from './core/city/trams';
import { tramPose, tramPoseKind } from './core/city/tramPose';
import { TRAM, trackZ, type Track } from './core/city/levels';
import type { BeaconShown, StrikeView } from './render/city/strikeView';
import { beaconSite, roofParts } from './core/beacon/site';
import type { ShopBoard } from './core/cassette/boards';
import { alertGlyph, createAlertMark } from './ui/hud/alertMark';
import {
	createSongMarks,
	pickSongNote,
	SONG_NOTE_OVER,
	songMarkElement,
	songNoted
} from './ui/hud/songMark';
import { pickIntruderAi } from './core/mission/tactics';
import {
	arrivalCamera,
	arrivalCover,
	throughWall,
	type CeilingBreach
} from './core/arrival/arrival';
import { doorsWanted } from './core/arrival/doors';
import { pickRaids, pickTouchdown, raidView, shutterWanted } from './core/waves/raid';
import { shutterSlams, slamFalloff } from './core/audio/raidShutter';
import { createLetterbox } from './ui/hud/letterbox';
import { createArrivalFlow } from './core/arrival/flow';
import type { CityBiome } from './render/city/biome';
import type { ReachFinder } from './core/guardian/reachTargets';
import type { ArrivalCity } from './render/arrival';
import { createScene } from './render/scene';
import { createGrazeFeedback } from './render/graze';
import { createShieldBubble } from './render/shield';
import { createFoeShieldView, type FoeShieldDraw } from './render/foeShields';
import { pickFoeShields } from './core/combat/foeShield';
import { barrierFor } from './render/barrier';
import {
	defaultShieldTuning,
	oldShieldTuning,
	pickShield,
	pickShieldRegen,
	pickShieldTint,
	shieldCapacity,
	strikeShield,
	shieldFraction
} from './core/collision/shield';
import { RAM } from './core/collision/ram';
import { chainSfx, createShieldAudio } from './ui/shieldAudio';
import { startMusic } from './ui/music';
import { createEngineAudio } from './ui/engineAudio';
import { intruderVoice, pickRolloff, voiceAt } from './core/audio/intruder';
import {
	FOE_SOUND_IDLE,
	hearFoes,
	pickFoeSound,
	pickPodStep,
	type FoeHeard
} from './core/audio/foes';
import { clearTrail, createTrail, dropCrumb } from './core/guide/trail';
import { createTrailView } from './render/guide/trail';
import { createSmokeView } from './render/smoke';
import { createBoomView } from './render/boom';
import {
	BOOM,
	BOOM_LOW_POWER,
	boomShake,
	clearBooms,
	createBooms,
	pickBigBoom,
	startBoom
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
import { standOf } from './core/foes/bodies';
import type { Path } from './core/mission/path';
import { turnRate } from './core/audio/ambience';
import {
	alarmDue,
	breachTorn,
	formChanged,
	gearTurned,
	pickFilmSet,
	pickFilmLevel,
	alertSound,
	tookOff
} from './core/audio/film';
import { createReadySignal } from './ui/ready';
import { pickPrecompile, precompile } from './render/precompile';
import { NEW_SDF1_LAYOUT } from './core/mission/breach';
import { doorsClosed } from './core/mission/doors';
import { heldView, startHold, type Hold } from './core/camera/hold';
import { createTargetMarker } from './ui/hud/targetMarker';
import { bindBattloidButton, bindTransformButton } from './ui/hud/transformButton';
import { guardPlaySurface } from './ui/hud/playSurface';
import { bindFireButton } from './ui/hud/fireButton';
import { bindDropButton } from './ui/hud/dropButton';
import { bindExitButton, bindExitPresses, type ExitOffer } from './ui/hud/exitButton';
import { holdOffer, labelThumbButtons, pickUse, useView } from './ui/hud/usePrompt';
import { bindRepairRing } from './ui/hud/repairRing';
import { bindRepairRadial, pickRepairHud, repairKey } from './ui/hud/repairRadial';
import type { RepairAudio } from './ui/repairAudio';
import { depotsOf, pickRepair, toughenLastDepot } from './core/depot/depots';
import { REPAIR, repairFill } from './core/depot/repair';
import { carriedBeacon, carriedTape } from './core/depot/carry';
import { HAND, handEnabled, shownAt } from './core/hand/hand';
import { repairPose, repairPoseKind } from './core/depot/pose';
import type { Carrier, DepotView } from './render/city/depotView';
import { pickCarryPose } from './core/onfoot/pilotRig';
import type { FootStage } from './render/city/footStage';
import type { SupplyView } from './render/city/supplyView';
import type { GlassKit } from './render/city/glassView';
import type { ScorchKit } from './render/city/scorchKit';
import type { HoleKit } from './render/city/holeKit';
import type { WreckScorchKit } from './render/city/wreckScorchKit';
import { dropHoles, pickBulletHoles, type HoleShot } from './core/gun/holes';
import { CAR_SCORCH_SIZE, dropWreckScorch } from './core/combat/wreckScorch';
import type { CrackKit } from './render/city/crackKit';
import { dropCracks, hopLanding, pickHopCracks } from './core/guardian/hopCracks';
import { pickScorch, transformBurst, type Jet } from './core/exhaust/scorch';
import type { BreakablesKit } from './render/city/breakablesView';
import type { AcUnitView } from './render/city/acUnitView';
import type { RuinKit } from './render/city/ruinView';
import { footprintOf, onBuilding, type RuinEvent } from './core/city/ruin';
import { joltOf } from './core/city/breakThrough';
import { breakThroughStreet, buildingDown, worldStepMs } from './core/worldStep';
import type { GlassAudio } from './ui/glassAudio';
import type { CityAudio } from './ui/cityAudio';
import type { CarAlarmAudio } from './ui/carAlarmAudio';
import { alarmVoice, pickCarAlarm } from './core/audio/carAlarm';
import { blastFalloff, CAR_BLAST } from './core/city/carBlast';
import { chimeFalloff } from './core/audio/liftChime';
import { isSmoking, VERITECH } from './core/combat/damage';
import { dispatch, stings } from './core/body/events';
import { allFoes } from './core/body/foes';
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
import { LANDING_FULL, pickJumpSfx } from './core/audio/steps';
import type { DoorAudio } from './ui/doorAudio';
import type { BlastDoorAudio } from './ui/blastDoorAudio';
import type { Vec3 } from './core/math';
import type { Ear } from './core/audio/intruder';
import { buildingEvent, impactEvent, pickImpactSound } from './core/audio/city';
import { buildingParts, groundSurface, surfaceAt } from './core/city/surface';
import { windowSightEnabled } from './core/city/windowSight';
import { battleTilt, easeTilt, pickSkyBattle, skylineFor } from './core/city/skyBattle';
import type { Protoculture } from './core/onfoot/protoculture';
import type { FootIntent, Pilot } from './core/onfoot';
import { lerpPilot } from './core/onfoot/lerp';
import { createRadarHud } from './ui/hud/radar';
import { pickRadarFoes, pickSpareRadar } from './core/onfoot/radar';
import {
	supplyLoot,
	pickEveryBeam,
	cassetteLoot,
	pickRadarLoot,
	protoculturePoints,
	type LootPoint
} from './core/onfoot/loot';
import type { LootBeams } from './render/city/lootBeams';
import type { SupplyKind } from './core/meters/supplies';
import { fullNotice, quietNotice } from './core/meters/fullNotice';
import { maxGains, NO_GAINS, type MaxGains } from './core/meters/gains';
import {
	fighterAim,
	fighterMuzzle,
	GUN,
	gunReady,
	pickAimHelp,
	withAimHelp,
	type Shot
} from './core/gun/gun';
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
import { leadAlive, type Lead } from './core/guide/lead';
import { LOOK, pickLookTilt } from './core/guardian/look';
import { pickStrafe } from './core/input/strafe';
import { pickFighterKeys } from './core/input/fighterKeys';
import { pickTiltAll } from './core/input/touch';
import { createGunView, GUN_LOOK, INTRUDER_GUN_LOOK } from './render/gun';
import { pickGunFx } from './core/gun/fx';
import { createMissileView } from './render/missiles';
import { MISSILE } from './core/missile/missile';
import { blastPoints } from './core/missile/dumbfire';
import { bindMissileButton } from './ui/hud/missileButton';
import { bindHopButton } from './ui/hud/hopButton';
import { bindCrouchButton } from './ui/hud/crouchButton';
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
import { mountInstruments } from './ui/hud/instruments';
import { applyReticleScale, OLD_RETICLE_REM, pickReticleScale } from './ui/hud/reticleSize';
import {
	inPlay,
	pickReticleDepth,
	playArea,
	reticleDepth,
	reticleDraw,
	type PlayArea
} from './core/gun/reticleDepth';
import { heldSight } from './core/gun/sight';
import { createMeterBars } from './ui/hud/meterBars';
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
import { meterBars, pickMeters, salvoLoaded } from './core/meters/meters';
import { supplySeeds } from './core/city/supplies';
import { pickSpare, riseOf, spareStaged, underAttack } from './core/spare/spare';
import { pickTakeoffHint, waitingOnBrakes } from './core/spare/takeoff';
import type { BayView } from './render/city/bayView';
import { createMachineMark, machineMark } from './ui/hud/machineMark';
import {
	createShopMarks,
	pickShopMarks,
	shopMarkElement,
	shopMarks,
	type ShopMarkKind
} from './ui/hud/shopMark';
import { mountFps } from './ui/hud/fps';
import { pickPerf } from './core/perf';
import { createPadReplay } from './ui/hud/replay';
import {
	consumeSkipIntroOnce,
	introCamera,
	introEnabled,
	markSkipIntroOnce,
	pickIntroTuning,
	sessionStore,
	withSkipIntro
} from './core/intro/launch';
import { catapultShudder, pickShudderScale } from './core/intro/shudder';
import { gearPose } from './core/gear/gear';
import { pickGuardian, tuningAt } from './core/guardian/mode';
import { pickSpaceTransform, SPACE_THRUST, spaceTuning } from './core/guardian/space';
import { reachArm, reachLean } from './core/guardian/reach';
import { createGuardianLoad } from './core/guardian/load';
import { createShake, kick, settle } from './core/collision/shake';
import { fallShake, footShakeOf, pickFootShake } from './core/onfoot/footShake';
import { CEILING_DUST } from './core/onfoot/ceilingDust';
import { buildingAt } from './core/city/interior';
import { GAME_VARIANT, transformVariant } from './render/gameAssets';
import { shakeView } from './core/collision/shake';
import { prefersReducedMotion } from './render/motes';
import {
	createHitStop,
	defaultHitStopTuning,
	hitStopFlash,
	hitStopFrozen,
	startHitStop,
	tickHitStop
} from './core/feel/hitstop';
import { createImpactFrame } from './ui/hud/impactFrame';
import { createMia } from './ui/hud/mia';
import { miaTurnProgress, turnToKiller } from './core/camera/miaTurn';
import { miaHushed, pickMiaHush } from './core/audio/miaHush';
import { landsOn, pickMuffle } from './core/audio/muffle';
import {
	pickShipHits,
	SHIP_HITS,
	shiverAt,
	startShipHits,
	stepShipHits,
	type ShipHitState
} from './core/city/shipHits';
import type { ShipHitAudio } from './ui/shipHitAudio';
import type { LanternView } from './render/city/lanternView';
import type { ShelfGoodsView } from './render/city/shelfGoodsView';
import { pickBlastDoors } from './core/audio/blastDoors';
import { pickShieldSfx, shieldAbsorbed } from './core/audio/shield';
import { createVictory, createWaveHud } from './ui/hud/waveHud';
import { canGoAgain, msSinceVictory, pickWaves } from './core/waves/waves';
import { pickPodWalk } from './core/foes/podGait';
import { pickLookAround } from './core/foes/lookAround';
import { createLoopback, createNetClient, pickNetLoop } from './core/net';
import { pickUnstick } from './core/foes/unstick';
import {
	FOE_LOOKS,
	foeLook,
	foeModel,
	pickPods,
	podVoice,
	type FoeModelId
} from './core/foes/pods';
import {
	canRetry,
	deadlyRoam,
	hullWarning,
	miaFxClock,
	miaFxScale,
	miaInk,
	miaSimScale,
	msSinceMia,
	pickDeath,
	pickMiaTurn,
	hullStruck,
	pilotKilled
} from './core/death/death';
import { createInkPanel } from './render/inkPanel';
import { createFrameClock } from './render/frameClock';
import { length, rotateVector, scale, sub } from './core/math';
import { lookRotation } from './core/mission/sequencer';
import { SLIPSTREAM, stretchedBy, wakeShiver } from './core/mission/slipstream';
import { speedLinesActive } from './core/feel/speedLines';
import { createSpeedLines } from './ui/hud/speedLines';
import { createIntroOverlay, NO_WEBGL } from './ui/intro';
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
import { occluders, pickOcclusion, rayDistance } from './core/world/occlusion';
import { pickContact } from './core/world/contact';
import { spaceWorld } from './core/world/space';
import { LAYER } from './core/world/layers';
import { menuMayOpen } from './ui/settings/controller';
import {
	EXPERIMENTS,
	experimentSearch,
	loadExperiments,
	saveExperiments
} from './core/experiments';

removeCdnDependencies();

// The link plus the menu's Experimental switches (#255): every picker reads
// this, so a stored experiment reads as its link word (?biome=city), and a
// word in the link still wins for the visit.
const bootExperiments = loadExperiments(browserStore());
// "Reload to apply" (#290) leaves a one-shot flag that reads as ?intro=0, so a
// reload lands back in flight; consumed here, a later plain reload shows the title.
const search = withSkipIntro(
	experimentSearch(location.search, bootExperiments),
	consumeSkipIntroOnce(sessionStore())
);
// The Use key is F, with its prompt in the centre (#920); `?usekey=old` puts
// back G, R/F throttle, E and the side box. Before anything reads a key.
const useScheme = pickUseKey(search);
setUseKeyScheme(useScheme);
document.body.dataset['usekey'] = useScheme;
const canvas = document.querySelector<HTMLCanvasElement>('#scene')!;
const music = document.querySelector<HTMLButtonElement>('#music')!;
const soundMute = document.querySelector<HTMLButtonElement>('#sound')!;
const instruments = mountInstruments(document);
// The gun reticle, twice its old size (#837); `?reticle=old` is the kill switch.
const reticleScale = pickReticleScale(search);
applyReticleScale(document.querySelector<HTMLElement>('#reticle')!, reticleScale);
// The run's meters (#442, standard since #619, `?meters=off`): in the city only.
const meterTuning = pickMeters(search);
/**
 * A new seed for each run's supplies (#443): they move every run, the city
 * does not. From the city seed when `?cityseed=` pins one (#619).
 */
const supplySeed = supplySeeds(search);
// Raids (#834, on for everyone since #1082, `?raids=off`): later waves blast new
// holes and land somewhere new, in a cutscene; the first lands somewhere new too.
const raidsOn = pickRaids(search);
// Touchdown (#1033): the wave cutscene ends with its foes standing on the street; `?landing=off` hovers.
const touchdownOn = pickTouchdown(search);
const meterHud = createMeterBars(document, document.querySelector<HTMLElement>('#meters')!);
const fps = mountFps(document, search);
// The wave cutscene's film bars, the HUD hidden under them (#834, David's C on #849).
const letterbox = createLetterbox(document.body);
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
const spaceTransform = biome !== 'city' && pickSpaceTransform(search);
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
/** The gun pod in Fighter (#547): on, unless `?fightergun=off`, a debug kill switch. */
const fighterGun = new URLSearchParams(search).get('fightergun') !== 'off';
/** Looking up and down in Guardian and Battloid (#546): on, `?looktilt=off` a debug kill switch. */
const lookTilt = pickLookTilt(search);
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
/** The street seat's tilt a step back (#546), to draw it between steps. */
let lookBefore = 0;
const input = createFlightInput(canvas, {
	guardian: !!guardianTuning,
	foot: onFoot,
	mouseLook: mouseAim,
	mouseFire,
	strafe,
	fighterKeys,
	tiltAll,
	...startPrefs,
	scheme: startPrefs.tilt ? 'tilt' : 'drag'
});
// Every page opens on the space run, which reaches Macross City through the
// arrival (#215, #302). ?biome=city (#216) is a debug start in the city: no
// intro, no mission, the city's own collision.
// Beats 1-3 (load, deck, launch) open the run (#65); ?intro=0 skips to free flight.
const intro = introEnabled(search);
// Guardian's footsteps (#310) are fetched only where Guardian is.
// A late alarm is timed on the run's clock (#570): `run` is made below, before any alarm.
const engineSound = createEngineAudio(search, undefined, {
	// Space's Guardian (#905) never walks: the footsteps wait for the city.
	footsteps: !!guardianTuning && biome === 'city',
	now: () => run.clock
});
// The graze shield (#190): a bubble and a hit sound on every graze; ?shield=off for
// neither. It is the player's health too (#227): it drains, refills, and with it
// down a hit lands hard. ?shield=off turns that off with it.
const shieldOn = pickShield(search);
// Death and the MIA stamp (#441, standard since #619, `?death=off`): in the city
// only, the hull takes the hits once the shield is down, and one hit on foot kills.
const death = pickDeath(search);
// MIA silences every environmental sound (#637, standard): `?miahush=off` is its kill switch.
const miaHushOn = pickMiaHush(search);
// Muffled indoors (#719, standard since #919): the battle outside goes dull through
// the walls with the pilot on foot under a roof. `?muffle=off` is its kill switch.
const muffleOn = pickMuffle(search);
/** The building the pilot is hiding in, as the muffle last heard it, and its city's roam world; null outdoors. */
let muffleHome: { world: RoamRules['world']; building: number } | null = null;
// Ship hits outside (#743, standard since #919): `?shiphits=off` is its kill switch.
const shipHitsOn = pickShipHits(search);
// The MIA camera turns to face the intruder whose shot killed you (#771, standard): `?miaturn=off` is its kill switch.
const miaTurnOn = pickMiaTurn(search);
// The chase camera pulls in at walls (#864, standard): `?camclip=off` is its kill switch.
const camClipOn = pickCamClip(search);
// The blast doors on the end wall sound as they open (#658, standard): `?doorsfx=off` is its kill switch.
const blastDoorsOn = pickBlastDoors(search);
// David's shield hit (#720, standard) on each hit the shield absorbs: `?shieldsfx=off` is its kill switch.
const shieldSfxOn = pickShieldSfx(search);
// The parked Veritech can be found and lost, and one spare rises from bay doors
// (#451, standard since #619, `?spare=off`): with death on only.
const spareTuning = death ? pickSpare(search) : null;
// The waves (#447, standard since #545, `?waves=off` the kill switch): in the city, three waves
// through the doors high on the end wall (#594), a boss on the third, victory after it.
const waves = pickWaves(search);
// The spare's takeoff line (#769, standard): `?takeoffhint=off` is its kill switch.
const takeoffHintOn = pickTakeoffHint(search);
// The battle pods (#448, standard since #619, `?pods=off`): the intruder and the fodder walk.
const pods = pickPods(search);
// ...on their legs (#653, standard), `?podwalk=off` the kill switch: they float on their bob.
const podWalk = pickPodWalk(search);
// ...and look around on them (#805, Options > Experimental, off by default): the body turns on its hips.
const lookAround = pickLookAround(search);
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
// One launch press for every sound (#190); two mutes, music and sound, both kept (#274).
const sfx = chainSfx(engineSound, shieldSound);
const soundtrack = startMusic(music, soundMute, { onLaunch: intro, sfx, store: browserStore() });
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

const flightTuning = { ...defaultTuning, lag: 0.12 };
const loading = document.querySelector<HTMLElement>('#loading')!;
/** Say why the game stopped, on the title and on the loading line (?intro=0). */
function failLoad(message: string, error: unknown): never {
	loading.textContent = message;
	overlay?.fail(message);
	throw error;
}
// No WebGL (blocklisted GPU, acceleration off) throws here, not in createScene (#115).
let engine: Engine;
try {
	engine = new Engine(canvas, true);
} catch (error) {
	failLoad(NO_WEBGL, error);
}
const game = await createScene(engine, overlay?.progress, {
	biome,
	search,
	// Guardian loads the hero with its transformation kept (tools/assets, #218);
	// Battloid, with the whole of it (#219); a low-power device, their lite forms (#258).
	craftVariant: guardianTuning ? transformVariant(heroLite) : GAME_VARIANT,
	transform: guardianCode?.transform.createTransformView ?? null
}).catch((error: unknown) => failLoad('Flight models could not load. Reload to retry.', error));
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
/** The battle seen from the city (#1013, core/city/skyBattle): raised, or `?skybattle=low`. */
const skyBattle = pickSkyBattle(search);
/** The battle's tilt as last drawn; null before the first frame, which takes its target at once. */
let skyTilt: number | null = null;
let skyInCity = false;
const city =
	arrivalCity?.city ??
	(biome === 'city'
		? await import('./render/city/biome')
				.then(({ loadCityBiome }) => loadCityBiome(game.scene, search, cityOptions))
				.catch((error: unknown) => failLoad('The city could not load. Reload to retry.', error))
		: null);
// Every shader not yet compiled starts compiling under the load screen (#795).
if (pickPrecompile(search)) precompile(game.scene);
loading.remove();
overlay?.ready();
// Protoculture (#361), standard with On foot: the
// chime when one is picked up, and its id on the page and as an event for a
// headless check. With Run meters on, each adds a tick to every bar (#444).
const watched = new WeakSet<object>();
function watchProtoculture(protoculture: Protoculture | null) {
	if (!protoculture || watched.has(protoculture)) return;
	watched.add(protoculture);
	protoculture.on('collected', (e) => {
		const before = run;
		run = collectProtoculture(run, rules);
		// What it granted, for the pickup word's second line (#1157).
		const gains = maxGains(before, run, rules.shield);
		shieldSound.chime();
		document.body.dataset['protoculture'] = e.id;
		document.dispatchEvent(new CustomEvent('robotech:collected', { detail: { ...e, gains } }));
	});
}
watchProtoculture(city?.foot?.protoculture ?? null);
// The pickup word (#488): PROTOCULTURE flies into the meters, and the bars
// gain their tick as it lands; with Run meters off it fades where it is. On
// the collected event, so a headless capture can raise it. On twos (#505 A);
// `?pickupword=off` is its kill switch. Minmei's disc's word uses it too (#548).
const pickupWord = pickPickupWord(search)
	? createPickupWord(document.body, prefersReducedMotion)
	: null;
if (pickupWord) {
	const meters = document.querySelector<HTMLElement>('#meters');
	document.addEventListener('robotech:collected', (ev) => {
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
 * comes in through when it arrives.
 */
function cityRules(city: CityBiome, breach: CeilingBreach | null, route: Path | null): RunRules {
	return {
		...spaceRules,
		// Looking round a building's inside (#217; its switch, ?interior= or ?at=inside): the fighter waits where it spawned.
		// So does the kit viewer (#436, ?kit=).
		// So does `?at=doors` (#594), to watch the doors.
		fly: city.interior || city.kitViewer || startDoors ? (state) => state : spaceRules.fly,
		hull: { sealed: city.graze, open: city.graze },
		intro: null,
		spawn: city.spawn,
		...missionRules('city', search),
		// The waiting fighter must not sink while the eye looks round (#217).
		...(city.interior || city.kitViewer || startDoors ? { gravity: null } : {}),
		gear: gearRules(search, city.solid),
		// The missiles (#221) burst on the city's boxes, and every round, blast,
		// lock and look stops on them (#971 S2): the one index the roam brain reads too.
		missiles: true,
		occluders: roamWorldOf(city).occluders,
		// The city's gun is Guardian's (#220), which knows its boxes; never space's (#855).
		spaceGun: null,
		arrival: breach,
		// The intruder leading the arrival on through the city (#226), every run.
		lead: breach ? route : null,
		// ...and loose in it once that is over (#411); ?roam=off keeps it on its route.
		get roam() {
			return breach && route ? roamFor(city) : null;
		},
		// The waves (#447): the intruder you followed in is the first.
		waves,
		// Raids (#834): a fresh seed every run, a retry too (`?cityseed=` fixes it for capture).
		raid:
			raidsOn && breach && arrivalCity
				? { hall: arrivalCity.hall, seed: supplySeed, landing: touchdownOn }
				: null,
		pods,
		lookAround,
		// The foes' shields (#796).
		foeShields,
		// ...and they get themselves unstuck from the city (#1104, standard): `?unstick=off` the kill switch.
		unstick: pickUnstick(search),
		// Guardian mode (#218) stands on the city's boxes.
		// The gun pod (#220) fires down the street seat's line; in Fighter (#547)
		// down the nose, unless `?fightergun=off` (a kill switch).
		guardian:
			guardianTuning && guardianCode
				? {
						tuning: guardianTuning,
						ground: city.solid,
						// The street (#902): nothing that stands ends up under it; the tunnel's road and ramps (#671).
						floor: city.floor,
						step: guardianCode.core.stepGuardian,
						aim: guardianCode.view.gunAim,
						fighterAim: fighterGun ? fighterAim : null,
						// Looking up and down (#546): the view and the gun's line tilt.
						look: lookTilt ? LOOK : null
					}
				: null,
		// The run's meters (#442): the loop lives in the city; the space run is as it was.
		meters: meterTuning,
		// ...and the supplies that fill them (#443), new spots every run.
		supplies: meterTuning ? { place: () => city.supplies.place(supplySeed()) } : null,
		// On foot (#222): out of Guardian or Battloid standing still, into the city at human scale.
		foot:
			guardianTuning && guardianCode?.foot && city.foot
				? {
						// The feel (#1008, standard since #1082): Quake III's.
						tuning: { ...guardianCode.foot.PILOT, faceLook: strafe },
						world: city.foot.world,
						code: guardianCode.foot,
						// The tram (#932, #1016): its cars walked into and out of; `classic`, ridden on the Use key.
						tram: tramRide !== 'off' ? (city.layout.levels?.tram ?? null) : null,
						tramRide: tramRide === 'classic' ? 'classic' : 'walk',
						// Fall damage (#1127): more than two storeys is MIA; `?falldeath=off` its kill switch.
						fall: guardianCode.foot.pickFallDeath(search)
					}
				: null,
		death,
		// Minmei's cassette (#450): on foot only, so with on foot's rules.
		cassette: cassetteRules(city, !!(guardianTuning && guardianCode?.foot && city.foot)),
		// Battloid reaches in (#701): the city's protoculture, through its windows
		// and doors and off its rubble. Minmei's tape is the run's own.
		reach: guardianTuning?.reach ? reachRules(city) : null,
		// Repair (#446): a depot's toolkit, taken on foot, held to mend the hull.
		repair:
			repairOn && guardianTuning && guardianCode?.foot && city.foot && city.depots.list.length
				? {
						racks: city.depots.list.map((d) => ({ building: d.building, at: d.rack })),
						tuning: REPAIR
					}
				: null,
		// The pilot's hand (#918, standard, `?hand=off`): one item held, dropped and picked up, on foot.
		hand: handOn && guardianTuning && guardianCode?.foot && city.foot ? { tuning: HAND } : null,
		// The targeting beacon (#927, Options > Experimental): on foot and in hand only.
		beacon: beaconRules(city, !!(handOn && guardianTuning && guardianCode?.foot && city.foot)),
		// The parked Veritech and its spare (#451): the bays worked out the first time one is lost.
		spare: spareTuning
			? {
					tuning: spareTuning,
					get bays() {
						return city.spare.bays();
					},
					seed: supplySeed()
				}
			: null
	};
}
/** The city's half of reaching in (#701): its finder, or null with no protoculture. */
function reachRules(city: CityBiome): NonNullable<RunRules['reach']> | null {
	const targets = reachFinder(city);
	return targets ? { targets } : null;
}
/** What a Battloid can reach in for in `city` (#701, core/guardian/reachTargets): one finder a city. */
const reachFinders = new WeakMap<CityBiome, ReachFinder | null>();
function reachFinder(city: CityBiome): ReachFinder | null {
	if (!reachFinders.has(city))
		reachFinders.set(city, city.foot?.reach((id) => city.ruins?.ruins.fallen(id) ?? false) ?? null);
	return reachFinders.get(city) ?? null;
}
/**
 * The targeting beacon's rules in `city` (#927): its shelf in a shop away from
 * Minmei's two, the roofs it plants on, and where the Destroid walks out to,
 * a few blocks off with a building between. Null with it off or on foot off.
 */
function beaconRules(city: CityBiome, afoot: boolean): NonNullable<RunRules['beacon']> | null {
	if (!beaconOn || !afoot) return null;
	const shops = city.cassette.sites();
	const site = beaconSite(city.layout, shops ? [shops.store.at, shops.stereo.at] : []);
	if (!site) return null;
	const grid = roamWorldOf(city);
	const tops = city.cassette.tops;
	// A building between where it steps out and the beacon, short of the beacon's own block.
	const hidden = (a: Vec3, b: Vec3) => {
		const d = Math.hypot(b.x - a.x, b.z - a.z);
		const k = Math.max(0, (d - 40) / Math.max(d, 1e-6));
		return !clearLine(a, { x: a.x + (b.x - a.x) * k, y: b.y, z: a.z + (b.z - a.z) * k }, tops);
	};
	return {
		site,
		roofs: roofParts(city.layout),
		post: (at) => destroidPost(grid, at, hidden, CITY_FLOOR),
		tuning: BEACON,
		// The strike as a cutscene (#1030), up through a floor hatch far off; `?destroidcut=off` the walk-out.
		cut: destroidCutOn(search)
			? {
					hatch: (at, foes) => {
						hatches ??= hatchSites(city.layout, CITY_FLOOR);
						const site = pickHatch(hatches, at, foes);
						// No car on its doors or down its shaft (#1129): taken away, silently.
						if (site) city.breakables?.clear((all) => carsOnHatch(all, site));
						return site;
					},
					tuning: DESTROID_CUT
				}
			: null
	};
}
/** The city's hatch sites (#1030), found the first time a beacon is planted. */
let hatches: HatchSite[] | null = null;
/** Minmei's cassette's rules in `city` (#450): null with it off, on foot off, or no two shops far enough apart. */
function cassetteRules(city: CityBiome, afoot: boolean): NonNullable<RunRules['cassette']> | null {
	if (!cassetteOn || !afoot) return null;
	const sites = city.cassette.sites();
	return sites
		? {
				sites,
				tops: city.cassette.tops,
				spots: city.cassette.spots(),
				tuning: cassetteTuning(search),
				// Pods run down the streets to it (#892, standard, `?songrun=off` the kill switch).
				streets: songRunOn ? roamWorldOf(city) : null
			}
		: null;
}
// The AI behaviour editor (#286, Options > Experimental): with it on, the intruder
// flies the stored table, and edits swap it at once. Off, the shipped table, always.
const aiEdit = aiEditEnabled(search);
// The city intruder at large (#411): its table, the editor's edits with it on.
let liveCityBehaviour = pickCityBehaviour(search, browserStore());
const roaming = roamEnabled(search);
// The Zentraedi hear you (#449, standard since #545, `?hear=off`): a ? when it hears you,
// a ! and a sting when it spots you. Off, it is #411's, who always knows.
const hearing = alertEnabled(search);
const skillOn = skillEnabled(search);
// Officer and boss tactics (#910, standard since #1027; `?tactics=off` the kill switch):
// the officer's ambush and callout, the boss's siege, cars and sweep.
const tacticsOn = tacticsEnabled(search);
// Footwork (#1150, standard; `?footwork=off` the kill switch, sim): at its stand-off from a
// Veritech a foe backs up and side-steps, each unit type its own way, rather than stand to be shot.
const footworkOn = footworkEnabled(search);
// Falling back on low shields (#1150, standard; `?fallback=off` the kill switch, sim): shield beaten
// down by a Veritech, a Regult may run and a Glaug withdraws till it has it back; the boss never.
const fallbackOn = fallbackEnabled(search);
// Street routes (#1150, standard; `?foepath=off` the kill switch, sim): a foe finds its way to a
// sound, or to where it lost you, by the streets, not as the crow flies.
const routesOn = routesEnabled(search);
// Minmei's cassette (#450, standard since #623, `?cassette=off`): found at a record store,
// played on a stereo across the city; the Zentraedi in earshot stand transfixed.
const cassetteOn = cassetteEnabled(search);
// Drawn by the song, a pod runs down the streets to the store (#892, standard; `?songrun=off`
// the kill switch): off, it drifts over the roofs as before (#786).
const songRunOn = songRunEnabled(search);
// Its ghost-town reverb (#748, `?songverb=off` the kill switch): the song echoes off the empty city.
const songVerbOn = songVerbEnabled(search);
// Repair (#446, standard since #605 A, `?repair=off`): UN Spacy depots stand in the city; a
// toolkit from one, carried back on foot, mends the hull while a button is held.
const repairOn = pickRepair(search);
// The tram (#1016): walked into and out of; `?tramride=classic` the #932 ride, `off` nothing meets it.
const tramRide = pickTramRide(search);
// The pilot's hand (#918, standard; `?hand=off` the kill switch): one item, dropped to swap.
const handOn = handEnabled(search);
// The targeting beacon (#927, on since #1082, `?beacon=off`): planted on a roof, a Destroid's barrage.
const beaconOn = beaconEnabled(search);
// Learned enemies (#627, standard from #733 to #898): with ?regultai=off, a Regult on its legs is driven by a
// small net trained in the city, through a hand-built body. Its code and weights load
// as their own chunk only then (and not with ?learned=off); till they have, and for every other foe, the rules roam.
// Standard since #898: the Regult runs the Glaug's mind, the rules roam (guide/roam), on its own legs.
const learnedOn = learnedDrives(search);
// Enemy sight passes through windows, never walls (#731, standard): both the rules
// AI's eyes and the learned mind's. `?windowsight=off` is the kill switch.
const windowSight = windowSightEnabled(search);
/** One ray, one hit (#971 S2), standard: `?occlusion=off` is the old reach, through the same calls. */
const occlusionOn = pickOcclusion(search);
let learnedKit: { net: Net; create: typeof createLearnedType } | null = null;
if (learnedOn)
	void import('./core/mind/learned')
		.then(async (m) => {
			learnedKit = { net: await m.loadRegultMind(), create: m.createLearned };
		})
		.catch((error: unknown) => console.error('Learned enemies could not load', error));
const learnedMinds = new WeakMap<CityBiome, LearnedRules>();
/** The learned minds for `city`, once loaded; null unless ?regultai=off (#898), or till then. */
function learnedFor(city: CityBiome): LearnedRules | null {
	if (!learnedKit) return null;
	let minds = learnedMinds.get(city);
	if (!minds) {
		minds = learnedKit.create(
			learnedKit.net,
			city.layout,
			() => city.breakables?.alarms?.list() ?? [],
			windowSight
		);
		learnedMinds.set(city, minds);
	}
	return minds;
}
const roamWorlds = new WeakMap<CityBiome, RoamRules['world']>();
/** `city` as the roam brain reads it: its streets and buildings, made once. */
function roamWorldOf(city: CityBiome): RoamRules['world'] {
	let world = roamWorlds.get(city);
	if (!world)
		roamWorlds.set(
			city,
			(world = roamWorld(city.layout, city.world, windowSight, { legacy: !occlusionOn }))
		);
	return world;
}
const whim = roamWhim(search);
/** The last rules made, and what they were made from: asked for by every foe every step (#795). */
let roamMade: {
	city: CityBiome;
	behaviour: typeof liveCityBehaviour;
	learned: LearnedRules | null;
	rules: RoamRules;
} | null = null;
/** The city intruder's rules in `city`, the live table in them; null with ?roam=off. */
function roamFor(city: CityBiome): RoamRules | null {
	if (!roaming) return null;
	const learned = learnedFor(city);
	const made = roamMade;
	if (
		made &&
		made.city === city &&
		made.behaviour === liveCityBehaviour &&
		made.learned === learned
	)
		return made.rules;
	const made0 = roamRules(roamWorldOf(city), liveCityBehaviour, whim, hearing ? ALERT : null);
	// Instinct skill levels (#909, standard): ?skill=off gives every unit the officer's kit.
	const skilledRules = skillOn ? made0 : { ...made0, skill: null };
	const tactical = tacticsOn ? skilledRules : { ...skilledRules, tactics: null };
	const footed = footworkOn ? tactical : { ...tactical, footwork: null };
	const fallen = fallbackOn ? footed : { ...footed, fallback: null };
	const base = routesOn ? fallen : { ...fallen, routes: false };
	const rules = learned ? { ...base, learned } : base;
	// With death on (#441) its hunt walks all the way onto a pilot in the open.
	const final = death ? deadlyRoam(rules) : rules;
	roamMade = { city, behaviour: liveCityBehaviour, learned, rules: final };
	return final;
}
let liveIntruderAi = pickIntruderAi(search);
if (aiEdit && liveIntruderAi) {
	liveIntruderAi = { ...liveIntruderAi, behaviour: pickBehaviour(search, browserStore()) };
}
// The SDF-1 (#282, standard since #595): its hull, breach and way in go together.
const hull = hullProxies();
const spaceRules: RunRules = {
	fly: createArcadeModel(flightTuning),
	ship: NEW_SDF1_LAYOUT,
	hull: {
		sealed: createGraze(hull.sealed, grazeTuning),
		open: createGraze(hull.open, grazeTuning)
	},
	flight: flightTuning,
	graze: grazeTuning,
	// The fighter in its own shape (#721); `?fighterbox=old`, the 7 m sphere again.
	fighterShape: pickFighterShape(search),
	shield: shieldOn ? shieldTuning : null,
	// ?run=<metres> moves the start along the Prometheus deck (#93).
	intro: intro ? pickIntroTuning(search) : null,
	// ?at=breach starts ?intro=0 in front of the breach, to look at the hull (#144).
	spawn: pickSpawn(search),
	// The mission, the autopilot and arrival (#200, #215; the default since #302,
	// ?arrival=off and ?autopilot=off for debug) and ?mission=entry; the city has none (pick.ts).
	...missionRules('space', search),
	// The tactical intruder (#192; the default since #302, ?enemy=off for the old
	// route-running one). It flies the space run's chase; the city has no chase.
	get intruderAi() {
		return liveIntruderAi;
	},
	// The landing gear comes and goes on its own (#229), over the city's boxes in
	// the city; ?gear=off leaves it as modelled.
	gear: gearRules(search, null),
	// The fighter's missiles (#221), and the gun: in space the SDF-1's hull stops them (#971 S2).
	missiles: true,
	occluders: occluders(spaceWorld(), { legacy: !occlusionOn }),
	// The Fighter's gun pod (#855), down the nose; `?mousefire=off` has none.
	spaceGun: mouseFire ? fighterAim : null,
	// No aim help (#1032): a round hits only what its line crosses; `?aimhelp=on` (debug) the old cones.
	...(pickAimHelp(search) ? { gun: withAimHelp(GUN) } : {}),
	// Riding the intruder's wake in the chase (#267, kept by David 2026-12-09).
	slipstream: SLIPSTREAM,
	// Transforming in space (#905): Guardian and Battloid with no gravity and
	// no ground, their own gun and aim; `?spacetransform=off` has none.
	guardian:
		spaceTransform && guardianTuning && guardianCode
			? {
					tuning: spaceTuning(guardianTuning),
					ground: [],
					step: guardianCode.core.stepGuardian,
					aim: guardianCode.view.gunAim,
					look: lookTilt ? LOOK : null,
					space: SPACE_THRUST
				}
			: null,
	// The craft and the intruder hit and bounce off each other (#903).
	ram: RAM,
	// Every body meets the world and every other body by one table (#971 S3);
	// `?contact=off` is the kill switch: the pairs as they met before.
	contact: pickContact(search)
};
/** The rules the run plays by now: space's, or the city's once it is there. */
let rules: RunRules = city
	? cityRules(city, arrivalCity?.breach ?? null, arrivalCity?.route ?? null)
	: spaceRules;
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
const battloidButton = document.querySelector<HTMLButtonElement>('#battloid')!;
const refocus = () => canvas.focus({ preventScroll: true });
// Tap or hold (#315); on touch a tap, with Battloid its own button (#324): see ui/hud/transformButton.
bindTransformButton(transformButton, input, refocus);
bindBattloidButton(battloidButton, input, refocus);
// Battloid's thruster hop (#705): Space, the pad's X, or this button on touch.
const hopButton = bindHopButton(document.querySelector<HTMLButtonElement>('#hop')!, input, refocus);
// The pilot's crouch on touch (#416, #971 S5): held down, they duck.
const crouchButton = bindCrouchButton(document.querySelector<HTMLButtonElement>('#crouch'), input);
let guardianOffered = false;
/** What the player is (#971 S5, core/playerMode): main.ts's copy, for the buttons. */
let modeNow: PlayerMode = 'fighter';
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
	const show =
		guardianOffered && (isPhone() || input.device === 'touch') && modeShows(modeNow, 'battloid');
	if (battloidButton.hidden === show) battloidButton.hidden = !show;
}
// The arrival's city (#215): its code is fetched as the craft crosses the
// breach, built once the black is down, and entered (core/arrival/flow).
const arrivalFlow = createArrivalFlow({
	load: () =>
		Promise.all([import('./render/arrival'), guardianLoad.start()]).then(([arrival, guardian]) => ({
			arrival,
			guardian
		})),
	build: ({ arrival, guardian }) => ({
		city: arrival.loadArrivalCity(game.scene, search, cityOptions),
		guardian
	}),
	enter(built, from) {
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
		rules = cityRules(built.city.city, built.city.breach, built.city.route);
		footStage?.dispose();
		footStage = null;
		offerGuardian(!!rules.guardian);
		// Guardian is in the run from here: fetch David's footstep (#323), not at boot.
		if (rules.guardian) engineSound.film.wantFootsteps();
		camera = null;
		holdAt = null;
		accumulator = createAccumulator();
		entrySpeed = from.craft.speed;
		return createRun(rules, 'arrival', from.craft.speed);
	},
	// A replay after the arrival goes back to space and the deck.
	leave(built) {
		footStage?.dispose();
		footStage = null;
		// Every building inside (#629): none drawn over the deck.
		built.city.city.foot?.around?.clear();
		rules = spaceRules;
		offerGuardian(!!spaceRules.guardian);
		built.city.show(false);
		game.showSpace(true);
	},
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
const runInput: RunInput = {
	launch: () => overlay?.consume() ?? false,
	intent: () => input.sampleStep(STEP_MS),
	transform: () => input.consumeTransform(),
	hold: () => input.consumeHold(),
	battloid: () => input.consumeBattloid(),
	fire: () => input.firing,
	aim: () => sightNow(),
	look: () => input.lookTilt,
	missile: () => input.consumeMissile(),
	exit: () => input.consumeExit(),
	exitHeld: () => input.exitHeld(),
	drop: () => input.consumeDrop(),
	exitTap: () => input.consumeExitTap(),
	// A tap or click on the scene skips a cutscene (#1030); the Use skips one too (core/run).
	skip: () => {
		const asked = cutSkip;
		cutSkip = false;
		return asked;
	},
	foot: () => {
		const intent = footSteer(run.foot) ?? input.sampleFoot(STEP_MS);
		// A lift's ride (#465) holds the pilot still, then moves them once under the black.
		return footStage?.intent(intent) ?? intent;
	}
};
// Single player through the local server (#835, Options > Experimental `?netloop=on`):
// the same steps, as input records through a server on this thread. Off is today's loop.
const netClient = pickNetLoop(search) ? createNetClient(createLoopback()) : null;
if (netClient) document.body.dataset['netloop'] = 'on';
// The gun pod's tracers, muzzle flash and impacts (#220): two draw calls, pooled.
// Drawn the Kanada way (#588) (standard, #608 A) unless `?gunfx=clean`, the kill switch.
const gunFx = { fx: pickGunFx(search), reducedMotion: prefersReducedMotion };
const gunView = createGunView(game.scene, GUN_LOOK, gunFx);
// The city intruder's guns (#411): its own tracers, in its own colours.
const intruderGunView = createGunView(game.scene, INTRUDER_GUN_LOOK, gunFx);
// The missiles' smoke, heads and bursts (#221): two draw calls, pooled.
const missileView = createMissileView(game.scene, { lowPower: isLowPower() });
const graze = createGrazeFeedback(game.scene, city ? city.proxies : hull.open, grazeTuning);
game.mission.onGlint(() => engineSound.glint());
// The SDF-1's pinpoint barrier (#265, kept by David 2026-12-09): space only.
const barrier = barrierFor(game.scene, biome === 'city', { lowPower: isLowPower() });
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
	) => {
		for (let i = 0; i < hits; i++)
			run = {
				...run,
				shield: strikeShield(
					run.shield,
					{
						strength: 1,
						direction: rotateVector(run.craft.orientation, { x: 0, y: 0, z: 1 }),
						damage: 1
					},
					run.clock,
					shieldTuning
				).shield
			};
	};
/** When the last small explosion burst on a foe's bare hull (#796), on the run's clock: a few a second. */
let hullBoomAt = -Infinity;
// The catapult's shudder (#168): ?shudder=<scale> or off; a quarter for reduced motion.
const shudder = pickShudderScale(search, prefersReducedMotion());
// The ground shaking under the pilot on foot (#791): ?footshake=off; a quarter for reduced motion.
const footShakeScale = pickFootShake(search, prefersReducedMotion());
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
// cel smoke, and a shake by how near it was. `?bigboom=off` is its kill switch.
const bigBoom = pickBigBoom(search)
	? (() => {
			const booms = createBooms(isLowPower() ? BOOM_LOW_POWER : BOOM);
			return { booms, view: createBoomView(game.scene, booms) };
		})()
	: null;
/** Capture and test only: metres ahead of the eye to set off one boom (`?boomat=`), 0 for none. */
let boomAt = Math.max(0, Number(new URLSearchParams(search).get('boomat')) || 0);
/**
 * An intruder down at `at` (#220, #221): the kill's star and its explosion, and
 * with the big boom (#797) the fireball, its smoke and the shake.
 */
function intruderDown(at: Vec3) {
	gunView.kill(at);
	engineSound.film.kill();
	// Intruders down so far, for a headless check.
	document.body.dataset['downed'] = String(Number(document.body.dataset['downed'] ?? 0) + 1);
	if (!bigBoom) return;
	startBoom(bigBoom.booms, at, run.clock);
	const ear = bodyAt(run);
	const d = Math.hypot(at.x - ear.x, at.y - ear.y, at.z - ear.z);
	graze.jolt(boomShake(d, prefersReducedMotion()));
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
		const model = foeModel(foe.role, pods);
		if (!(FOE_LOOKS[model].voice.engine > 0)) continue;
		const at = between(foe.before, foe.position, alpha);
		const d = Math.hypot(at.x - eye.x, at.y - eye.y, at.z - eye.z);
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
const woundLast: number[] = [];
function woundPuff(model: FoeModelId, at: Vec3, index = -1) {
	const rise = FOE_LOOKS[model].woundSmoke;
	if (rise === null) return;
	if (index >= 0) {
		if (run.clock - (woundLast[index] ?? -Infinity) < WOUND_EVERY_MS) return;
		woundLast[index] = run.clock;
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
/** Its ring: this many puffs, this far out from its centre on plan, metres. */
const TOUCHDOWN_RING = { puffs: 6, radius: 7 } as const;
function touchdownDust(feet: Vec3) {
	const { puffs, radius } = TOUCHDOWN_RING;
	for (let i = 0; i < puffs; i++) {
		const a = (i / puffs) * Math.PI * 2;
		touchdownPuffs.last = null;
		emitPuff(
			touchdownPuffs,
			{ x: feet.x + Math.cos(a) * radius, y: feet.y + 1.5, z: feet.z + Math.sin(a) * radius },
			run.clock
		);
	}
}
/** Ms since the damaged hull's last spark (#441). */
let sparkMs = 0;
/** How long the lost Veritech's wreck smokes (#451), ms of the run. */
const WRECK_SMOKE_MS = 25_000;
/** The spare is up and the pilot not yet in it (#451): it is marked. */
let seekingSpare = false;
/** The bay doors' view (#451), made the first time a bay opens. */
let bayView: BayView | null = null;
/**
 * `?spare=bay` (#451, capture and debug only): the spare already coming up at
 * the bay nearest ahead of the start, and the pilot on foot 28 m down the
 * street watching it. Any other run is as it was.
 */
function stageSpare(r: Run): Run {
	const spare = rules.spare;
	const g = rules.guardian;
	if (!spareStaged(search) || !spare || !g || !rules.foot || !r.mode || !r.hangar) return r;
	const ahead = { x: r.craft.position.x + 160, z: r.craft.position.z };
	let at: { x: number; y: number; z: number } | null = null;
	for (const b of spare.bays)
		if (
			b.x > ahead.x - 60 &&
			(!at || Math.hypot(b.x - ahead.x, b.z - ahead.z) < Math.hypot(at.x - ahead.x, at.z - ahead.z))
		)
			at = b;
	if (!at) return r;
	seekingSpare = true;
	const pilot = rules.foot.code.createPilot({ x: at.x - 28, y: at.y, z: at.z + 6 }, Math.PI / 2);
	// As a lost machine's spare comes up (#451, #674), the doors opening in 4 s.
	const up = raiseSpare(r, at, r.clock + 4000, null, rules);
	return {
		...up,
		arrival: r.arrival && { ...r.arrival, phase: 'flight' },
		foot: pilot,
		footBefore: pilot
	};
}
/**
 * `?repairpose=1` with `?at=chase` (#754, capture and test only): parked, out,
 * kit in hand, a hit to mend. `?repairpose=rack` (#920): out at the first depot's rack instead.
 */
function stageRepair(r: Run): Run {
	const kind = repairPoseKind(search);
	if (!startChase || !kind) return r;
	const layout = (arrivalCity?.city ?? city)?.layout;
	const out = kind === 'rack' && layout ? depotsOf(layout)[0]?.out : undefined;
	return repairPose(r, rules, kind, out) || r;
}
/**
 * `?beaconpose=carry|walk|strike|street|cut` with `?at=chase` and the beacon on (#927;
 * `cut`, the Destroid's cutscene, takes `?beaconcut=<shot>`, #1030;
 * capture and test only): the beacon in hand, or planted on a roof with the
 * Destroid walking out or about to fire (core/beacon/pose).
 */
function stageBeacon(r: Run): Run {
	const kind = beaconPoseKind(search);
	if (!startChase || !kind) return r;
	return beaconPose(r, rules, kind, beaconFireIn(search), beaconCutShot(search)) || r;
}
/**
 * `?trampose=inside|outside` with `?at=chase` (#1016, capture and test only):
 * parked, out, in a train standing at the first station or on its island.
 */
function stageTram(r: Run): Run {
	const kind = tramPoseKind(search);
	if (!startChase || !kind) return r;
	return tramPose(r, rules, kind) || r;
}
/** MIA (#441): one press goes again once the stamp has landed. */
function retryDue(): boolean {
	if (menu.open) return false;
	// After the boss (#447): the victory stamp, then one press goes again.
	if (canGoAgain(run.waves, rules.waves)) return true;
	return !!rules.death && canRetry(run.death, run.clock, rules.death);
}
// The MIA screen (#441): a tap on it goes again.
const inkPanel = createInkPanel(game.scene);
const frameClock = createFrameClock(engine, game.scene);
const miaScreen = createMia(document.body, () => {
	if (retryDue()) reset(true);
	canvas.focus({ preventScroll: true });
});
// The waves (#447): a pip each on the HUD, and the victory stamp after the boss.
const waveHud = createWaveHud(document.body);
const victoryScreen = createVictory(document.body, () => {
	if (retryDue()) reset(true);
	canvas.focus({ preventScroll: true });
});
let holeShown: boolean | null = null;
const frame = createReadySignal(window);
/** `?at=doors` (#594, capture): the fighter where the arrival ends, turned back to the way in. */
function facingDoors(r: Run): Run {
	const way = rules.arrival;
	if (startSong) {
		return stageSong(r, rules);
	}
	if (!startDoors || !way) return r;
	const to = sub(way.hole, r.craft.position);
	const n = length(to) || 1;
	const craft = {
		...r.craft,
		orientation: lookRotation({ x: to.x / n, y: to.y / n, z: to.z / n })
	};
	return { ...r, craft, craftBefore: craft };
}
let run = createRun(rules, 'title');
// `?at=arrival` opens, and restarts, on the arrival (#215).
if (startArriving) run = facingDoors(createRun(rules, startChase ? 'chase' : 'arrival', 150));
run = stageTram(stageBeacon(stageRepair(stageSpare(run))));
let camera: ChaseView | null = null;
/** The boom's reach last frame, craft to eye (#864); null after a cut. */
let boomReach: number | null = null;
/** The city's solids filed for the boom's cast (#864), made the first frame in each city. */
let boomCast: { solid: readonly unknown[]; cast: BoomCast } | null = null;
/** The SDF-1's hold as a volume the city's camera stays inside (#954): the same for every city. */
const holdShape: HullVolume = holdVolume(cityHold());
/** The hold the camera keeps inside: the city's own, with its tunnel's air (#671) when it has one. */
const holdOf = (c: { readonly holdVolume: HullVolume } | null | undefined): HullVolume =>
	c?.holdVolume ?? holdShape;
/** The camera let go of the fighter for the arrival (#200, #343), set as the hold starts. */
let holdAt: Hold | null = null;
let lean = 0;
let accumulator = createAccumulator();
let discardDelta = true;
const marker = createTargetMarker(document.body);
const lockReticle = createLockReticle(document.body);
// The Veritech's telemetry (#552): the meters, the marker and the lock are the
// cockpit's, gone on foot and booting up on the way back in (`?telemetry=always` keeps them).
const telemetry = createTelemetry(document.body, { hide: pickTelemetry(search) });
const alertMark = createAlertMark(document.body);
// The pink note over every Zentraedi Minmei's song holds (#761); `?songnote=off` the kill switch.
const songNoteOn = pickSongNote(search);
const songMarks = createSongMarks(songMarkElement(document.body));
const machineMarker = createMachineMark(document.body);
// Minmei's disc and the stereo while you fly (#690); `?shopmark=off` the debug kill switch.
const shopMarker = createShopMarks(
	pickShopMarks(search) ? shopMarkElement(document.body) : () => null
);
/**
 * First contact this pass (#221 review): the Missiles button waits for it, so
 * free flight's first seconds are as they were. It carries on into the city
 * and is forgotten on a restart.
 */
let contact = false;
const ending = createEnding(document.body);
// Hit-stop and the ink impact frame (#263, standard since David's call of
// 2026-12-09): a hard shield hit freezes everything for an instant.
const impactFrame = createImpactFrame(document.body);
// Hand-drawn speed lines at full boost (#270, kept by David 2026-12-09).
const speedLines = createSpeedLines(document.body);
let hitStop = createHitStop();
const padReplay = createPadReplay();
/**
 * What draws on foot (#222): the pilot, the inside of the building at hand,
 * the open door, and the shoulder camera. Made the first time the pilot gets
 * out in a city; put away with it.
 */
let footStage: FootStage | null = null;
// The lifts (#465): the dip to black at a ride's end. Their buttons are on the car's wall (#577).
const liftFade = document.querySelector<HTMLElement>('#lift-fade')!;
let liftFadeShown = 0;
/** The supplies' view (#443): the city's, once a run has supplies in it. */
let supplyView: SupplyView | null = null;
/** The loot beams (#556), made the first time the run is in the city. */
let lootBeams: LootBeams | null = null;
/** Every pickup still to take (#556), and what it was gathered from. */
let lootPoints: readonly LootPoint[] = [];
let lootSaid = '';
/** Every item's beam (#840): standard; `?beams=all-off` is the set before. */
const everyBeam = pickEveryBeam(search);
let lootAt = -Infinity;
/**
 * Every pickup still to take in the city (#556), for the radar and the
 * beams: the protoculture placed so far, the run's supplies, the depots'
 * toolkits (none while one is carried), and Minmei's tape, or the stereo
 * while it is carried. Gathered again when a pickup is taken, else twice a
 * second (a building's protoculture is placed as the pilot reaches it).
 */
function lootFrame(eye: Vec3, inCity: boolean) {
	const kit = arrivalCity?.city ?? city ?? null;
	if (!kit || !inCity) {
		lootBeams?.frame([], eye);
		return;
	}
	const proto = kit.foot?.protoculture ?? null;
	const r = run.repair;
	const out = racksOut(run);
	const said = `${run.supplies?.length ?? -1}|${r?.toolkit}|${r?.gone.length}|${out.join(',')}|${proto?.collected.size}|${run.cassette?.phase}|${run.beacon?.phase}`;
	const now = performance.now();
	if (said !== lootSaid || now - lootAt > 500) {
		lootSaid = said;
		lootAt = now;
		// The rubble's protoculture too, and none over a fallen building's floors (#840).
		const down = kit.ruins?.ruins;
		const points: LootPoint[] = proto
			? protoculturePoints(
					proto,
					kit.layout.buildings.length,
					(id) => down?.fallen(id) ?? false,
					everyBeam
				)
			: [];
		for (const s of run.supplies ?? []) points.push(supplyLoot(s));
		if (r && !r.toolkit)
			for (const k of rules.repair?.racks ?? [])
				if (!r.gone.includes(k.building) && !out.includes(k.building))
					points.push({ id: `rack.${k.building}`, kind: 'toolkit', ...k.at });
		// The targeting beacon (#927): on its shelf, or lying where it was dropped.
		const bk = run.beacon;
		if (bk?.phase === 'shelf' && rules.beacon)
			points.push({ id: 'beacon', kind: 'beacon', ...rules.beacon.site.at });
		for (const d of bk?.phase === 'dropped' ? lyingOf('beacon') : [])
			points.push({ id: 'beacon', kind: 'beacon', x: d.x, y: d.y, z: d.z });
		// Planted, still marked where it stands until the strike is over (#998): used in place, no beam.
		if (bk?.phase === 'planted' && bk.planted)
			points.push({ id: 'beacon', kind: 'beacon', ...bk.planted.at, inPlace: true });
		// The stereo is used in place, so it gets no beam (#896).
		for (const t of kit.cassette.targets()) points.push(cassetteLoot(t));
		const key = points.map((p) => p.id).join(' ');
		if (key !== lootPoints.map((p) => p.id).join(' ')) lootPoints = points;
	}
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
	return (arrivalCity?.city ?? city)?.glass ?? null;
}
/**
 * City breakables (#224, Options > Experimental): the cars and poles of the
 * city while the run is in the city with the toggle on, else null.
 */
function breakablesNow(): BreakablesKit | null {
	if (rules === spaceRules) return null;
	return (arrivalCity?.city ?? city)?.breakables ?? null;
}
/** The city's air conditioners (#1060) while the run is in the city, else null: they take fire (#1124). */
function acUnitsNow(): AcUnitView | null {
	if (rules === spaceRules) return null;
	return (arrivalCity?.city ?? city)?.acUnits ?? null;
}
/** The shotengai's paper lanterns (#1056) while the run is in the city, else null: every shake swings them. */
function lanternsNow(): LanternView | null {
	if (rules === spaceRules) return null;
	return (arrivalCity?.city ?? city)?.lanterns ?? null;
}
/** The shop shelves (#1061, Options > Experimental > Shelves shake) while the run is in the city, else null. */
function shelvesNow(): ShelfGoodsView | null {
	if (rules === spaceRules) return null;
	return (arrivalCity?.city ?? city)?.shelfGoods ?? null;
}
/** The rounds of this step an air conditioner stopped (#1124): they hit nothing behind it. */
let acStopped: ReadonlySet<Shot> = new Set();
/**
 * Building destruction (#454, standard since #619): the city's buildings'
 * damage and fall while the run is in the city, else null (`?buildings=off`).
 */
function ruinsNow(): RuinKit | null {
	if (rules === spaceRules) return null;
	return (arrivalCity?.city ?? city)?.ruins ?? null;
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
	const dust = (arrivalCity?.city ?? city)?.ceilingDust;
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
		const dust = (arrivalCity?.city ?? city)?.ceilingDust;
		const camera = game.scene.activeCamera;
		if (!dust || !camera) return null;
		const p = camera.globalPosition;
		const at = run.foot?.position ?? { x: p.x, y: p.y - eye, z: p.z };
		const facing = cameraFacing();
		const spots = amp > 0 ? dust.shake(at, facing, amp) : [];
		// The street doors nearest, for a check to walk the pilot in by.
		const near = (arrivalCity?.city ?? city)?.foot?.world.interiors?.doorsNear(at.x, at.z, 120);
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
		const p = (arrivalCity?.city ?? city)?.interior?.view(0)?.eye ?? camera.globalPosition;
		const feet = at ?? { x: p.x, y: p.y - 1.6, z: p.z };
		const world = (arrivalCity?.city ?? city)?.foot?.world;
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
/**
 * Scorch marks (#414): what the afterburners and the transform's burst reach
 * in the city. Fetched the first time the run is in the city; on unless
 * `?scorch=off` (debug). Its clock is seconds of play.
 */
let scorch: ScorchKit | null = null;
let scorchAsked = false;
let scorchClock = 0;
const scorchOn = pickScorch(search);
function scorchFrame(inCity: boolean, dtMs: number) {
	const kit = arrivalCity?.city ?? city;
	if (!scorchOn || !kit) return;
	if (!scorchAsked && inCity) {
		scorchAsked = true;
		void import('./render/city/scorchKit')
			.then(({ createScorchKit }) => {
				scorch = createScorchKit(game.scene, kit.proxies, { lowPower: isLowPower() });
			})
			.catch((error: unknown) => console.error('Scorch marks could not load', error));
	}
	if (!scorch) return;
	scorchClock += dtMs / 1000;
	const jets: Jet[] = [];
	if (inCity && dtMs > 0)
		game.jets(jets, run.mode ? transformBurst(run.mode.form, run.mode.progress) : 0);
	scorch.frame(jets, scorchClock);
	// A headless check's hand on the marks (tools): dev and test builds only.
	if (import.meta.env.MODE !== 'production')
		(globalThis as { __robotechScorch?: ScorchKit }).__robotechScorch = scorch;
}
/**
 * Wreck scorch (#788): where a foe is brought down in the city, a big burnt
 * smudge under it, kept for the run. Fetched the first time the run is in the
 * city, with the jets' scorch; off with it under `?scorch=off` (debug). On
 * the scorch's clock. `wrecksDown` is where this frame's kills were.
 */
let wreckScorch: WreckScorchKit | null = null;
let wreckScorchAsked = false;
const wrecksDown: Vec3[] = [];
/** River City's cars blown to rubble since the last frame (#1044): each leaves a car-sized scorch. */
const carsDown: Vec3[] = [];
function wreckScorchFrame(inCity: boolean) {
	const kit = arrivalCity?.city ?? city;
	if (!scorchOn || !kit) {
		wrecksDown.length = 0;
		carsDown.length = 0;
		return;
	}
	if (!wreckScorchAsked && inCity) {
		wreckScorchAsked = true;
		void import('./render/city/wreckScorchKit')
			.then(({ createWreckScorchKit }) => {
				wreckScorch = createWreckScorchKit(game.scene, kit.layout, { lowPower: isLowPower() });
			})
			.catch((error: unknown) => console.error('Wreck scorch could not load', error));
	}
	if (wreckScorch && wrecksDown.length && rules !== spaceRules) {
		// None on a building coming down or down (#581): its roof is not there to mark.
		const down = ruinsNow()?.ruins.fallenIds() ?? [];
		wreckScorch.lay(
			down.length
				? wrecksDown.filter(
						(at) =>
							!down.some((id) => {
								const b = kit.layout.buildings[id]!;
								const f = footprintOf(b);
								return at.x >= f.x0 && at.x <= f.x1 && at.z >= f.z0 && at.z <= f.z1;
							})
					)
				: wrecksDown,
			scorchClock
		);
	}
	wrecksDown.length = 0;
	// A blown car's scorch (#1044, answer 7: scorch and rubble), smaller than a foe's.
	if (wreckScorch && carsDown.length && rules !== spaceRules)
		wreckScorch.lay(carsDown, scorchClock, CAR_SCORCH_SIZE);
	carsDown.length = 0;
	if (!wreckScorch) return;
	wreckScorch.frame(scorchClock);
	// A headless check's hand on the marks (tools): dev and test builds only.
	if (import.meta.env.MODE !== 'production')
		(globalThis as { __robotechWreckScorch?: WreckScorchKit }).__robotechWreckScorch = wreckScorch;
}
/**
 * Bullet holes (#483): where the gun pod's rounds and the city intruder's
 * pulses strike the city, a hole (or a scuff in grass). Fetched the first time
 * the run is in the city; on unless `?bulletholes=off` (debug). Its clock is
 * seconds of play.
 */
let holes: HoleKit | null = null;
let holesAsked = false;
let holesClock = 0;
const holesOn = pickBulletHoles(search);
function holesFrame(inCity: boolean, dtMs: number) {
	const kit = arrivalCity?.city ?? city;
	if (!holesOn || !kit) return;
	if (!holesAsked && inCity) {
		holesAsked = true;
		void import('./render/city/holeKit')
			.then(({ createHoleKit }) => {
				holes = createHoleKit(game.scene, kit.layout, { lowPower: isLowPower() });
			})
			.catch((error: unknown) => console.error('Bullet holes could not load', error));
	}
	if (!holes) return;
	holesClock += dtMs / 1000;
	holes.frame(holesClock);
	// A headless check's hand on the holes (tools): dev and test builds only.
	if (import.meta.env.MODE !== 'production')
		(globalThis as { __robotechHoles?: HoleKit }).__robotechHoles = holes;
}
/**
 * Hop cracks (#804): a Battloid landing a thruster hop cracks the street or
 * roof under its feet, and the cracks stay. Behind Options > Experimental
 * ("Hop cracks", `?hopcracks=on`); fetched the first time the run is in the
 * city with it on. `hopAloft` carries a hop from its push off to its landing.
 * Its clock is seconds of play.
 */
let cracks: CrackKit | null = null;
let cracksAsked = false;
let cracksClock = 0;
let hopAloft = false;
const cracksOn = pickHopCracks(search);
function cracksFrame(inCity: boolean, dtMs: number) {
	const kit = arrivalCity?.city ?? city;
	if (!cracksOn || !kit) return;
	if (!cracksAsked && inCity) {
		cracksAsked = true;
		void import('./render/city/crackKit')
			.then(({ createCrackKit }) => {
				cracks = createCrackKit(game.scene, kit.layout, { lowPower: isLowPower() });
			})
			.catch((error: unknown) => console.error('Hop cracks could not load', error));
	}
	if (!cracks) return;
	cracksClock += dtMs / 1000;
	cracks.frame(cracksClock);
	// A headless check's hand on the cracks (tools): dev and test builds only.
	if (import.meta.env.MODE !== 'production')
		(globalThis as { __robotechCracks?: CrackKit }).__robotechCracks = cracks;
}
/** This step's Battloid hop landed (#804): the ground under its feet cracks. */
function hopCracks(step: { readonly hopped?: true; readonly landed: number | null }) {
	const landing = hopLanding(hopAloft, step, run.mode?.form === 'battloid');
	hopAloft = landing.airborne;
	if (!landing.cracks || !cracks || !rules.guardian || rules === spaceRules) return;
	const r = rotateVector(run.craft.orientation, { x: 1, y: 0, z: 0 });
	const l = Math.hypot(r.x, r.z) || 1;
	const n = cracks.land(
		run.craft.position,
		rules.guardian.tuning.battloid.footHeight,
		{ x: r.x / l, y: 0, z: r.z / l },
		step.landed ?? 0,
		cracksClock
	);
	document.body.dataset['hopcracks'] = String(Number(document.body.dataset['hopcracks'] ?? 0) + n);
}
/**
 * A foe's heavy landing (#971 S4, core/body/stomp): the street or roof under
 * its feet cracks, as a Battloid's hop does (#804), with the cracks on.
 */
function foeCracks(feet: Vec3, speed: number) {
	if (!cracksOn || !cracks || rules === spaceRules) return;
	const n = cracks.land({ ...feet, y: feet.y - 1 }, 0, { x: 1, y: 0, z: 0 }, speed, cracksClock);
	document.body.dataset['foecracks'] = String(Number(document.body.dataset['foecracks'] ?? 0) + n);
}
/**
 * The rounds of this step that land on the city lay their holes when they get
 * there. `landed` is the player's rounds after the trees took theirs (#480):
 * a round a tree stopped leaves no hole.
 */
function holeShots(step: ReturnType<typeof stepRun>, landed: readonly Shot[]) {
	if (!holes || rules === spaceRules) return;
	const shots: HoleShot[] = [];
	const fired = step.gun?.shots ?? [];
	const muzzle = fired.length ? (muzzleOf(step.run) ?? earAt) : null;
	if (muzzle)
		fired.forEach((s, i) => {
			if (s.lands === 'world' && landed[i] === s)
				shots.push({ from: muzzle, to: s.to, travelMs: s.travelMs });
		});
	for (const s of step.intruderFire?.shots ?? [])
		if (s.kind === 'pulse' && s.lands === 'world') shots.push(s);
	// None on a building coming down or down (#581): its walls are not there to mark.
	const ruins = ruinsNow();
	const down = ruins?.ruins.fallenIds() ?? [];
	const layout = (arrivalCity?.city ?? city)?.layout;
	holes.shoot(
		down.length && layout
			? shots.filter((s) => !down.some((id) => onBuilding(layout, id, s.to)))
			: shots,
		holesClock
	);
}
type CityHit = (
	cause: Parameters<GlassKit['hit']>[0],
	at: Parameters<GlassKit['hit']>[1],
	strength?: number,
	delayMs?: number,
	/** A round a tree stopped (#480): it sounds on the tree (#561). */
	onTree?: boolean,
	/** Its share of full damage on buildings and cars: the Veritech's own at VERITECH's (#638). */
	weight?: number,
	/** A building it never harms: the roof the targeting beacon stands on (#927). */
	spare?: number
) => void;
/**
 * What a hit on the street does: breaks its glass (#363) and its props (#224)
 * when those are on, and always sounds on the buildings it lands on (#225);
 * null when the run is not in the city.
 */
/** The pilot's footsteps (#416), fetched the first time the pilot gets out. */
let stepAudio: StepAudio | null = null;
const jumpSfxOn = pickJumpSfx(search);
let stepAudioAsked = false;
/** The shutters' sounds (#420), fetched with the footsteps. */
let doorAudio: DoorAudio | null = null;
/** The blast doors' sound (#658), loaded with the first doors. */
let blastDoorAudio: BlastDoorAudio | null = null;
let blastDoorAsked = false;
// Whether each raid hole's shutter was wanted open last frame (#834): a slam sounds as one shuts (#850).
let shuttersOpen: readonly boolean[] = [];
/** A broken pane's glitter this near (m) a foot crunches under it. */
const GLASS_UNDERFOOT_M = 0.6;
/** A foot of the pilot's came down at `at`: the floor's step, or glass's; heavier for a landing. */
function pilotStep(at: Vec3, landed?: number) {
	const kit = arrivalCity?.city ?? city;
	if (!stepAudio || !kit) return;
	const surface = glassNow()?.underfoot(at, GLASS_UNDERFOOT_M)
		? 'glass'
		: groundSurface(kit.layout, at);
	stepAudio.step(surface, landed);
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
	const kit = arrivalCity?.city ?? city;
	if (!kit) return null;
	const glass = glassNow();
	const props = breakablesNow();
	const ruins = ruinsNow();
	const ac = acUnitsNow();
	const parts = buildingParts(kit.layout);
	const lanterns = lanternsNow();
	return (cause, at, strength, delayMs, onTree = false, weight = 1, spare = -1) => {
		glass?.hit(cause, at, strength, delayMs);
		// Every shake that reaches the street swings the shotengai's lanterns (#1056).
		lanterns?.kick(cause, at, strength ?? 1, delayMs);
		props?.hit(cause, at, strength, delayMs, weight);
		// A burst or a heavy foot close by shakes the air conditioners loose (#1124); rounds are `shoot`'s.
		ac?.hit(cause, at, strength, delayMs);
		// Buildings take it too (#454): rounds, missiles, the dumbfire, a slam; the player's and the foe's.
		ruins?.hit(cause, at, strength, delayMs, weight, spare);
		// The concrete, the roof and the heavy slam (#225): always on, no toggle.
		// And where a round lands off the buildings (#561), the player's or the foe's:
		// the street, a lawn, a tree, from its side of the ear.
		if (!cityAudio || cause === 'burner') return;
		const surface = surfaceAt(parts, at);
		const event = impactSound
			? impactEvent(cause, surface, groundSurface(kit.layout, at), onTree)
			: surface && buildingEvent(cause, surface);
		if (!event) return;
		const ear = earAt ?? run.craft.position;
		cityAudio.hear(
			[
				{
					event,
					distance: Math.hypot(at.x - ear.x, at.y - ear.y, at.z - ear.z),
					force: strength ?? 1,
					...(impactSound ? { pan: alarmVoice(at, heardFrom()).pan } : {}),
					// On the building the pilot hides in (#719): a thump through it, not muffled.
					...(muffleHome && landsOn(muffleHome.world.buildings[muffleHome.building]!, at)
						? { inside: true }
						: {})
				}
			],
			delayMs
		);
	};
}
/** The city's sounds (#225): fetched the first time the run is in the city; the ear's place, and the clock (ms of play). */
let cityAudio: CityAudio | null = null;
let cityAudioAsked = false;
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
 * A Zentraedi heard or spotted you (#449, #1007): every alert sounds through
 * here, whatever spotted you, wherever, on foot or flying. David's clip, or
 * the synthesised sting under `?alertsfx=off`, `?newsfx=off` or `?film=off`.
 */
const alertBy = alertSound(filmSet, pickFilmLevel(search));
function soundAlert(): void {
	if (alertBy === 'clip') engineSound.film.alert();
	else shieldSound.sting();
}
const foeHeard: FoeHeard[] = [];
let foeSound = FOE_SOUND_IDLE;
const foeEvents = { heard: 0, played: 0, nearest: Infinity };
/** Car alarms (#430): on in Options, and their voices, fetched the first time a city has alarms. */
const carAlarmsOn = pickCarAlarm(search);
let carAlarmAudio: CarAlarmAudio | null = null;
let carAlarmAudioAsked = false;
/** The glass's sound, fetched the first time there is glass to break; its clock, ms of play. */
let glassAudio: GlassAudio | null = null;
let glassAudioAsked = false;
let glassClock = 0;
/** A contact at least this fast (m/s) into a wall is a slam; slower, a scrape. */
const GLASS_SLAM_SPEED = 12;
/** Everything that breaks glass or props this step: a slam or scrape, the lit burner, a foot, a round, a missile. */
function breakGlass(
	hit: CityHit,
	step: ReturnType<typeof stepRun>,
	shots: readonly Shot[] = step.gun?.shots ?? []
) {
	const now = step.run;
	if (now.foot) return;
	if (step.contact) {
		const speed = step.contact.impactSpeed;
		hit(
			speed >= GLASS_SLAM_SPEED ? 'slam' : 'scrape',
			step.contact.point,
			Math.min(1, Math.max(0, (speed - GLASS_SLAM_SPEED) / 60))
		);
	}
	if (now.boost) hit('burner', now.craft.position);
	// A round a tree stopped (#480) is a new shot in place of the gun's: it sounds on the tree (#561).
	const fired = step.gun?.shots ?? [];
	// A round an air conditioner stopped (#1124) clanks on it and harms nothing behind it.
	shots.forEach((shot, i) => {
		if (shot.lands === 'world' && !acStopped.has(shot))
			hit('round', shot.to, 1, shot.travelMs, shot !== fired[i], VERITECH.round);
	});
	// A car on a round's line takes it (#479): from the muzzle, where the tracer starts.
	// A round a tree stopped (#480) never reaches the car behind it.
	const street = breakablesNow();
	const muzzle = street && shots.length ? (muzzleOf(now) ?? earAt) : null;
	if (street && muzzle)
		for (const shot of shots)
			if (shot.lands !== 'target') street.shoot(muzzle, shot.to, shot.travelMs, VERITECH.round);
	for (const burst of step.missiles?.bursts ?? [])
		if (burst.dumb) hit('dumbfire', burst.at);
		// The Veritech's rounds and missiles at their share of full damage (#638); the dumbfire whole.
		else if (!burst.onTarget) hit('missile', burst.at, 1, 0, false, VERITECH.missile);
}
/** Since the last frame (#813): the cars that blew up, and the buildings' changes, for the frame's star and sound. */
const carBlasts: Vec3[] = [];
const ruinEvents: RuinEvent[] = [];
/**
 * One fixed step of the destructible city (#813), `ms` of game time: its
 * glass, then its props, whose car blasts hit the street round them, then its
 * buildings, whose fall is the run's too. Nothing on frame time.
 */
function stepCity(ms: number) {
	const feet = run.foot?.position ?? null;
	glassNow()?.step(ms);
	// The lanterns swing on (#1056), view-only, on the step's clock.
	lanternsNow()?.step(ms);
	// The shop shelves (#1061): stocked as the pilot comes to a shop, their knocked goods falling.
	shelvesNow()?.step(ms, feet);
	const street = breakablesNow();
	if (street) {
		const blasts = street.step(ms);
		if (blasts.length) {
			const streetHit = cityHit();
			for (const at of blasts) streetHit?.('missile', at, CAR_BLAST.knockStrength);
			carBlasts.push(...blasts);
			carsDown.push(...blasts);
		}
	}
	const ruins = ruinsNow();
	if (!ruins) return;
	const layout = (arrivalCity?.city ?? city)?.layout;
	for (const e of ruins.step(ms, feet)) {
		if (e.kind === 'fall' && layout) run = buildingDown(run, rules, layout, e.building);
		ruinEvents.push(e);
	}
	// David (#446): the last depot standing takes 1.5 times the hits. Once a run.
	if (rules.repair) toughenLastDepot(ruins.ruins, depotIds());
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
	const step = stepShipHits(shipHits, dtMs / 1000, { armed, blocked }, Math.random);
	shipHits = step.state;
	if (step.fired && shipHitForcedAt) {
		shipHits = { ...shipHits, hit: { ...step.fired, ...shipHitForcedAt } };
		shipHitForcedAt = null;
	}
	if (step.fired) {
		shipHitAudio?.boom();
		// Every lantern on the shop streets swings, all together (#1056).
		if (shipHits.hit) lanternsNow()?.shipHit(shipHits.hit.x, shipHits.hit.z);
		// A light sprinkle from the ceiling, indoors on foot (#806).
		siftCeiling(CEILING_DUST.shipHit);
		shipHitsFired++;
		document.body.dataset['shipHits'] = String(shipHitsFired);
	}
	const hit = shipHits.hit;
	if (hit || shipLightsLit) (arrivalCity?.city ?? city)?.view.shipHit?.(hit);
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
/**
 * A building's stage changed (#454): its rumble is heard and felt, and asks
 * for the sound of its collapse; its fall, as it starts to shudder and sink
 * (#581), is David's building_collapse from where it stands, stars over the
 * dust, a jolt by how near, every mark on its walls gone with them (bullet
 * holes, scorch: none left in the air). Heard and seen at the frame, after
 * the step that changed it. Its settle, the swap to rubble, is the kit's alone.
 */
function ruinEvent(kit: RuinKit, e: { kind: string; building: number }, ear: Vec3) {
	if (e.kind === 'settle') return;
	// A building rumbling or coming down (#581): no hit on the hull outside over it (#743).
	if (e.kind === 'rumble' || e.kind === 'fall') shipCollapseAt = cityClock;
	const at = kit.centre(e.building);
	const d = Math.hypot(at.x - ear.x, at.y - ear.y, at.z - ear.z);
	if (e.kind === 'wounded') {
		cityAudio?.hear([{ event: 'heavy', distance: d, force: 0.7 }]);
		return;
	}
	if (e.kind === 'rumble') {
		cityAudio?.hear([{ event: 'heavy', distance: d, force: 1 }]);
		cityAudio?.prime('collapse');
		const jolt = shieldTuning.downShake * Math.max(0, 0.6 - d / 300);
		graze.jolt(jolt);
		siftCeiling(jolt);
		return;
	}
	const layout = (arrivalCity?.city ?? city)?.layout;
	const b = layout?.buildings[e.building];
	if (!layout || !b) return;
	const f = footprintOf(b);
	const flashes = [
		at,
		{ x: f.x0 + (f.x1 - f.x0) * 0.25, y: at.y * 0.6, z: f.z0 + (f.z1 - f.z0) * 0.3 },
		{ x: f.x0 + (f.x1 - f.x0) * 0.75, y: at.y * 0.6, z: f.z0 + (f.z1 - f.z0) * 0.7 }
	];
	missileView.burst(flashes.map((p) => ({ at: p, onTarget: true })));
	engineSound.film.buildingBlast(blastFalloff(d), 0);
	cityAudio?.hear([{ event: 'collapse', distance: d, pan: alarmVoice(at, heardFrom()).pan }]);
	const jolt = shieldTuning.downShake * Math.max(0.15, 1.3 - d / 150);
	graze.jolt(jolt);
	siftCeiling(jolt);
	// Every mark on its walls and roof goes with them (#581): nothing left in the air.
	const on = (m: Vec3) => onBuilding(layout, e.building, m);
	for (const m of scorch?.pool.marks ?? []) if (on(m)) m.live = false;
	if (holes) dropHoles(holes.pool, on);
	if (wreckScorch) dropWreckScorch(wreckScorch.pool, on);
	if (cracks) dropCracks(cracks.pool, on);
	// The pilot inside killed, and what stood in it gone, was the step's (core/worldStep buildingDown).
	document.body.dataset['fallen'] = String(Number(document.body.dataset['fallen'] ?? 0) + 1);
}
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
		const foe = run.mission.intruder;
		if (!foe?.visible || run.lead) return false;
		const to = sub(foe.position, run.craft.position);
		const n = Math.hypot(to.x, to.y, to.z) || 1;
		const dir = { x: to.x / n, y: to.y / n, z: to.z / n };
		const craft = {
			...run.craft,
			position: sub(foe.position, scale(dir, back)),
			orientation: lookRotation(dir)
		};
		run = { ...run, craft, craftBefore: craft };
		return true;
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
		const { position: p, orientation: q } = run.craft;
		const fwd = rotateVector(q, { x: 0, y: 0, z: 1 });
		const side = rotateVector(q, { x: 1, y: 0, z: 0 });
		let k = 0;
		const hold = (foe: Lead) => {
			const off = (k++ - 1) * 30;
			const at =
				ahead === undefined
					? foe.position
					: {
							x: p.x + fwd.x * ahead + side.x * off,
							y: p.y + fwd.y * ahead - 10,
							z: p.z + fwd.z * ahead + side.z * off
						};
			return transfix({ ...foe, transfix: null, position: at, before: at }, at, () => 0, CASSETTE);
		};
		run = {
			...run,
			lead: run.lead && hold(run.lead),
			waves: run.waves && { ...run.waves, escorts: run.waves.escorts.map(hold) }
		};
		return allFoes(run).filter(songNoted).length;
	};
/** Minmei's cassette's cutscene (#450): its camera while it runs, else null. */
function cassetteShot(alpha: number) {
	const c = run.cassette;
	if (!c?.shot || !cutsceneOn(c, run.clock, rules.cassette?.tuning)) return null;
	const foe = c.shot.foe === 0 ? run.lead : (run.waves?.escorts[c.shot.foe - 1] ?? null);
	if (!foe) return null;
	const at = {
		x: foe.before.x + (foe.position.x - foe.before.x) * alpha,
		y: foe.before.y + (foe.position.y - foe.before.y) * alpha,
		z: foe.before.z + (foe.position.z - foe.before.z) * alpha
	};
	return shotView(c.shot.eye, at);
}
/**
 * A raid's cutscene (#834): its camera while it runs, else null. It watches
 * the new hole, then follows the wave's lead down (core/waves/raid raidView).
 */
function raidShot(alpha: number) {
	const scene = run.raid?.scene;
	const hole = scene && run.raid!.holes[scene.hole];
	if (!scene || !hole) return null;
	const lead = run.lead && {
		x: run.lead.before.x + (run.lead.position.x - run.lead.before.x) * alpha,
		y: run.lead.before.y + (run.lead.position.y - run.lead.before.y) * alpha,
		z: run.lead.before.z + (run.lead.position.z - run.lead.before.z) * alpha
	};
	const { eye, target } = raidView(hole, scene.to, lead, scene.ms + alpha * STEP_MS);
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
	useScheme === 'new' && repairRadialEl ? bindExitPresses(repairRadialEl, input) : null;
/** The Use prompt was up last frame (#920): hidden, it lets go of a finger it holds. */
let useShown = false;
/** David's repair sound (#754), fetched the first time a repair is on offer. */
let repairAudio: RepairAudio | null = null;
let repairAudioAsked = false;
/** The hold can repair now (#754): the on-foot hint names it. */
let repairOffered = false;
/** The depots' buildings (#446), for the last one's rule. */
function depotIds(): number[] {
	return rules.repair?.racks.map((r) => r.building) ?? [];
}
/** Repair (#446), each frame: the depots' fittings, the toolkit carried, the radial. */
function depotFrame(eye: Vec3, live: boolean) {
	const kit = (arrivalCity?.city ?? city)?.depots ?? null;
	const r = run.repair;
	const ended = msSinceEnd(run) !== null;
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
	depotView?.frame(
		(id) => !(ruins?.fallen(id) ?? false) && !r.gone.includes(id),
		carrierNow(pilot, r.toolkit),
		eye,
		lyingOf('kit'),
		(id) => !out.includes(id)
	);
	kitMark.update(kitShown(r.toolkit, { ended, forced: kitShow }));
	const offered = live && repairNow(run, rules) === 'repair';
	const fill = repairFill(r, rules.repair.tuning);
	// Held beside the damaged Veritech with a kit: the ring fills and the sound plays.
	const held = offered && input.exitHeld();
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
	const said = `${r.toolkit ? 'kit' : ''}:${Math.round(repairFill(r, rules.repair.tuning) * 100)}`;
	if (document.body.dataset['toolkit'] !== said) document.body.dataset['toolkit'] = said;
}
/**
 * The items of `kind` put down in the street this run (#918, core/hand): where
 * each lies. In its last 10 s before it goes home it blinks (#924): off-beats are left out.
 */
function lyingOf(kind: 'kit' | 'tape' | 'beacon') {
	return (run.hand?.dropped ?? [])
		.filter(
			(d) =>
				d.item.kind === kind &&
				shownAt(d, run.clock, homeStands(run, rules, d.item), rules.hand?.tuning)
		)
		.map((d) => ({ x: d.at.x, y: d.at.y, z: d.at.z, yaw: d.yaw }));
}
/** Minmei's tape out of its shop (#918): in the pilot's fist, or where it was put down; else null. */
function looseTape() {
	const c = run.cassette;
	if (c?.phase === 'dropped') return lyingOf('tape')[0] ?? null;
	if (c?.phase !== 'carried') return null;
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
	const view = (arrivalCity?.city ?? city)?.view;
	const line = (arrivalCity?.city ?? city)?.layout.levels?.tram ?? null;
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
let strikeView: StrikeView | null = null;
/** The cutscene's rounds (#1030): times their size, and the beads trailing each, this many ms apart. Taste guess. */
const CUT_TRACER = { size: 3, beads: 6, everyMs: 45 } as const;
/** The Destroid's smoking barrels (#1030): the hull smoke (#441) from each muzzle in turn, its own pool. */
let gunSmoke: {
	puffs: ReturnType<typeof createPuffs>;
	view: ReturnType<typeof createSmokeView>;
} | null = null;
let gunSmokeAt = -Infinity;
let gunSmokeTurn = 0;
const GUN_SMOKE_MS = 70;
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
		beaconAudio?.frame(null, false, null);
		return;
	}
	strikeView ??= createStrikeViewNow();
	const clock = run.clock + alpha * STEP_MS;
	const beacons: BeaconShown[] = [];
	if (b.phase === 'shelf') beacons.push({ ...br.site.at, yaw: br.site.yaw });
	for (const d of lyingOf('beacon')) beacons.push(d);
	const carrier = b.phase === 'carried' ? carrierNow(run.foot, true) : null;
	if (carrier) beacons.push(carriedBeacon(carrier));
	const planted = b.planted && (b.phase === 'planted' || b.phase === 'spent') ? b.planted : null;
	if (planted) beacons.push({ ...planted.at, yaw: 0 });
	const s = b.phase === 'planted' ? b.strike : null;
	const ct = br.cut?.tuning;
	const pose = s && planted ? strikePose(s, planted.at, clock, ct, br.tuning) : null;
	// The cutscene's hatch (#1030), and the Monster's barrels smoking from its first round until it is down.
	const hatch = s && ct ? hatchAt(s, clock, ct, br.tuning) : null;
	if (s?.cut && pose && ct && live && run.clock - gunSmokeAt >= GUN_SMOKE_MS) {
		const k = cutTimes(s, ct, br.tuning);
		if (s.rounds.length && run.clock >= k.fire && run.clock < k.lowered) {
			gunSmokeAt = run.clock;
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
	const foes = allFoes(run);
	const marks =
		b.phase === 'planted'
			? b.marked.flatMap((i) => (leadAlive(foes[i] ?? null) ? [foes[i]!.position] : []))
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
	const sounding = live && (b.phase === 'planted' || (b.phase === 'carried' && !!run.foot));
	const from = b.phase === 'planted' && planted ? planted.at : (run.foot?.position ?? null);
	beaconAudio?.frame(sounding ? from : null, b.phase === 'carried', ear);
	const drawn = strikeView?.stats().triangles ?? 0;
	const said = `${b.phase}:${b.marked.length}:${s?.landed ?? 0}:${pose ? 'out' : ''}:${beaconAudio?.playing ? 'pulse' : ''}:${drawn}`;
	if (document.body.dataset['beacon'] !== said) document.body.dataset['beacon'] = said;
}
/** The strike's view (#927), in the scene the city draws in. */
function createStrikeViewNow(): StrikeView | null {
	if (!strikeViewMod) {
		if (!strikeViewAsked) {
			strikeViewAsked = true;
			void import('./render/city/strikeView')
				.then((m) => (strikeViewMod = m))
				.catch((error: unknown) => console.error('The strike view could not load', error));
		}
		return null;
	}
	return strikeViewMod.createStrikeView(game.scene);
}
let strikeViewMod: typeof import('./render/city/strikeView') | null = null;
let strikeViewAsked = false;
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
/** Where a shop's mark sits while flying (#690): over its billboard, or over its door without one. */
function shopPoint(
	kind: Exclude<ShopMarkKind, 'beacon'>,
	sites: CassetteSites,
	boards: readonly ShopBoard[]
): Vec3 {
	const b = boards.find((x) => x.shop === (kind === 'disc' ? 'records' : 'radio'));
	// Just over its top edge, clear of its lettering.
	if (b) return { x: b.x, y: b.y + b.height + 4, z: b.z };
	const at = (kind === 'disc' ? sites.store : sites.stereo).at;
	return { x: at.x, y: at.y + 6, z: at.z };
}
const radioShow = pickRadioShow(search);
let cassetteAudio: CassetteAudio | null = null;
let cassetteAudioAsked = false;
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
/** Minmei's cassette (#450), each frame: the tape, the stereo and the signs, the song, the tape in hand. */
function cassetteFrame(eye: Vec3, ear: Ear | null, live: boolean) {
	const c = run.cassette;
	const kit = (arrivalCity?.city ?? city)?.cassette ?? null;
	const sites = rules.cassette?.sites ?? null;
	kit?.show(c && sites ? c.phase : null);
	if (!c || !kit || !sites) {
		discMark.update(discShown(null, { ended: msSinceEnd(run) !== null, forced: discShow }));
		soundtrack.duck(1);
		return;
	}
	cassetteView ??= kit.view();
	// A shop's building fallen (#531): its fittings and signs go with it.
	const ruins = ruinsNow();
	// Destroyed, the stereo stays, dark and smoking (#787): `played` tells a destroyed one from one never played.
	// `?radioshow=` (capture only) draws it destroyed or playing whatever the tape does.
	// The tape in the hand or on the ground (#918) is drawn where it is.
	cassetteView?.frame(
		radioShow?.phase ?? c.phase,
		eye,
		ruins ? (id) => ruins.ruins.fallen(id) : undefined,
		radioShow?.played ?? c.playedAt !== null,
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
	discMark.update(discShown(c.phase, { ended: msSinceEnd(run) !== null, forced: discShow }));
	// David's recording (#569): fetched once the tape is picked up, never at boot.
	if (!cassetteAudioAsked && (c.phase === 'carried' || c.phase === 'playing')) {
		cassetteAudioAsked = true;
		void import('./ui/cassetteAudio')
			.then(({ createCassetteAudio }) => {
				cassetteAudio = createCassetteAudio(engineSound, { verb: songVerbOn });
			})
			.catch((error: unknown) => console.error("Minmei's cassette could not load", error));
	}
	// The disc going in (#881): David's click once, at the boombox; the song starts when it ends.
	if (discInserted) {
		discInserted = false;
		const click = insertVoice(sites.stereo.at, ear);
		engineSound.film.discInsert(click.scale, click.pan);
	}
	const heard = cassetteAudio?.frame(sites.stereo.at, live && songOn(c, run.clock), ear) ?? 0;
	// The soundtrack dips under the song near the stereo.
	soundtrack.duck(musicDuck(heard));
}
/** The thumb buttons that show their key (#920 item 7). */
const keyedButtons = {
	transform: transformButton,
	fire: fireButton,
	missile: document.querySelector<HTMLButtonElement>('#missile'),
	hop: document.querySelector<HTMLButtonElement>('#hop'),
	drop: document.querySelector<HTMLButtonElement>('#drop'),
	exit: document.querySelector<HTMLButtonElement>('#exit')
};
/**
 * The Use prompt (#920), each frame in the new scheme: the glyph, what a press
 * does, and the ring while the repair's hold fills; the thumb buttons' keys.
 */
function useFrame(offer: ExitOffer, fighter: boolean) {
	const fill = rules.repair && run.repair ? repairFill(run.repair, rules.repair.tuning) : 0;
	const held = holdOffer(offer) && input.exitHeld();
	const view = useView(offer, input.device, held, fill);
	repairRadial.show(view);
	repairRadialEl?.classList.toggle('tap', !!view && input.device === 'touch');
	if (useShown && !view) usePresses?.release();
	useShown = !!view;
	labelThumbButtons(keyedButtons, input.device, fighter);
}
/** The Get out / Get in button (#222): which, if either, the run allows now. */
function exitOffer(): ExitOffer {
	const kit = rules.foot;
	const guardian = rules.guardian;
	if (!kit || !guardian || !run.mode) return null;
	// The tram (#932), first as its press is: beside the waiting train, Board;
	// riding, Get off at a stop, nothing between.
	const tram = tramNow(run, rules);
	if (tram) return tram === 'aboard' ? null : tram;
	// Minmei's cassette (#450): beside the tape or the stereo, the one context button is its.
	const tape = tapeNow(run, rules);
	if (tape) return cutsceneOn(run.cassette, run.clock, rules.cassette?.tuning) ? null : tape;
	// Repair (#446): beside a depot's rack, take a toolkit; beside the damaged Veritech, hold.
	const fix = repairNow(run, rules);
	// Within reach of the seat a tap gets in, as the hold repairs (#920).
	if (
		fix === 'repair' &&
		run.foot &&
		kit.code.canBoard(run.foot, run.craft, run.mode, guardian.tuning)
	)
		return 'inRepair';
	if (fix) return fix;
	if (run.foot) {
		// The hand (#918): pick up what lies here; full, Get in still wins, else drop first.
		const grab = handNow(run, rules);
		if (grab === 'pick') return grab;
		// The targeting beacon (#927): taken from its shelf, or planted on a roof, before Get in.
		const signal = beaconNow(run, rules);
		if (signal === 'take') return 'beacon';
		if (signal === 'plant') return 'plant';
		if (kit.code.canBoard(run.foot, run.craft, run.mode, guardian.tuning)) return 'in';
		return grab ?? signal;
	}
	if (run.arrival?.phase === 'descent') return null;
	// Reaching in (#701): while the hand is out, the button rests.
	if (run.mode.reach) return null;
	// A pickup in front (#701).
	if (reachNow(run, rules)) return 'reach';
	return kit.code.canExit(run.mode, run.craft) ? 'out' : null;
}
/**
 * A new pass. `again`, the retry after MIA (#441): straight back down through
 * the ceiling breach of the city it died in, at base bars, with no launch and
 * no space chase.
 */
function reset(again = false) {
	const back = again && !!rules.arrival;
	// Only a run that arrived goes back to space: `?biome=city` stays in the city.
	if (!back) arrivalFlow.reset();
	run = stageSpare(
		back
			? createRun(rules, 'arrival', entrySpeed)
			: startArriving
				? stageTram(
						stageBeacon(
							stageRepair(facingDoors(createRun(rules, startChase ? 'chase' : 'arrival', 150)))
						)
					)
				: createRun(rules, 'deck')
	);
	thud = createShake();
	camera = null;
	holdAt = null;
	lean = 0;
	accumulator = createAccumulator();
	hitStop = createHitStop();
	notice = quietNotice();
	input.reset();
	netClient?.clear();
	graze.reset();
	shield?.reset();
	foeShieldView?.reset();
	hullBoomAt = -Infinity;
	barrier?.reset();
	shieldSound.stop();
	// Every restart path (the Restart button, R, the pad) starts the music over (#181).
	soundtrack.restart();
	// And Minmei's song from its top, when the tape goes in again (#569).
	cassetteAudio?.rewind();
	discInserted = false;
	// The doors' slam must not play on into the new run (#234 review).
	engineSound.stopDoors();
	engineSound.film.stop();
	gunView.reset();
	intruderGunView.reset();
	missileView.reset();
	clearPuffs(smokePuffs);
	clearPuffs(touchdownPuffs);
	if (bigBoom) clearBooms(bigBoom.booms);
	if (hullSmoke) clearPuffs(hullSmoke.puffs);
	sparkMs = 0;
	seekingSpare = spareStaged(search) && !!run.hangar?.bay;
	scorch?.clear();
	holes?.clear();
	wreckScorch?.clear();
	wrecksDown.length = 0;
	carsDown.length = 0;
	cracks?.clear();
	hopAloft = false;
	footStage?.frame(null, 0);
	// Breaking glass (#363): a new run, every pane whole.
	(arrivalCity?.city ?? city)?.glass?.reset();
	// City breakables (#224): and every car and pole stands again.
	(arrivalCity?.city ?? city)?.breakables?.reset();
	// Building destruction (#454): and every building stands again.
	(arrivalCity?.city ?? city)?.ruins?.reset();
	// Ceiling dust (#806): none left in the air.
	(arrivalCity?.city ?? city)?.ceilingDust?.reset();
	// The lanterns (#1056): every one still, and hung again.
	(arrivalCity?.city ?? city)?.lanterns?.reset();
	// The shop shelves (#1061): every shop stocked again.
	(arrivalCity?.city ?? city)?.shelfGoods?.reset();
	input.setFoot(false);
	// Protoculture (#361): a new run, they are all back.
	(arrivalCity?.city ?? city)?.foot?.protoculture?.reset();
	contact = false;
	discardDelta = true;
}
document.querySelector('#reset')!.addEventListener('click', () => {
	reset();
	canvas.focus({ preventScroll: true });
});
if (import.meta.env.DEV || import.meta.env.VITE_FLIGHT_REVIEW === '1') {
	void import('./ui/tuning/flightPanel').then(({ mountPanel, mountGrazePanel }) => {
		mountPanel(flightTuning, rules.mission);
		mountGrazePanel(grazeTuning, graze.showProxies);
	});
}
if (aiEdit) {
	void import('./ui/aiEditor/panel').then(({ mountAiEditor }) => {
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
				const brain = leadAlive(run.lead) ? run.lead.roam?.brain : null;
				return brain
					? { mode: brain.mode ?? 'idle', action: brain.action, scores: brain.scores }
					: null;
			},
			idle: 'The intruder is not loose in the city yet'
		};
		aiEditor = mountAiEditor({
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
function suspend() {
	input.clear();
	netClient?.clear();
	run = suspendRun(run);
	accumulator = createAccumulator();
	discardDelta = true;
}
// The settings menu (#128) pauses the run while it is open. Not on the title or
// during the launch: the first ten seconds stay as they were.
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
	guardian: () => !!rules.guardian,
	foot: () => !!rules.foot,
	repair: () => !!rules.repair,
	hand: () => !!rules.hand,
	fighterKeys,
	canOpen: (via) => menuMayOpen(document.body.dataset['intro'], msSinceEnd(run) !== null, via),
	experiments: {
		registry: EXPERIMENTS,
		search: location.search,
		booted: bootExperiments,
		save: (stored) => saveExperiments(browserStore(), stored),
		reload: () => {
			markSkipIntroOnce(sessionStore());
			location.reload();
		}
	},
	onOpen() {
		paused = true;
		suspend();
		// The pointer is the menu's (#397): a click on the canvas locks it again on foot.
		input.releaseLook();
	},
	onClose() {
		paused = false;
		suspend();
		// Resuming hands control back: tilt centres on the device as it is held now.
		input.recentre();
		// Flight keys listen on the canvas (flightInput.ts), and focus left in the
		// closed dialog would leave W/S and the arrows dead until a click.
		canvas.focus({ preventScroll: true });
	}
});
// No browser menu, callout or selection wherever a finger goes in play (#324).
guardPlaySurface(document, () => !menu.open);
window.addEventListener('blur', suspend);
window.addEventListener('focus', suspend);
document.addEventListener('visibilitychange', suspend);
// Instant replay (spec, "Settled after the builder check"): R once the prompt shows.
window.addEventListener('keydown', (event) => {
	const replay = (KEYS.replay as readonly string[]).includes(event.code);
	if (replay && !event.repeat && !menu.open && canReplay(run)) reset();
	else if (replay && !event.repeat && !menu.open && retryDue()) reset(true);
});
canvas.focus({ preventScroll: true });
/**
 * Aiming the gun with the mouse (#397): in Guardian or Battloid with the gun
 * ready, the cursor is the gun's reticle, clamped to the aim cone (`mouseAim`
 * above). Touch and the pad have no cursor, so they aim as they did.
 *
 * Here, the model's turn toward the aim (radians, plus right), eased frame by frame.
 */
let bodyYaw = 0;
/** The camera's lens now, as core/gun/aim reads it. */
function lens(): Lens {
	const w = engine.getRenderWidth();
	const h = engine.getRenderHeight();
	const fov = game.scene.activeCamera?.fov ?? 0.83;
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
	missileView.burst([{ at: { x: at.x + r(), y: at.y + r(), z: at.z + r() }, onTarget: false }]);
}
/** The gap between the gun's small explosions on a bare hull (#796), ms, and how far off the body's centre they pop, metres. */
const HULL_BOOM_MS = 110;
const HULL_BOOM_SPREAD = 3.5;
function muzzleOf(now: Run): Vec3 | null {
	// In space (#905), with or without Guardian, the Fighter's line is space's gun.
	const fighterLine =
		!rules.guardian || rules.guardian.space ? rules.spaceGun : rules.guardian.fighterAim;
	return playerModeOf(now) === 'fighter' && fighterLine ? fighterMuzzle(now.craft) : game.muzzle();
}
/** The mouse's sight, clamped, when the gun is ready and the mouse is what the player uses. */
function sightNow(): Sight | null {
	if (!mouseAim || !rules.guardian?.aim || !capsOf(run).gun || !gunReady(run.mode)) return null;
	const at = input.cursor;
	if (!at) return null;
	const l = lens();
	// Inside the play area (#983), then inside the gun's arc (#929), with the
	// reach that leaves each way, which the edge turn and tilt read (#1025).
	return heldSight(at, l, playNow(), arcHold(aimLimits(l)), mouseTurn);
}
/** The aim held inside the gun's arc (#929), on the seat and tilt the gun fires from. */
function arcHold(limits: AimPoint): ((p: AimPoint) => AimPoint) | null {
	const mode = run.mode;
	if (!aimArc || !guardianCode || !guardianTuning || !mode) return null;
	const foot = tuningAt(guardianTuning, mode.stand).footHeight;
	const g = guardianCode.view.gunner(run.craft, mode.stand, run.look ?? 0, foot);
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
const HUD_BOTTOM = [
	'#instruments',
	'#fire',
	'#transform',
	'#battloid',
	'#missile',
	'#hop',
	'#exit',
	'#drop'
];
let play: PlayArea | null = null;
let playAt = -Infinity;
function playNow(): PlayArea {
	const now = performance.now();
	if (play && now - playAt < 500) return play;
	playAt = now;
	const box = canvas.getBoundingClientRect();
	let top = 0;
	let bottom = box.height;
	const shown = (selector: string) => {
		const r = document.querySelector(selector)?.getBoundingClientRect();
		return r && r.width > 0 && r.height > 0 ? r : null;
	};
	for (const selector of HUD_TOP) {
		const r = shown(selector);
		if (r && r.top - box.top < box.height / 2) top = Math.max(top, r.bottom - box.top);
	}
	for (const selector of HUD_BOTTOM) {
		const r = shown(selector);
		if (r && r.top - box.top > box.height / 2) bottom = Math.min(bottom, r.top - box.top);
	}
	play = playArea(box, { top, bottom }, reticleHalf());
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
	// A hit-stop (#263) holds everything as the paused menu does, for an instant.
	hitStop = tickHitStop(hitStop, engine.getDeltaTime());
	// The bench's hold (#795, `?perf=hold`) freezes the run as a hit-stop does.
	const frozen = hitStopFrozen(hitStop) || !!perf?.held;
	// Paused: the scene still draws, frozen, behind the menu.
	const dt = frameDelta(engine.getDeltaTime(), { paused: paused || frozen, discard: discardDelta });
	discardDelta = false;
	if (!paused) input.pollFrame();
	// A touch screen that is not a phone shows Battloid's button from its first touch.
	showBattloidButton();
	// Polled every frame so a held button never counts as a fresh press.
	const pads = navigator.getGamepads?.() ?? [];
	const padRestart = padReplay.pressed(pads);
	menu.pollPads(pads);
	overlay?.pollPads(pads);
	if (padRestart && !paused && canReplay(run)) reset();
	else if (padRestart && !paused && retryDue()) reset(true);
	// MIA (#460): the killing blow plays out slowly, then the frame holds.
	const dying = rules.death ? msSinceMia(run.death, run.clock) : null;
	accumulator = advance(accumulator, dt * miaSimScale(dying));
	for (let i = 0; i < accumulator.steps; i++) {
		const step = netClient ? netClient.step(run, runInput, rules) : stepRun(run, runInput, rules);
		const prev = run;
		lookBefore = run.look ?? 0;
		// The kick: the sound's hit lands on the shudder's jolt (#168).
		if (catapultFired(run, step.run)) engineSound.catapult();
		if (doorsShut(run, step.run)) engineSound.doors();
		// The autopilot takes the craft in: fetch Guardian for the city now (#302).
		if (step.run.autopilot && !run.autopilot && step.run.arrives) void guardianLoad.start();
		// Control is the player's now: tilt's neutral is how they hold the device
		// (#182); the HUD powers up on its own, with no words (#187).
		if (controlHandedOver(run, step.run)) {
			input.recentre();
		}
		run = step.run;
		// Minmei's cassette (#450): taken, the pickup chime; put on, or the stereo gone, for a headless check.
		if (step.cassette) {
			if (step.cassette.taken) {
				shieldSound.chime();
				// MINMEI'S DISC flies onto the disc's mark over the panel (#548), shown at once
				// to land on: on foot too, where the meters it would fly to are gone (#552).
				discMark.update(true);
				sayMarked(DISC_NAME, discMark, discEl);
			}
			if (step.cassette.played) discInserted = true;
			document.body.dataset['cassette'] = run.cassette?.phase ?? '';
		}
		// A Battloid's hand closed on protoculture (#701): the city collects it, which
		// chimes and flies its word as on foot. The tape was taken in the step (above).
		if (step.reached) {
			if (step.reached.kind === 'protoculture')
				(arrivalCity?.city ?? city)?.foot?.protoculture?.take(step.reached.id);
			document.body.dataset['reached'] = step.reached.id;
		}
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
			document.body.dataset['hand'] = step.hand.dropped
				? `dropped:${step.hand.dropped}`
				: `picked:${step.hand.picked}`;
			if (step.cassette === undefined)
				document.body.dataset['cassette'] = run.cassette?.phase ?? '';
		}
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
				)
			);
		// David's pilot_jump (#757) on the push off; `?jumpsfx=off` is its kill switch.
		if (step.foot?.jumped && jumpSfxOn) stepAudio?.jump();
		// Shot trees (#480): a round that strikes a standing tree lands on it, and wears it down.
		const street = breakablesNow();
		const treeShots =
			step.gun?.shots.length && street
				? street.shootTrees(muzzleOf(step.run) ?? step.run.craft.position, step.gun.shots)
				: (step.gun?.shots ?? []);
		// Air conditioners (#1124): a round that strikes one stops on it, and wears it down.
		const ac = acUnitsNow();
		const gunShots =
			ac && treeShots.length
				? ac.shoot(muzzleOf(step.run) ?? step.run.craft.position, treeShots)
				: treeShots;
		acStopped =
			gunShots === treeShots ? new Set() : new Set(gunShots.filter((s, i) => s !== treeShots[i]));
		const streetHit = cityHit();
		if (streetHit) breakGlass(streetHit, step, gunShots);
		// Bullet holes (#483): where this step's rounds will land; not those a tree stopped.
		holeShots(step, gunShots);
		// Running over a car, tree, light or sign breaks it and slows, never stops (#413).
		if (street) {
			const through = breakThroughStreet(prev, run, rules, (from, to, body) =>
				street.through(from, to, body)
			);
			run = through.run;
			if (through.lost) thud = kick(thud, joltOf(through.lost));
		}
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
			// A landing: louder by its speed; heavy, it breaks the glass round its feet,
			// cracks the street (with the cracks on, #804) and kicks the cockpit.
			land: (e) => {
				foeHeard.push({ kind: 'step', at: e.at, loud: stompLoud(e) });
				stomps.push(e);
				const feet = { ...e.at, y: e.at.y - (FOE_LOOKS[e.who.model].stand ?? 0) + 1 };
				// A wave's touchdown (#1033): dust kicked up round its feet on the street.
				if (allFoes(run)[e.who.foe]?.drop?.stage === 'landed')
					touchdownDust({ ...e.at, y: e.at.y - standOf(e.who.model) });
				const glass = stompGlass(e);
				if (glass > 0) streetHit?.('landing', feet, glass);
				if (stompCracks(e)) foeCracks(feet, e.speed);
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
				wrecksDown.push(e.at);
			},
			// It heard or spotted you (#449): the alert (#1007), once a step, as its model says.
			alert: (e) => {
				if (stung || !stings(FOE_LOOKS[e.who.model].sting, e.level)) return;
				stung = true;
				soundAlert();
			},
			// Its guns (#482 plays their sound from the rounds): counted, for a headless check.
			fire: () => {
				document.body.dataset['foeFire'] = String(
					Number(document.body.dataset['foeFire'] ?? 0) + 1
				);
			}
		});
		// Every foe's footfall swings the shotengai's lanterns near it, by its weight (#1056).
		const lanterns = lanternsNow();
		if (lanterns) for (const e of stomps) lanterns.kick('step', e.at, stompScale(e));
		// On foot (#791): the ground shakes under the pilot for a building near them hit
		// and for each footfall nearby, one kick per step, never stacked on the other shakes.
		if (run.foot && footShakeScale > 0) {
			const fire = step.intruderFire;
			const amp = Math.max(
				footShakeOf(run.foot.position, {
					hits: (fire?.shots ?? []).filter((s) => s.lands === 'world').map((s) => s.to),
					blasts: fire?.blasts ?? [],
					steps: [],
					// The Destroid's feet (#927), felt blocks away.
					giants: step.beacon?.footfall ? [step.beacon.footfall] : []
				}),
				// Every foe's footfall and landing, by its weight (#971 S4).
				...stomps.map((e) => stompShake(run.foot!.position, e)),
				// A fatal fall (#1127): the ground knocks as a close blast does.
				step.foot?.fatal ? fallShake() : 0
			);
			if (amp > 0) graze.jolt(amp * footShakeScale);
			// And dust from the ceiling, indoors (#806): by the shake itself, not the eased view.
			if (amp > 0) siftCeiling(amp);
		}
		// A battle pod pushing off into a jump (#728): its thrusters.
		for (const at of step.foeJumps ?? []) foeHeard.push({ kind: 'jump', at });
		// The city intruder's fire (#411): its tracers, and where it lands the
		// street takes it as it takes the player's: glass, props, the buildings' sound.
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
				missileView.burst([{ at: step.parked.lost, onTarget: true }]);
				// The last one is MIA: its own kill plays below.
				if (!step.death?.mia) engineSound.film.kill();
				seekingSpare = !!run.hangar?.bay && !run.death.mia;
				document.body.dataset['spare'] = run.death.mia ? 'lost' : 'rising';
			}
		}
		// The pilot climbs out of the Veritech (#728).
		if (step.foot?.exited) engineSound.film.exit();
		if (step.foot?.boarded && seekingSpare) {
			seekingSpare = false;
			document.body.dataset['spare'] = 'boarded';
		}
		if (step.intruderFire) {
			const { shots, blasts } = step.intruderFire;
			if (shots.length) intruderGunView.fire(shots, shots[0]!.from);
			// Each burst's first round starts its sound, at the foe that fired it (#482).
			if (foeSoundLevel !== null)
				for (const shot of shots) {
					if (shot.opens) foeHeard.push({ kind: 'gun', at: shot.from });
					// Its impact cannon's pair (#728): the heavy beam, once a pair.
					if (shot.kind === 'cannon') foeHeard.push({ kind: 'cannon', at: shot.from });
				}
			for (const shot of shots) {
				if (shot.kind === 'pulse') streetHit?.('round', shot.to, 1, shot.travelMs);
				// Its fire blows up cars as the player's does (#479).
				if (streetHit) street?.shoot(shot.from, shot.to, shot.travelMs);
			}
			if (blasts.length) {
				missileView.burst(blasts.map((at) => ({ at, onTarget: false })));
				engineSound.film.missileBurst();
				for (const at of blasts) streetHit?.('missile', at);
			}
		}
		// The gun pod (#220): the rounds go out from the muzzle, each one kicks
		// the camera; the one that brings the intruder down blooms where it fell.
		if (step.gun) {
			if (gunShots.length) {
				gunView.fire(gunShots, muzzleOf(step.run));
				thud = kick(thud, GUN.kick * gunShots.length);
			}
			// A foe's shield down (#796): its hull takes the rounds in small explosions on its body.
			for (const at of step.gun.hull ?? []) hullBoom(at, step.run.clock, false);
			// The overheat lock (#799): the pod ran out, or a press met it locked.
			if (step.gun.cue === 'overheat') shieldSound.overheat();
			else if (step.gun.cue === 'dry') shieldSound.dry();
		}
		// The missiles (#221): the salvo's rush as it leaves, a star and a small
		// explosion for each that bursts, and the big one if they bring it down.
		if (step.missiles) {
			if (step.missiles.salvo) engineSound.missileLaunch();
			// Out of missiles (#989): the press met an empty bay.
			if (step.missiles.empty) shieldSound.emptyMissiles();
			if (step.missiles.bursts.length) {
				missileView.burst(step.missiles.bursts);
				engineSound.film.missileBurst();
			}
			// A dumbfire (#445): one big blast, the heaviest boom, and a shake by how near it was.
			for (const burst of step.missiles.bursts) {
				if (!burst.dumb) continue;
				missileView.burst(blastPoints(burst.at).map((at) => ({ at, onTarget: true })));
				gunView.kill(burst.at);
				engineSound.film.kill();
				const ear = bodyAt(run);
				const d = Math.hypot(burst.at.x - ear.x, burst.at.y - ear.y, burst.at.z - ear.z);
				graze.jolt(shieldTuning.downShake * Math.max(0.2, 1.5 - d / 120));
				document.body.dataset['dumbfire'] = String(
					Number(document.body.dataset['dumbfire'] ?? 0) + 1
				);
			}
			for (const at of step.missiles.hull ?? []) hullBoom(at, step.run.clock, true);
		}
		// The targeting beacon (#927): taken, the pickup chime; the Destroid's feet heard
		// where they come down; its volley leaving; each round a dumbfire's blast that
		// wrecks the street round it; and the wrecks of what it killed.
		if (step.beacon) {
			const b = step.beacon;
			if (b.taken) shieldSound.chime();
			if (b.footfall) foeHeard.push({ kind: 'step', at: b.footfall });
			// The Destroid's feet (#927) swing the lanterns blocks away (#1056).
			if (b.footfall) lanternsNow()?.kick('giant', b.footfall);
			if (b.launched?.length) {
				engineSound.missileLaunch();
				missileView.burst(b.launched.slice(0, 1).map((at) => ({ at, onTarget: false })));
			}
			const blastHit = b.landed?.length ? cityHit() : null;
			for (const at of b.landed ?? []) {
				missileView.burst(blastPoints(at).map((p) => ({ at: p, onTarget: true })));
				gunView.kill(at);
				engineSound.film.kill();
				// The roof the beacon stands on never takes it (#927): the player's roof is safe.
				blastHit?.('dumbfire', at, 1, 0, false, 1, run.beacon?.planted?.building ?? -1);
				const ear = bodyAt(run);
				const d = Math.hypot(at.x - ear.x, at.y - ear.y, at.z - ear.z);
				graze.jolt(shieldTuning.downShake * Math.max(0.15, 1.2 - d / 160));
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
			// A foot coming down, or a landing, breaks the glass close by (#363).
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
			if (hit) {
				thud = kick(thud, hit.shake);
				// David's film footstep (#310), heavier for a landing.
				engineSound.film.footfall(hit.sound, landed !== null);
			}
			// Battloid's thruster hop (#705): the push off, on David's jump (#742);
			// the landing's thud is above.
			// Hop cracks (#804): the hop's landing cracks the ground under its feet.
			if (cracksOn) hopCracks(step.guardian);
			if (step.guardian.hopped) {
				thud = kick(thud, footfallThud.shake);
				engineSound.film.hop();
				document.body.dataset['hops'] = String(Number(document.body.dataset['hops'] ?? 0) + 1);
			}
		}
		// The film clips' triggers (#310): the transform's and the gear's actuator, the SDF-1's alarm.
		if (formChanged(prev.mode, run.mode)) {
			engineSound.film.transform();
			// Back to Fighter (#728): the takeoff's thrust under the transform.
			if (tookOff(prev.mode, run.mode)) engineSound.film.takeoff();
			// The form the craft heads for, on the page for tests and capture (#324).
			document.body.dataset['form'] = run.mode?.form ?? 'fighter';
		}
		if (gearTurned(prev.gear, run.gear)) engineSound.film.gear();
		if (alarmDue(prev, run)) engineSound.film.alarm();
		// The breach torn open (#390): the explosion, the double alarm, and the heavy smoke.
		if (breachTorn(prev, run)) {
			engineSound.film.breachTorn();
			game.mission.breachBurst();
		}
		// The waves (#447): the hold's rumble warns, then the next wave comes in: through
		// the doors high on the end wall (#594), which open for it (above); or, with
		// `?entry=ceiling`, tearing through the ceiling.
		if (step.waves && rules.arrival) {
			const { hole, half } = rules.arrival;
			if (step.waves.rumble) {
				engineSound.film.alarm();
				graze.jolt(shieldTuning.downShake * 0.35);
			}
			const blasted = run.raid?.scene && run.raid.holes[run.raid.scene.hole];
			if (step.waves.breach !== null && blasted && blasted !== prev.raid?.holes.at(-1)) {
				// A raid (#834): a wall tears open in an explosion somewhere new.
				const { hole: at, half: size, heading: h } = blasted;
				const on = (u: number, v: number) => ({
					x: at.x + h.x * 8 - h.z * u * size.z,
					y: at.y + v * (size.y ?? 0),
					z: at.z + h.z * 8 + h.x * u * size.z
				});
				gunView.kill(on(0, 0));
				missileView.burst(
					[on(-0.7, 0.3), on(0.6, -0.4), on(0.1, 0.8), on(-0.3, -0.7), on(0.8, 0.5)].map((p) => ({
						at: p,
						onTarget: true
					}))
				);
				engineSound.film.breachTorn();
				graze.jolt(shieldTuning.downShake);
			} else if (step.waves.breach !== null && throughWall(rules.arrival)) {
				graze.jolt(shieldTuning.downShake * 0.2);
			} else if (step.waves.breach !== null) {
				const below = (u: number, v: number) => ({
					x: hole.x + u * half.x,
					y: hole.y - 6,
					z: hole.z + v * half.z
				});
				gunView.kill(below(0, 0));
				missileView.burst(
					[below(-0.6, 0.2), below(0.5, -0.4), below(0.1, 0.7), below(-0.3, -0.6)].map((at) => ({
						at,
						onTarget: true
					}))
				);
				engineSound.film.breachTorn();
				graze.jolt(shieldTuning.downShake);
			}
		}
		// The destructible city moves on with the step (#813), after every hit it took:
		// the glass due breaks, the cars due blow and the buildings due come down.
		stepCity(worldStepMs(run, rules));
		if (step.contact) graze.contact(step.contact);
		// The warning alarm (#1173, core/death/alarm): one cadence for the craft, on the
		// sim clock, for a shield-down hit, the hull one hit from MIA (#441) and the
		// parked Veritech under fire with the pilot out (#451), never two at once.
		if (step.alarm) shieldSound.warn();
		// Rammed the intruder (#903): its hit flash and sparks where they touched, a jolt by
		// how hard. The player's shield flashes and sounds through step.hit, below.
		if (step.ram) {
			missileView.burst([{ at: step.ram.at, onTarget: true }]);
			graze.spark(step.ram.at, 3 + 4 * step.ram.strength);
			graze.jolt(shieldTuning.downShake * 0.6 * step.ram.strength);
			document.body.dataset['rams'] = String(Number(document.body.dataset['rams'] ?? 0) + 1);
		}
		// Death (#441): a hull hit throws sparks; the killing blow bursts and stops the world.
		if (step.death?.hull && capsOf(run).body === 'machine') graze.spark(run.craft.position, 5);
		if (step.death?.mia) {
			if (capsOf(run).body === 'machine')
				missileView.burst([{ at: run.craft.position, onTarget: true }]);
			engineSound.film.kill();
			graze.jolt(shieldTuning.downShake * 1.5);
			hitStop = startHitStop(
				hitStop,
				{ strength: 1 },
				defaultHitStopTuning,
				prefersReducedMotion()
			);
			break;
		}
		if (step.hit) {
			// The shield absorbed it (#720): David's shield hit. Down, the hull took it: the warning alone.
			if (shieldSfxOn && shieldAbsorbed(step.hit)) shieldSound.hit(step.hit.strength);
			// The shield is down (#227): the hit lands hard. The run knocked the nose.
			// Its warning beeps through step.alarm, above.
			if (step.hit.down) graze.jolt(shieldTuning.downShake);
			// A hard hit stops the world here (#263): the rest of this frame's
			// steps are dropped, not caught up.
			const before = hitStop;
			hitStop = startHitStop(hitStop, step.hit, defaultHitStopTuning, prefersReducedMotion());
			if (hitStop !== before) break;
		}
		// The kill is a hard hit too (#220 on #263): the ink frame.
		if (step.gun?.events.includes('killed') || step.missiles?.events.includes('killed')) {
			const before = hitStop;
			hitStop = startHitStop(
				hitStop,
				{ strength: 1 },
				defaultHitStopTuning,
				prefersReducedMotion()
			);
			if (hitStop !== before) break;
		}
	}
	const impact = hitStopFlash(hitStop);
	impactFrame.show(impact);
	// What is still in the air when MIA (#460): slowed, then frozen with the
	// frame; the sounds keep the real time. Alive, both are the frame's own.
	// A headless check's hand on the trigger (tools/dev only, #771): an intruder's killing shot from `__robotechKill` metres off.
	if (import.meta.env.MODE !== 'production' && rules.death && !run.death.mia) {
		const kill = (globalThis as { __robotechKill?: Vec3 }).__robotechKill;
		const body = bodyAt(run);
		if (kill) {
			const from = { x: body.x + kill.x, y: body.y + kill.y, z: body.z + kill.z };
			let dead = run.death;
			if (capsOf(run).damage === 'one-hit') dead = pilotKilled(dead, run.clock, body, from);
			else
				for (let i = 0; i < rules.death.hullHits; i++)
					dead = hullStruck(dead, run.clock + i * 1e4, body, rules.death, from);
			run = { ...run, death: dead.mia ? { ...dead, mia: { ...dead.mia, atMs: run.clock } } : dead };
		}
	}
	const down = rules.death ? msSinceMia(run.death, run.clock) : null;
	// MIA silences the world (#637): the killing blow's explosion aside, until the next run.
	const hushed = miaHushed(miaHushOn, down);
	engineSound.hush(hushed);
	shieldSound.hush(hushed);
	const fxDt = dt * miaFxScale(down);
	const fxClock = miaFxClock(run.death, run.clock);
	inkPanel.set(miaInk(down));
	// The arrival's city (#215): fetched as the craft crosses, built under the
	// black, then entered; a failure offers the replay (core/arrival/flow).
	const handoff = arrivalFlow.frame(run, paused);
	run = handoff.run;
	// The build is half a second of main-thread work: not time to fly through.
	if (handoff.slow) discardDelta = true;
	const alpha = accumulator.carry / STEP_MS;
	const pose = interpolatePose(run.craftBefore, run.craft, alpha);
	// The impact frame inks the fighter; the bubble's flare would swallow it whole.
	if (impact) shield?.reset();
	else shield?.frame(pose.position, run.shield, run.clock);
	// The pinpoint barrier (#265): from the launch press until first contact, whose beat is its own frame (#67).
	barrier?.frame(
		dt,
		run.intro?.phase !== 'title' && run.mission.phase === 'free-flight' && !run.arrival
	);
	// A reset clears the chase camera: the motes take the jump as a cut (#154).
	game.motes.frame(fxDt, camera === null);
	// ...and the boom's pull-in (#864) takes it as a cut.
	if (camera === null) boomReach = null;
	// Slipstream (#267): the streaks lengthen with the wake.
	const wake = rules.slipstream ? (run.wake ?? 0) : 0;
	if (rules.slipstream) game.motes.stretch(stretchedBy(wake, prefersReducedMotion()));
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
		chaseCamera(pose, camera, fxDt, flightTuning.lag);
	// The autopilot flies the craft in; the camera eases to a halt in space to
	// watch it go and the doors close (#200, #343). Before the street seat and
	// the orbit, which build on it: held after them, it never reached the eye.
	const ended = msSinceEnd(run);
	if (run.doors && (run.autopilot || ended !== null)) {
		const now = run.clock - STEP_MS + alpha * STEP_MS;
		const breach = run.mission.ship.breach;
		holdAt ??= startHold(camera, pose, breach, now);
		camera = heldView(camera, breach, holdAt, now);
	}
	// On foot (#222): the pilot, drawn between steps, and the shoulder camera.
	const cityNow = arrivalCity?.city ?? city;
	// What the player is (#971 S5): one mode, one row of MODE_CAPS, for every system below.
	const playerMode = playerModeOf(run);
	const caps = MODE_CAPS[playerMode];
	input.setMode(playerMode);
	if (modeNow !== playerMode) {
		modeNow = playerMode;
		showBattloidButton();
	}
	if (run.foot && cityNow && rules.foot)
		footStage ??= cityNow.foot?.stage(rules.foot.tuning) ?? null;
	const pilotNow =
		run.foot && run.footBefore ? lookNow(lerpPilot(run.footBefore, run.foot, alpha)) : null;
	// The repair kit, or (#918) Minmei's tape, in the right fist (#862): the arm takes it.
	footStage?.carry(
		carryPose &&
			!!run.foot &&
			(!!run.repair?.toolkit ||
				run.cassette?.phase === 'carried' ||
				run.beacon?.phase === 'carried')
	);
	// The train drawn on the run's clock (#932), between steps as the pilot is,
	// so the car a rider stands in is the car drawn; under MIA its own clock slows it (#460).
	if (cityNow && down === null)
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
	// Downed on foot (#1102): the pilot takes the guard under the MIA stamp and holds still.
	footStage?.downed(playerMode === 'foot' && down !== null);
	const footFrame = footStage?.frame(pilotNow, dt) ?? null;
	// On foot too, the shoulder camera stays inside the hold (#954).
	const footView =
		footFrame && camClipOn && !run.arrival && !run.intro
			? keepInHull(footFrame, holdOf(cityNow), HOLD_CLEARANCE.foot)
			: footFrame;
	// The observer (#971 S5, #966 §2): on foot, the pilot's shoulder draws, is
	// shaken and is heard from; in the machine (or a debug seat on the machine)
	// whichever chase rig the consumer reads, `camera` or the clipped `view`.
	const observe = <V extends ChaseView>(chase: V): V | NonNullable<typeof footView> =>
		caps.observer === 'shoulder' && seat === null && footView ? footView : chase;
	observerView = observe(camera);
	// Muffled indoors (#719): on foot under a roof (the roam brain's check), the world outside goes dull.
	if (muffleOn) {
		const world = pilotNow && cityNow ? roamWorldOf(cityNow) : null;
		const building = world && pilotNow ? shelterOf(world, pilotNow.position) : -1;
		muffleHome = world && building >= 0 ? { world, building } : null;
		engineSound.muffle(!!muffleHome);
		// The building the pilot hides in, or -1, for a headless check.
		const said = String(muffleHome?.building ?? -1);
		if (document.body.dataset['muffle'] !== said) document.body.dataset['muffle'] = said;
	}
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
	const cutEye = raidEye ?? inHold(destroidShot(alpha));
	cutPlaying = cutEye !== null && ended === null;
	if (!cutPlaying) cutSkip = false;
	letterbox.frame(cutPlaying);
	// The shutters that started up or down this frame (#420).
	for (const sound of footStage?.sounds ?? []) doorAudio?.play(sound.kind, sound.d);
	// A lift opening on the pilot's floor (#867): David's chime, at its doors.
	for (const chime of footStage?.chimes ?? [])
		engineSound.film.liftChime(chimeFalloff(chime.d), alarmVoice(chime.at, footView).pan);
	// The ride's dip to black (#465).
	const fadeNow = Math.round((footStage?.fade ?? 0) * 100) / 100;
	if (fadeNow !== liftFadeShown) {
		liftFadeShown = fadeNow;
		liftFade.style.opacity = String(fadeNow);
	}
	// Every building inside (#629): round the Veritech too, standing or flying
	// low, each drawn whole behind its windows.
	if (!run.foot && rules.foot && cityNow?.foot?.around)
		cityNow.foot.around.frame(pose.position.x, pose.position.y, pose.position.z);
	// The insides round a Veritech standing on the street (#410), built ahead a
	// slice a frame, so the pilot getting out never waits on one.
	else if (
		!run.foot &&
		run.mode &&
		run.mode.form !== 'fighter' &&
		run.mode.grounded &&
		cityNow?.foot
	) {
		const stream = cityNow.foot.world.interiors;
		stream.focus(pose.position.x, pose.position.z);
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
		radarFoes && pilotNow ? allFoes(run).flatMap((f) => (leadAlive(f) ? [f.position] : [])) : [],
		radarSpare && pilotNow && seekingSpare && run.hangar && !run.death.mia
			? run.craft.position
			: null
	);
	// Guardian (#218): the street seat, and its feet's jolts.
	thud = settle(thud, fxDt, 0.18);
	const street =
		run.mode && guardianCode
			? shakeView(
					thud,
					guardianCode.view.streetView(
						camera,
						pose,
						run.mode.progress,
						run.mode.stand,
						lookBefore + ((run.look ?? 0) - lookBefore) * alpha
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
		const want = doorsWanted(rules.arrival, run.arrival, run.craft.position, foes);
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
			blastDoorAudio?.frame(open, rules.arrival.hole, eye);
		}
		// A raid's holes (#834): torn open, space through them, shutters shut behind each wave.
		const holes = run.raid?.holes ?? [];
		const wanted = holes.map((_, i) => shutterWanted(holes, i, foes));
		arrivalCity.holes(holes, wanted, dt);
		// David's airlock close (#850 C) at each hole whose shutter starts down, heard from the cutscene's eye.
		const ear = raidEye ?? eye;
		for (const i of shutterSlams(shuttersOpen, wanted)) {
			const at = holes[i]!.hole;
			const d = ear ? Math.hypot(at.x - ear.eye.x, at.y - ear.eye.y, at.z - ear.eye.z) : NaN;
			engineSound.film.shutterSlam(slamFalloff(d), alarmVoice(at, ear).pan);
		}
		shuttersOpen = wanted;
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
	// The intruder leading the way in (#226), and its wake; else the mission's.
	// Shot down (#220), it is gone: no model, no wake, no voice, no marker.
	const lead = leadAlive(run.lead) ? run.lead : null;
	const leadAt = lead && {
		x: lead.before.x + (lead.position.x - lead.before.x) * alpha,
		y: lead.before.y + (lead.position.y - lead.before.y) * alpha,
		z: lead.before.z + (lead.position.z - lead.before.z) * alpha
	};
	if (lead)
		game.mission.lead(
			lead.before,
			lead.position,
			lead.orientation,
			alpha,
			lead.moving,
			foeLook(lead, pods, podWalk, alpha)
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
				model: foeModel(foe.role, pods)
			});
		}
		foeShieldView.frame(lit, run.clock);
	}
	// The wave's other foes (#447), each a copy of the intruder's model.
	game.mission.escorts(
		(run.waves?.escorts ?? [])
			.filter((foe) => leadAlive(foe))
			.map((foe) => ({
				before: foe.before,
				now: foe.position,
				orientation: foe.orientation,
				moving: foe.moving,
				look: foeLook(foe, pods, podWalk, alpha)
			})),
		alpha
	);
	// Plain hull until the breach is torn open (#390); with ?wounded=off it is always there, as before.
	const holeOpen = run.mission.opened || !rules.intruderAi?.woundedBreak;
	if (holeOpen !== holeShown) {
		holeShown = holeOpen;
		game.mission.breachOpen(holeOpen);
	}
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
			woundPuff(foeModel(foe.role, pods), between(foe.before, foe.position, alpha), k);
		});
	woundView.frame(fxClock);
	touchdownView.frame(fxClock);
	gunSmoke?.view.frame(fxClock);
	// A damaged hull (#441), with no bar: smoke once hit, and one hit from MIA
	// sparks too (its alarm repeats through step.alarm, #1173). Not once MIA: the world holds.
	if (hullSmoke && rules.death) {
		const warning = hullWarning(run.death, rules.death);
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
	if (leadAt) dropCrumb(leadTrail, leadAt.x, leadAt.y, leadAt.z, run.clock);
	else clearTrail(leadTrail);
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
		const roam = loose?.roam;
		const doing =
			roam && loose
				? `${roam.brain.action ?? '-'}:${loose.position.x.toFixed(0)},${loose.position.y.toFixed(0)},${loose.position.z.toFixed(0)}`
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
	engineSound.update(thrust, dt, enginesLit);
	// Boost's ignition and the battle's distant fire (#310).
	engineSound.film.frame(run.boost, dt);
	// The gun pod (#220): ready in Guardian or Battloid on its legs, and in
	// Fighter folded (#547). The pad's trigger is the walker's gun then (in
	// Fighter it stays the throttle, and B fires), its button shows, and the
	// fire sounds while held. MIA (#441): the run is over as far as the buttons go.
	// In space (#855) the Fighter's gun, while the missiles may fire.
	// Guardian in space (#905) arms by space's rules, so the deck's first screen stays as it was.
	const armed =
		((!rules.guardian?.space &&
			gunReady(run.mode, !!rules.guardian?.fighterAim) &&
			!!rules.guardian?.aim) ||
			spaceGunReady(run, rules)) &&
		ended === null &&
		down === null &&
		!paused &&
		caps.gun;
	// Out of the machine (#222): no Transform; Get out at rest on its feet, Get in beside it.
	// In space (#905) it waits for free flight: the title, the deck and the launch stay as they were.
	const transformHidden =
		!modeShows(playerMode, 'transform') ||
		(!!rules.guardian?.space &&
			['title', 'deck', 'launch'].includes(document.body.dataset['intro'] ?? ''));
	if (guardianOffered && transformButton.hidden !== transformHidden)
		transformButton.hidden = transformHidden;
	// Battloid's Jump (#705): on touch, standing up with the pilot in; before
	// Get out, which sits over whatever of the column shows. On foot (#416,
	// #971 S5) the same button is the pilot's jump, and Crouch, held, ducks.
	// In Battloid Crouch sits over Jump too, and kneels it (#1108).
	const thumbs =
		(isPhone() || input.device === 'touch') && ended === null && down === null && !paused;
	hopButton.show(
		thumbs &&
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
	const useOffer = paused || ended !== null || down !== null ? null : exitOffer();
	if (useScheme === 'old') exitButton.show(useOffer);
	else {
		// Get out is always there in the Veritech (#942): a side button, not the centred prompt.
		const use = pickUse(useOffer, caps.side);
		exitButton.show(use.side);
		useFrame(use.centre, caps.input.map === 'flight');
	}
	// The Drop button (#918, #924): on foot while the pilot holds something; in the Veritech hidden.
	dropButton.show(
		!paused &&
			ended === null &&
			down === null &&
			modeShows(playerMode, 'drop') &&
			!!heldBy(run, rules)
	);
	input.setArmed(armed, caps.input.map === 'flight');
	// In space (#855) the click and Q fire it; the button is for touch, once
	// the intruder is there, as the Missiles button waits: the first screen stays as it was.
	fire.show(
		armed &&
			modeShows(playerMode, 'fire') &&
			((!!rules.guardian && (!rules.guardian.space || playerMode !== 'fighter')) ||
				((isPhone() || input.device === 'touch') && contact))
	);
	// The mouse's gun reticle (#397): the OS cursor hides over the canvas while
	// it aims, and the model turns toward it, a little.
	const sight = armed ? sightNow() : null;
	const cursorStyle = sight ? 'none' : '';
	if (canvas.style.cursor !== cursorStyle) canvas.style.cursor = cursorStyle;
	bodyYaw = bodyYawToward(bodyYaw, sight?.point ?? null, dt);
	// The reticle (#983): where the HUD would put it, inside the play area, in
	// the world behind the craft where the craft is nearer, in every form.
	const reticleAt = inPlay(sight ? aimToScreen(sight.point, lens()) : input.reticle, playNow());
	const reticleHow = reticleDraw({
		mode: playerMode,
		device: input.device,
		depth: !!worldReticle
	});
	const reticleShown = reticleHow === 'world' && reticleVisible();
	if (reticleShown) placeReticle(reticleAt);
	else worldReticle?.hide();
	engineSound.film.gun(armed && input.firing && !run.meters?.gunLocked);
	// Rounds fired, and the intruder's hits left, for a headless check or a bug report.
	if (run.gun) {
		const said = `${run.gun.fired}:${run.lead ? run.lead.health.left : '-'}`;
		if (document.body.dataset['gun'] !== said) document.body.dataset['gun'] = said;
	}
	// The missiles (#221): ready in the fighter the player flies. The button
	// shows, filling as the pods reload; the seeker pips as the lock builds.
	const missiles = run.missiles;
	const launchable = !!missiles && missileReady(run) && ended === null && down === null && !paused;
	contact = contactMade(contact, run);
	missileButton.show(launchable && contact && modeShows(playerMode, 'missile'));
	// Counted (#442): with the bay empty the button stays, empty, and nothing locks.
	const bayEmpty = !!run.meters && !salvoLoaded(run.meters);
	// Empty from the press (the salvo rippling out) until it reloads.
	if (missiles)
		missileButton.loaded(
			missiles.queued > 0 || bayEmpty ? 0 : 1 - missiles.reloadMs / MISSILE.reloadMs
		);
	const lockState =
		!launchable || !missiles || bayEmpty
			? 'off'
			: missiles.lock.locked
				? 'locked'
				: missiles.lock.progress > 0
					? 'seeking'
					: 'off';
	engineSound.lockTone(lockState, dt);
	// Salvos, missiles launched and on target, the lock, and the intruder's hits
	// left, for a headless check or a bug report.
	if (missiles) {
		const left = run.lead ? run.lead.health.left : run.intruderHealth.left;
		const said = `${missiles.salvos}:${missiles.launched}:${missiles.hits}:${lockState}:${left}`;
		if (document.body.dataset['missiles'] !== said) document.body.dataset['missiles'] = said;
	}
	// Banking and turning whoosh (#228): the held roll or yaw is the turn rate (core/flight/arcade).
	engineSound.bank(turnRate(run.roll, run.yaw), dt);
	// Heard from the camera, where the player's eye is (#145).
	// The nearest foe still up (#971 S4): the lead or any escort, as its model's voice says.
	const hearer = observe(camera);
	const voiced = nearestVoiced(run, alpha, hearer.eye);
	engineSound.intruder(
		voiced
			? podVoice(voiceAt(voiced.at, hearer, intruderRolloff), voiced.foe.walker, voiced.model)
			: intruderVoice(run.missionBefore, run.mission, alpha, hearer, intruderRolloff)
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
			caps.observer === 'shoulder'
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
	// Ship hits outside (#743): in the city, the arrival over, the run on and the
	// pilot alive; held while a building rumbles or comes down (#581).
	const shipHitS = shipHitsFrame(
		rules !== spaceRules &&
			!!(arrivalCity?.city ?? city) &&
			!run.arrival &&
			ended === null &&
			down === null,
		frozen || paused ? 0 : fxDt
	);
	const shaken = graze.frame(
		shipShiver(shakeView(catapultShudder(run.intro, accumulator.carry, shudder), eye), shipHitS),
		fxDt
	);
	// The chase camera kept out of the city's walls, ceiling and decks (#864), in
	// every form; not on the arrival's way down through the ceiling, nor on foot.
	let view = shaken;
	if (camClipOn && cityNow && !run.arrival && !run.intro && caps.observer === 'chase') {
		if (boomCast?.solid !== cityNow.solid)
			boomCast = {
				solid: cityNow.solid,
				// The hold's faces as well as its boxes (#954): the eye keeps the lens's clearance off them.
				cast: nearestCast(boxCaster(cityNow.solid), hullCast(holdOf(cityNow), HOLD_CLEARANCE.craft))
			};
		const clip = clipBoom(shaken, pose.position, boomCast.cast, boomReach, fxDt);
		// And never out of the hold (#954), whatever the boom's nearest reach or a seat asked.
		view = keepInHull(clip.view, holdOf(cityNow), HOLD_CLEARANCE.craft);
		boomReach = clip.reach;
	} else boomReach = null;
	// Tracers, stars, booms, missiles and pickups face and size for the eye that draws (#966 §2.3).
	const eyeNow = observe(view).eye;
	gunView.frame(frozen || paused ? 0 : fxDt, eyeNow, pixelAngle());
	intruderGunView.frame(frozen || paused ? 0 : fxDt, eyeNow, pixelAngle());
	bigBoom?.view.frame(fxClock, eyeNow);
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
		const cityGlass = arrivalCity?.city ?? city;
		const inside =
			footStage && footStage.building >= 0
				? footStage.building
				: (cityGlass?.interior?.building ?? -1);
		const heard = glass.frame(eyeNow, inside);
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
	const inCity = rules !== spaceRules && !!(arrivalCity?.city ?? city);
	// The battle over the skyline (#1013): in the city, tipped up over the roofs
	// ahead of the eye, wherever it is; `?skybattle=low` keeps it on the horizon.
	// Into or out of the city is a cut (under the arrival's black): it snaps; inside, it eases.
	if (inCity !== skyInCity) skyTilt = null;
	skyInCity = inCity;
	skyTilt = easeTilt(
		skyTilt,
		inCity && cityNow && skyBattle === 'high' ? battleTilt(skylineFor(cityNow.layout), eyeNow) : 0,
		(frozen || paused ? 0 : fxDt) / 1000
	);
	game.tiltBattle(skyTilt);
	earAt = eyeNow;
	if (inCity && !cityAudioAsked) {
		cityAudioAsked = true;
		void import('./ui/cityAudio')
			.then(({ createCityAudio }) => {
				cityAudio = createCityAudio(engineSound, { lowPower: isLowPower() });
			})
			.catch((error: unknown) => console.error('City sounds could not load', error));
	}
	if (run.foot && !stepAudioAsked) {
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
	if (run.foot) {
		stepAudio?.warm();
		doorAudio?.warm();
	}
	cityClock += frozen || paused ? 0 : fxDt;
	// City breakables (#224): the props that are breaking move on.
	const breakables = breakablesNow();
	if (breakables) {
		cityAudio?.hear(breakables.frame(eyeNow));
		// A round striking a car (#890): its spark, so every hit reads as one.
		for (const at of breakables.takeSparks()) graze.spark(at, CAR_BLAST.sparkSize);
		// A car going up (#479): the star and the bang from where it stood. Its blast on the street was the step's.
		if (carBlasts.length) {
			missileView.burst(carBlasts.map((at) => ({ at, onTarget: false })));
			for (const at of carBlasts) {
				const heard = alarmVoice(at, hearer);
				engineSound.film.carBlast(
					blastFalloff(Math.hypot(at.x - eyeNow.x, at.y - eyeNow.y, at.z - eyeNow.z)),
					heard.pan
				);
			}
		}
		// A headless check's hand on the props (tools): dev and test builds only.
		if (import.meta.env.MODE !== 'production')
			(globalThis as { __robotechBreakables?: BreakablesKit }).__robotechBreakables = breakables;
	}
	// Ceiling dust (#806): what is sifting falls and fades.
	if (rules !== spaceRules)
		(arrivalCity?.city ?? city)?.ceilingDust?.frame(frozen || paused ? 0 : fxDt);
	// Goods off a shop's shelves hitting the floor (#1061), in the building the pilot is in.
	cityAudio?.hear(shelvesNow()?.heard(eyeNow) ?? []);
	// Building destruction (#454): what was hit lands, and what was finished off comes down.
	const ruins = ruinsNow();
	if (ruins) {
		// The pilot's feet (#531): inside a badly hurt building, smoke pools under the ceiling round them.
		const feet = run.foot?.position ?? null;
		ruins.frame(feet);
		for (const e of ruinEvents) ruinEvent(ruins, e, eyeNow);
		// An air conditioner smashing on the sidewalk (#1060): its crunch from where it lands.
		cityAudio?.hear((arrivalCity?.city ?? city)?.acUnits?.heard(eyeNow) ?? []);
		// A round striking one (#1124): the car hit's spark, so every hit reads as one.
		for (const at of acUnitsNow()?.takeSparks() ?? []) graze.spark(at, CAR_BLAST.sparkSize);
		// The building the pilot is in rumbling (#581): heavier dust, again and again (#806).
		const layout = (arrivalCity?.city ?? city)?.layout;
		const inside = feet && layout ? buildingAt(layout, feet.x, feet.z) : -1;
		if (inside >= 0 && ruins.ruins.stage(inside) === 'rumbling' && !(frozen || paused)) {
			rumbleDustIn -= fxDt / 1000;
			if (rumbleDustIn <= 0) {
				rumbleDustIn = CEILING_DUST.rumbleEvery;
				siftCeiling(CEILING_DUST.rumble);
			}
		} else rumbleDustIn = 0;
		if (import.meta.env.MODE !== 'production') {
			(globalThis as { __robotechRuins?: RuinKit }).__robotechRuins = ruins;
			// Where the machine stands, for a headless check to pick a building in view.
			(globalThis as { __robotechCraft?: Vec3 }).__robotechCraft = run.craft.position;
		}
	}
	carBlasts.length = 0;
	ruinEvents.length = 0;
	cityAudio?.frame(cityClock, inCity, ended !== null);
	// Car alarms (#430, standard since #545, `?caralarm=off`): heard from the camera.
	const alarms = breakables?.alarms;
	if (alarms && carAlarmsOn && !carAlarmAudioAsked) {
		carAlarmAudioAsked = true;
		void import('./ui/carAlarmAudio')
			.then(({ createCarAlarmAudio }) => {
				carAlarmAudio = createCarAlarmAudio(engineSound);
			})
			.catch((error: unknown) => console.error('Car alarms could not load', error));
	}
	if (carAlarmAudio)
		carAlarmAudio.frame(
			alarms?.list() ?? [],
			alarms?.takeChoked() ?? [],
			hearer,
			!!alarms && inCity && ended === null && !paused
		);
	// From the eye that drew: on foot the pilot's shoulder, not the parked machine's seat;
	// in ?interior='s debug look (#217), its free eye (held still: a step of 0).
	{
		const seen =
			city?.interior?.view(0) ?? cutEye ?? tapeShot ?? (seat === null ? footView : null) ?? camera;
		cassetteFrame(seen?.eye ?? view.eye, seen, inCity && ended === null && !paused);
		depotFrame(seen?.eye ?? view.eye, inCity && ended === null && !paused && down === null);
		beaconFrame(seen?.eye ?? view.eye, seen, inCity && ended === null && !paused, alpha);
		tramSoundFrame(seen, inCity && ended === null && !paused);
	}
	missileView.frame(run.missiles, alpha, frozen || paused ? 0 : fxDt, eyeNow, pixelAngle());
	// The supplies lying about the city (#443), made the first time a run has some.
	const suppliesNow = (arrivalCity?.city ?? city)?.supplies ?? null;
	if (suppliesNow && run.supplies) supplyView = suppliesNow.view();
	supplyView?.frame(run.supplies, eyeNow);
	// Every pickup's loot beam (#556), and the list the radar marks.
	lootFrame(eyeNow, inCity);
	if (run.supplies) {
		const said = String(run.supplies.length);
		if (document.body.dataset['supplies'] !== said) document.body.dataset['supplies'] = said;
	}
	// The spare's bay doors (#451), made the first time a bay opens.
	const bay = run.hangar?.bay ?? null;
	const spareKit = (arrivalCity?.city ?? city)?.spare ?? null;
	if (bay && spareKit) bayView ??= spareKit.view();
	bayView?.frame(bay, bay && spareTuning ? riseOf(bay, fxClock, spareTuning) : null, eyeNow);
	// MIA (#771): the seat swings about the dead machine to face whoever fired the killing shot.
	const miaProgress = miaTurnOn ? miaTurnProgress(down, prefersReducedMotion()) : 0;
	// Still inside the hold once swung (#954): the turn is about the wreck, which may lie by a wall.
	const miaHold = camClipOn && miaProgress > 0 && !!cityNow && !run.arrival && !run.intro;
	const miaView = <V extends ChaseView>(v: V): V => {
		const turned = turnToKiller(v, run.death.mia, miaProgress);
		if (!miaHold || turned === v) return turned;
		const clearance = caps.observer === 'shoulder' ? HOLD_CLEARANCE.foot : HOLD_CLEARANCE.craft;
		return { ...turned, eye: keepInHull(turned, holdOf(cityNow), clearance).eye };
	};
	// The draw's own clocks (the city's smoke, the tram) slow and freeze with MIA (#460).
	frameClock.scaled(miaFxScale(down), () => {
		// ?interior= (#217): a free eye inside one building instead of the chase seat.
		// On foot (#222), the shoulder camera.
		// ?seat= (debug) keeps the machine in view with the pilot out, for a capture.
		// ?kit= (#436): a free eye on a kit's items.
		const footDrawn =
			seat === null && !tapeShot ? shipShiver(footView && graze.shake(footView), shipHitS) : null;
		const seen =
			city?.interior?.view(dt) ??
			city?.kitViewer?.view(dt) ??
			cutEye ??
			(seat === null ? (tapeShot ?? footDrawn) : null) ??
			view;
		const drawn = miaView(seen);
		// The body the eye follows fades as walls bring it close (#1090): the pilot on foot, else the machine.
		footStage?.see(footDrawn && seen === footDrawn ? drawn.eye : null, dt);
		game.render(
			{
				...pose,
				orientation: leanOrientation(
					pose.orientation,
					wake ? lean + (prefersReducedMotion() ? 0 : wakeShiver(wake, run.clock)) : lean
				)
			},
			drawn,
			thrust,
			run.gear && gearPose(run.gear.extension),
			run.mode &&
				rules.guardian &&
				guardianCode && {
					progress: run.mode.progress,
					stand: run.mode.stand,
					park: run.mode.park,
					crouch: run.mode.crouch ?? 0,
					// The left hand out to the opening (#701).
					reach:
						run.mode.reach && rules.guardian.tuning.reach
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
							: null,
					canopy: run.mode.canopy,
					out: !!run.foot,
					plume: guardianCode.core.footThrust(
						run.mode,
						run.boost,
						run.craft.speed,
						!!run.foot,
						rules.guardian.tuning
					),
					gait: guardianCode.core.gait(run.mode, rules.guardian.tuning),
					turn: bodyYaw
				},
			enginesLit,
			// Not on the launch's deck move nor the way down into the city: their shots are composed.
			seen === view && !run.intro && !run.arrival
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
		const hand = run.mode?.reach?.target.hand;
		const aimed = hand ? `${hand.x.toFixed(1)},${hand.y.toFixed(1)},${hand.z.toFixed(1)}` : '';
		if ((document.body.dataset['reachHand'] ?? '') !== aimed)
			document.body.dataset['reachHand'] = aimed;
	}
	// Scorch marks (#414): the jets just drawn scorch what they reach.
	scorchFrame(inCity, frozen || paused ? 0 : fxDt);
	// Wreck scorch (#788): where this frame's kills came down, on the same clock.
	wreckScorchFrame(inCity);
	// Bullet holes (#483): drawn on the same clock.
	holesFrame(inCity, frozen || paused ? 0 : fxDt);
	// Hop cracks (#804): on the same clock.
	cracksFrame(inCity, frozen || paused ? 0 : fxDt);
	{
		const on =
			ended === null &&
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
		!sensors ? null : lead ? game.mission.intruderTarget() : game.mission.markerTarget(run.mission)
	);
	// The pink note over each Zentraedi the song holds (#761), till it wakes.
	const noted = songNoteOn ? allFoes(run).filter(songNoted) : [];
	songMarks.update(
		ended !== null
			? []
			: noted.map((foe) =>
					game.project({
						x: foe.before.x + (foe.position.x - foe.before.x) * alpha,
						y: foe.before.y + (foe.position.y - foe.before.y) * alpha + SONG_NOTE_OVER,
						z: foe.before.z + (foe.position.z - foe.before.z) * alpha
					})
				)
	);
	const notesSaid = String(songMarks.shown());
	if (document.body.dataset['songNotes'] !== notesSaid)
		document.body.dataset['songNotes'] = notesSaid;
	// The ? or ! over its head (#449), while it is on screen; the note instead while the song holds it.
	const alertNow = lead && !noted.includes(lead) ? lead.roam?.alert : undefined;
	const glyph = alertNow ? alertGlyph(alertNow.state, alertNow.ms) : null;
	alertMark.update(
		glyph,
		glyph && leadAt ? game.project({ x: leadAt.x, y: leadAt.y + 13, z: leadAt.z }) : null
	);
	// Your Veritech while you are out (#451): under attack, or the spare up across the city.
	const machine =
		run.hangar && spareTuning && !run.death.mia
			? machineMark(!!run.foot, underAttack(run.hangar, run.clock, spareTuning), seekingSpare)
			: null;
	machineMarker.update(machine, machine ? game.project(pose.position) : null);
	// Minmei's disc and the stereo while you fly (#690): over their shops' billboards.
	// The targeting beacon too (#998), over where it lies or stands: every kind the radar always shows.
	const shopKit = (arrivalCity?.city ?? city)?.cassette ?? null;
	const shopSites = rules.cassette?.sites ?? null;
	const shopsShown = shopMarks(shopKit && shopSites ? run.cassette?.phase : null, {
		flying: caps.body === 'machine' && !run.autopilot,
		ended: ended !== null,
		beacon: rules.beacon ? (run.beacon?.phase ?? null) : null
	}).flatMap((kind) => {
		const at = kind === 'beacon' ? beaconPoint() : shopPoint(kind, shopSites!, shopKit!.boards());
		return at ? [{ kind, at: game.project(at) }] : [];
	});
	shopMarker.update(shopsShown);
	const shopsSaid = shopsShown.map((m) => m.kind).join(' ');
	if ((document.body.dataset['shopMarks'] ?? '') !== shopsSaid)
		document.body.dataset['shopMarks'] = shopsSaid;
	// The lock (#221) round the intruder, where it is drawn.
	const lockAt = launchable && sensors ? missileTarget(run) : null;
	// On a wave's escort (#447), where it is; on the lead, where it was drawn.
	const lockOnLead = !!lockAt && !!run.lead && lockAt === run.lead.position;
	lockReticle.update(
		lockAt
			? lockOnLead || !run.waves
				? game.mission.intruderTarget()
				: game.mission.project(lockAt)
			: null,
		launchable && sensors ? (missiles?.lock ?? null) : null,
		lockAt ? length(sub(lockAt, run.craft.position)) : null
	);
	miaScreen.update(down, input.device, retryDue());
	// The waves (#447): the pips while the run goes on, the stamp after the boss.
	const won = msSinceVictory(run.waves, rules.waves);
	victoryScreen.update(won, input.device, retryDue());
	waveHud.update(
		run.waves && rules.waves && ended === null && down === null && won === null
			? { count: rules.waves.lineup.length, index: run.waves.index, phase: run.waves.phase }
			: null
	);
	if (run.waves) {
		const standing = allFoes(run).filter((f) => leadAlive(f)).length;
		const said = `${run.waves.index}:${run.waves.phase}:${standing}`;
		if (document.body.dataset['wave'] !== said) document.body.dataset['wave'] = said;
	}
	ending.update(ended, input.device, run.doors, {
		arrives: run.arrives,
		cover: run.arrival ? arrivalCover(run.arrival) : 0,
		failed: arrivalFlow.failed
	});
	// The run's meters (#442): the bars while the run goes on; the shield's from its own state.
	meterHud.update(
		run.meters && ended === null && sensors
			? meterBars(
					run.meters,
					rules.shield ? shieldFraction(run.shield, fxClock, rules.shield) : 1,
					// Protoculture raises it for the run (#444).
					shieldCapacity(run.shield, rules.shield ?? shieldTuning)
				)
			: null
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
		reticle: reticleAt,
		worldReticle: reticleHow === 'world',
		guardian: !!rules.guardian,
		foot: !!run.foot,
		lift: !!run.foot && (footStage?.inCar ?? -1) >= 0,
		// Beside the damaged Veritech with a kit (#754): the hint says to hold the Use key.
		repair: !!run.foot && repairOffered,
		fighterKeys,
		// Something in hand (#918): the hint names the drop key.
		holding: !!run.foot && !!heldBy(run, rules),
		form: run.mode?.form,
		takeoff: takeoffHintOn && waitingOnBrakes(run.wheels),
		// The hint's time on a phone (#687) counts only while the HUD is up.
		hudShown:
			ended === null && !['title', 'deck', 'launch'].includes(document.body.dataset['intro'] ?? '')
	});
	// The raw delta, not the game's: a paused menu still draws frames (#167).
	fps.frame(engine.getDeltaTime());
});
window.addEventListener('resize', () => engine.resize());
