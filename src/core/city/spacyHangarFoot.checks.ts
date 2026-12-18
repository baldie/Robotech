/**
 * The U.N. Spacy hangar's depot on foot (#1516), checked for a city: shared by
 * the sample (spacyHangarFoot.test) and the sweep over many seeds
 * (spacyHangarFoot.sweep.test, #472).
 *
 * David (2026-12-14): "there are still angles in the un spacey depot that
 * makes the internal walls disappear". His shot: the pilot by the repair kit
 * in the hangar depot's bunker room, the room's walls, ceiling and floor gone,
 * the hall's ceiling top showing under the feet, space and the street's
 * underside round it. The room is the depot's inside, drawn only while the
 * foot stage takes the depot for the building the pilot is at
 * (render/city/footStage, `pickBuilding`), and the foot world found a
 * building only through the grid cells its shell's boxes touch: over most of
 * the room, which runs under the apron past the blockhouse, it found none.
 *
 * So: everywhere in every depot's room the pilot is at that depot; the
 * shoulder camera stays in the room (#1152's check, with the hangar dug under
 * it); and in the hall and its shaft the camera stays in their air.
 */
import { expect } from 'vitest';
import { roomAir } from './bunker';
import type { CityLayout, Rect } from './layout';
import { SPACY } from './spacyHangar';
import { depotsOf } from '../depot/depots';
import { createFootWorld, pickBuilding, type FootWorld } from '../onfoot/world';
import { createPilot, PILOT } from '../onfoot/pilot';
import { footCamera } from '../onfoot/camera';
import { cityWorld, footBoxes, groundBoxes } from '../world/city';
import { cityVolume, HOLD_CLEARANCE, keepInHull } from '../camera/hull';
import { checkFootClip } from '../camera/footClip.checks';

/** The pilot's yaws (a full turn) and pitches (down to steeply up) at each spot. */
const YAWS = 8;
const PITCHES = [-0.6, 0, 0.6, 1];

const inside = (r: Rect, x: number, z: number, pad = 0) =>
	x > r.x0 + pad && x < r.x1 - pad && z > r.z0 + pad && z < r.z1 - pad;

/** The foot world as the game builds it (core/world/city, render/city/biome). */
export function footWorldOf(layout: CityLayout): FootWorld {
	const world = cityWorld(layout);
	return createFootWorld(layout, footBoxes(world), { ground: groundBoxes(world) });
}

/** Every depot's room: the pilot anywhere in it is at that depot, whose inside (the room) is drawn. */
export function checkRoomsAt(
	layout: CityLayout,
	foot: FootWorld = footWorldOf(layout),
	step = 1
): void {
	const depots = depotsOf(layout).filter((d) => d.bunker);
	expect(depots.length, `seed ${layout.seed}: bunkers`).toBeGreaterThan(0);
	const missed: string[] = [];
	for (const d of depots) {
		const air = roomAir(d.bunker!);
		for (let x = air.x0 + PILOT.radius; x < air.x1 - PILOT.radius + 1e-6; x += step)
			for (let z = air.z0 + PILOT.radius; z < air.z1 - PILOT.radius + 1e-6; z += step) {
				const at = pickBuilding(foot.at(x, z), null);
				if (at !== d.building)
					missed.push(
						`seed ${layout.seed} depot ${d.building} at ${x.toFixed(1)}, ${z.toFixed(1)}: at ${at}`
					);
			}
	}
	expect(missed.slice(0, 5), `${missed.length} spots in a room not at its depot`).toEqual([]);
}

/**
 * The shoulder camera in the hangar's hall and shaft, run as main.ts runs it
 * (the foot camera against the foot world's boxes, then the hold's clip): from
 * the hall's floor, the rigs' and the Destroids' tops, and up the shaft, every
 * way round, looking down to up, the eye stays in the hall's air or the
 * shaft's column (out of its head only into the hold, over the street).
 */
export function checkHallCamera(
	layout: CityLayout,
	foot: FootWorld = footWorldOf(layout),
	step = 6
): void {
	const hangars = layout.spacyHangars ?? [];
	expect(hangars.length, `seed ${layout.seed}: a hangar`).toBeGreaterThan(0);
	const volume = cityVolume(layout);
	const escaped: string[] = [];
	// Every depot's hangar (#1771).
	for (const h of hangars) {
		const r = h.hall,
			p = h.pad;
		const heights = [
			h.floor,
			h.floor + SPACY.veritechBox.height,
			h.floor + SPACY.destroidBox.height,
			(h.floor + h.ceiling) / 2,
			h.ceiling - 1,
			h.ceiling + 2,
			h.ground - 2
		];
		for (const y of heights)
			for (let x = r.x0 + 1; x < r.x1; x += step)
				for (let z = r.z0 + 1; z < r.z1; z += step) {
					// Over the hall's ceiling only in the shaft.
					if (y > h.ceiling - 2 && !inside(p, x, z, PILOT.radius)) continue;
					const boxes = [...foot.near(x, z, 4, y - 2, y + 5)];
					for (let k = 0; k < YAWS; k++)
						for (const pitch of PITCHES) {
							const yaw = (k / YAWS) * Math.PI * 2;
							const pilot = { ...createPilot({ x, y, z }, yaw), yaw, pitch };
							const shoulder = footCamera(pilot, null, 16, PILOT, boxes);
							const { eye } = keepInHull(shoulder, volume, HOLD_CLEARANCE.foot);
							const inHall = inside(r, eye.x, eye.z, -1e-6) && eye.y > h.floor && eye.y < h.ceiling;
							const inShaft = inside(p, eye.x, eye.z, -1e-6) && eye.y >= h.ceiling - 1e-6;
							const overStreet = eye.y > h.ground;
							// Into the passage's exit (#1773): its air, drawn with the hall.
							const inPassage = [...(h.passage?.air ?? [])].some(
								(v) =>
									eye.x >= v.x0 &&
									eye.x <= v.x1 &&
									eye.z >= v.z0 &&
									eye.z <= v.z1 &&
									eye.y >= v.y0 &&
									eye.y <= v.y1
							);
							if (!inHall && !inShaft && !overStreet && !inPassage)
								escaped.push(
									`seed ${layout.seed} from ${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)} yaw ${yaw.toFixed(2)} pitch ${pitch}: eye ${eye.x.toFixed(2)}, ${eye.y.toFixed(2)}, ${eye.z.toFixed(2)}`
								);
						}
				}
	}
	expect(escaped.slice(0, 5), `${escaped.length} eyes out of the hall`).toEqual([]);
}

/** All three for a city with the hangar. */
export function checkHangarOnFoot(layout: CityLayout, step = { room: 1, hall: 6, clip: 3 }): void {
	const foot = footWorldOf(layout);
	checkRoomsAt(layout, foot, step.room);
	checkHallCamera(layout, foot, step.hall);
	checkFootClip(layout, step.clip);
}
