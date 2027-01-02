// What on foot (#222) draws beyond the city: the pilot, the inside of the
// building they are at (built when they come within reach of one of its
// street doors, or step onto its lot, and let go when they leave), the
// lobbies of the buildings round them with their street doors standing open
// (#410), those doors cut open in the facade, the shutters in the street doors
// that go up as the pilot comes to them (#420), the lifts in the tall
// buildings and their rides (#465), and the car riding its shaft with the
// pilot in it, seen through their eyes (#634).
// The insides are streamed round the pilot (core/city/stream) and laid out a
// slice at a time inside FRAME_MS, so walking down a street never hitches.
import { ARMOUR_ALOFT_LAG } from '../../core/drive/armour';
import { BIKE_CAMERA, DRIVE_CAMERA, driveCamera, driveReach } from '../../core/drive/camera';
import { Vector3 } from '@babylonjs/core/Maths/math';
import type { Scene } from '@babylonjs/core/scene';
import type { ChaseView } from '../../core/camera/chase';
import type { CameraZoom } from '../../core/camera/zoom';
import { FOOT_NEAR } from '../../core/camera/hull';
import type { Box } from '../../core/collision/proxy';
import { hasLeaves, walkDoor, type StreetDoor } from '../../core/city/interior';
import {
	blendViews,
	CAR_SWING,
	carCamera,
	doorLeaves,
	footCamera,
	footReach,
	SHOULDER,
	type FootView
} from '../../core/onfoot/camera';
import { approach, smoothstep, type Vec3 } from '../../core/math';
import type { Waist } from './cellView';
import type { Pilot, PilotTuning } from '../../core/onfoot/pilot';
import { createFootPoser, type FootPoses } from '../../core/onfoot/footPoses';
import { createHandPoser, type Working } from '../../core/onfoot/handJobs';
import { createReactionPoser, type Reacting } from '../../core/onfoot/reactions';
import type { HandsAt } from './handItems';
import type { Protoculture } from '../../core/onfoot/protoculture';
import { climbed, createClimber, standing, type Climbed, type Way } from '../climb';
import type { FootSurroundings } from '../../core/onfoot/exit';
import { pickBuilding, type FootWorld } from '../../core/onfoot/world';
import type { CityView } from './index';
import { distanceToDoor, LOBBIES, pickCuts, pickLobbies } from '../../core/city/stream';
import {
	createShutters,
	shutterKey,
	SHUTTERS,
	type ShutterNear,
	type ShutterSound
} from '../../core/city/shutters';
import { liftChimes, type LiftChime } from '../../core/audio/liftChime';
import { createShutterView } from './shutterView';
import {
	carStop,
	floorAt,
	liftFor,
	LIFTS,
	toDoors,
	travelling as carMoving,
	type Lift,
	type LiftTrip
} from '../../core/city/lifts';
import { POSE_JUMP, heightAt, lookFrom, turnBetween } from '../../core/onfoot/pilot';
import { aimedStop } from '../../core/onfoot/lift';
import {
	BODY_FADE,
	bodyFade,
	cylinderGap,
	easeFade,
	pilotBounds,
	type CylinderBounds
} from '../../core/camera/bodyFade';
import { CAMERA_FOV } from '../../core/sdf1';
import { createLiftView } from './liftView';
import { createLiftCarView } from './liftCarView';
import { CAR_GROUP, WORLD_GROUP } from '../groups';
import { createLiftButtonsView } from './liftButtonsView';
import { buttonPanel } from '../../core/city/liftButtons';
import { DOOR_CUTS } from './index';
import { createInsideViews, viewsShare } from './insideViews';
import type { StreamPoint } from './interiorFocus';
import type { AllInsides } from './allInsides';
import type { CeilingLights } from '../../core/city/ceilingLights';
import { cityLookOf } from './haze';
import type { CityLook } from './looks';
import { createPickupView, PICKUP_SLOTS, type PickupView } from './pickupView';
import { dollScale } from '../../core/economy/dolls';
import { createPilotView, type PilotPose, type PilotView } from './pilotView';
import { seatedPose, type CarSeatPose } from './seatedPose';
import type { PilotModel } from '../../core/onfoot/pilotModel';
import type { Livery } from '../../core/livery/livery';
import {
	BREATH_START,
	easeMoving,
	easePace,
	easeTravel,
	GUARD,
	isStill,
	GUN_STANCE_EASE,
	SLIDE_EASE,
	SPRAWL_EASE,
	stepBreath,
	type BreathState
} from '../../core/onfoot/pilotRig';
import { floorUnder } from '../../core/onfoot/shadow';
import { suitPressOf } from '../../core/onfoot/suitRadar';
import { lyingOn, type Landed } from '../../core/onfoot/tossed';
import { tumbleSeen, type TumbleSeen } from '../../core/onfoot/tumble';
import { warmAround } from '../../core/onfoot/warm';

/** Within this (m, on plan) of a street door, its building's inside is drawn and the door cut open. */
const DOOR_REACH = 14;
const NEAR = FOOT_NEAR;
/** Seconds for the body to go into or out of its jump (#421): quick, but no pop. */
const AIR_EASE = 0.08;
/** The arm takes up the kit's weight, or lets it go, over about three of these (s, #862). */
const CARRY_EASE = 0.06;
/** They stand this far side-on to the tank (rad, #4083), so the canister is seen past the shoulder. A guess. */
const POUR_SIDE = 0.95;

/** The hand blaster (#2896) comes up over about three of these (s), and back down: a snap up, a slow lower. */
const AIM_EASE = { up: 0.018, down: 0.09 } as const;
/**
 * The hand blaster's kick (#3245): how far a shot tips the arm up (radians), and when it
 * is at its most (ms), gone by about seven of these. A look guess (taste:pacing), not
 * yet seen by David.
 */
const KICK = { up: 0.13, peakMs: 35 } as const;
/** How far the arm is tipped `ms` after a shot: nothing on the shot itself, so the round leaves straight. */
const kickAt = (ms: number): number =>
	(KICK.up * ms * Math.exp(1 - ms / KICK.peakMs)) / KICK.peakMs;

/**
 * Milliseconds a frame the insides may take to stream in (#410): the stream's
 * slices and the meshes' together. A slice is a floor; one runs every frame
 * that anything waits, whatever its cost.
 */
export const FRAME_MS = { desktop: 3, lowPower: 2 } as const;

/** Protoculture out on a fallen building's rubble (#531) is drawn within this (m) of the pilot. */
const LOOSE_REACH = 40;

export interface FootStageOptions {
	readonly offices?: boolean;
	/** Stream the insides and open the neighbours' doors (#410): `?interiors=off` is false. */
	readonly stream?: boolean;
	/** Shutters in the street doors (#420): `?shutters=off` is false, the doorways as #410 left them. */
	readonly shutters?: boolean;
	/** Lifts in the tall buildings (#465): `?elevators=off` is false. */
	readonly lifts?: boolean;
	/** The pilot leans in from the hips walking and running (#659): `?pilotlean=off` is false, upright. */
	readonly pilotLean?: boolean;
	/** The pilot leans the way it goes, looks round and brakes (#4080): `?footpose=off` is false, none of it. */
	readonly footPoses?: boolean;
	/** The rider takes a shooting stance as they fire (#4081): `?gunstance=off` is false, the gun arm alone. */
	readonly gunStance?: boolean;
	/** The body reacts to a claw, a window, a big drop and a blast (#4082): `?reactions=off` is false, to none. */
	readonly reactions?: boolean;
	/** The hands do the jobs on foot (#4083): `?handjobs=off` is false, to none. */
	readonly handJobs?: boolean;
	/** The pilot breathes standing still (#1001): `?breath=off` is false, none. */
	readonly breath?: boolean;
	/** The pilot casts a shadow (#935): `?pilotshadow=off` is false, none. */
	readonly pilotShadow?: boolean;
	readonly lowPower?: boolean;
	/**
	 * Triangles kept back from the lobbies' cap for what else draws only near
	 * the pilot: Minmei's cassette's tape, stereo and signs (#450,
	 * render/city/cassetteView CASSETTE_TRIANGLES) when it is on. 0 if absent.
	 */
	readonly reserve?: number;
	/** Building destruction (#454, #531): a badly hurt building's offices are wrecked. */
	readonly wrecks?: boolean;
	/**
	 * Every building inside (#629): the insides round about, shared with the
	 * Veritech, drawn here while the pilot is out. Absent, #410's as ever.
	 */
	readonly all?: AllInsides | null;
	/**
	 * Every building's street doors from afar (#923): each doorway a shutter
	 * draws here is left out of them, and the shutters draw whole, never faded
	 * in, since the far door was already there. Absent, #420's fade as ever.
	 */
	readonly farDoors?: { near(keys: ReadonlySet<string>): void } | null;
	/**
	 * The world as a pilot at `feet` meets it (#2425, core/city/ruinSim `open`):
	 * no shell round them of a building coming down, for the camera as for their
	 * body. Null, the world as it is.
	 */
	readonly open?: ((world: FootSurroundings, feet: Vec3) => FootSurroundings) | null;
	/** Building destruction (#626): a hurt building's ceiling lights go out. Null, never. */
	readonly lights?: CeilingLights | null;
	/** Which model the pilot is drawn with (#649): David's TRELLIS pilot, or `?pilot=old`. */
	readonly pilot?: PilotModel;
	/** The player's colour on the pilot's helmet stripe (#1578): red by default. */
	readonly livery?: Livery;
}

export interface FootStage {
	/**
	 * This frame: the pilot drawn at `pilot` (between steps), or null with the
	 * pilot in the machine, which puts everything away. Returns the camera.
	 * `ownEyes`: in first person it is this camera that draws, so the pilot does not (#3396).
	 * `streamAt` (#4566): where human-scale interiors, street doors, shutters, lift doors and
	 * pickups stream from — omitted uses `pilot`, a `StreamPoint` follows a watched teammate on
	 * foot/in a car (even when `pilot` is null or downed elsewhere), and `null` clears foot-scale
	 * staging while keeping `pilot` drawn (watching a teammate in a Veritech).
	 */
	frame(
		pilot: Pilot | null,
		dtMs: number,
		zoom?: CameraZoom,
		ownEyes?: boolean,
		streamAt?: StreamPoint | null
	): ChaseView | null;
	/**
	 * A doll the run picked up at `at` (#2425, core/run `pickedUp`): its burst,
	 * drawn on the next frame on foot. Render only: the step took it.
	 */
	burst(at: Vec3): void;
	/** Which building's inside is drawn, or -1: for a headless check. */
	readonly building: number;
	/** The shutters that started up or down this frame (#420), for their sounds. */
	readonly sounds: readonly ShutterSound[];
	/**
	 * The lift doors that started opening on the pilot's floor this frame
	 * (#867), for the arrival chime: never on a floor the car only passes.
	 */
	readonly chimes: readonly LiftChime[];
	/** How many shutters drew this frame: for a headless check. */
	readonly shutters: number;
	/**
	 * The lift car the pilot stands in, stopped (#571): its stop, or -1. Only
	 * then do the buttons on its wall take the reticle and the use press (#577).
	 */
	readonly inCar: number;
	/** The button on the car's wall the reticle rests on (#577): its stop, or -1. */
	readonly aimed: number;
	/** 0 .. 1: how much the pilot breathes standing still (#1001), wherever it stands. 0 with `?breath=off`. */
	readonly breathing: number;
	/** 0 .. 1 into the MIA guard (#1102), eased: 1 is the held pose. For a headless check. */
	readonly guard: number;
	/** 0 .. 1 into the suit's radar button's pose (#1158, core/onfoot/suitRadar): for a headless check. */
	readonly press: number;
	/** What the box over the lift's doors shows (#571): the floor the car is at, or '' with none drawn. */
	readonly indicator: string;
	/** The pilot is in a lift car, hidden, the camera at their eyes (#634): for a headless check. */
	readonly aboard: boolean;
	/**
	 * Carrying the repair kit (#862): the right arm takes the carry from the
	 * next frame, eased in and out. Off by default and with `?carrypose=off`.
	 */
	carry(on: boolean): void;
	/**
	 * The hand blaster (#2896): which hand holds it, and whether it is held
	 * `out` along the look or hangs at the side, eased from the next frame.
	 * Each shot more in `fired` kicks it (#3245). Null: the pilot has none.
	 */
	blaster(
		held: { readonly side: 'L' | 'R'; readonly out: boolean; readonly fired: number } | null
	): void;
	/** How hurt the pilot is (#4072, core pilotHarm), 0 .. 1: the smudges on the Earth rider's suit, from the next frame. */
	hurt(harm: number): void;
	/** The player's colour on the pilot's helmet stripe (#1578) from here on: another seat, another colour (#4430). */
	wear(livery: Livery): void;
	/**
	 * The Veritech they get out of and into (#4084, ../climb), as this frame draws
	 * it, and whether they did either since the last: the next frame draws the
	 * climb. Null (none to climb): they stand on the ground at once.
	 */
	climb(machine: Climbed | null, way: Way | null): void;
	/** Whether this frame drew them climbing in: the seat is empty until they are. */
	readonly climbsIn: boolean;
	/** The hand blaster's muzzle in the scene (m) as this frame drew it (#3245). Null with none drawn. */
	readonly muzzle: Vec3 | null;
	/**
	 * Downed on foot, the MIA screen up (#1102): the pilot blends into the
	 * guard (pilotRig GUARD) and then holds dead still, no breath, from the
	 * next frame. Off (the run again) it stands at once and breathes anew.
	 */
	downed(on: boolean): void;
	/**
	 * Riding the tram (#932): the model is put away and the camera swings in to
	 * the eyes, as in a lift car (#634), from the next frame.
	 */
	tram(on: boolean): void;
	/**
	 * Driving a car (#810): the camera is the chase seat behind the car
	 * (core/drive/camera), from the next frame, and the model sits in the seat
	 * the pilot took (#1333, core/drive seatSpot): `right`, `up` and `ahead` in
	 * the car's frame from where the pilot stands (the car's middle). Null: on foot.
	 */
	drive(seat: CarSeatPose | null): void;
	/** Whether the pilot on foot is drawn by the Cyclone they are getting off (#4086), and not here. */
	leaving(on: boolean): void;
	/**
	 * The moving solids near the pilot this frame (#1016, core/world/movers):
	 * the trams' cars, which the camera keeps inside as it does the walls.
	 */
	movers(boxes: readonly Box[]): void;
	/** What this frame's camera kept clear of: the walls, doors' leaves and trams round the pilot (#3090). */
	readonly walls: readonly Box[];
	/**
	 * The eye drawn this frame, after the hold and the shake (#1090), or null
	 * with another eye drawing: the pilot fades as it comes close and is gone
	 * before the near plane reaches them. Their shadow stays.
	 */
	see(eye: Vec3 | null, dtMs: number): void;
	/** 1 .. 0: how much of the pilot draws (#1090), for a headless check. */
	readonly shown: number;
	/** The right fist's centre in the scene as drawn this frame (#862), or null with the pilot not drawn. */
	readonly grip: Vec3 | null;
	/** What the hands are at as this frame drew them, for what is in them (#4083, ./handItems). Null: nothing, or none drawn. */
	readonly hands: HandsAt | null;
	/** The jobs on foot are drawn done by hand (#4083), whether or not there is one now. */
	readonly handy: boolean;
	/** The pilot's hips in the scene as drawn this frame (#3436), or null as `grip` is. */
	readonly hips: Waist | null;
	/** The car's floor as it rides its shaft (#634), or null: for a headless check. */
	readonly riding: number | null;
	/**
	 * The pilot's ride in a lift (#634, core/run `Run.lift`), or null: the doors
	 * shut, the car drawn under their feet, from the next frame.
	 */
	ride(trip: LiftTrip | null): void;
	dispose(): void;
}

export function createFootStage(
	scene: Scene,
	world: FootWorld,
	city: CityView,
	look: CityLook,
	tuning: PilotTuning,
	protoculture: Protoculture | null = null,
	{
		offices = false,
		stream = true,
		shutters = true,
		lifts = true,
		pilotLean = true,
		footPoses = true,
		gunStance = true,
		reactions = true,
		handJobs = true,
		breath: breathing = true,
		pilotShadow = true,
		lowPower = false,
		reserve = 0,
		wrecks = false,
		all = null,
		farDoors = null,
		open = null,
		lights = null,
		pilot: pilotModel = 'trellis',
		livery = 'red'
	}: FootStageOptions = {}
): FootStage {
	// Made with the stage, so the model is in by the time the pilot gets out (#421).
	// The scene's own look: `?cityink=off` (debug, #2769) leaves every figure its line, as the foes keep theirs.
	let pilotView: PilotView | null = createPilotView(scene, cityLookOf(scene), pilotModel, {
		shadow: pilotShadow,
		livery
	});
	/** 0 on the ground .. 1 in the air, eased so a jump's take-off and landing never pop. */
	let air = 0;
	/** 0 still .. 1 moving on the ground (#521), eased so a kneel never pops into the crouch-walk. */
	let moving = 0;
	/** Which way the legs step against the facing (#541), turned round no faster than they can follow. */
	let travel = 0;
	/** The ground speed (m/s), eased: how far the body leans in from the hips (#659). */
	let pace = 0;
	/** 0 empty-handed .. 1 carrying the kit (#862), eased toward `carrying`. */
	let carryK = 0;
	/** Downed on foot (#1102), and how far into the guard, 0 .. 1, linear: eased as it is drawn. */
	let isDowned = false;
	let guardT = 0;
	/** 0 .. 1 into the suit's radar button's pose (#1158), read off the pilot's record. */
	let press = 0;
	/** The breathing idle (#1001), stepped wherever the pilot stands: street, interior, roof or car. */
	let breath: BreathState = BREATH_START;
	/** The lean, the look and the brake (#4080): a fresh one each time they are put away or sit down. */
	let poser = createFootPoser();
	let poses: FootPoses | undefined;
	/** What the body does for a claw, a window, a big drop or a blast (#4082). */
	let reactor = createReactionPoser();
	let reacts: Reacting | undefined;
	/** The climb out of the Veritech and in (#4084), and the pose it last drew, for the climb in to go on from. */
	const climber = createClimber();
	let machine: Climbed | null = null;
	let onFeet: PilotPose | null = null;
	let climbsIn = false;
	/** What the hands are at (#4083): how each job shows, for how long this one has gone on (ms), and how far the body is drawn turned to it (rad). */
	let hands = createHandPoser();
	let work: readonly Working[] = [];
	let sinceJob = 0;
	let turned = 0;
	let atJob: Omit<HandsAt, 'palm'> | null = null;
	/** How hurt the pilot is (#4072). */
	let harm = 0;
	let carrying = false;
	/** The hand blaster (#2896), and 0 at the side .. 1 held out, eased. */
	let armed: Parameters<FootStage['blaster']>[0] = null;
	let aimK = 0;
	/** 0 .. 1 into the shooting stance (#4081), eased. */
	let braceK = 0;
	/** 0 .. 1 into the slide off the Cyclone (#4042), eased. */
	let slideK = 0;
	/** The tuck and roll off it (#4093), as drawn. */
	let ball: TumbleSeen | undefined;
	/** 0 .. 1 into lying where a throw left them (#4073), eased, and on which side. */
	let lieK = 0;
	let lieSide: Landed = 'back';
	/** Ms since it last fired (#3245). */
	let sinceShot = Infinity;
	let inTram = false;
	let inCar = false;
	let getsOff = false;
	let carSeat: CarSeatPose | null = null;
	/** How far the camera is out of its place on the ground, for a jump in armour (#3299): 0 to 1. */
	let aloft = 0;
	/** The trams' cars near the pilot (#1016), for the camera. */
	let moverBoxes: readonly Box[] = [];
	let walls: readonly Box[] = [];
	/** The floor under the feet (#935, core/onfoot/shadow floorUnder): where the contact shadow lies. */
	let floor: number | null = null;

	const views =
		all?.views ??
		createInsideViews(scene, world, look, {
			offices,
			sliced: stream,
			wrecks,
			lights
		});
	const budget = lowPower ? FRAME_MS.lowPower : FRAME_MS.desktop;
	let lobbies: number[] = [];
	let pickupView: PickupView | null = null;
	/** Bursts the steps asked for since the last frame (#2425). */
	const bursts: Vec3[] = [];
	const right = new Vector3();
	const up = new Vector3();
	const eye = new Vector3();
	let camera: FootView | null = null;
	/** The pilot is out: what is round them is on show. */
	let out = false;
	/** Interiors, street door cuts, shutters or lift doors are active for an on-foot focus. */
	let staged = false;
	let building = -1;
	// The shutters (#420): their state, and one mesh of them, made with the stage.
	const shutterMax = lowPower ? SHUTTERS.maxLowPower : SHUTTERS.max;
	const doors = shutters ? createShutters() : null;
	const shutterView = shutters ? createShutterView(scene, shutterMax) : null;
	let sounds: readonly ShutterSound[] = [];
	/** The lift doors that started opening on the pilot's floor this frame (#867): the arrival chime. */
	let chimes: readonly LiftChime[] = [];
	// The lifts (#465): their doors are shutters with a nearer reach, drawn with the car and lamp.
	const liftDoors = lifts ? createShutters({ open: LIFTS.open, close: LIFTS.close }) : null;
	const liftLeaves = lifts ? createShutterView(scene, LIFTS.slots, 'Lift doors') : null;
	const liftView = lifts ? createLiftView(scene, LIFTS.slots) : null;
	// The car riding its shaft (#634), and the pilot's feet on its floor while it does.
	const carView = lifts ? createLiftCarView(scene, look) : null;
	/** The pilot's ride as the run has it (#2430), and their feet's height on the car's floor as drawn. */
	let trip: LiftTrip | null = null;
	let rideY: number | null = null;
	/** 0 over the shoulder .. 1 at the pilot's eyes, in a car (#634). */
	let swing = 0;
	/** The pilot's bounds as drawn this frame, null with the model put away (#1090). */
	let bounds: CylinderBounds | null = null;
	/** How much of the pilot draws, null after a cut (#1090). */
	let shown: number | null = null;
	let aboard = false;
	const liftOf = new Map<number, Lift | null>();
	/** The car the pilot stands in, stopped, and the button aimed at (#571, #577). */
	let car: { lift: Lift; at: number } | null = null;
	let aimed = -1;
	const buttonsView = lifts ? createLiftButtonsView(scene) : null;
	let indicator = '';
	/** A building's lift, once its inside is held: never builds one. */
	function lift(id: number): Lift | null {
		if (!liftDoors || id < 0) return null;
		if (liftOf.has(id)) return liftOf.get(id)!;
		const inside = world.interiors.peek(id);
		if (!inside) return null;
		const l = liftFor(world.layout, inside);
		liftOf.set(id, l);
		return l;
	}

	function nearestDoor(x: number, y: number, z: number): { id: number; door: StreetDoor } | null {
		let best: { id: number; door: StreetDoor; d: number } | null = null;
		for (const id of world.at(x, z, DOOR_REACH)) {
			const inside = world.interior(id);
			// The street doors, and the door out of the stair's headhouse onto the roof (#409).
			const doors = inside.roof ? [...inside.doors, inside.roof.door] : inside.doors;
			for (const door of doors) {
				const passable = walkDoor(door) || door === inside.roof?.door || door.party !== undefined;
				if (!passable || Math.abs(door.y0 - y) > 3) continue;
				const d = distanceToDoor(door, x, z);
				if (d <= DOOR_REACH && (!best || d < best.d)) best = { id, door, d };
			}
		}
		return best;
	}

	function clearPilot() {
		pilotView?.show(null);
		carView?.frame(null);
		rideY = null;
		swing = 0;
		bounds = null;
		shown = null;
		pilotView?.fade(1);
		aboard = false;
		air = 0;
		moving = 0;
		travel = 0;
		pace = 0;
		breath = BREATH_START;
		poser = createFootPoser();
		poses = undefined;
		reactor = createReactionPoser();
		reacts = undefined;
		hands = createHandPoser();
		work = [];
		sinceJob = 0;
		turned = 0;
		atJob = null;
		slideK = 0;
		ball = undefined;
		braceK = 0;
		lieK = 0;
		guardT = 0;
		carryK = carrying ? 1 : 0;
		floor = null;
		trip = null;
		car = null;
		aimed = -1;
		buttonsView?.frame(null, null);
		camera = null;
		out = false;
	}

	function clearSurroundings() {
		pickupView?.frame([], 0, eye, right, up);
		building = -1;
		lobbies = [];
		views.stand(null);
		// Every building inside (#629): the Veritech's frame carries them on.
		if (!all) {
			views.frame(-1, [], 0);
			world.interiors.unfocus();
		}
		if (city.doors) city.doors([]);
		else city.door?.(null);
		doors?.reset();
		shutterView?.frame([]);
		farDoors?.near(new Set());
		sounds = [];
		chimes = [];
		car = null;
		aimed = -1;
		aboard = false;
		buttonsView?.frame(null, null);
		carView?.frame(null);
		liftDoors?.reset();
		liftLeaves?.frame([]);
		liftView?.frame([], '');
		indicator = '';
		staged = false;
	}

	function putAway() {
		clearPilot();
		clearSurroundings();
	}

	/**
	 * Streams building interiors, street door cuts, shutters, lift doors and pickups
	 * round `focus` (#410, #420, #465, #629, #4566). When `localPilot` is non-null
	 * (the local player on foot, not spectating), also drives local lift car rides and button aim.
	 */
	function stepSurroundings(focus: StreamPoint, dtMs: number, localPilot: Pilot | null) {
		staged = true;
		const { x, y, z, headY } = focus;
		const activeTrip = localPilot ? trip : null;
		// The shutters' triangles come out of the lobbies' (#420): together, under the line.
		const lobbyCap =
			(lowPower ? LOBBIES.triangles.lowPower : LOBBIES.triangles.desktop) -
			(shutterView?.triangles ?? 0) -
			(liftLeaves?.triangles ?? 0) -
			(liftView?.triangles ?? 0) -
			(carView?.shown ? carView.triangles : 0) -
			(buttonsView?.triangles ?? 0) -
			reserve;
		let door: { id: number; door: StreetDoor } | null;
		// The office floor drawn is the one the head is on (#1862), never the camera's.
		views.stand(headY);
		const t0 = performance.now();
		if (all) {
			// Every building inside (#629): the one at hand furnished, the rest drawn whole round it.
			door = nearestDoor(x, y, z);
			const on = world.at(x, z);
			building = pickBuilding(on, door?.id ?? null);
			// The lobbies picked as #410's only for their doors, cut open below: their buildings are drawn whole.
			lobbies = stream ? pickLobbies(world.interiors, x, y, z, building, lobbies, lowPower) : [];
			all.frame(x, y, z, budget, building, [], lobbyCap);
		} else {
			// Stream the insides round the focus (#410): what is near is built ahead, a slice at a time.
			world.interiors.focus(x, z);
			world.interiors.step(budget / 2);
			// The building it is in, else the one whose door is near.
			door = nearestDoor(x, y, z);
			const on = world.at(x, z);
			building = pickBuilding(on, door?.id ?? null);
			// And the lobbies of the buildings round about, their street doors open (#410).
			lobbies = stream ? pickLobbies(world.interiors, x, y, z, building, lobbies, lowPower) : [];
			views.frame(
				building,
				lobbies,
				viewsShare(budget, performance.now() - t0),
				undefined,
				lobbyCap
			);
		}
		// What is left of the frame's few milliseconds: the offices and protoculture of the
		// buildings near, worked out ahead, so walking into one never stalls on them (#675).
		warmAround(world.interiors, protoculture, x, y, z, budget - (performance.now() - t0), {
			offices
		});
		const at = door && door.id === building && views.shown(building) ? door.door : null;
		const cuts = pickCuts(
			world.interiors,
			x,
			z,
			at,
			lobbies.filter((id) => views.shown(id)),
			DOOR_CUTS
		);
		if (city.doors) city.doors(cuts);
		else city.door?.(cuts[0] ?? null);
		// The shutters in the street doors round about (#420): the cut ones always.
		if (doors && shutterView) {
			const cut = new Set(cuts.map(shutterKey));
			// A party-wall doorway (#1065) stands open: no shutter.
			const near: ShutterNear[] = world.interiors
				.doorsNear(x, z, SHUTTERS.reach)
				.filter((n) => hasLeaves(n.door))
				.map((n) => {
					const key = shutterKey(n.door);
					return { key, door: n.door, d: n.d, dy: Math.abs(n.door.y0 - y), cut: cut.has(key) };
				});
			const step = doors.step(near, dtMs, shutterMax);
			// With the far doors (#923), the near shutter takes the doorway over from the one already there.
			const drawn = farDoors ? step.drawn.map((d) => ({ ...d, alpha: 1 })) : step.drawn;
			shutterView.frame(drawn);
			farDoors?.near(new Set(drawn.slice(0, shutterMax).map((d) => d.key)));
			sounds = step.sounds;
		}
		// The lift (#465): the building's, its doors on the floor, the ride's beats.
		let liftHere: { lift: Lift; floor: number } | null = null;
		chimes = [];
		car = null;
		let travelling = false;
		aboard = false;
		if (liftDoors && liftLeaves && liftView) {
			const here = lift(activeTrip ? activeTrip.building : building);
			const near: ShutterNear[] = [];
			here?.stops.forEach((s) => {
				const dy = Math.abs(s.y - y);
				const d = toDoors(s, x, z);
				if (dy > SHUTTERS.height || d > LOBBIES.close) return;
				near.push({ key: shutterKey(s.door), door: s.door, d, dy, cut: true, shut: !!activeTrip });
			});
			const step = liftDoors.step(near, dtMs, LIFTS.slots);
			// Between floors (#634): the car on its own, its doors shut, drawn over the slabs it passes.
			travelling = !!activeTrip && carMoving(activeTrip) && !!here;
			const drawn =
				travelling && here && activeTrip
					? [
							{
								key: 'car',
								door: { ...here.stops[activeTrip.from]!.door, y0: y, y1: y + LIFTS.height },
								open: 0,
								alpha: 1
							}
						]
					: step.drawn;
			liftLeaves.frame(drawn);
			// The box over the doors (#571): the floor the car is at, counting as it travels.
			const floor = here ? floorAt(here, y) : -1;
			indicator = drawn.length ? (here?.stops[floor]?.label ?? '') : '';
			liftView.frame(drawn, indicator);
			sounds = doors ? [...sounds, ...step.sounds] : step.sounds;
			// Its doors opening on the floor (#867): called, or the car arrived where it was sent.
			chimes = liftChimes(step.sounds);
			// In the car, stopped (#571): the buttons take the reticle (local pilot only).
			const at = localPilot && here && !activeTrip ? carStop(here, x, y, z) : -1;
			car = localPilot && here && at >= 0 ? { lift: here, at } : null;
			liftHere = drawn.length && here && floor >= 0 ? { lift: here, floor } : null;
			// Aboard (#634): in the car, stopped or riding (local pilot only).
			aboard = !!localPilot && !!here && (at >= 0 || rideY !== null);
			const group = travelling ? CAR_GROUP : WORLD_GROUP;
			liftLeaves.group(group);
			liftView.group(group);
			buttonsView?.group(group);
			carView?.frame(
				travelling && here && activeTrip
					? {
							lift: here,
							from: activeTrip.from,
							y,
							plan: world.interiors.peek(here.id)?.floors[activeTrip.from]?.plan ?? 'open'
						}
					: null
			);
		}
		// The buttons on the car's wall (#577), on the floor the car is at, and the one the reticle is on.
		if (buttonsView) {
			const panel = liftHere
				? buttonPanel(liftHere.lift, liftHere.floor, travelling ? y : undefined)
				: null;
			// The very button the step's use press takes (#2430).
			aimed = localPilot && car ? aimedStop(car.lift, car.at, localPilot, tuning) : -1;
			buttonsView.frame(
				panel,
				panel && liftHere
					? {
							labels: liftHere.lift.stops.map((s) => s.label),
							here: liftHere.floor,
							aimed,
							moving: !!activeTrip
						}
					: null
			);
		}
		const cam = scene.activeCamera;
		if (protoculture && cam) {
			// Protoculture (#361): picked up within reach; the building's own are drawn.
			// With the Endless economy (#1822) a doll's size shows its worth.
			pickupView ??= createPickupView(
				scene,
				look,
				protoculture.economy ? (p) => dollScale(p.id, true) : null
			);
			for (const p of bursts) pickupView.burst(p.x, p.y, p.z);
			bursts.length = 0;
			const view = cam.getViewMatrix().m;
			right.set(view[0]!, view[4]!, view[8]!);
			up.set(view[1]!, view[5]!, view[9]!);
			eye.copyFrom(cam.globalPosition);
			// And what a fallen building threw onto its rubble (#531), nearest first, as the slots allow.
			const own = building >= 0 ? protoculture.left(building) : [];
			// And the rooftop dolls near (#1822), on their roofs.
			const loose = [
				...protoculture.loose(x, z, LOOSE_REACH),
				...protoculture.high(x, z, LOOSE_REACH).filter((p) => !own.includes(p))
			];
			pickupView.frame(
				loose.length ? [...own, ...loose].slice(0, PICKUP_SLOTS) : own,
				dtMs,
				eye,
				right,
				up
			);
		}
	}

	return {
		get building() {
			return building;
		},
		get sounds() {
			return sounds;
		},
		get chimes() {
			return chimes;
		},
		get shutters() {
			return shutterView?.drawn ?? 0;
		},
		get inCar() {
			return car?.at ?? -1;
		},
		get aimed() {
			return aimed;
		},
		get guard() {
			return smoothstep(0, 1, guardT);
		},
		get press() {
			return press;
		},
		get breathing() {
			return breathing && guardT === 0 ? breath.idle : 0;
		},
		get indicator() {
			return indicator;
		},
		get aboard() {
			return aboard;
		},
		get riding() {
			return rideY;
		},
		tram(on) {
			inTram = on;
		},
		ride(now) {
			trip = lifts ? now : null;
		},
		drive(seat) {
			inCar = !!seat;
			carSeat = seat;
		},
		leaving(on) {
			getsOff = on;
		},
		movers(boxes) {
			moverBoxes = boxes;
		},
		carry(on) {
			carrying = on;
		},
		hurt(by) {
			harm = by;
		},
		wear(next) {
			livery = next;
			pilotView?.wear(next);
		},
		blaster(held) {
			// A shot leaves a gun already up.
			if (held && armed && held.fired > armed.fired) {
				sinceShot = 0;
				aimK = 1;
			}
			armed = held;
		},
		downed(on) {
			isDowned = on;
		},
		get walls() {
			return walls;
		},
		get shown() {
			return shown ?? 1;
		},
		see(eye, dtMs) {
			const want =
				eye && bounds ? bodyFade(cylinderGap(eye, bounds), NEAR, CAMERA_FOV, BODY_FADE.pilot) : 1;
			shown = eye && bounds ? easeFade(shown, want, dtMs, BODY_FADE.pilot) : null;
			pilotView?.fade(shown ?? 1);
		},
		climb(now, way) {
			machine = now;
			if (way) climber.go(way);
		},
		get climbsIn() {
			return climbsIn;
		},
		get muzzle() {
			return pilotView?.muzzle() ?? null;
		},
		get grip() {
			return pilotView?.grip() ?? null;
		},
		get hands() {
			const palm = atJob && pilotView?.palm();
			return atJob && palm ? { ...atJob, palm } : null;
		},
		get handy() {
			return handJobs && !!pilotView?.grip();
		},
		get hips() {
			return pilotView?.hips() ?? null;
		},
		frame(pilot, dtMs, zoom, ownEyes = true, streamAt) {
			if (!pilot) {
				if (out) clearPilot();
				if (streamAt) {
					stepSurroundings(streamAt, dtMs, null);
				} else {
					// In the machine a doll's burst is not drawn (#2425): the hand's take has its word.
					bursts.length = 0;
					if (staged || building >= 0) clearSurroundings();
				}
				// In it already, and drawn on the way up (#4084).
				const up = climber.step(machine, null, dtMs);
				const seen = up && onFeet && !(zoom?.firstPerson && ownEyes);
				if (seen) pilotView?.show(climbed(onFeet!, up));
				else if (climbsIn) pilotView?.show(null);
				climbsIn = !!seen;
				return null;
			}
			out = true;
			pilotView ??= createPilotView(scene, cityLookOf(scene), pilotModel, {
				shadow: pilotShadow,
				livery
			});
			pilotView.hurt(harm);
			const { x, y, z } = pilot.position;
			// Riding (#634), the car is under the pilot's feet: the step carries both (#2430).
			rideY = trip ? y : null;
			air = approach(air, pilot.grounded ? 0 : 1, dtMs, AIR_EASE);
			// Riding a car (#634), its floor is under the feet.
			floor = floorUnder(floor, y, pilot.grounded || rideY !== null);
			carryK = approach(carryK, carrying ? 1 : 0, dtMs, CARRY_EASE);
			slideK = approach(slideK, pilot.slide ? 1 : 0, dtMs, SLIDE_EASE);
			// Downed (#1102) mid-roll, it holds where it was under the guard, as the breath does.
			if (!isDowned) ball = tumbleSeen(ball, pilot.tumble, dtMs);
			const lies = lyingOn(pilot.tossed);
			lieSide = lies ?? lieSide;
			lieK = approach(lieK, lies ? 1 : 0, dtMs, SPRAWL_EASE);
			// Sliding off the Cyclone (#4042), the gun is up before any shot.
			const gunUp = !!armed?.out || !!pilot.slide;
			aimK = approach(aimK, gunUp ? 1 : 0, dtMs, gunUp ? AIM_EASE.up : AIM_EASE.down);
			// Only a shot takes the stance (#4081), with nothing in the other hand: the slide has that on the ground.
			const braced = gunStance && !!armed?.out && armed.side === 'R' && !pilot.slide;
			const { in: into, out: outOf } = GUN_STANCE_EASE;
			braceK = approach(braceK, braced ? 1 : 0, dtMs, braced ? into : outOf);
			const kick = sinceShot < 1000 ? kickAt(sinceShot) : 0;
			sinceShot += dtMs;
			moving = easeMoving(moving, pilot.vx, pilot.vz, dtMs);
			travel = easeTravel(travel, pilot.vx, pilot.vz, pilot.facing, dtMs);
			pace = easePace(pace, pilot.vx, pilot.vz, dtMs);
			// Downed (#1102), the breath holds where it was: the guard covers it, then nothing moves.
			guardT = isDowned ? Math.min(1, guardT + dtMs / GUARD.blendMs) : 0;
			press = suitPressOf(pilot.radar);
			if (!isDowned)
				breath = stepBreath(
					breath,
					isStill(pilot.grounded || rideY !== null, pilot.vx, pilot.vz, pilot.crouch),
					dtMs
				);
			// Downed, it holds as it was too, under the guard.
			if (reactions && !isDowned) {
				const { reaction, facing, vx, vz } = pilot;
				const speed = Math.hypot(vx, vz);
				reacts = reactor.step({ how: reaction?.how, shove: reaction?.shove, facing, speed }, dtMs);
			}
			// The hands at a job (#4083); a shot since it began has them, for as long as the gun is up.
			const { job } = pilot;
			sinceJob = job ? sinceJob + dtMs : 0;
			const gunFirst = !!armed?.out && sinceShot <= sinceJob;
			if (handJobs && !isDowned) {
				const doing = gunFirst ? undefined : job;
				const to = doing?.at;
				// They turn to the tank or the part, stood where they are, whichever way they look.
				const turns = to && (doing.how === 'pour' || doing.how === 'scrap');
				const gap = turns
					? turnBetween(
							pilot.facing,
							Math.atan2(to.x - x, to.z - z) - (doing.how === 'pour' ? POUR_SIDE : 0)
						) *
						(1 - moving)
					: 0;
				turned = approach(turned, gap, dtMs, 0.06);
				if (!turns && Math.abs(turned) < 0.002) turned = 0;
				const facing = pilot.facing + turned;
				const [s, c] = [Math.sin(facing), Math.cos(facing)];
				const at = to && {
					x: (to.z - z) * s - (to.x - x) * c,
					y: to.y - y,
					z: (to.x - x) * s + (to.z - z) * c
				};
				work = hands.step({ job: doing?.how, ms: doing?.ms, at }, dtMs);
				atJob = doing ? { how: doing.how, ms: doing.ms, facing } : null;
			} else atJob = null;
			const atWork = !gunFirst && work.some((w) => w.k > 0.2);
			if (carSeat) poser = createFootPoser();
			// Downed, they hold where they were, as the breath does.
			else if (footPoses && !isDowned) {
				const { facing, yaw, vx, vz, stride } = pilot;
				const grounded = pilot.grounded || rideY !== null;
				const braking = pilot.brake !== undefined;
				poses = poser.step(
					{ facing, look: turnBetween(facing, yaw), vx, vz, grounded, braking, stride },
					dtMs
				);
				// `?pilotlean=off`: upright from the hips, whichever way it goes.
				if (!pilotLean) poses = { ...poses, ahead: 0, left: 0, bank: 0 };
			}
			const focus: StreamPoint | null =
				streamAt === undefined ? { x, y, z, headY: lookFrom(pilot, tuning).head.y } : streamAt;
			if (focus) stepSurroundings(focus, dtMs, streamAt === undefined ? pilot : null);
			else {
				if (staged || building >= 0) clearSurroundings();
				aboard = false;
			}
			// In the tram (#932) too.
			if (inTram) aboard = true;
			// Aboard, the model is put away and the camera swings in to the eyes (#634).
			// In first person (#3396), the pilot model is hidden immediately too.
			const fp = !!zoom?.firstPerson && ownEyes;
			swing = Math.max(0, Math.min(1, swing + ((aboard ? 1 : -1) * dtMs) / 1000 / CAR_SWING));
			bounds =
				swing >= 0.5 || fp
					? null
					: pilotBounds(pilot.position, heightAt(pilot.crouch ?? 0, tuning));
			// Sat, carried, thrown or down, they are where core has them (#4084).
			const own =
				carSeat || inCar || aboard || isDowned || pilot.slide || pilot.tossed || pilot.tumble;
			if (own) climber.clear();
			const facing = pilot.facing + turned;
			const climbs = own ? null : climber.step(machine, { at: pilot.position, facing }, dtMs);
			climbsIn = false;
			const show = (drawn: PilotPose | null) => {
				// Nobody to climb in who is not drawn on their own feet.
				onFeet = drawn && !own ? standing(drawn) : null;
				pilotView?.show(drawn && climbs ? climbed(drawn, climbs) : drawn);
			};
			show(
				carSeat
					? carSeat.hidden || fp
						? null
						: seatedPose(x, y, z, pilot.facing, carSeat)
					: swing >= 0.5 || inCar || fp || getsOff
						? null
						: {
								x,
								y,
								z,
								facing: pilot.facing + turned,
								stride: pilot.stride,
								gait: pilot.gait,
								crouch: pilot.crouch ?? 0,
								air,
								// The air pose reads the rise on the scale it was drawn for (#1008).
								vy: (pilot.vy * POSE_JUMP) / tuning.jumpSpeed,
								moving,
								travel,
								pace: pilotLean ? pace : 0,
								carry: carryK,
								...(breathing && breath.idle > 0
									? { breath: breath.phase, idle: breath.idle }
									: {}),
								...(guardT > 0 ? { guard: smoothstep(0, 1, guardT) } : {}),
								...(press > 0 ? { press } : {}),
								...(poses ? { poses } : {}),
								...(reacts ? { reacts } : {}),
								...(work.length ? { work } : {}),
								...(slideK > 0.01 ? { slide: slideK } : {}),
								...(ball ? { tumble: ball } : {}),
								...(lieK > 0.01 ? { lying: { k: lieK, side: lieSide } } : {}),
								// Its hand is on the suit's cuff while the radar's button is pressed, or at a job (#4083).
								...(armed && press < 0.2 && !atWork ? { blaster: armed.side } : {}),
								...(armed && aimK > 0.01 ? { aim: aimK, aimPitch: pilot.pitch + kick } : {}),
								...(braceK > 0.01 && !atWork
									? { brace: braceK, aimPitch: pilot.pitch + kick }
									: {}),
								floor
							}
			);
			// The camera, against the walls and the doors' leaves.
			const leaves: Box[] = [];
			for (const id of world.at(x, z, 4)) {
				const inside = world.interior(id);
				leaves.push(
					...doorLeaves(inside.roof ? [...inside.doors, inside.roof.door] : inside.doors)
				);
			}
			const met = open?.(world, { x, y, z }) ?? world;
			// Every box the boom can reach, zoomed out too (#3396).
			const arm = footReach(tuning, zoom);
			const boxes = [
				...met.near(x, z, Math.max(4, arm.reach), y - arm.down, y + Math.max(5, arm.up)),
				...leaves,
				...moverBoxes
			];
			const doorways = world.doorways(x, z);
			walls = [...boxes, ...doorways];
			// Riding (#634), the eye keeps to the car's floor at once, never eased behind it.
			// In a car (#810), the chase seat behind it: its own boom, its own walls.
			if (inCar) {
				const seat = carSeat?.astride !== undefined ? BIKE_CAMERA : DRIVE_CAMERA;
				const boom = driveReach(seat, zoom);
				const near = [
					...world.near(x, z, Math.max(10, boom.reach), y - 2, y + Math.max(6, boom.up)),
					...moverBoxes
				];
				// In armour (#2915) it meets what the pilot's own does: the doors' leaves too (#3395).
				const armour = carSeat?.armour;
				// Off the ground its boom is at its longest (#3299).
				const legs = armour && footReach(armour.legs, zoom, SHOULDER.aloft);
				const round = legs
					? [
							...met.near(x, z, Math.max(10, legs.reach), y - legs.down, y + Math.max(6, legs.up)),
							...leaves,
							...moverBoxes
						]
					: near;
				walls = armour ? [...round, ...doorways] : near;
				const before = camera;
				camera = driveCamera(pilot, before, dtMs, near, seat, zoom, carSeat ?? undefined);
				// The pilot's own shoulder camera at its size: what it fires is traced through that.
				if (armour) {
					// Off the ground (#3299) it stands further back, for the ground it comes down on.
					aloft =
						armour.aloft ??
						approach(
							aloft,
							armour.air ? 1 : 0,
							dtMs,
							armour.air ? ARMOUR_ALOFT_LAG.up : ARMOUR_ALOFT_LAG.down
						);
					const further = aloft > 1e-3 ? aloft * SHOULDER.aloft : 0;
					const over = footCamera(pilot, before, dtMs, armour.legs, round, doorways, further, zoom);
					camera =
						armour.k >= 1
							? over
							: { ...blendViews(camera, over, smoothstep(0, 1, armour.k)), floor: over.floor };
				}
				bounds = null;
			} else
				camera = footCamera(
					pilot,
					rideY !== null ? null : camera,
					dtMs,
					tuning,
					boxes,
					doorways,
					0,
					zoom
				);
			const k = swing * swing * (3 - 2 * swing);
			const view = k > 0 ? blendViews(camera, carCamera(pilot, tuning), k) : camera;
			return view;
		},
		burst(at) {
			if (protoculture) bursts.push(at);
		},
		dispose() {
			putAway();
			if (all) all.clear();
			else views.dispose();
			shutterView?.dispose();
			liftLeaves?.dispose();
			liftView?.dispose();
			buttonsView?.dispose();
			carView?.dispose();
			pilotView?.dispose();
			pilotView = null;
			pickupView?.dispose();
			pickupView = null;
		}
	};
}
