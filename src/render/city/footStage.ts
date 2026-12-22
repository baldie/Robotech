// What on foot (#222) draws beyond the city: the pilot, the inside of the
// building they are at (built when they come within reach of one of its
// street doors, or step onto its lot, and let go when they leave), the
// lobbies of the buildings round them with their street doors standing open
// (#410), those doors cut open in the facade, the shutters in the street doors
// that go up as the pilot comes to them (#420), the lifts in the tall
// buildings and their rides (#465), the car riding its shaft with the pilot
// in it, seen through their eyes (#634), and a near clip at human scale.
// The insides are streamed round the pilot (core/city/stream) and laid out a
// slice at a time inside FRAME_MS, so walking down a street never hitches.
import { driveCamera } from '../../core/drive/camera';
import { Vector3 } from '@babylonjs/core/Maths/math';
import type { Scene } from '@babylonjs/core/scene';
import type { ChaseView } from '../../core/camera/chase';
import { FOOT_NEAR } from '../../core/camera/hull';
import type { Box } from '../../core/collision/proxy';
import { walkDoor, type StreetDoor } from '../../core/city/interior';
import {
	blendViews,
	CAR_SWING,
	carCamera,
	doorLeaves,
	footCamera,
	type FootView
} from '../../core/onfoot/camera';
import { approach, smoothstep, type Vec3 } from '../../core/math';
import type { Pilot, PilotTuning } from '../../core/onfoot/pilot';
import type { Protoculture } from '../../core/onfoot/protoculture';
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
	createLiftRide,
	floorAt,
	liftFor,
	LIFTS,
	toDoors,
	type Lift,
	type LiftWarp
} from '../../core/city/lifts';
import {
	POSE_JUMP,
	heightAt,
	lookFrom,
	STAND_STILL,
	type FootIntent
} from '../../core/onfoot/pilot';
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
import { aimedButton, buttonPanel } from '../../core/city/liftButtons';
import { DOOR_CUTS } from './index';
import { createInsideViews } from './insideViews';
import type { AllInsides } from './allInsides';
import type { CeilingLights } from '../../core/city/ceilingLights';
import type { CityLook } from './looks';
import { createPickupView, PICKUP_SLOTS, type PickupView } from './pickupView';
import { dollScale } from '../../core/economy/dolls';
import { createPilotView, type PilotPose, type PilotView } from './pilotView';
import type { PilotModel } from '../../core/onfoot/pilotModel';
import type { Livery } from '../../core/livery/livery';
import {
	BREATH_START,
	easeMoving,
	easePace,
	easeTravel,
	GUARD,
	isStill,
	stepBreath,
	type BreathState
} from '../../core/onfoot/pilotRig';
import { floorUnder } from '../../core/onfoot/shadow';
import { suitPressOf } from '../../core/onfoot/suitRadar';
import { warmAround } from '../../core/onfoot/warm';

/** Within this (m, on plan) of a street door, its building's inside is drawn and the door cut open. */
const DOOR_REACH = 14;
const NEAR = FOOT_NEAR;
/** Seconds for the body to go into or out of its jump (#421): quick, but no pop. */
const AIR_EASE = 0.08;
/** The arm takes up the kit's weight, or lets it go, over about three of these (s, #862). */
const CARRY_EASE = 0.06;

/**
 * Milliseconds a frame the insides may take to stream in (#410): the stream's
 * slices and the meshes' together. A slice is a floor; one runs every frame
 * that anything waits, whatever its cost.
 */
export const FRAME_MS = { desktop: 3, lowPower: 2 } as const;

/** Protoculture out on a fallen building's rubble (#531) is drawn within this (m) of the pilot. */
const LOOSE_REACH = 40;

/** The seat the pilot sits in (#1333): which, and where in the car's frame (core/drive seatSpot). */
export interface CarSeatPose {
	readonly seat: 'driver' | 'passenger';
	readonly right: number;
	readonly up: number;
	readonly ahead: number;
}

/** The pilot sat in the car (#1333): the seat's spot turned to the car's heading from its middle (x, y, z). */
export function seatedPose(
	x: number,
	y: number,
	z: number,
	facing: number,
	seat: CarSeatPose
): PilotPose {
	// The car's right is (cos, -sin), its nose (sin, cos): core/drive carDistance's frame.
	const c = Math.cos(facing),
		s = Math.sin(facing);
	return {
		x: x + c * seat.right + s * seat.ahead,
		y: y + seat.up,
		z: z - s * seat.right + c * seat.ahead,
		facing,
		stride: 0,
		gait: 0,
		seat: seat.seat
	};
}

export interface FootStageOptions {
	readonly offices?: boolean;
	/** Stream the insides and open the neighbours' doors (#410): `?interiors=off` is false. */
	readonly stream?: boolean;
	/** Shutters in the street doors (#420): `?shutters=off` is false, the doorways as #410 left them. */
	readonly shutters?: boolean;
	/** Lifts in the tall buildings (#465): `?elevators=off` is false. */
	readonly lifts?: boolean;
	/**
	 * The lift in real time (#634): the pilot hidden in the car, the camera at
	 * their eyes, the car riding the shaft. `?liftride=off` is false: #465's
	 * dip to black, the camera over the shoulder.
	 */
	readonly liftRide?: boolean;
	/** The pilot leans in from the hips walking and running (#659): `?pilotlean=off` is false, upright. */
	readonly pilotLean?: boolean;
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
	/** Building destruction (#626): a hurt building's ceiling lights go out. Null, never. */
	readonly lights?: CeilingLights | null;
	/** Which model the pilot is drawn with (#649): David's TRELLIS pilot, or `?pilot=old`. */
	readonly pilot?: PilotModel;
	/** The player's colour on the pilot's helmet stripe (#1578): red by default. */
	readonly livery?: Livery;
	/**
	 * The use press presses the suit's radar button (#1158, core/onfoot/suitRadar)
	 * when no lift's button takes it: `?radarzoom=off` is false, the press as #577 left it.
	 */
	readonly radarZoom?: boolean;
}

export interface FootStage {
	/**
	 * This frame: the pilot drawn at `pilot` (between steps), or null with the
	 * pilot in the machine, which puts everything away. Returns the camera.
	 */
	frame(pilot: Pilot | null, dtMs: number): ChaseView | null;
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
	/** 0 clear .. 1 black: the screen's dip at a ride's end (#465, `?liftride=off`). */
	readonly fade: number;
	/** The pilot is in a lift car, hidden, the camera at their eyes (#634): for a headless check. */
	readonly aboard: boolean;
	/**
	 * Carrying the repair kit (#862): the right arm takes the carry from the
	 * next frame, eased in and out. Off by default and with `?carrypose=off`.
	 */
	carry(on: boolean): void;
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
	/**
	 * The moving solids near the pilot this frame (#1016, core/world/movers):
	 * the trams' cars, which the camera keeps inside as it does the walls.
	 */
	movers(boxes: readonly Box[]): void;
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
	/** The car's floor as it rides its shaft (#634), or null: for a headless check. */
	readonly riding: number | null;
	/**
	 * The pilot's intent this step, through the lift (#465): a use press with
	 * the reticle on another floor's button rides there (#577); standing on the
	 * car's floor while it rides, only looking round (#634), or with
	 * `?liftride=off` standing still and once, under the black, the move to
	 * the new floor.
	 */
	intent(intent: FootIntent): FootIntent;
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
		liftRide = true,
		pilotLean = true,
		breath: breathing = true,
		pilotShadow = true,
		lowPower = false,
		reserve = 0,
		wrecks = false,
		all = null,
		farDoors = null,
		lights = null,
		pilot: pilotModel = 'trellis',
		livery = 'red',
		radarZoom = true
	}: FootStageOptions = {}
): FootStage {
	// Made with the stage, so the model is in by the time the pilot gets out (#421).
	let pilotView: PilotView | null = createPilotView(scene, look, pilotModel, {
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
	let carrying = false;
	let inTram = false;
	let inCar = false;
	let carSeat: CarSeatPose | null = null;
	/** The trams' cars near the pilot (#1016), for the camera. */
	let moverBoxes: readonly Box[] = [];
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
	let near: number | null = null;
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
	const ride = createLiftRide({ moving: liftRide });
	// The car riding its shaft (#634), and the pilot's feet on its floor while it does.
	const carView = lifts && liftRide ? createLiftCarView(scene, look) : null;
	let rideY: number | null = null;
	/** 0 over the shoulder .. 1 at the pilot's eyes, in a car (#634). */
	let swing = 0;
	/** The pilot's bounds as drawn this frame, null with the model put away (#1090). */
	let bounds: CylinderBounds | null = null;
	/** How much of the pilot draws, null after a cut (#1090). */
	let shown: number | null = null;
	let aboard = false;
	const liftOf = new Map<number, Lift | null>();
	let riding: Lift | null = null;
	/** The car the pilot stands in, stopped, and the button aimed at (#571, #577). */
	let car: { lift: Lift; at: number } | null = null;
	let aimed = -1;
	const buttonsView = lifts ? createLiftButtonsView(scene) : null;
	let fade = 0;
	let indicator = '';
	let warp: LiftWarp | null = null;
	let warped = false;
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

	function putAway() {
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
		guardT = 0;
		carryK = carrying ? 1 : 0;
		floor = null;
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
		ride.reset();
		riding = null;
		car = null;
		aimed = -1;
		buttonsView?.frame(null, null);
		fade = 0;
		warp = null;
		warped = false;
		liftDoors?.reset();
		liftLeaves?.frame([]);
		liftView?.frame([], '');
		indicator = '';
		camera = null;
		const cam = scene.activeCamera;
		if (cam && near !== null) cam.minZ = near;
		near = null;
	}

	/** The use press went to a lift's button this step (#577), not the suit's radar's (#1158). */
	let took = false;
	/** The pilot's intent this step through the lift (#465): see FootStage `intent`. */
	function liftIntent(intent: FootIntent): FootIntent {
		took = false;
		/** Standing in the moving car (#634): on its floor, looking round, going nowhere. */
		const held = (y: number): FootIntent => ({
			...STAND_STILL,
			turn: intent.turn,
			tilt: intent.tilt,
			ride: y
		});
		// A press on a button (#577): ride to its floor. Not the car's own.
		if (intent.use && car && aimed >= 0 && ride.go(car.lift, car.at, aimed)) {
			riding = car.lift;
			took = true;
			if (liftRide) rideY = car.lift.stops[car.at]!.y;
			car = null;
			aimed = -1;
			return rideY !== null ? held(rideY) : STAND_STILL;
		}
		// The ride's last step lands the pilot on the floor picked, then lets go.
		if (rideY !== null) {
			const y = rideY;
			if (!ride.riding) rideY = null;
			return held(y);
		}
		if (warp) {
			const to = warp;
			warp = null;
			warped = true;
			return { ...STAND_STILL, warp: to };
		}
		return ride.riding ? STAND_STILL : intent;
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
		get fade() {
			return fade;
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
		drive(seat) {
			inCar = !!seat;
			carSeat = seat;
		},
		movers(boxes) {
			moverBoxes = boxes;
		},
		carry(on) {
			carrying = on;
		},
		downed(on) {
			isDowned = on;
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
		get grip() {
			return pilotView?.grip() ?? null;
		},
		intent(intent) {
			// The suit's radar button (#1158) rides every intent the lift hands on, held
			// or not, so its press edge is the input's; a lift's button press is not its.
			const radar = radarZoom && !!intent.radar;
			const next = liftIntent(intent);
			if (!radar && !next.radar) return next;
			return { ...next, radar, ...(took ? { taken: true } : {}) };
		},
		frame(pilot, dtMs) {
			if (!pilot) {
				// In the machine a doll's burst is not drawn (#2425): the hand's take has its word.
				bursts.length = 0;
				if (near !== null || building >= 0) putAway();
				return null;
			}
			const cam = scene.activeCamera;
			if (cam && near === null) {
				near = cam.minZ;
				cam.minZ = NEAR;
			}
			pilotView ??= createPilotView(scene, look, pilotModel, { shadow: pilotShadow, livery });
			// The ride (#465), stepped first: riding its shaft (#634), the car carries the pilot.
			const r = liftDoors ? ride.step(dtMs) : null;
			if (r && r.car !== null) rideY = r.car;
			const body: Pilot =
				rideY !== null ? { ...pilot, position: { ...pilot.position, y: rideY } } : pilot;
			const { x, y, z } = body.position;
			air = approach(air, pilot.grounded ? 0 : 1, dtMs, AIR_EASE);
			// Riding a car (#634), its floor is under the feet.
			floor = floorUnder(floor, y, pilot.grounded || rideY !== null);
			carryK = approach(carryK, carrying ? 1 : 0, dtMs, CARRY_EASE);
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
			views.stand(lookFrom(body, tuning).head.y);
			const t0 = performance.now();
			if (all) {
				// Every building inside (#629): the one the pilot is at furnished, the rest drawn whole round it.
				door = nearestDoor(x, y, z);
				const on = world.at(x, z);
				building = pickBuilding(on, door?.id ?? null);
				// The lobbies picked as #410's only for their doors, cut open below: their buildings are drawn whole.
				lobbies = stream ? pickLobbies(world.interiors, x, y, z, building, lobbies, lowPower) : [];
				all.frame(x, y, z, budget, building, [], lobbyCap);
			} else {
				// Stream the insides round the pilot (#410): what is near is built ahead, a slice at a time.
				world.interiors.focus(x, z);
				world.interiors.step(budget / 2);
				// The building the pilot is in, else the one whose door is near.
				door = nearestDoor(x, y, z);
				const on = world.at(x, z);
				building = pickBuilding(on, door?.id ?? null);
				// And the lobbies of the buildings round about, their street doors open (#410).
				lobbies = stream ? pickLobbies(world.interiors, x, y, z, building, lobbies, lowPower) : [];
				views.frame(
					building,
					lobbies,
					Math.max(budget - (performance.now() - t0), 0),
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
					.filter((n) => n.door.party === undefined)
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
			// The lift (#465): the building's, its doors on the pilot's floor, the ride's beats.
			let liftHere: { lift: Lift; floor: number } | null = null;
			chimes = [];
			car = null;
			let travelling = false;
			aboard = false;
			if (liftDoors && liftLeaves && liftView && r) {
				fade = r.fade;
				if (r.warp) warp = r.warp;
				const here = ride.riding ? riding : lift(building);
				if (!ride.riding) riding = null;
				const near: ShutterNear[] = [];
				here?.stops.forEach((s, i) => {
					const dy = Math.abs(s.y - y);
					const d = toDoors(s, x, z);
					if (dy > SHUTTERS.height || d > LOBBIES.close) return;
					const key = shutterKey(s.door);
					near.push({ key, door: s.door, d, dy, cut: true, shut: i === r.shut || r.held });
				});
				const step = liftDoors.step(near, dtMs, LIFTS.slots);
				// Between floors (#634): the car on its own, its doors shut, drawn over the slabs it passes.
				travelling = r.phase === 'travel' && r.car !== null && !!here && !!carView;
				const drawn =
					travelling && here
						? [
								{
									key: 'car',
									door: { ...here.stops[r.shut]!.door, y0: y, y1: y + LIFTS.height },
									open: 0,
									alpha: 1
								}
							]
						: step.drawn;
				liftLeaves.frame(drawn);
				// The box over the doors (#571): the floor the car is at, counting as it travels.
				const floor = !here ? -1 : ride.riding ? r.floor : floorAt(here, y);
				indicator = drawn.length ? (here?.stops[floor]?.label ?? '') : '';
				liftView.frame(drawn, indicator);
				sounds = doors ? [...sounds, ...step.sounds] : step.sounds;
				// Its doors opening on the pilot's floor (#867): called, or the car arrived where it was sent.
				chimes = liftChimes(step.sounds);
				// In the car, stopped (#571): the buttons take the reticle.
				const at = here && !ride.riding ? carStop(here, x, y, z) : -1;
				car = here && at >= 0 ? { lift: here, at } : null;
				liftHere = drawn.length && here && floor >= 0 ? { lift: here, floor } : null;
				// Aboard (#634): in the car, stopped or riding.
				aboard = liftRide && !!here && (at >= 0 || rideY !== null);
				const group = travelling ? CAR_GROUP : WORLD_GROUP;
				liftLeaves.group(group);
				liftView.group(group);
				buttonsView?.group(group);
				carView?.frame(
					travelling && here
						? {
								lift: here,
								from: r.shut,
								y,
								plan: world.interiors.peek(here.id)?.floors[r.shut]?.plan ?? 'open'
							}
						: null
				);
			}
			// In the tram (#932) too.
			if (inTram) aboard = true;
			// Aboard, the model is put away and the camera swings in to the eyes (#634).
			swing = Math.max(0, Math.min(1, swing + ((aboard ? 1 : -1) * dtMs) / 1000 / CAR_SWING));
			bounds =
				swing >= 0.5 ? null : pilotBounds(body.position, heightAt(pilot.crouch ?? 0, tuning));
			pilotView.show(
				carSeat
					? seatedPose(x, y, z, pilot.facing, carSeat)
					: swing >= 0.5 || inCar
						? null
						: {
								x,
								y,
								z,
								facing: pilot.facing,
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
			const boxes = [...world.near(x, z, 4, y - 2, y + 5), ...leaves, ...moverBoxes];
			// A ride's move (#465) is a cut: the camera starts again behind the pilot.
			if (warped) camera = null;
			warped = false;
			// Riding (#634), the eye keeps to the car's floor at once, never eased behind it.
			// In a car (#810), the chase seat behind it: its own boom, its own walls.
			if (inCar) {
				const near = [...world.near(x, z, 10, y - 2, y + 6), ...moverBoxes];
				camera = driveCamera(body, camera, dtMs, near);
				bounds = null;
			} else camera = footCamera(body, rideY !== null ? null : camera, dtMs, tuning, boxes);
			const k = swing * swing * (3 - 2 * swing);
			const view = k > 0 ? blendViews(camera, carCamera(body, tuning), k) : camera;
			// The buttons on the car's wall (#577), on the floor the car is at, and the one the reticle is on.
			if (buttonsView) {
				const panel = liftHere
					? buttonPanel(liftHere.lift, liftHere.floor, travelling ? y : undefined)
					: null;
				const { eye, target } = view;
				const dir = { x: target.x - eye.x, y: target.y - eye.y, z: target.z - eye.z };
				aimed = panel && car ? aimedButton(panel, eye, dir) : -1;
				if (aimed === car?.at) aimed = -1;
				buttonsView.frame(
					panel,
					panel && liftHere
						? {
								labels: liftHere.lift.stops.map((s) => s.label),
								here: liftHere.floor,
								aimed,
								moving: ride.riding
							}
						: null
				);
			}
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
