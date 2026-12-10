// What on foot (#222) draws beyond the city: the pilot, the inside of the
// building they are at (built when they come within reach of one of its
// street doors, or step onto its lot, and let go when they leave), the
// lobbies of the buildings round them with their street doors standing open
// (#410), those doors cut open in the facade, the shutters in the street doors
// that go up as the pilot comes to them (#420), and a near clip at human scale.
// The insides are streamed round the pilot (core/city/stream) and laid out a
// slice at a time inside FRAME_MS, so walking down a street never hitches.
import { Vector3 } from '@babylonjs/core/Maths/math';
import type { Scene } from '@babylonjs/core/scene';
import type { ChaseView } from '../../core/camera/chase';
import type { Box } from '../../core/collision/proxy';
import type { StreetDoor } from '../../core/city/interior';
import { doorLeaves, footCamera, type FootView } from '../../core/onfoot/camera';
import { approach } from '../../core/math';
import type { Pilot, PilotTuning } from '../../core/onfoot/pilot';
import type { Protoculture } from '../../core/onfoot/protoculture';
import type { FootWorld } from '../../core/onfoot/world';
import type { CityView } from './index';
import { distanceToDoor, LOBBIES, pickCuts, pickLobbies } from '../../core/city/stream';
import {
	createShutters,
	shutterKey,
	SHUTTERS,
	type ShutterNear,
	type ShutterSound
} from '../../core/city/shutters';
import { createShutterView } from './shutterView';
import { DOOR_CUTS } from './index';
import { createInsideViews } from './insideViews';
import type { CityLook } from './looks';
import { createPickupView, type PickupView } from './pickupView';
import { createPilotView, type PilotView } from './pilotView';

/** Within this (m, on plan) of a street door, its building's inside is drawn and the door cut open. */
const DOOR_REACH = 14;
/** The near clip on foot (m): a wall at arm's length must still draw. */
const NEAR = 0.1;
/** Seconds for the body to go into or out of its jump (#421): quick, but no pop. */
const AIR_EASE = 0.08;

/**
 * Milliseconds a frame the insides may take to stream in (#410): the stream's
 * slices and the meshes' together. A slice is a floor; one runs every frame
 * that anything waits, whatever its cost.
 */
export const FRAME_MS = { desktop: 3, lowPower: 2 } as const;

export interface FootStageOptions {
	readonly offices?: boolean;
	/** Stream the insides and open the neighbours' doors (#410): `?interiors=off` is false. */
	readonly stream?: boolean;
	/** Shutters in the street doors (#420): `?shutters=off` is false, the doorways as #410 left them. */
	readonly shutters?: boolean;
	readonly lowPower?: boolean;
}

export interface FootStage {
	/**
	 * This frame: the pilot drawn at `pilot` (between steps), or null with the
	 * pilot in the machine, which puts everything away. Returns the camera.
	 */
	frame(pilot: Pilot | null, dtMs: number): ChaseView | null;
	/** Which building's inside is drawn, or -1: for a headless check. */
	readonly building: number;
	/** The shutters that started up or down this frame (#420), for their sounds. */
	readonly sounds: readonly ShutterSound[];
	/** How many shutters drew this frame: for a headless check. */
	readonly shutters: number;
	dispose(): void;
}

export function createFootStage(
	scene: Scene,
	world: FootWorld,
	city: CityView,
	look: CityLook,
	tuning: PilotTuning,
	protoculture: Protoculture | null = null,
	{ offices = false, stream = true, shutters = true, lowPower = false }: FootStageOptions = {}
): FootStage {
	// Made with the stage, so the model is in by the time the pilot gets out (#421).
	let pilotView: PilotView | null = createPilotView(scene, look);
	/** 0 on the ground .. 1 in the air, eased so a jump's take-off and landing never pop. */
	let air = 0;

	const views = createInsideViews(scene, world, look, { offices, sliced: stream });
	const budget = lowPower ? FRAME_MS.lowPower : FRAME_MS.desktop;
	let lobbies: number[] = [];
	let pickupView: PickupView | null = null;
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

	function nearestDoor(x: number, y: number, z: number): { id: number; door: StreetDoor } | null {
		let best: { id: number; door: StreetDoor; d: number } | null = null;
		for (const id of world.at(x, z, DOOR_REACH)) {
			const inside = world.interior(id);
			// The street doors, and the door out of the stair's headhouse onto the roof (#409).
			const doors = inside.roof ? [...inside.doors, inside.roof.door] : inside.doors;
			for (const door of doors) {
				if ((!door.street && door !== inside.roof?.door) || Math.abs(door.y0 - y) > 3) continue;
				const d = distanceToDoor(door, x, z);
				if (d <= DOOR_REACH && (!best || d < best.d)) best = { id, door, d };
			}
		}
		return best;
	}

	function putAway() {
		pilotView?.show(null);
		air = 0;
		pickupView?.frame([], 0, eye, right, up);
		building = -1;
		lobbies = [];
		views.frame(-1, [], 0);
		world.interiors.unfocus();
		if (city.doors) city.doors([]);
		else city.door?.(null);
		doors?.reset();
		shutterView?.frame([]);
		sounds = [];
		camera = null;
		const cam = scene.activeCamera;
		if (cam && near !== null) cam.minZ = near;
		near = null;
	}

	return {
		get building() {
			return building;
		},
		get sounds() {
			return sounds;
		},
		get shutters() {
			return shutterView?.drawn ?? 0;
		},
		frame(pilot, dtMs) {
			if (!pilot) {
				if (near !== null || building >= 0) putAway();
				return null;
			}
			const cam = scene.activeCamera;
			if (cam && near === null) {
				near = cam.minZ;
				cam.minZ = NEAR;
			}
			pilotView ??= createPilotView(scene, look);
			const { x, y, z } = pilot.position;
			air = approach(air, pilot.grounded ? 0 : 1, dtMs, AIR_EASE);
			pilotView.show({
				x,
				y,
				z,
				facing: pilot.facing,
				stride: pilot.stride,
				gait: pilot.gait,
				crouch: pilot.crouch ?? 0,
				air,
				vy: pilot.vy
			});
			// Stream the insides round the pilot (#410): what is near is built ahead, a slice at a time.
			const t0 = performance.now();
			world.interiors.focus(x, z);
			world.interiors.step(budget / 2);
			// The building the pilot is in, else the one whose door is near.
			const door = nearestDoor(x, y, z);
			const on = world.at(x, z);
			building = on.length ? (door && on.includes(door.id) ? door.id : on[0]!) : (door?.id ?? -1);
			// And the lobbies of the buildings round about, their street doors open (#410).
			lobbies = stream ? pickLobbies(world.interiors, x, y, z, building, lobbies, lowPower) : [];
			views.frame(
				building,
				lobbies,
				Math.max(budget - (performance.now() - t0), 0),
				undefined,
				// The shutters' triangles come out of the lobbies' (#420): together, under the line.
				(lowPower ? LOBBIES.triangles.lowPower : LOBBIES.triangles.desktop) -
					(shutterView?.triangles ?? 0)
			);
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
				const near: ShutterNear[] = world.interiors.doorsNear(x, z, SHUTTERS.reach).map((n) => {
					const key = shutterKey(n.door);
					return { key, door: n.door, d: n.d, dy: Math.abs(n.door.y0 - y), cut: cut.has(key) };
				});
				const step = doors.step(near, dtMs, shutterMax);
				shutterView.frame(step.drawn);
				sounds = step.sounds;
			}
			// The camera, against the walls and the doors' leaves.
			const leaves: Box[] = [];
			for (const id of world.at(x, z, 4)) {
				const inside = world.interior(id);
				leaves.push(
					...doorLeaves(inside.roof ? [...inside.doors, inside.roof.door] : inside.doors)
				);
			}
			const boxes = [...world.near(x, z, 4, y - 2, y + 5), ...leaves];
			camera = footCamera(pilot, camera, dtMs, tuning, boxes);
			if (protoculture && cam) {
				// Protoculture (#361): picked up within reach; the building's own are drawn.
				pickupView ??= createPickupView(scene, look);
				for (const p of protoculture.step(x, y, z)) pickupView.burst(p.x, p.y, p.z);
				const view = cam.getViewMatrix().m;
				right.set(view[0]!, view[4]!, view[8]!);
				up.set(view[1]!, view[5]!, view[9]!);
				eye.copyFrom(cam.globalPosition);
				pickupView.frame(building >= 0 ? protoculture.left(building) : [], dtMs, eye, right, up);
			}
			return camera;
		},
		dispose() {
			putAway();
			views.dispose();
			shutterView?.dispose();
			pilotView?.dispose();
			pilotView = null;
			pickupView?.dispose();
			pickupView = null;
		}
	};
}
