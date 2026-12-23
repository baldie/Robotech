// What mastSolid.test.ts and mastSolid.sweep.test.ts share (#2713).
import { FIGHTER_SHAPE } from '../collision/fighterShape';
import { defaultGrazeTuning, type Contact } from '../collision/graze';
import { citySim } from '../city/simCity';
import { STEP_MS } from '../loop';
import type { FlightState } from '../flight/model';
import type { Quat, Vec3 } from '../math';
import { footBoxes, groundBoxes } from '../world/city';
import { occluders, ray } from '../world/occlusion';
import { createFootWorld } from '../onfoot/world';
import { createPilot, PILOT } from '../onfoot/pilot';
import { walkTo } from '../onfoot/walk';
import { depotsOf } from './depots';
import { depotMast, type Mast } from './mast';

export const SEED = 29;
export const sim = citySim('', SEED, { lowPower: false, graze: defaultGrazeTuning });
export const depot = depotsOf(sim.layout)[0]!;
export const top = Math.max(...sim.layout.buildings[depot.building]!.parts.map((p) => p.y1));
export const mast = depotMast(depot, top);
/** Along the front, left to right from the street (core/depot/mast). */
export const side = { x: mast.out.z, z: -mast.out.x };

/** A heading on plan as the flight model's turn about y: +z ahead at 0. */
export const heading = (dx: number, dz: number): Quat => {
	const a = Math.atan2(dx, dz);
	return { x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) };
};

export const nearMast = (p: Vec3, m: Mast = mast, by = 2.5) =>
	Math.hypot(p.x - m.x, p.z - m.z) <= by;

/** A fighter flown level at `y`, from 20 m out toward the street straight at the mast and 3 m past it. */
export function flyAt(y: number): Contact[] {
	const from = { x: mast.x + mast.out.x * 20, y, z: mast.z + mast.out.z * 20 };
	let state: FlightState = {
		position: from,
		orientation: heading(-mast.out.x, -mast.out.z),
		speed: 120
	};
	const d = 120 * (STEP_MS / 1000);
	const out: Contact[] = [];
	for (let i = 0; i < Math.ceil(23 / d); i++) {
		const p = state.position;
		const next = { ...state, position: { x: p.x - mast.out.x * d, y, z: p.z - mast.out.z * d } };
		const r = sim.collider.near(p)(state, next, STEP_MS, FIGHTER_SHAPE);
		if (r.contact) out.push(r.contact);
		state = r.state;
	}
	return out;
}

/** A round from 30 m out in the street at the mast, `up` m over its foot: where it stops, if anywhere. */
export function fireAt(up: number) {
	const y = mast.y + up;
	const from = { x: mast.x + mast.out.x * 30, y, z: mast.z + mast.out.z * 30 };
	const to = { x: mast.x - mast.out.x * 1.2, y, z: mast.z - mast.out.z * 1.2 };
	return ray(occluders(sim.world), from, to, 'playerRound');
}

export const foot = createFootWorld(sim.layout, footBoxes(sim.world), {
	ground: groundBoxes(sim.world)
});

/** The pilot on the roof, 3 m in from the mast along the front, walked at it and on 1.2 m past its middle. */
export function walkAcross() {
	const start = { x: mast.x - side.x * 3, y: mast.y, z: mast.z - side.z * 3 };
	const goal = { x: mast.x + side.x * 1.2, z: mast.z + side.z * 1.2, within: 0.3 };
	const walked = walkTo(createPilot(start, Math.atan2(side.x, side.z)), [goal], foot, PILOT, {
		seconds: 6
	});
	const p = walked.pilot.position;
	return { reached: walked.reached, along: (p.x - mast.x) * side.x + (p.z - mast.z) * side.z };
}
