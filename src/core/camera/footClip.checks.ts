/**
 * The shoulder camera in a bunker's room (#1152), checked for every depot of
 * a city: shared by the sample (footClip.test) and the sweep over every seed
 * (footClip.sweep.test, #472).
 *
 * David (2026-12-12): beside the repair kit, the view showed open space, Earth
 * and the deck, instead of the room; backing up put the walls back. The
 * shoulder camera itself stayed in the room; the hold's clip after it (main.ts,
 * `keepInHull`) did not. It brought the eye in from the aim point, 12 m ahead,
 * and looking up at a near wall that point is through the wall and over the
 * street. So the check runs the camera as main.ts does, the foot camera
 * against the walls the foot world hands it, then the hold's clip, and asks
 * that the eye stays in the room's air, under its ceiling, from poses round
 * the rack and over the whole room, every way round, looking down to up.
 */
import { expect } from 'vitest';
import { roomAir, type Bunker } from '../city/bunker';
import type { CityLayout, Rect } from '../city/layout';
import { createFootWorld } from '../onfoot/world';
import { createPilot, PILOT } from '../onfoot/pilot';
import { doorLeaves, footCamera } from '../onfoot/camera';
import { cityWorld, footBoxes, groundBoxes } from '../world/city';
import { depotsOf } from '../depot/depots';
import { cityVolume, HOLD_CLEARANCE, keepInHull } from './hull';

/** The pilot's yaws (a full turn) and pitches (down to steeply up) at each spot. */
const YAWS = 12;
const PITCHES = [-0.6, 0, 0.3, 0.6, 1];

/** A depot's passage down to its hangar (#1773), if it has one. */
const passageOf = (layout: CityLayout, building: number) =>
	layout.spacyHangars?.find((h) => h.building === building)?.passage ?? null;

const contains = (r: Rect, x: number, z: number, pad: number) =>
	x >= r.x0 + pad && x <= r.x1 - pad && z >= r.z0 + pad && z <= r.z1 - pad;

/** Spots on the room's floor: round the rack (within 2 m), and a coarse grid over the room. */
function spots(b: Bunker, air: Rect, step: number): [number, number][] {
	const out: [number, number][] = [];
	for (let dx = -2; dx <= 2; dx += 1)
		for (let dz = -2; dz <= 2; dz += 1) out.push([b.rack.x + dx, b.rack.z + dz]);
	for (let x = air.x0 + 0.5; x <= air.x1 - 0.5; x += step)
		for (let z = air.z0 + 0.5; z <= air.z1 - 0.5; z += step) out.push([x, z]);
	// Where the body fits, clear of the walls by its radius.
	return out.filter(([x, z]) => contains(air, x, z, PILOT.radius + 0.05));
}

/** Every depot's room: the eye, after the hold's clip, never leaves it. */
export function checkFootClip(layout: CityLayout, step = 2): void {
	const world = cityWorld(layout);
	const foot = createFootWorld(layout, footBoxes(world), { ground: groundBoxes(world) });
	const volume = cityVolume(layout);
	const depots = depotsOf(layout).filter((d) => d.bunker);
	expect(depots.length, `seed ${layout.seed}: bunkers`).toBeGreaterThan(0);
	for (const d of depots) {
		const b = d.bunker!;
		const air = roomAir(b);
		const y = b.deep;
		for (const [x, z] of spots(b, air, step)) {
			// The walls round the pilot as render/city/footStage gathers them.
			const leaves = foot.at(x, z, 4).flatMap((id) => doorLeaves(foot.interior(id).doors));
			const boxes = [...foot.near(x, z, 4, y - 2, y + 5), ...leaves];
			for (let k = 0; k < YAWS; k++)
				for (const pitch of PITCHES) {
					const yaw = (k / YAWS) * Math.PI * 2;
					const pilot = { ...createPilot({ x, y, z }, yaw), yaw, pitch };
					const shoulder = footCamera(pilot, null, 16, PILOT, boxes);
					const { eye } = keepInHull(shoulder, volume, HOLD_CLEARANCE.foot);
					const where = `seed ${layout.seed} depot ${d.building} at ${x.toFixed(1)}, ${z.toFixed(1)} yaw ${yaw.toFixed(2)} pitch ${pitch}: eye ${eye.x.toFixed(2)}, ${eye.y.toFixed(2)}, ${eye.z.toFixed(2)}`;
					// Out through the passage's doorway (#1773) is still under the street, its air drawn.
					const out = passageOf(layout, d.building);
					const through =
						!!out &&
						[out.slot, ...out.air].some(
							(v) =>
								eye.x >= v.x0 && eye.x <= v.x1 && eye.z >= v.z0 && eye.z <= v.z1 && eye.y <= v.y1
						);
					expect(contains(air, eye.x, eye.z, -1e-6) || through, `${where} left the room`).toBe(
						true
					);
					expect(eye.y, `${where} over the ceiling`).toBeLessThan(b.ground);
					expect(eye.y, `${where} under the floor`).toBeGreaterThan(b.deep);
				}
		}
	}
}
