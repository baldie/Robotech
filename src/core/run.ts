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
import {
	ARRIVAL,
	controlWeight,
	createArrival,
	finishArrival,
	onRoute,
	stepArrival,
	type Arrival,
	type CeilingBreach
} from './arrival/arrival';
import type { Contact, Graze, GrazeTuning } from './collision/graze';
import {
	createShield,
	knockNose,
	shieldFraction,
	strikeShield,
	holdShield,
	refillStarts,
	watched,
	touchShield,
	raiseShield,
	lowerShield,
	restoreShield,
	type ShieldHit,
	type ShieldState,
	type ShieldTuning
} from './collision/shield';
import { stepGravity, type GravityTuning } from './flight/gravity';
import { raycast, type Box, type Shape } from './collision/proxy';
import { createGear, heightAbove, stepGear, type GearState, type GearTuning } from './gear/gear';
import { BOOST_THRUST, thrustTarget } from './exhaust/plume';
import type { stepGuardian } from './guardian/guardian';
import {
	createMode,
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
import { createIntro, stepIntro, type IntroState, type IntroTuning } from './intro/launch';
import { STEP_MS } from './loop';
import {
	coast,
	engageAutopilot,
	inBreachCone,
	stepAutopilot,
	type Autopilot,
	type AutopilotTuning
} from './mission/autopilot';
import type { Sdf1Layout } from './mission/breach';
import { doorsSealed } from './mission/doors';
import {
	createMission,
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
import type { IntruderAi } from './mission/tactics';
import { pointAt, type Path } from './mission/path';
import { entryLead } from './guide/entry';
import { createLead, LEAD_TIER, leadAlive, shootLead, stepLead, type Lead } from './guide/lead';
import { edgeTurn, type AimPoint, type Sight } from './gun/aim';
import { edgeTilt, relaxLook, stepLook, type LookTuning } from './guardian/look';
import { canKneel, coverFacing, inCover, stepCover, type CoverOffer } from './guardian/cover';
import { REACH_AT, reachLean, reachOffer, stepReach, type ReachTarget } from './guardian/reach';
import {
	carToLift,
	flightAt,
	liftedCar,
	liftHand,
	liftHeld,
	liftPhase,
	stepLift,
	stepThrown,
	throwVelocity,
	yawOf,
	type CarPose,
	type LetGo,
	type LiftState,
	type ThrownCar,
	type ThrowTuning
} from './guardian/throwCar';
import {
	cancelFlip,
	carToFlip,
	flippedAhead,
	flipSettled,
	shelteredFrom,
	shelters,
	type CarFlip,
	type FlipTuning
} from './guardian/flipCar';
import type { Placement } from './city/dressing';
import { clearLine, noises, type Noise } from './guide/alert';
import {
	beatEnds,
	beatOver,
	createCassette,
	cassetteOffer,
	cutsceneOn,
	hearsSong,
	holdPoint,
	shotEye,
	spellbound,
	stepHeld,
	stereoBlown,
	transfix,
	wake,
	wreckBuilding,
	type Cassette,
	type CassetteOffer,
	type CassetteTuning
} from './cassette/cassette';
import type { CassetteSites } from './cassette/sites';
import {
	createRepair,
	depotFell,
	holdRepair,
	repairOffer,
	spareRepair,
	takeToolkit,
	type Rack,
	type Repair,
	type RepairOffer,
	type RepairTuning
} from './depot/repair';
import { asWalker, INTRUDER_ROLE, type PodTuning } from './foes/pods';
import { startRoam, stepRoam, type Quarry, type RoamRules, type RoamShot } from './guide/roam';
import { createGun, gunReady, stepGun, type Aim, type GunState, type Shot } from './gun/gun';
import {
	createHealth,
	DAMAGE,
	hitMany,
	type Health,
	type HitEvent,
	type Tier
} from './combat/damage';
import {
	createMissiles,
	missilesReady,
	stepMissiles,
	type Burst,
	type MissileState
} from './missile/missile';
import { backblast as backblastOn, blastHits, blastKillsPilot } from './missile/dumbfire';
import {
	baseMeters,
	burnFuel,
	fillBar,
	fuelEmpty,
	gunCharged,
	loadBay,
	PROTOCULTURE_TICKS,
	raiseBars,
	lowerBars,
	salvoLoaded,
	spendRounds,
	spendSalvo,
	stepGunCharge,
	type Bay,
	type Meters,
	type MeterTuning
} from './meters/meters';
import {
	bayOf,
	reaches,
	SUPPLIES,
	supplyWanted,
	type Supply,
	type SupplyTuning
} from './meters/supplies';
import { SPAWN_POSITION, type SpawnPose } from './sdf1';
import type * as OnFootCode from './onfoot';
import type { FootIntent, FootSurroundings, Pilot, PilotTuning } from './onfoot';
import {
	createDeath,
	fireOnMachine,
	pilotKiller,
	type Kneeling,
	hullStruck,
	pilotKilled,
	type DeathState,
	type DeathTuning
} from './death/death';
import {
	createHangar,
	bayWithRunway,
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
	runwayHeading,
	stepRoll,
	TAKEOFF,
	type Wheels
} from './spare/takeoff';
import { seeded } from './breach/random';
import {
	createWaves,
	engaged,
	firstTier,
	NO_EVENTS,
	stepDrop,
	stepWaves,
	victorious,
	type WaveEvents,
	type Waves,
	type WaveTuning
} from './waves/waves';
import { clamp, dot, length, rotateVector, smoothstep, sub, type Vec3 } from './math';

export interface RunRules {
	readonly fly: FlightModel;
	/**
	 * Hull collision with the breach sealed, and with it open. The notch is solid
	 * until the intruder has gone in (#57 review).
	 */
	readonly hull: { readonly sealed: Graze; readonly open: Graze };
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
	/**
	 * Guardian mode (#218, #251, in the city): its tuning and what it
	 * stands on, and its step (guardian/guardian, loaded only when it is on).
	 * Absent or null: the craft is a fighter only, and the press does nothing.
	 */
	readonly guardian?: {
		readonly tuning: GuardianTuning;
		readonly ground: readonly Box[];
		readonly step: typeof stepGuardian;
		/**
		 * The gun pod's line (#220, guardian/view gunAim): from the street
		 * seat's eye, level, down the street; with the mouse's aim (#397), through
		 * the reticle. Tilted `tilt` radians up as the view is (#546). Absent: no gun.
		 */
		readonly aim?:
			((craft: FlightState, stand: number, point: AimPoint | null, tilt?: number) => Aim) | null;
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
	} | null;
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
	 * The fighter's missiles (#221): what stops them, the city's boxes or
	 * none in space. Absent or null: no missiles.
	 */
	readonly missiles?: { readonly boxes: readonly Box[] } | null;
	/**
	 * On foot (#222, in the city, with Guardian): the pilot gets out of
	 * Guardian or Battloid standing still and walks. Its tuning, what it walks
	 * on and into, and its code (core/onfoot, loaded with Guardian's). Absent
	 * or null: the pilot stays in.
	 */
	readonly foot?: {
		readonly tuning: PilotTuning;
		readonly world: FootSurroundings;
		readonly code: typeof OnFootCode;
	} | null;
	/**
	 * Death and the MIA stamp (#441, standard since #619, `?death=off`; the city
	 * only): with the shield down the hull takes the hits, on foot one hit
	 * kills. Absent or null: nothing dies, as before.
	 */
	readonly death?: DeathTuning | null;
	/**
	 * The run's meters (#442, standard since #619, `?meters=off`): fuel,
	 * counted salvos and the gun pod's charge (core/meters). Absent or null:
	 * no fuel, endless missiles, a gun that never runs dry.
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
	 * The battle pods (#448, standard since #619, `?pods=off`, core/foes/pods):
	 * the intruder and the wave fodder are battlepods that walk the streets.
	 * Absent or null: every foe the flying power armour, as before.
	 */
	readonly pods?: PodTuning | null;
	/**
	 * The supplies lying about the city (#443), with the meters only: `place`
	 * lays out a run's, new spots each time it is called (core/meters/supplies).
	 * Absent or null: none.
	 */
	readonly supplies?: {
		readonly place: () => readonly Supply[];
		readonly tuning?: SupplyTuning;
	} | null;
	/**
	 * The parked Veritech and its one spare (#451, standard since #619,
	 * `?spare=off`, with death): the intruder can find the parked machine and
	 * destroy it, and a spare rises from bay doors across the city. `bays` are
	 * where one can open (spare/bays bayCandidates), `seed` the run's pick.
	 * Absent or null: the parked machine takes nothing, as before.
	 */
	readonly spare?: {
		readonly tuning: SpareTuning;
		readonly bays: readonly Vec3[];
		readonly seed: number;
	} | null;
	/**
	 * Minmei's cassette (#450, standard since #623, `?cassette=off`; the
	 * city, on foot): where the record store and the stereo are, the roof
	 * height at a point on plan (the held cross over them), and the tuning.
	 * Absent or null: no cassette.
	 */
	readonly cassette?: {
		readonly sites: CassetteSites;
		readonly tops: (x: number, z: number) => number;
		readonly tuning: CassetteTuning;
	} | null;
	/**
	 * Repair (#446, Options > Experimental > Repair; the city, on foot): the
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
		readonly targets: (at: Vec3, radius: number) => readonly ReachTarget[];
	} | null;
	readonly repair?: {
		readonly racks: readonly Rack[];
		readonly tuning: RepairTuning;
	} | null;
	/**
	 * The city's parked cars (#704, core/city/dressing parkedCars), which a
	 * Battloid flips onto their sides for cover (guardian/flipCar). Absent or
	 * null (`?flipcar=off`, or no city): no car is ever flipped.
	 */
	readonly cars?: {
		readonly placements: readonly Placement[];
		readonly tuning: FlipTuning;
	} | null;
	/**
	 * A Battloid picks up a car and throws it (#702, guardian/throwCar): the
	 * city's parked cars (the same list as `cars`, by index), and which are
	 * whole still (not dented, burnt out or knocked over). Absent or null
	 * (Options > Experimental off, or no city): no car is ever picked up.
	 */
	readonly lift?: {
		readonly cars: readonly Placement[];
		readonly tuning: ThrowTuning;
		readonly whole?: (car: number) => boolean;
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
	/** The shield, the player's health (#227): read it with shieldFraction at `clock`. */
	readonly shield: ShieldState;
	/** Simulated time since the run began, ms: the shield's clock. Stops when the run is suspended. */
	readonly clock: number;
	/** The intruder leading the way in (#226); null in any run without it. */
	readonly lead: Lead | null;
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
	/**
	 * The pilot out of the machine (#222); null while they are in it. The
	 * machine stays parked in its form (`mode`) and is still the craft.
	 */
	readonly foot: Pilot | null;
	/**
	 * The cars flipped this run, or being flipped (#704, guardian/flipCar),
	 * and the one the machine is flipping now. Absent: none.
	 */
	readonly flips?: readonly CarFlip[];
	readonly flipping?: number | null;
	/**
	 * The cars a Battloid has let go of this run (#702, guardian/throwCar):
	 * in the air, or come down where they lie. Absent: none.
	 */
	readonly thrown?: readonly ThrownCar[];
	/** The pilot a step back, to draw them between steps. */
	readonly footBefore: Pilot | null;
	/**
	 * What the player made heard on the last step (#449, guide/alert), for the
	 * city intruder's ears; absent unless its rules hear.
	 */
	readonly noise?: readonly Noise[];
	/**
	 * Hull hits and MIA (#441, core/death). Once `death.mia` is set the run
	 * is frozen on the killing blow: only its clock moves, for the MIA screen.
	 */
	readonly death: DeathState;
	/** Fuel, salvos and the gun pod's charge (#442); null with the meters off. */
	readonly meters: Meters | null;
	/**
	 * The waves (#447): which is on, the quiet between, and the wave's foes
	 * beyond `lead`. Null with them off, or in a run without the city's intruder.
	 */
	readonly waves: Waves | null;
	/** The supplies still lying about the city this run (#443); null without them. */
	readonly supplies: readonly Supply[] | null;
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
	/**
	 * The spare on its wheels in the street (#674, spare/takeoff): a Fighter,
	 * gear down, until it lifts off or transforms. Absent or null otherwise.
	 */
	readonly wheels?: Wheels | null;
}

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
	 * The look's tilt from a stick (#546, the pad's right stick in Guardian
	 * and Battloid), -1..1, up positive; held, not consumed. Absent reads as none.
	 */
	look?(): number;
	/** The missiles' press (#221), consumed; absent reads as never pressed. */
	missile?(): boolean;
	/** Get out or back in (#222), consumed; absent reads as never pressed. */
	exit?(): boolean;
	/** The same button held down now (#446: hold to repair), not consumed; absent reads as never held. */
	exitHeld?(): boolean;
	/** The on-foot stick and look this step (#222), consumed; absent stands still. */
	foot?(): FootIntent;
}

export interface RunStep {
	readonly run: Run;
	/** The hull contact this step made, if any. */
	readonly contact: Contact | null;
	/**
	 * The shield hit that contact fired, if any (debounced: a scrape fires one
	 * every 250 ms). `down` means it landed with the shield down, hard.
	 */
	readonly hit: ShieldHit | null;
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
		readonly events: readonly HitEvent[];
		/** Where the foe the rounds brought down was (#447: which one, in a wave). */
		readonly killedAt?: Vec3;
	};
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
		/** Where the foe they brought down was (#447). */
		readonly killedAt?: Vec3;
		/** Where every foe they brought down was, a dumbfire's blast taking several (#788). */
		readonly downed?: readonly Vec3[];
	};
	/**
	 * The city intruder's fire this step (#411): its rounds and shells, for the
	 * tracers and the street hit, and the shells that burst.
	 */
	readonly intruderFire?: { readonly shots: readonly RoamShot[]; readonly blasts: readonly Vec3[] };
	/**
	 * Where each city foe that started a sharp turn this step is (#482,
	 * guide/creak): the lead and the wave's escorts, for the actuator.
	 */
	readonly foeTurns?: readonly Vec3[];
	/** Where each walking pod's foot came down this step, or it landed (#448): for its footfall. */
	readonly foeSteps?: readonly Vec3[];
	/** Where each walking pod pushed off into a jump this step (#728): for its thrusters. */
	readonly foeJumps?: readonly Vec3[];
	/** The city intruder went up an alert state this step (#449): heard you, or spotted you. */
	readonly alerted?: 'heard' | 'spotted';
	/** The supplies picked up this step (#443), each already in its bar. */
	readonly supplied?: readonly Supply[];
	/** On foot this step (#222): got out, got back in, a footfall. */
	readonly foot?: {
		readonly exited: boolean;
		readonly boarded: boolean;
		readonly footfall: boolean;
		/** It landed from a jump or a fall this fast (m/s down) (#416); absent for none. */
		readonly landed?: number;
		/** It pushed off the ground this step (#757, #416): the jump's sound; absent for none. */
		readonly jumped?: true;
	};
	/** The shield started to refill this step (#692): out of the fight, its cue. */
	readonly recharge?: true;
	/** Death this step (#441): a hit landed on the bare hull, and whether it was the killing blow. */
	readonly death?: { readonly hull: boolean; readonly mia: boolean };
	/**
	 * The parked Veritech this step (#451): the intruder fired on it, a round
	 * or shell hit it, or it was destroyed (`lost`: where; the spare's bay
	 * opens in `run.hangar` unless that was the last machine, and MIA).
	 */
	readonly parked?: {
		readonly fired: boolean;
		readonly hit: boolean;
		readonly lost: Vec3 | null;
	};
	/** The waves this step (#447): the rumble, the breach, a wave cleared, the win. */
	readonly waves?: WaveEvents;
	/** Minmei's cassette this step (#450): taken from the shelf, put on, or the stereo destroyed. */
	readonly cassette?: {
		readonly taken: boolean;
		readonly played: boolean;
		readonly silenced: boolean;
	};
	/** Repair this step (#446): a toolkit taken from a rack, or the hull repaired. */
	readonly repair?: { readonly taken: boolean; readonly repaired: boolean };
	/**
	 * A Battloid's hand closed on a pickup this step (#701, guardian/reach):
	 * the tape is taken here (`cassette`); protoculture is the city's to
	 * collect (main.ts, core/onfoot/protoculture `take`).
	 */
	readonly reached?: ReachTarget;
	/**
	 * Cars thrown this step (#702, guardian/throwCar): one let go (thrown, or
	 * dropped by a cancel), those that struck a foe and what the strike did,
	 * and those that came down, where.
	 */
	readonly hurled?: {
		readonly letGo: boolean;
		readonly struck: readonly Vec3[];
		readonly events: readonly HitEvent[];
		readonly killedAt?: Vec3;
		readonly landed: readonly { readonly car: number; readonly pose: CarPose }[];
	};
}

/**
 * `'deck'` is the instant replay: it skips the title. `'arrival'` (#215) comes
 * down into the city through `rules.arrival`, at `entrySpeed`, the speed the
 * craft crossed the breach at; it has no intro. `'chase'` (#392) is the same
 * with the descent over.
 */
export function createRun(
	rules: RunRules,
	from: 'title' | 'deck' | 'arrival' | 'chase',
	entrySpeed = 0
): Run {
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
	const stood = !!rules.spawn?.stood && !!rules.guardian && !arriving && !intro;
	const craft = arriving?.craft ??
		intro?.craft ?? {
			position: { ...(rules.spawn?.position ?? SPAWN_POSITION) },
			orientation: { ...(rules.spawn?.orientation ?? { x: 0, y: 0, z: 0, w: 1 }) },
			// A capture pose stood as a Battloid (#701) starts still.
			speed: stood ? 0 : (minSpeed + maxSpeed) / 2
		};
	const mission = createMission(rules.missionStart, rules.ship);
	// The waves (#447) need the city's intruder: it is the first wave.
	const waving = !!rules.waves && !!arriving && !!rules.lead && !!rules.arrival;
	const gear = rules.gear
		? createGear(
				craft.speed,
				heightAbove(gearGround(mission, rules.gear.ground), craft.position),
				rules.gear.tuning
			)
		: null;
	return {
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
		mode: rules.guardian
			? stood
				? { ...createMode(), form: 'battloid', progress: 1, stand: 1, grounded: true }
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
								waving ? firstTier(rules.waves!) : undefined
							),
							waving ? rules.waves! : null
						),
						rules.pods
					)
				: null,
		gun: rules.guardian?.aim ? createGun() : null,
		missiles: rules.missiles ? createMissiles() : null,
		intruderHealth: createHealth(LEAD_TIER),
		foot: null,
		footBefore: null,
		death: createDeath(),
		// Every run starts at the base bars (#442), a retry too (#441).
		meters: rules.meters ? baseMeters(rules.meters) : null,
		// Every run starts at the first wave, a retry too.
		waves: waving ? createWaves(rules.waves!) : null,
		// Supplies move every run (#443): laid out afresh, a retry too.
		supplies: rules.meters && rules.supplies ? laidOut(rules) : null,
		// A spare in the bays every run (#451), a retry too.
		hangar: rules.spare && rules.death ? createHangar(rules.spare.tuning) : null,
		// The tape back on its shelf every run (#450), a retry too.
		...(rules.cassette ? { cassette: createCassette() } : {}),
		// No toolkit, and every depot standing, every run (#446), a retry too.
		...(rules.repair ? { repair: createRepair() } : {})
	};
}

/** This run's supplies: none for a shield there is not (`?shield=off`). */
function laidOut(rules: RunRules): readonly Supply[] {
	const all = rules.supplies!.place();
	return rules.shield ? all : all.filter((s) => s.kind !== 'shield');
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
	tier: Tier | undefined
): Lead {
	if (from !== 'arrival' || !rules.roam) return createLead(rules.lead!, arrival, tier);
	return entryLead(rules.roam, pointAt(arrival.path, arrival.path.total), tier);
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

/** The hull the run collides with in this phase: the gear measures height over it. */
function gearGround(
	mission: MissionState,
	ground: { readonly sealed: readonly Box[]; readonly open: readonly Box[] }
): readonly Box[] {
	return breachOpen(mission) ? ground.open : ground.sealed;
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
	mode: ModeState | null = null
): GearState | null {
	if (!gear || !rules.gear || !flying(mission)) return gear;
	// Away while Guardian's legs are down (#218): it stands on its feet. Over
	// the gear's own cycle, as if far above anything (#252 review).
	if (grounded(mode)) return stepGear(gear, craft.speed, Infinity, STEP_MS, rules.gear.tuning);
	const height = heightAbove(gearGround(mission, rules.gear.ground), craft.position);
	return stepGear(gear, craft.speed, height, STEP_MS, rules.gear.tuning);
}

const onRails = (run: Run) => run.intro !== null && run.intro.phase !== 'flight';
/** Flight and collision freeze with the run, so a craft on the hull cannot shake through the ending. */
const flying = (mission: MissionState) => mission.phase !== 'ended';
const breachOpen = (mission: MissionState) => mission.phase === 'entry' || mission.opened;

export function stepRun(run: Run, input: RunInput, rules: RunRules): RunStep {
	// MIA (#441), or the victory stamp down (#447): the world holds still.
	if (run.death.mia || victorious(run.waves, rules.waves))
		return { run: frozen(run, input), contact: null, hit: null };
	const sight = input.aim?.() ?? null;
	const body = looked(stepBody(run, input, rules, sight), input, rules, sight);
	const led = body.run.lead && rules.lead ? stepIntruder(body, rules.lead, rules) : body;
	const step = stepEscorts(led, rules);
	const done = advanceWaves(
		scavenge(
			backblast(
				reckon(launch(hurl(fire(step, input, rules, sight), rules), input, rules), rules),
				rules
			),
			rules
		),
		rules
	);
	const calmed = steady(done, rules);
	const sung = rules.cassette ? song(calmed, rules.cassette) : calmed;
	return rules.roam?.alert ? { ...sung, run: { ...sung.run, noise: racket(sung, rules) } } : sung;
}

type CassetteRules = NonNullable<RunRules['cassette']>;

/**
 * A building came down (#454): with the stereo's, the song cuts out
 * (core/cassette wreckBuilding), as a blast beside it would. Either shop's
 * before the song is played (#531): there will be none this run.
 */
export function buildingFell(run: Run, rules: RunRules, building: number): Run {
	// A depot's rack goes with it, for the run (#446).
	const r = run.repair;
	const racks = rules.repair?.racks;
	if (r && racks) {
		const fallen = depotFell(r, racks, building);
		if (fallen !== r) run = { ...run, repair: fallen };
	}
	const c = run.cassette;
	const sites = rules.cassette?.sites;
	if (!c || !sites) return run;
	const next = wreckBuilding(c, sites, building);
	if (next === c) return run;
	return c.phase === 'playing' ? silenceStereo(run) : { ...run, cassette: next };
}

/**
 * The stereo destroyed (#450): beside a Zentraedi blowing up, by a dumbfire,
 * or with its building (core/cassette wreckBuilding). The song cuts out and
 * every Zentraedi it held wakes; a boss still reeling reels on.
 */
export function silenceStereo(run: Run): Run {
	if (run.cassette?.phase !== 'playing') return run;
	const freed = (foe: Lead | null) => (foe?.transfix?.state === 'held' ? wake(foe) : foe);
	return {
		...run,
		cassette: { ...run.cassette, phase: 'silent' },
		lead: freed(run.lead),
		waves: run.waves && { ...run.waves, escorts: run.waves.escorts.map((e) => freed(e)!) }
	};
}

/**
 * Minmei's song (#450), last: the stereo destroyed by what blew up beside it
 * this step (the song cuts out, and every held Zentraedi wakes); else, while
 * it plays and once it has played alone its beat (#748), every Zentraedi in
 * earshot not yet held, or woken, is held. The step the beat ends, the
 * nearest held is the cutscene's.
 */
function song(step: RunStep, rules: CassetteRules): RunStep {
	const { run } = step;
	const c = run.cassette;
	if (!c || c.phase !== 'playing') return step;
	const { sites, tuning } = rules;
	const stereo = sites.stereo.at;
	const killed = [step.gun?.killedAt, step.missiles?.killedAt].filter((k): k is Vec3 => !!k);
	const dumbs = (step.missiles?.bursts ?? []).filter((b) => b.dumb).map((b) => b.at);
	const event = step.cassette ?? { taken: false, played: false, silenced: false };
	if (stereoBlown(stereo, killed, dumbs, tuning))
		return { ...step, run: silenceStereo(run), cassette: { ...event, silenced: true } };
	// The song plays alone for its beat first (#748): nobody notices it yet.
	if (!beatOver(c, run.clock, tuning)) return step;
	const take = (foe: Lead | null, slot: number): Lead | null => {
		if (!foe || foe.transfix || foe.drop || !engaged(foe)) return foe;
		if (!hearsSong(foe.position, sites, tuning)) return foe;
		return transfix(foe, holdPoint(sites, slot, tuning), rules.tops, tuning);
	};
	const lead = take(run.lead, 0);
	const escorts = run.waves?.escorts.map((e, k) => take(e, k + 1)!) ?? null;
	let cassette = c;
	if (beatEnds(c, run.clock, STEP_MS, tuning)) {
		// The cutscene's: the nearest the song took, the step its beat ends.
		const all = [lead, ...(escorts ?? [])];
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
		if (best >= 0) cassette = { ...c, shot: { foe: best, eye: shotEye(all[best]!, tuning) } };
	}
	if (lead === run.lead && !escorts?.some((e, k) => e !== run.waves!.escorts[k]) && cassette === c)
		return step;
	return {
		...step,
		run: {
			...run,
			lead,
			cassette,
			waves: run.waves && escorts ? { ...run.waves, escorts } : run.waves
		}
	};
}

/**
 * A Zentraedi in the song's hold, stepped (#450): held, or the boss reeling.
 * A boss that shakes it off comes back angrier: it has you, and its guns are cool.
 */
function held(foe: Lead, rules: RunRules, quarry: Quarry): Lead {
	const c = rules.cassette!;
	const out = stepHeld(foe, c.sites.stereo.at, STEP_MS, c.tuning);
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
 * The context press on foot (#450, the Get out slot): takes the tape (its
 * tick on every bar, #444) or puts it on (the tick spent).
 */
function useTape(step: RunStep, offer: CassetteOffer, rules: RunRules): RunStep {
	const { run } = step;
	if (!offer || !run.cassette) return step;
	if (offer === 'take') {
		const carried = collectProtoculture(
			{ ...run, cassette: { ...run.cassette, phase: 'carried' } },
			rules
		);
		return { ...step, run: carried, cassette: { taken: true, played: false, silenced: false } };
	}
	const playing = spendProtoculture(
		{ ...run, cassette: { ...run.cassette, phase: 'playing', playedAt: run.clock } },
		rules
	);
	return { ...step, run: playing, cassette: { taken: false, played: true, silenced: false } };
}

/** What the context button does for repair now (#446): take a toolkit, hold to repair, or nothing. */
export function repairNow(run: Run, rules: RunRules): RepairOffer {
	const r = rules.repair;
	if (!r || !run.repair || run.death.mia) return null;
	return repairOffer(
		run.repair,
		r.racks,
		run.foot?.position ?? null,
		run.craft.position,
		run.death.hits,
		r.tuning
	);
}

/**
 * The context button on foot for repair (#446): a press at a rack takes a
 * toolkit; held beside the damaged Veritech the radial fills, and full, the
 * toolkit is spent and every hull hit is gone (the #441 warnings with them).
 */
function useRepair(
	step: RunStep,
	fix: RepairOffer,
	pressed: boolean,
	holding: boolean,
	rules: RunRules
): RunStep {
	const { run } = step;
	const r = run.repair;
	if (!r || !rules.repair) return step;
	if (fix === 'kit') {
		if (!pressed) return step;
		return {
			...step,
			run: { ...run, repair: takeToolkit(r) },
			repair: { taken: true, repaired: false }
		};
	}
	const held = holdRepair(r, fix, holding, STEP_MS, rules.repair.tuning);
	if (held.repair === r) return step;
	if (!held.done) return { ...step, run: { ...run, repair: held.repair } };
	return {
		...step,
		run: { ...run, repair: held.repair, death: { ...run.death, hits: 0, hitAt: -Infinity } },
		repair: { taken: false, repaired: true }
	};
}

/** What the player made heard this step (#449): the pilot, or the machine and its weapons. */
function racket(step: RunStep, rules: RunRules): Noise[] {
	const { run } = step;
	const legs = !!run.mode && run.mode.progress >= 1;
	return noises(
		{
			position: run.foot ? run.foot.position : run.craft.position,
			afoot: !!run.foot,
			legs,
			boost: run.boost,
			stride: !!step.guardian?.footfall,
			landed: step.guardian?.landed ?? null,
			footLanded: step.foot?.landed ?? null,
			rounds: step.gun?.shots.filter((s) => s.lands !== 'none').map((s) => s.to) ?? [],
			launched: step.missiles?.launched ?? 0,
			bursts: step.missiles?.bursts.map((b) => b.at) ?? []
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
	const quarry = quarryOf(run, rules.spare?.tuning, runShelters(run, rules));
	const shots: RoamShot[] = [...(step.intruderFire?.shots ?? [])];
	const blasts: Vec3[] = [...(step.intruderFire?.blasts ?? [])];
	const turns: Vec3[] = [...(step.foeTurns ?? [])];
	const steps: Vec3[] = [...(step.foeSteps ?? [])];
	const jumps: Vec3[] = [...(step.foeJumps ?? [])];
	let onParked = false;
	const escorts = run.waves.escorts.map((foe, k) => {
		const moved = stepFoe(foe, rules, quarry, run.waves!.index * 8 + k + 1);
		shots.push(...moved.shots);
		blasts.push(...moved.blasts);
		if (moved.creaked) turns.push(moved.lead.position);
		if (moved.stepped) steps.push(moved.lead.position);
		if (moved.jumped) jumps.push(moved.lead.position);
		onParked ||= !!moved.onParked;
		return moved.lead;
	});
	return firedOnParked(
		{
			...step,
			run: { ...run, waves: { ...run.waves, escorts } },
			...(shots.length || blasts.length ? { intruderFire: { shots, blasts } } : {}),
			...(turns.length ? { foeTurns: turns } : {}),
			...(steps.length ? { foeSteps: steps } : {}),
			...(jumps.length ? { foeJumps: jumps } : {})
		},
		onParked
	);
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

/** One wave foe's step: its fall through the ceiling, then loose in the city (`salt` sets it apart). */
function stepFoe(
	foe: Lead,
	rules: RunRules,
	quarry: Quarry,
	salt: number
): {
	lead: Lead;
	shots: readonly RoamShot[];
	blasts: readonly Vec3[];
	onParked?: boolean;
	creaked?: boolean;
	stepped?: 'step' | 'land' | null;
	jumped?: boolean;
	raised?: RunStep['alerted'] | null;
} {
	if (foe.drop) {
		const lead = stepDrop(foe, STEP_MS, rules.waves!);
		// Levelled out under the hole: it takes to the streets.
		const loose =
			!lead.drop && rules.roam ? asWalker(startRoam(lead, rules.roam, salt), rules.pods) : lead;
		return { lead: loose, shots: [], blasts: [] };
	}
	if (spellbound(foe) && rules.cassette && leadAlive(foe))
		return { lead: held(foe, rules, quarry), shots: [], blasts: [] };
	if (!foe.roam || !rules.roam || !leadAlive(foe))
		return { lead: { ...foe, before: foe.position, moving: false }, shots: [], blasts: [] };
	return stepRoam(foe, rules.roam, quarry, STEP_MS);
}

/** The waves (#447), last of all: a cleared wave, the quiet, the breach, the win. */
function advanceWaves(step: RunStep, rules: RunRules): RunStep {
	const { run } = step;
	if (!run.waves || !rules.waves || !rules.arrival || run.death.mia) return step;
	const out = stepWaves(run.waves, run.lead, rules.arrival, STEP_MS, rules.waves);
	return {
		...step,
		run: { ...run, waves: out.waves, lead: out.lead },
		...(out.events === NO_EVENTS ? {} : { waves: out.events })
	};
}

/**
 * The foes the player can aim at (#447): the lead, then the wave's escorts.
 * Without waves, just the lead. Down ones, and those still above the ceiling, are null.
 */
function foesOf(run: Run): readonly (Lead | null)[] {
	return [run.lead, ...(run.waves?.escorts ?? [])].map((foe) => (engaged(foe) ? foe : null));
}

/**
 * Which foe a weapon pointed from `origin` along `direction` is on: the one
 * nearest its line, by angle. An index into foesOf, or null for none.
 */
function pickFoe(run: Run, origin: Vec3, direction: Vec3): number | null {
	let best: number | null = null;
	let bestCos = -Infinity;
	foesOf(run).forEach((foe, i) => {
		if (!foe) return;
		const to = sub(foe.position, origin);
		const d = length(to);
		const cos = d > 1e-6 ? dot(to, direction) / d : 1;
		if (cos > bestCos) {
			bestCos = cos;
			best = i;
		}
	});
	return best;
}

/** `hits` of `damage` on foe `i` (foesOf): the run after, what they did, and where it was. */
function hitFoe(
	run: Run,
	i: number,
	hits: number,
	damage: number
): { run: Run; events: readonly HitEvent[]; at: Vec3 } {
	// A hit wakes the one hit from Minmei's song (#450; open question 3, a guess); a boss reels on.
	const roused = (foe: Lead) => (hits > 0 && foe.transfix?.state === 'held' ? wake(foe) : foe);
	if (i === 0) {
		const shot = shootLead(roused(run.lead!), hits, damage);
		return {
			run: shot.lead === run.lead ? run : { ...run, lead: shot.lead },
			events: shot.events,
			at: shot.lead.position
		};
	}
	const waves = run.waves!;
	const foe = waves.escorts[i - 1]!;
	const shot = shootLead(roused(foe), hits, damage);
	const escorts = waves.escorts.map((e, k) => (k === i - 1 ? shot.lead : e));
	return {
		run: shot.lead === foe ? run : { ...run, waves: { ...waves, escorts } },
		events: shot.events,
		at: foe.position
	};
}

const forwardOf = (craft: FlightState) => rotateVector(craft.orientation, { x: 0, y: 0, z: 1 });

/**
 * MIA (#441): the run holds on the killing blow. Every press is read and
 * dropped, so none banks up into the retry; only the clock moves.
 */
function frozen(run: Run, input: RunInput): Run {
	input.launch();
	input.intent();
	input.transform?.();
	input.hold?.();
	input.battloid?.();
	input.fire?.();
	input.aim?.();
	input.missile?.();
	input.exit?.();
	input.foot?.();
	const lead = run.lead && { ...run.lead, before: run.lead.position };
	return {
		...run,
		craftBefore: run.craft,
		missionBefore: run.mission,
		footBefore: run.foot,
		lead,
		// The victory stamp's clock (#447) runs on under it, as the MIA screen's does.
		waves: heldWaves(
			run.waves?.phase === 'won'
				? { ...run.waves, phaseMs: run.waves.phaseMs + STEP_MS }
				: run.waves
		),
		roll: 0,
		yaw: 0,
		boost: false,
		clock: run.clock + STEP_MS
	};
}

/**
 * What hurt the player this step (#441), once everything has moved: a graze
 * with the shield down, and the city intruder's fire. On the machine its fire
 * drains the shield first, and only a hit with it down reaches the hull; on
 * foot one hit is MIA. Out of the machine, the parked one takes nothing yet
 * (#451).
 */
function reckon(step: RunStep, rules: RunRules): RunStep {
	const tuning = rules.death;
	if (!tuning) return step;
	let { run, hit } = step;
	let death = run.death;
	if (hit?.down) death = hullStruck(death, run.clock, run.craft.position, tuning);
	const shots = step.intruderFire?.shots ?? [];
	const blasts = step.intruderFire?.blasts ?? [];
	let parked = step.parked ?? null;
	if (run.foot) {
		const killer = pilotKiller(shots, blasts, run.foot.position, tuning);
		if (killer)
			death = pilotKilled(
				death,
				run.clock,
				run.foot.position,
				killer.from ?? nearestFoe(run, run.foot.position)
			);
		else if (run.hangar && !untouched(run.hangar) && (shots.length || blasts.length)) {
			// The parked Veritech (#451); never the spare before it is first boarded (#674): its shield, then its hull, as if the pilot were in it.
			const blow = fireOnMachine(shots, blasts, run.craft.position, tuning);
			if (blow.damage > 0 && blow.from) {
				let down = true;
				if (rules.shield) {
					const struck = strikeShield(
						run.shield,
						{
							strength: Math.min(1, 0.4 + blow.damage / 2),
							direction: blow.from,
							damage: blow.damage,
							range: blow.range
						},
						run.clock,
						rules.shield
					);
					run = { ...run, shield: struck.shield };
					down = struck.hit.down;
				}
				let lost: Vec3 | null = null;
				if (down) {
					const struck = hullStruck(
						death,
						run.clock,
						run.craft.position,
						tuning,
						blow.source ?? nearestFoe(run, run.craft.position)
					);
					if (struck.mia && !death.mia) {
						lost = { ...run.craft.position };
						const spare = (run.hangar?.spares ?? 0) > 0 ? spareUp(run, lost, rules) : null;
						// The spare rises; with none left (or nowhere for it), the run ends.
						if (spare) {
							run = spare;
							death = spare.death;
						} else death = struck;
					} else death = struck;
				}
				parked = { fired: parked?.fired ?? false, hit: true, lost };
			}
		}
	} else if (shots.length || blasts.length) {
		const blow = fireOnMachine(shots, blasts, run.craft.position, tuning, kneeling(run, rules));
		if (blow.damage > 0 && blow.from) {
			let down = true;
			if (rules.shield) {
				const struck = strikeShield(
					run.shield,
					{
						strength: Math.min(1, 0.4 + blow.damage / 2),
						direction: blow.from,
						damage: blow.damage,
						range: blow.range
					},
					run.clock,
					rules.shield
				);
				run = { ...run, shield: struck.shield };
				hit ??= struck.hit;
				down = struck.hit.down;
			}
			if (down)
				death = hullStruck(
					death,
					run.clock,
					run.craft.position,
					tuning,
					blow.source ?? nearestFoe(run, run.craft.position)
				);
		}
	}
	if (death === run.death && hit === step.hit && run === step.run) return step;
	const hull = death.hits > run.death.hits;
	const mia = !!death.mia && !run.death.mia;
	return {
		...step,
		run: { ...run, death },
		hit,
		...(hull || mia ? { death: { hull, mia } } : {}),
		...(parked ? { parked } : {})
	};
}

/**
 * The nearest live intruder to `at` (#771): where a shell's gun was, since a
 * burst only says where it landed.
 */
function nearestFoe(run: Run, at: Vec3): Vec3 | null {
	let best: Vec3 | null = null;
	let bestD = Infinity;
	for (const foe of [run.lead, ...(run.waves?.escorts ?? [])]) {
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
	// Behind a car it flipped (#704): its shelter stops what crosses it on the way in.
	const behind = runShelters(run, rules);
	return {
		clear: (from) => (!world || clearLine(world, from, body)) && !shelteredFrom(behind, from, body),
		...(behind.length ? { behind: (from: Vec3) => shelteredFrom(behind, from, body) } : {})
	};
}

/** Where the intruder aims at a parked Veritech (#451): this far under its middle, on its legs. */
const PARKED_AIM_DROP = 4;

/**
 * The parked Veritech destroyed at `lost` with a spare left (#451): the bay
 * doors open across the city and the spare comes up them (`raiseSpare`).
 * Null if the city has nowhere for a bay.
 */
function spareUp(run: Run, lost: Vec3, rules: RunRules): Run | null {
	const spare = rules.spare;
	const guardian = rules.guardian;
	if (!spare || !guardian || !run.hangar || !run.mode) return null;
	const rnd = seeded((spare.seed ^ Math.floor(run.clock)) >>> 0);
	const intruder = leadAlive(run.lead) ? run.lead.position : null;
	const at = bayWithRunway(spare.bays, lost, intruder, rnd, guardian.ground, spare.tuning);
	if (!at) return null;
	// The street's top under the bay: a step up from below finds it.
	const probe = { x: at.x, y: at.y + 3, z: at.z };
	const drop = heightAbove(guardian.ground, probe);
	const top = Number.isFinite(drop) ? probe.y - drop : at.y;
	return raiseSpare(run, { x: at.x, y: top, z: at.z }, run.clock, lost, rules);
}

/** The pivot's height over the street of the machine waiting at a bay: on its wheels, or its feet. */
function standHeight(run: Run, rules: RunRules): number {
	return run.wheels ? TAKEOFF.rideHeight : (rules.guardian?.tuning.parkFootHeight ?? 0);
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
		meters: run.meters && rules.meters ? spareMeters(run.meters, rules.meters) : run.meters,
		// Nearly empty (David): no toolkit comes up with it (#446).
		...(run.repair ? { repair: spareRepair(run.repair) } : {}),
		hangar: {
			spares: run.hangar.spares - 1,
			bay,
			wreck: lost ? { at: lost, atMs } : run.hangar.wreck,
			firedAt: -Infinity,
			...(waits ? { untouched: true } : {})
		}
	};
}

/**
 * The spare on its wheels this step (#674, spare/takeoff): held where it is
 * while the pilot is out, else the roll; the canopy swings open or shut.
 */
function onWheels(
	mode: ModeState,
	craft: FlightState,
	wheels: Wheels,
	intent: InputIntent,
	out: boolean,
	guardian: NonNullable<RunRules['guardian']>
): {
	step: { mode: ModeState; craft: FlightState; footfall: false; landed: null };
	wheels: Wheels;
	airborne: boolean;
} {
	const street = craft.position.y - TAKEOFF.rideHeight;
	const roll = out
		? null
		: stepRoll(craft, wheels, intent, STEP_MS, blockedOver(guardian.ground, street));
	const swing = (out ? STEP_MS : -STEP_MS) / 1000 / guardian.tuning.canopySeconds;
	return {
		step: {
			mode: { ...mode, grounded: false, canopy: clamp(mode.canopy + swing, 0, 1) },
			craft: roll ? roll.craft : { ...craft, speed: 0 },
			footfall: false,
			landed: null
		},
		wheels: roll?.wheels ?? wheels,
		airborne: roll?.airborne ?? false
	};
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
 * A dumbfire caught the player in its blast (#445, David: "can hurt you if you
 * fire it too close"). On the machine it drains the shield by how near it
 * burst, and point blank (`throughRadius`) or with the shield already down it
 * reaches the hull too; on foot, inside `footRadius`, the pilot is killed.
 * The shield takes it whenever there is one; the hull and the pilot only with
 * death on (#441), as the intruder's own fire.
 */
function backblast(step: RunStep, rules: RunRules): RunStep {
	const blasts = step.missiles?.bursts.filter((b) => b.dumb) ?? [];
	if (!blasts.length) return step;
	let { run, hit } = step;
	let death = run.death;
	const tuning = rules.death;
	for (const { at } of blasts) {
		if (run.foot) {
			if (tuning && blastKillsPilot(at, run.foot.position))
				death = pilotKilled(death, run.clock, run.foot.position);
			continue;
		}
		const blow = backblastOn(at, run.craft.position);
		if (!blow) continue;
		let hull = blow.through;
		if (rules.shield) {
			const struck = strikeShield(
				run.shield,
				{ strength: Math.min(1, 0.5 + blow.damage / 4), direction: blow.from, damage: blow.damage },
				run.clock,
				rules.shield
			);
			run = { ...run, shield: struck.shield };
			hit = struck.hit;
			hull ||= struck.hit.down;
		} else hull = true;
		if (hull && tuning) death = hullStruck(death, run.clock, run.craft.position, tuning);
	}
	if (death === run.death && hit === step.hit && run === step.run) return step;
	const hull = death.hits > step.run.death.hits;
	const mia = !!death.mia && !step.run.death.mia;
	const was = step.death;
	return {
		...step,
		run: { ...run, death },
		hit,
		...(hull || mia || was ? { death: { hull: hull || !!was?.hull, mia: mia || !!was?.mia } } : {})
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
	const recharge = refillStarts(run.shield, run.clock - STEP_MS, run.clock, tuning);
	if (run === step.run && !recharge) return step;
	return { ...step, run, ...(recharge ? { recharge: true as const } : {}) };
}

/**
 * The supplies (#443), after everything has moved: the pilot on foot, or
 * the machine on its legs, takes one within reach whose bar is short of
 * full. It fills that bar, never past its max, and is gone for the run.
 * Never from the fighter, and never once the run has ended.
 */
function scavenge(step: RunStep, rules: RunRules): RunStep {
	const { run } = step;
	if (
		!run.supplies?.length ||
		!run.meters ||
		!rules.supplies ||
		!flying(run.mission) ||
		run.death.mia
	)
		return step;
	const afoot = !!run.foot;
	if (!afoot && !grounded(run.mode)) return step;
	const at = run.foot?.position ?? run.craft.position;
	const tuning = rules.supplies.tuning ?? SUPPLIES;
	let { meters, shield } = run;
	let taken: Supply[] | null = null;
	for (const s of run.supplies) {
		if (!reaches(s, at, afoot, tuning)) continue;
		const charge = rules.shield ? shieldFraction(shield, run.clock, rules.shield) : 1;
		if (!supplyWanted(s.kind, meters, charge)) continue;
		const fill = tuning.fill[s.kind];
		if (s.kind === 'fuel') meters = { ...meters, fuel: fillBar(meters.fuel, fill) };
		else if (s.kind === 'missiles' || s.kind === 'dumbfire')
			meters = loadBay(meters, bayOf(s.kind), fill);
		else if (rules.shield) shield = restoreShield(shield, fill, run.clock, rules.shield);
		(taken ??= []).push(s);
	}
	if (!taken) return step;
	const supplies = run.supplies.filter((s) => !taken.includes(s));
	return { ...step, run: { ...run, meters, shield, supplies }, supplied: taken };
}

/**
 * A protoculture pickup (#444): one tick more on every bar for the rest of
 * the run (fuel, missiles, the gun pod and the shield), the new tick filled.
 * Lost with the run: the next starts at the base bars (createRun). Nothing
 * without the meters (`?meters=off`).
 */
export function collectProtoculture(run: Run, rules: RunRules): Run {
	if (!run.meters) return run;
	return {
		...run,
		meters: raiseBars(run.meters, PROTOCULTURE_TICKS),
		shield: rules.shield
			? raiseShield(run.shield, PROTOCULTURE_TICKS, run.clock, rules.shield)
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
		meters: lowerBars(run.meters, PROTOCULTURE_TICKS, rules.meters ?? undefined),
		shield: rules.shield
			? lowerShield(run.shield, PROTOCULTURE_TICKS, run.clock, rules.shield)
			: run.shield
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
 * What the context button does about cover now (#689, guardian/cover): take
 * it, with a wall (or a car it has flipped, #704) in front of a Battloid on
 * its feet; stand up out of it; flip the car in front onto its side (#704,
 * guardian/flipCar); or nothing. With a wall and a car both in reach, the one
 * faced more squarely wins (David). main.ts shows it on the button; the step
 * acts on the press.
 */
export function coverNow(run: Run, rules: RunRules): CoverOffer {
	const guardian = rules.guardian;
	const cover = guardian?.tuning.cover;
	if (!cover || !run.mode || run.foot) return null;
	const mode = run.mode;
	if (!canKneel(mode)) return null;
	if (mode.cover) return 'rise';
	const at = run.craft.position;
	const forward = rotateVector(run.craft.orientation, { x: 0, y: 0, z: 1 });
	const flat = Math.hypot(forward.x, forward.z);
	if (flat < 1e-6) return null;
	const soles =
		at.y - tuningAt(guardian.tuning, mode.stand, mode.park, mode.crouch ?? 0).footHeight;
	const wall = coverFacing(
		guardian.ground,
		at,
		soles,
		{ x: forward.x / flat, z: forward.z / flat },
		cover
	);
	const cars = rules.cars;
	if (!cars) return wall !== null ? 'cover' : null;
	const flips = run.flips ?? [];
	const lying = flippedAhead(cars.placements, flips, run.clock, at, soles, forward, cars.tuning);
	const best = wall === null ? lying : lying === null ? wall : Math.max(wall, lying);
	const car = carToFlip(cars.placements, flips, at, soles, forward, cars.tuning, (i) =>
		liftTaken(run, i)
	);
	if (car && (best === null || car.cos > best)) return 'flip';
	return best !== null ? 'cover' : null;
}

/** The car a press of Use flips now (#704), if that is what it does. */
function flipNow(run: Run, rules: RunRules): { car: number; side: 1 | -1 } | null {
	const cars = rules.cars;
	const guardian = rules.guardian;
	if (!cars || !guardian || !run.mode || coverNow(run, rules) !== 'flip') return null;
	const mode = run.mode;
	const at = run.craft.position;
	const soles =
		at.y - tuningAt(guardian.tuning, mode.stand, mode.park, mode.crouch ?? 0).footHeight;
	const forward = rotateVector(run.craft.orientation, { x: 0, y: 0, z: 1 });
	return carToFlip(cars.placements, run.flips ?? [], at, soles, forward, cars.tuning, (i) =>
		liftTaken(run, i)
	);
}

/**
 * The cars' flips after a step (#704): a press on a car starts one, the
 * machine braced on its knee beside it; leaving the knee (moving, firing,
 * Use again) cancels it, and before it has tipped the car drops back; a
 * flip that has run its course lets the machine go, kneeling behind it.
 * A car back on its wheels is forgotten.
 */
function stepFlips(
	run: Run,
	mode: ModeState | null,
	start: { car: number; side: 1 | -1 } | null,
	clock: number,
	rules: RunRules
): Pick<Run, 'flips' | 'flipping'> | null {
	const cars = rules.cars;
	if (!cars || (!start && !run.flips?.length)) return null;
	const t = cars.tuning;
	let flips = run.flips ?? [];
	let flipping = run.flipping ?? null;
	if (start && mode?.cover) {
		flips = [...flips, { car: start.car, side: start.side, at: clock }];
		flipping = start.car;
	} else if (flipping !== null) {
		const i = flips.findIndex((f) => f.car === flipping);
		const f = flips[i];
		if (!f) flipping = null;
		else if (!mode?.cover || (mode.peekMs ?? 0) > 0 || mode.form !== 'battloid') {
			const next = cancelFlip(f, clock, t);
			if (next !== f) flips = flips.map((x, k) => (k === i ? next : x));
			flipping = null;
		} else if (flipSettled(f, clock, t)) flipping = null;
	}
	const kept = flips.filter((f) => f.back === undefined || !flipSettled(f, clock, t));
	if (kept.length !== flips.length) flips = kept;
	if (flips === run.flips && flipping === (run.flipping ?? null)) return null;
	return { flips, flipping };
}

/**
 * The shelters of the cars flipped near a machine kneeling in cover (#704):
 * what a line in from a foe must not cross. None standing, or with no cars.
 */
export function runShelters(run: Run, rules: RunRules): Box[] {
	const cars = rules.cars;
	const guardian = rules.guardian;
	if (!cars || !guardian || !run.flips?.length || run.foot || !run.mode) return [];
	const mode = run.mode;
	if ((mode.crouch ?? 0) < 0.5 || !mode.cover) return [];
	const at = run.craft.position;
	const soles =
		at.y - tuningAt(guardian.tuning, mode.stand, mode.park, mode.crouch ?? 0).footHeight;
	return shelters(cars.placements, run.flips, run.clock, at, soles, cars.tuning);
}

/**
 * Minmei's tape (#450) on its shelf, as a Battloid reaches in for it (#701):
 * through the record store's door, the hand at the doorway's head.
 */
function tapeTarget(run: Run, rules: RunRules): ReachTarget | null {
	const c = run.cassette;
	const store = rules.cassette?.sites.store;
	if (!c || !store || c.phase !== 'shelf') return null;
	const { a, b, out, y0 } = store.door;
	return {
		id: 'tape',
		kind: 'tape',
		through: 'door',
		hand: {
			x: (a[0] + b[0]) / 2 - out[0] * REACH_AT.inset,
			y: y0 + REACH_AT.head,
			z: (a[1] + b[1]) / 2 - out[1] * REACH_AT.inset
		},
		building: store.building
	};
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
	if (run.mode.cover || run.mode.reach) return null;
	const mode = run.mode;
	const at = run.craft.position;
	const soles =
		at.y - tuningAt(guardian.tuning, mode.stand, mode.park, mode.crouch ?? 0).footHeight;
	const tape = tapeTarget(run, rules);
	const city = rules.reach?.targets(at, tuning.arm) ?? [];
	const targets = tape ? [...city, tape] : city;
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
		return { ...useTape(step, 'take', rules), reached: target };
	return { ...step, reached: target };
}

/** The mode with the lift `lift`, or none (#702). */
function withLift(mode: ModeState, lift: LiftState | null): ModeState {
	if (lift) return { ...mode, lift };
	const out: { -readonly [K in keyof ModeState]: ModeState[K] } = { ...mode };
	delete out.lift;
	return out;
}

/**
 * A car out of reach of the pick-up (#702): the one in the hand, or one let
 * go already (in the air, or come down a wreck). #704's flip skips them too.
 */
function liftTaken(run: Run, car: number): boolean {
	return run.mode?.lift?.car === car || !!run.thrown?.some((c) => c.car === car);
}

/** A machine's soles: its pivot less its foot height, as the kneel has it. */
function solesOf(run: Run, guardian: NonNullable<RunRules['guardian']>): number {
	const mode = run.mode!;
	const t = tuningAt(guardian.tuning, mode.stand, mode.park, mode.crouch ?? 0);
	return run.craft.position.y - t.footHeight;
}

/**
 * The car the context button picks up now (#702, guardian/throwCar): the
 * whole car most squarely in front of a Battloid on its feet, out of cover,
 * not reaching in and not holding one already; or null. A car flipped onto
 * its side (#704) stays where it was left. main.ts shows *Pick up*.
 */
export function liftNow(run: Run, rules: RunRules): number | null {
	const lift = rules.lift;
	const guardian = rules.guardian;
	if (!lift || !guardian || !run.mode || run.foot || !canKneel(run.mode)) return null;
	const mode = run.mode;
	if (mode.cover || mode.reach || mode.lift) return null;
	const flipped = new Set((run.flips ?? []).map((f) => f.car));
	return carToLift(
		lift.cars,
		(i) => flipped.has(i) || liftTaken(run, i) || !(lift.whole?.(i) ?? true),
		run.craft.position,
		solesOf(run, guardian),
		forwardOf(run.craft),
		lift.tuning
	);
}

/** A car is up in the hand, waiting (#702): the button reads *Throw*, and the trigger throws it. */
export function throwReady(run: Run, rules: RunRules): boolean {
	const t = rules.lift?.tuning;
	return !!t && !run.foot && liftHeld(run.mode?.lift, t);
}

/** Where a car in the hand is now (#702), for main.ts to draw and the arm to hold. */
export function carInHand(run: Run, rules: RunRules): { car: number; pose: CarPose } | null {
	const lift = rules.lift;
	const guardian = rules.guardian;
	const held = run.mode?.lift;
	if (!lift || !guardian || !held || held.follow !== undefined) return null;
	const p = lift.cars[held.car];
	if (!p) return null;
	return {
		car: held.car,
		pose: liftedCar(
			held,
			p,
			run.craft.position,
			solesOf(run, guardian),
			forwardOf(run.craft),
			lift.tuning
		)
	};
}

/**
 * The left arm for a lift (#702, render/transform ArmReach): out to the car
 * and under it, and the body leaning in after the hand while it braces, as a
 * reach in does (#701), easing back upright as the car comes up.
 */
export function liftArm(
	run: Run,
	rules: RunRules
): { amount: number; target: Vec3; lean: number } | null {
	const lift = rules.lift;
	const guardian = rules.guardian;
	const held = run.mode?.lift;
	if (!lift || !guardian || !held) return null;
	const p = lift.cars[held.car];
	if (!p) return null;
	const t = lift.tuning;
	const at = run.craft.position;
	const forward = forwardOf(run.craft);
	const soles = solesOf(run, guardian);
	const hand = liftHand(held, p, at, soles, forward, t);
	const phase = liftPhase(held, t);
	const reach = guardian.tuning.reach;
	const bent =
		phase === 'brace'
			? hand.amount
			: phase === 'grip'
				? 1
				: phase === 'lift'
					? 1 - smoothstep(0, t.liftMs * 0.5, held.ms - t.braceMs - t.gripMs)
					: 0;
	const grip =
		bent > 0 && reach ? liftHand({ ...held, ms: t.braceMs }, p, at, soles, forward, t) : null;
	const lean =
		grip && reach
			? reachLean(
					{
						target: {
							id: 'car',
							kind: 'protoculture',
							through: 'rubble',
							hand: grip.target,
							building: -1
						},
						ms: reach.extendMs,
						got: false,
						low: true,
						soles
					},
					at,
					forward,
					reach
				) * bent
			: 0;
	return { amount: hand.amount, target: hand.target, lean };
}

/**
 * Where a car thrown from `from` goes (#702): at the foe nearest the gun's
 * line within `assistDeg` (level) and `range`, led by where it is going; else
 * where the gun's line meets the city, or `range` down it.
 */
function throwTarget(run: Run, rules: RunRules, sight: Sight | null, from: Vec3): Vec3 {
	const t = rules.lift!.tuning;
	const guardian = rules.guardian!;
	const line = guardian.aim?.(
		run.craft,
		run.mode?.stand ?? 1,
		sight?.point ?? null,
		run.look ?? 0
	) ?? {
		origin: run.craft.position,
		direction: forwardOf(run.craft)
	};
	const flat = Math.hypot(line.direction.x, line.direction.z) || 1;
	const fx = line.direction.x / flat,
		fz = line.direction.z / flat;
	const cone = Math.cos((t.assistDeg * Math.PI) / 180);
	let best: Lead | null = null;
	let bestCos = cone;
	for (const foe of foesOf(run)) {
		if (!foe) continue;
		const dx = foe.position.x - from.x,
			dz = foe.position.z - from.z;
		const d = Math.hypot(dx, dz);
		if (d < 1 || d > t.range) continue;
		const cos = (dx * fx + dz * fz) / d;
		if (cos >= bestCos) {
			best = foe;
			bestCos = cos;
		}
	}
	if (best) {
		const p = best.position;
		const d = Math.hypot(p.x - from.x, p.z - from.z);
		const s = Math.max(d / t.speed, 0.3);
		const k = (s * 1000) / STEP_MS;
		return {
			x: p.x + (p.x - best.before.x) * k,
			y: p.y + (p.y - best.before.y) * k,
			z: p.z + (p.z - best.before.z) * k
		};
	}
	// The line from the camera starts behind the machine: look for what it
	// meets only past the hand, not a lamp post beside the lens.
	const past = Math.max(0, dot(sub(from, line.origin), line.direction) + 3);
	const start = {
		x: line.origin.x + line.direction.x * past,
		y: line.origin.y + line.direction.y * past,
		z: line.origin.z + line.direction.z * past
	};
	const reach = Math.min(t.range, 90);
	const d = past + (raycast(guardian.ground, start, line.direction, reach) ?? reach);
	return {
		x: line.origin.x + line.direction.x * d,
		y: line.origin.y + line.direction.y * d,
		z: line.origin.z + line.direction.z * d
	};
}

/**
 * A car let go (#702): thrown, it leaves the hand at the wind-up's end at
 * `throwVelocity`; dropped by a cancel, it falls from where it was.
 */
function carLetGo(run: Run, rules: RunRules, sight: Sight | null, letGo: LetGo): ThrownCar | null {
	const lift = rules.lift!;
	const guardian = rules.guardian!;
	const p = lift.cars[letGo.lift.car];
	if (!p) return null;
	const forward = forwardOf(run.craft);
	const pose = liftedCar(
		letGo.lift,
		p,
		run.craft.position,
		solesOf(run, guardian),
		forward,
		lift.tuning
	);
	const v = letGo.thrown
		? throwVelocity(pose.centre, throwTarget(run, rules, sight, pose.centre), lift.tuning)
		: { x: 0, y: 0, z: 0 };
	return {
		car: letGo.lift.car,
		from: pose.centre,
		v,
		at: run.clock,
		yaw: letGo.thrown ? yawOf(forward) + Math.PI / 2 : pose.yaw,
		spin: letGo.thrown ? lift.tuning.spin : 0
	};
}

/**
 * The cars in the air (#702), after the foes have moved: each strikes the
 * first foe it passes, once, as a heavy round (`damage`), and comes down a
 * wreck on the street or a roof. What they did is `hurled`.
 */
function hurl(step: RunStep, rules: RunRules): RunStep {
	const lift = rules.lift;
	const guardian = rules.guardian;
	const flying = step.run.thrown?.filter((c) => !c.landed);
	if (!lift || !guardian || !flying?.length) return step;
	let run = step.run;
	const struck: Vec3[] = [];
	const landed: { car: number; pose: CarPose }[] = [];
	let events: readonly HitEvent[] = step.hurled?.events ?? [];
	let killedAt: Vec3 | null = null;
	const ground = guardian.ground;
	const world = {
		foes: foesOf(run).map((f) => f?.position ?? null),
		walls: ground,
		floor: (at: Vec3) => {
			const drop = heightAbove(ground, at);
			return Number.isFinite(drop) ? at.y - drop : -Infinity;
		}
	};
	const thrown = (run.thrown ?? []).map((c) => {
		const p = lift.cars[c.car];
		if (c.landed || !p) return c;
		const out = stepThrown(c, p, run.clock, STEP_MS, world, lift.tuning);
		if (out.struck) {
			struck.push(out.struck.at);
			const hit = hitFoe(run, out.struck.foe, 1, lift.tuning.damage);
			run = hit.run;
			events = [...events, ...hit.events];
			if (hit.events.includes('killed')) killedAt ??= hit.at;
		}
		if (out.landed) landed.push({ car: c.car, pose: out.landed });
		return out.car;
	});
	return {
		...step,
		run: { ...run, thrown },
		hurled: {
			letGo: step.hurled?.letGo ?? false,
			struck,
			events,
			...(killedAt ? { killedAt } : {}),
			landed
		}
	};
}

/** Where every car a Battloid has let go is now (#702): in the air or down, for main.ts to draw. */
export function thrownCars(run: Run, rules: RunRules): { car: number; pose: CarPose }[] {
	const t = rules.lift?.tuning;
	if (!t || !run.thrown?.length) return [];
	return run.thrown.map((c) => ({ car: c.car, pose: flightAt(c, run.clock, t) }));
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
export function quarryOf(run: Run, spare?: SpareTuning, behind: readonly Box[] = []): Quarry {
	const noise = run.noise ? { noise: run.noise } : {};
	if (run.foot) {
		const c = run.craft.position;
		// Not the spare before the pilot has first climbed in (#674): it is not in their world.
		const parked =
			run.hangar && !rising(run.hangar, run.clock, spare) && !untouched(run.hangar)
				? { parked: { x: c.x, y: c.y - PARKED_AIM_DROP, z: c.z } }
				: {};
		return { position: run.foot.position, afoot: true, forward: null, ...noise, ...parked };
	}
	return {
		position: run.craft.position,
		afoot: false,
		forward: rotateVector(run.craft.orientation, { x: 0, y: 0, z: 1 }),
		...noise,
		// Kneeling behind a car it flipped (#704): the car's shelter.
		...(behind.length ? { behind } : {})
	};
}

/** The wave's foes held where they are (#447): drawn still, between steps. */
function heldWaves(waves: Waves | null): Waves | null {
	if (!waves?.escorts.length) return waves;
	return { ...waves, escorts: waves.escorts.map((e) => ({ ...e, before: e.position })) };
}

/** The city's intruder, after the player has moved: on its route, or loose (#411). */
function stepIntruder(body: RunStep, path: Path, rules: RunRules): RunStep {
	const run = body.run;
	const lead = run.lead!;
	const roam = rules.roam;
	// Minmei's song has it (#450): held where the music is, guns quiet.
	if (spellbound(lead) && rules.cassette && leadAlive(lead))
		return {
			...body,
			run: {
				...run,
				lead: held(lead, rules, quarryOf(run, rules.spare?.tuning, runShelters(run, rules)))
			}
		};
	// A wave's lead (#447) breaking in through the ceiling, or loose: never on the route again.
	if (rules.waves && (lead.drop || (run.waves && run.waves.index > 0))) {
		const out = stepFoe(
			lead,
			rules,
			quarryOf(run, rules.spare?.tuning, runShelters(run, rules)),
			run.waves ? run.waves.index * 8 : 0
		);
		const fired = out.shots.length || out.blasts.length;
		return firedOnParked(
			{
				...body,
				run: { ...run, lead: out.lead },
				...(fired ? { intruderFire: { shots: out.shots, blasts: out.blasts } } : {}),
				...(out.raised ? { alerted: out.raised } : {}),
				...(out.creaked ? { foeTurns: [out.lead.position] } : {}),
				...(out.stepped ? { foeSteps: [out.lead.position] } : {}),
				...(out.jumped ? { foeJumps: [out.lead.position] } : {})
			},
			out.onParked
		);
	}
	if (!roam || !leadAlive(lead) || (!lead.roam && !leadInOver(run, path))) {
		return {
			...body,
			run: { ...run, lead: stepLead(lead, path, run.craft, run.arrival, STEP_MS) }
		};
	}
	const out = stepRoam(
		lead.roam ? lead : asWalker(startRoam(lead, roam), rules.pods),
		roam,
		quarryOf(run, rules.spare?.tuning, runShelters(run, rules)),
		STEP_MS
	);
	const fired = out.shots.length || out.blasts.length;
	return firedOnParked(
		{
			...body,
			run: { ...run, lead: out.lead },
			...(fired ? { intruderFire: { shots: out.shots, blasts: out.blasts } } : {}),
			...(out.raised ? { alerted: out.raised } : {}),
			...(out.creaked ? { foeTurns: [out.lead.position] } : {}),
			...(out.stepped ? { foeSteps: [out.lead.position] } : {}),
			...(out.jumped ? { foeJumps: [out.lead.position] } : {})
		},
		out.onParked
	);
}

/**
 * The missiles (#221), after the craft and the intruder have moved: the lock
 * builds on the intruder off the nose, a press ripples a salvo out, and the
 * swarm flies. Only from the fighter, flown by the player: never on the
 * catapult's rails, the arrival's descent or the autopilot, never in
 * Guardian or Battloid or mid-transform, never once the run has ended.
 */
function launch(step: RunStep, input: RunInput, rules: RunRules): RunStep {
	const press = input.missile?.() ?? false;
	const { run } = step;
	if (!run.missiles || !rules.missiles) return step;
	const ready = missileReady(run);
	// The foe off the nose (#447: a wave has several); without waves, the lead.
	const foe = run.lead ? pickFoe(run, run.craft.position, forwardOf(run.craft)) : null;
	const target = run.lead ? (foe === null ? null : foesOf(run)[foe]!.position) : missileTarget(run);
	// Counted (#442): a press with no salvo left in the bay does nothing.
	const loaded = !run.meters || salvoLoaded(run.meters);
	// What the bay holds (#445): salvos, or a dumbfire.
	const load: Bay = run.meters?.bay ?? 'salvo';
	const shot = stepMissiles(
		run.missiles,
		press && loaded,
		ready,
		run.craft,
		{ boxes: rules.missiles.boxes, target, load },
		STEP_MS
	);
	let hitRun = run;
	let { intruderHealth } = run;
	let events: readonly HitEvent[] = [];
	let killedAt: Vec3 | null = null;
	const downed: Vec3[] = [];
	const strike = (i: number, n: number, damage: number = DAMAGE.missile) => {
		const struck = hitFoe(hitRun, i, n, damage);
		hitRun = struck.run;
		events = events.length ? [...events, ...struck.events] : struck.events;
		if (struck.events.includes('killed')) {
			killedAt ??= struck.at;
			downed.push(struck.at);
		}
	};
	const wear = (n: number, damage: number = DAMAGE.missile) => {
		const worn = hitMany(intruderHealth, n, damage, 1);
		intruderHealth = worn.health;
		events = events.length ? [...events, ...worn.events] : worn.events;
	};
	// A dumbfire's burst on the target is its blast's, below, not a swarm hit.
	const swarmHits = shot.hits - shot.bursts.filter((b) => b.dumb && b.onTarget).length;
	if (swarmHits) {
		if (foe !== null) strike(foe, swarmHits);
		else if (!run.lead) wear(swarmHits);
	}
	// A dumbfire's blast (#445): its own damage on every foe inside its radius, on target or not.
	for (const b of shot.bursts) {
		if (!b.dumb) continue;
		if (run.lead)
			foesOf(hitRun).forEach((f, i) => {
				const n = f ? blastHits(b.at, f.position) : 0;
				if (n) strike(i, n, DAMAGE.dumbfire);
			});
		else {
			const n = blastHits(b.at, target);
			if (n) wear(n, DAMAGE.dumbfire);
		}
	}
	if (!shot.launched && !shot.bursts.length && !shot.salvo) return step;
	const meters = shot.salvo && run.meters ? spendSalvo(run.meters) : run.meters;
	return {
		...step,
		run:
			hitRun === run && intruderHealth === run.intruderHealth && meters === run.meters
				? run
				: { ...hitRun, intruderHealth, meters },
		missiles: {
			launched: shot.launched,
			salvo: shot.salvo,
			load,
			bursts: shot.bursts,
			events,
			...(killedAt ? { killedAt } : {}),
			...(downed.length ? { downed } : {})
		}
	};
}

/**
 * The space intruder has taken its first damaging hit (#390): its health is
 * below full. Only the missiles reach it (the gun pod's rounds only ever hit
 * the city's lead), and they never take it below 1, so it cannot die.
 */
export function intruderWounded(run: Run): boolean {
	return !run.lead && run.intruderHealth.left < run.intruderHealth.max;
}

/** The missiles may fire (#221): a fighter the player flies, the run going on. */
export function missileReady(run: Run): boolean {
	return (
		!onRails(run) &&
		!onRoute(run.arrival) &&
		!run.autopilot &&
		// Never from the pilot on foot beside the spare on its wheels (#674).
		!run.foot &&
		flying(run.mission) &&
		missilesReady(run.mode)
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
export function missileTarget(run: Run): Vec3 | null {
	if (run.lead) {
		// A wave's foes (#447): the one off the nose.
		const foe = pickFoe(run, run.craft.position, forwardOf(run.craft));
		return foe === null ? null : foesOf(run)[foe]!.position;
	}
	const { phase, intruder } = run.mission;
	if (!intruder?.visible || (phase !== 'contact' && phase !== 'chase')) return null;
	return intruder.position;
}

/**
 * The gun pod (#220), after the craft and the intruder have moved: the
 * trigger, read every step so a held one never banks up, fires in Guardian
 * or Battloid on its legs, or in Fighter folded (#547, down the nose), and the
 * rounds that land on the intruder wear its health down.
 */
function fire(step: RunStep, input: RunInput, rules: RunRules, sight: Sight | null): RunStep {
	const trigger = input.fire?.() ?? false;
	const { run } = step;
	const aim = rules.guardian?.aim;
	if (!run.gun || !aim || !rules.guardian) return step;
	// With the meters (#442) it fires while it has charge.
	const charged = !run.meters || gunCharged(run.meters, rules.meters ?? undefined);
	const fighterAim = rules.guardian.fighterAim;
	// A car in the hand (#702): the trigger throws it, and the gun waits out the follow-through.
	const ready =
		gunReady(run.mode, !!fighterAim) &&
		flying(run.mission) &&
		!run.foot &&
		charged &&
		!run.mode?.lift;
	const line = !ready
		? null
		: run.mode!.form === 'fighter'
			? fighterAim!(run.craft)
			: aim(run.craft, run.mode!.stand, sight?.point ?? null, run.look ?? 0);
	// The foe nearest the gun's line (#447: a wave has several); without waves, the lead.
	const foe = run.lead
		? pickFoe(run, line?.origin ?? run.craft.position, line?.direction ?? forwardOf(run.craft))
		: null;
	const target = foe === null ? null : foesOf(run)[foe]!.position;
	const shot = stepGun(
		run.gun,
		trigger,
		ready,
		line,
		{ boxes: rules.guardian.ground, target },
		STEP_MS
	);
	let hitRun = run;
	let events: readonly HitEvent[] = [];
	let killedAt: Vec3 | null = null;
	if (shot.hits && foe !== null) {
		const struck = hitFoe(run, foe, shot.hits, DAMAGE.round);
		hitRun = struck.run;
		events = struck.events;
		if (events.includes('killed')) killedAt = struck.at;
	}
	// The charge drains by the rounds that went, and refills once they stop.
	let meters = run.meters;
	if (meters && rules.meters) {
		const fired = shot.shots.length;
		meters = stepGunCharge(
			spendRounds(meters, fired, rules.meters),
			fired > 0,
			STEP_MS,
			rules.meters
		);
	}
	return {
		...step,
		run: { ...hitRun, gun: shot.gun, meters },
		gun: { shots: shot.shots, events, ...(killedAt ? { killedAt } : {}) }
	};
}

function stepBody(run: Run, input: RunInput, rules: RunRules, sight: Sight | null): RunStep {
	if (onRails(run)) {
		// The mission (free flight onward) starts the step after the craft clears the bow.
		const intro = stepIntro(run.intro!, STEP_MS, input.launch(), rules.intro!, rules.graze.radius);
		return {
			run: {
				...run,
				intro,
				craftBefore: run.craft,
				craft: intro.craft,
				gear: nextGear(run.gear, intro.craft, run.mission, rules),
				clock: run.clock + STEP_MS
			},
			contact: null,
			hit: null
		};
	}
	// Read even when the autopilot flies, so nothing banks up behind the handoff.
	const read = input.intent();
	// On foot (#222): read every step too, so a press or a look never banks up.
	const pressed = input.exit?.() ?? false;
	const walk = input.foot?.() ?? null;
	// Minmei's cassette (#450): beside the tape or the stereo the press is its,
	// not Get in; through the cutscene the pilot stands and watches.
	const offer = rules.cassette
		? cassetteOffer(
				run.cassette,
				rules.cassette.sites,
				run.foot?.position ?? null,
				rules.cassette.tuning
			)
		: null;
	const watching = cutsceneOn(run.cassette, run.clock, rules.cassette?.tuning);
	// Repair (#446): beside a depot's rack the press takes a toolkit; beside a
	// damaged Veritech with one, the button is held to repair it, never Get in.
	const fix = offer ? null : repairNow(run, rules);
	const holding = input.exitHeld?.() ?? false;
	// Cover (#689): a Battloid facing a wall takes it, and stands up out of it, on the same button.
	const covering = offer || fix ? null : coverNow(run, rules);
	// Reaching in (#701): in cover the button stands it up; otherwise a pickup
	// in front wins over the wall it is behind. While it reaches, the button rests.
	const reaching = !!run.mode?.reach;
	// Picking up a car (#702): with one in the hand, the button throws it once
	// it is up and rests till then; nothing else is offered.
	const lifting = !!run.mode?.lift;
	const reach =
		offer || fix || covering === 'rise' || reaching || lifting ? null : reachNow(run, rules);
	// A car squarely in front is picked up, over a wall or a car beside it
	// (flipped, #704); a pickup in a window (#701) wins over it.
	const pickUp =
		offer || fix || covering === 'rise' || reach || reaching || lifting
			? null
			: liftNow(run, rules);
	const cover = reach || reaching || lifting || pickUp !== null ? null : covering;
	const exitPress =
		pressed &&
		!offer &&
		!fix &&
		!cover &&
		!reach &&
		!reaching &&
		!lifting &&
		pickUp === null &&
		!watching;
	const firing = input.fire?.() ?? false;
	const footIntent = watching ? null : walk;
	if (onRoute(run.arrival)) return { run: descend(run, rules), contact: null, hit: null };
	const clock = run.clock + STEP_MS;
	const arrival = run.arrival && stepArrival(run.arrival, run.craft, STEP_MS).arrival;
	const weighedIntent = run.arrival
		? weighed(read, run.craft.speed, controlWeight(run.arrival), rules)
		: read;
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
	// The transform's tap is read every step too, and only counts with the switch.
	const press = input.transform?.() ?? false;
	// Out of the machine (#222), nobody is at its controls: no press transforms it.
	const out = !!run.foot;
	let mode = run.mode && press && live && !out ? tapForm(run.mode) : run.mode;
	const guardian = rules.guardian;
	// The hold (#315), not on the same step as a tap: that one wins.
	const hold = input.hold?.() ?? false;
	if (mode && hold && !press && live && !out && guardian) mode = holdForm(mode);
	// The Battloid button (#324): its own tap, so a phone needs no hold. A
	// transform press on the same step wins.
	const stand = input.battloid?.() ?? false;
	if (mode && stand && !press && !hold && live && !out && guardian) mode = battloidForm(mode);
	// Out of fuel (#442): the fighter drops into Guardian on its own, never
	// falls, and no press takes it back into the air until it has fuel.
	if (mode && guardian && live && run.meters && fuelEmpty(run.meters) && mode.form === 'fighter')
		mode = { ...mode, form: 'guardian' };
	// The spare on its wheels (#674): a press to Guardian (or the tank run dry)
	// stands it up off them, its soles on the street, and it is Guardian's.
	let wheels = run.wheels ?? null;
	if (wheels && mode && guardian && mode.form !== 'fighter') {
		const street = craft.position.y - TAKEOFF.rideHeight;
		const y = street + guardian.tuning.footHeight;
		craft = { ...craft, position: { ...craft.position, y } };
		mode = { ...mode, grounded: true, vy: 0 };
		wheels = null;
	}
	// Flipping a car (#704): the car Use takes, read before the press kneels it.
	const flipStart = pressed && cover === 'flip' && live && !out ? flipNow(run, rules) : null;
	// Into cover or out of it (#689): the press, moving, and firing up out of it.
	if (mode && guardian?.tuning.cover && live && !out)
		mode = stepCover(
			mode,
			{ press: pressed ? cover : null, firing, intent },
			STEP_MS,
			guardian.tuning.cover
		);
	// Reaching in (#701): the press, the hand closing on it, and moving or firing cutting it short.
	let grabbed: ReachTarget | null = null;
	if (mode && guardian?.tuning.reach && live && !out) {
		const t = tuningAt(guardian.tuning, mode.stand, mode.park, mode.crouch ?? 0);
		const soles = craft.position.y - t.footHeight;
		({ mode, grabbed } = stepReach(
			mode,
			{ press: pressed ? reach : null, firing, intent, soles },
			STEP_MS,
			guardian.tuning.reach
		));
	}
	// A car picked up and thrown (#702): the press, the throw (the button or
	// the trigger once it is up), and moving cutting it short.
	let letGo: LetGo | null = null;
	if (mode && rules.lift && guardian && live && !out) {
		const was = mode.lift ?? null;
		const lifted = stepLift(
			was,
			{
				press: pressed ? pickUp : null,
				call: (pressed && lifting) || firing,
				firing,
				intent,
				able: canKneel(mode) && !mode.cover && !mode.reach
			},
			STEP_MS,
			rules.lift.tuning
		);
		letGo = lifted.letGo;
		if (lifted.lift !== was) mode = withLift(mode, lifted.lift);
	}
	const wheeled = !!wheels && !!mode && !grounded(mode);
	if (guardian && mode && live && (grounded(mode) || wheeled)) {
		// Parked, it stands where it was left (#222); a spare rides its lift up (#451).
		const lifted = out ? onLift({ ...run, clock }, rules) : null;
		const rolled =
			!lifted && wheels && wheeled ? onWheels(mode, craft, wheels, intent, out, guardian) : null;
		if (rolled) wheels = rolled.wheels;
		const airborne = rolled?.airborne ?? false;
		const step = lifted
			? { mode, craft: lifted, footfall: false, landed: null }
			: rolled
				? rolled.step
				: guardian.step(
						mode,
						craft,
						out ? PARKED : aimed(intent, mode, sight, guardian),
						STEP_MS,
						guardian.tuning,
						{
							graze: rules.hull.sealed,
							grazeRadius: rules.graze.radius,
							ground: guardian.ground,
							minSpeed: rules.flight.minSpeed
						},
						out
					);
		mode = step.mode;
		const onFoot = foot(run, mode, step.craft, exitPress, footIntent, rules);
		// Climbed in (#674): the spare is in their world from now on, and its
		// brakes hold until the pilot opens the throttle past where they found it.
		let hangar = run.hangar;
		if (onFoot.event?.boarded) {
			if (hangar?.untouched) hangar = { ...hangar, untouched: false };
			if (wheels) wheels = { ...wheels, throttle: read.throttle };
		}
		const flipState = stepFlips(run, mode, flipStart, clock, rules);
		// A car let go this step (#702): thrown, or dropped by a cancel.
		const hurled = letGo ? carLetGo(run, rules, sight, letGo) : null;
		const stepped: RunStep = {
			run: {
				...run,
				...flipState,
				...(hurled ? { thrown: [...(run.thrown ?? []), hurled] } : {}),
				hangar,
				...(run.wheels !== undefined || wheels ? { wheels: airborne ? null : wheels } : {}),
				foot: onFoot.pilot,
				footBefore: onFoot.before,
				craftBefore: run.craft,
				craft: step.craft,
				missionBefore: run.mission,
				mission: stepMission(
					run.mission,
					step.craft,
					STEP_MS,
					rules.mission,
					rules.intruderAi ?? null,
					foe(run.shield, clock, rules),
					intruderWounded(run)
				),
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
						: nextGear(run.gear, step.craft, run.mission, rules, mode),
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
			...(hurled ? { hurled: { letGo: true, struck: [], events: [], landed: [] } } : {})
		};
		const handed = grabbed ? reachedOut(stepped, grabbed, rules) : stepped;
		const taped =
			pressed && offer && !watching && onFoot.pilot ? useTape(handed, offer, rules) : handed;
		return fix && !watching && onFoot.pilot
			? useRepair(taped, fix, pressed, holding, rules)
			: taped;
	}
	let autopilot = run.autopilot;
	const pilot = rules.autopilot;
	const breach = run.mission.ship.breach;
	if (pilot && !autopilot && breachOpen(run.mission) && inBreachCone(craft, breach, pilot)) {
		autopilot = engageAutopilot(craft, breach, pilot);
	}
	if (pilot && autopilot) {
		// Scripted, through the middle of the opening: no hull to collide with.
		({ autopilot, craft } = stepAutopilot(autopilot, craft, STEP_MS, pilot));
	} else if (live) {
		const collide = breachOpen(run.mission) ? rules.hull.open : rules.hull.sealed;
		let moved = rules.fly(craft, intent, STEP_MS);
		if (rules.gravity) ({ craft: moved, fall } = stepGravity(moved, fall, STEP_MS, rules.gravity));
		({ state: craft, contact } = collide(craft, moved, STEP_MS, rules.fighterShape));
	} else if (pilot) {
		// Crossed under its own control: it carries on in while the doors close.
		craft = coast(craft, STEP_MS);
	}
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
	// Fuel (#442) burns only in a fighter the player flies, faster on the burner.
	const meters =
		run.meters && rules.meters
			? burnFuel(
					run.meters,
					{ fighter: flown && !grounded(mode), boost: flown && intent.boost },
					STEP_MS,
					rules.meters
				)
			: run.meters;
	return {
		run: {
			...run,
			craftBefore: run.craft,
			craft,
			missionBefore: run.mission,
			mission: stepMission(
				run.mission,
				craft,
				STEP_MS,
				rules.mission,
				rules.intruderAi ?? null,
				foe(shield, clock, rules),
				intruderWounded(run)
			),
			roll: flown ? intent.roll : 0,
			yaw: flown ? intent.yaw : 0,
			boost: flown && intent.boost,
			...(wake === undefined ? {} : { wake }),
			autopilot,
			arrival,
			fall,
			mode,
			gear: nextGear(run.gear, craft, run.mission, rules, mode),
			shield,
			clock,
			meters
		},
		contact,
		hit
	};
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
	const turn = edgeTurn(sight.point, sight.limits, sight.cone);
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
		const edge = sight && gunReady(run.mode) ? edgeTilt(sight.point, sight.limits, tuning) : 0;
		next = stepLook(now, clamp(stick + edge, -1, 1), STEP_MS, tuning);
	}
	return next === now ? step : { ...step, run: { ...run, look: next } };
}

/**
 * The wake the craft rides after this step (#267): how deep it sits behind the
 * tail of the intruder through the chase, ramped; it fades once out of the cone
 * or out of the chase.
 */
function wakeNow(run: Run, tuning: SlipstreamTuning, flown: boolean): number {
	const { phase, intruder } = run.mission;
	const target =
		flown && phase === 'chase' && intruder?.visible && !run.lead
			? inWake(run.craft.position, intruder, tuning)
			: 0;
	return stepWake(run.wake ?? 0, target, STEP_MS, tuning);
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
	rules: RunRules
): {
	pilot: Pilot | null;
	before: Pilot | null;
	event: RunStep['foot'] | null;
} {
	const kit = rules.foot;
	const guardian = rules.guardian;
	if (!kit || !guardian || !flying(run.mission))
		return { pilot: run.foot, before: run.foot, event: null };
	const { code, tuning, world } = kit;
	if (!run.foot) {
		if (!press || run.arrival?.phase === 'descent' || !code.canExit(mode, craft))
			return { pilot: null, before: null, event: null };
		const pilot = code.exitPilot(craft, mode, guardian.tuning, tuning, world);
		if (!pilot) return { pilot: null, before: null, event: null };
		return { pilot, before: pilot, event: { exited: true, boarded: false, footfall: false } };
	}
	// A lift's ride (#465): set down on the floor picked, standing, under the black.
	const warp = intent?.warp;
	if (warp) {
		const pilot = code.createPilot({ x: warp.x, y: warp.y, z: warp.z }, warp.facing);
		return { pilot, before: pilot, event: null };
	}
	// A lift car moving (#634): the pilot stands in it as it rides the shaft.
	if (intent?.ride !== undefined) {
		const pilot = code.ridePilot(run.foot, intent, intent.ride, STEP_MS, tuning);
		return { pilot, before: run.foot, event: null };
	}
	const at = run.foot.position;
	let solids = code.machineSolids(craft, mode, guardian.tuning);
	// A spare on its lift (#451) rises through where the pilot stands: its legs
	// shoulder them aside, but the parts that stand clear of the street once
	// it is up (the body, the nose, the wings, #523) pass them rather than
	// scooping them up as it comes.
	if (rising(run.hangar, run.clock, rules.spare?.tuning)) {
		const sole = Math.min(...solids.map((b) => b.center.y - b.half.y));
		solids = solids.filter((b) => b.center.y - b.half.y <= sole + 0.01);
	}
	const boxes = [...world.near(at.x, at.z, 2.5, at.y - 3, at.y + tuning.height + 3), ...solids];
	const step = code.stepPilot(run.foot, intent ?? code.STAND_STILL, STEP_MS, tuning, boxes);
	// Not while a spare is still on its lift (#451).
	if (
		press &&
		code.canBoard(step.pilot, craft, mode, guardian.tuning) &&
		!rising(run.hangar, run.clock, rules.spare?.tuning)
	)
		return { pilot: null, before: null, event: { exited: false, boarded: true, footfall: false } };
	return {
		pilot: step.pilot,
		before: run.foot,
		event:
			step.footfall || step.landed || step.jumped
				? {
						exited: false,
						boarded: false,
						footfall: step.footfall,
						...(step.landed ? { landed: step.landed } : {}),
						...(step.jumped ? { jumped: true as const } : {})
					}
				: null
	};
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
		missionBefore: run.mission,
		mission: stepMission(run.mission, craft, STEP_MS, rules.mission),
		roll: 0,
		yaw: 0,
		boost: false,
		fall,
		gear: nextGear(run.gear, craft, run.mission, rules),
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
	// The spare on its wheels (#674): cold while nobody is in it, idling on its
	// brakes, then full throttle (or the burner on boost) down the street.
	if (run.wheels && !grounded(run.mode)) {
		if (run.foot) return 0;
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
	if (!spare?.cold) return true;
	return !(run.wheels && run.foot && !grounded(run.mode));
}

/** A pause (blur, hidden tab, the menu): let go of the stick and draw the craft where it stands. */
export function suspendRun(run: Run): Run {
	const lead = run.lead && { ...run.lead, before: run.lead.position };
	return {
		...run,
		craftBefore: run.craft,
		roll: 0,
		yaw: 0,
		lead,
		footBefore: run.foot,
		waves: heldWaves(run.waves)
	};
}
