// What on foot (#222) draws beyond the city: the pilot, the inside of the
// building they are at (built when they come within reach of one of its
// street doors, or step onto its lot, and let go when they leave), the
// nearest street door cut open in the facade, and a near clip at human scale.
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
import { createInteriorView, type InteriorMeshes } from './interiorView';
import type { CityLook } from './looks';
import { createPickupView, type PickupView } from './pickupView';
import { createPilotView, type PilotView } from './pilotView';

/** Within this (m, on plan) of a street door, its building's inside is drawn and the door cut open. */
const DOOR_REACH = 14;
/** The near clip on foot (m): a wall at arm's length must still draw. */
const NEAR = 0.1;
/** Seconds for the body to go into or out of its jump (#421): quick, but no pop. */
const AIR_EASE = 0.08;

export interface FootStage {
	/**
	 * This frame: the pilot drawn at `pilot` (between steps), or null with the
	 * pilot in the machine, which puts everything away. Returns the camera.
	 */
	frame(pilot: Pilot | null, dtMs: number): ChaseView | null;
	/** Which building's inside is drawn, or -1: for a headless check. */
	readonly building: number;
	dispose(): void;
}

export function createFootStage(
	scene: Scene,
	world: FootWorld,
	city: CityView,
	look: CityLook,
	tuning: PilotTuning,
	protoculture: Protoculture | null = null,
	offices = false
): FootStage {
	// Made with the stage, so the model is in by the time the pilot gets out (#421).
	let pilotView: PilotView | null = createPilotView(scene, look);
	/** 0 on the ground .. 1 in the air, eased so a jump's take-off and landing never pop. */
	let air = 0;
	let pickupView: PickupView | null = null;
	const right = new Vector3();
	const up = new Vector3();
	const eye = new Vector3();
	let inside: { id: number; meshes: InteriorMeshes } | null = null;
	let camera: FootView | null = null;
	let near: number | null = null;
	let building = -1;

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

	function show(id: number) {
		if (inside?.id === id) return;
		inside?.meshes.dispose();
		inside = null;
		building = id;
		if (id < 0) return;
		const b = world.layout.buildings[id]!;
		inside = {
			id,
			meshes: createInteriorView(scene, world.interior(id), b, look, { leaves: false, offices })
		};
	}

	function putAway() {
		pilotView?.show(null);
		air = 0;
		pickupView?.frame([], 0, eye, right, up);
		show(-1);
		city.door?.(null);
		camera = null;
		const cam = scene.activeCamera;
		if (cam && near !== null) cam.minZ = near;
		near = null;
	}

	return {
		get building() {
			return building;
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
			// The building the pilot is in, else the one whose door is near.
			const door = nearestDoor(x, y, z);
			const on = world.at(x, z);
			show(on.length ? (door && on.includes(door.id) ? door.id : on[0]!) : (door?.id ?? -1));
			city.door?.(door && door.id === building ? door.door : null);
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
			pilotView?.dispose();
			pilotView = null;
			pickupView?.dispose();
			pickupView = null;
		}
	};
}

/** Metres on plan from (x, z) to the nearest point of a door's opening. */
function distanceToDoor(d: StreetDoor, x: number, z: number): number {
	const ax = d.a[0],
		az = d.a[1];
	const dx = d.b[0] - ax,
		dz = d.b[1] - az;
	const l2 = dx * dx + dz * dz || 1;
	const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
	return Math.hypot(x - (ax + dx * t), z - (az + dz * t));
}
