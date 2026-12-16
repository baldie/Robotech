// The depot comms mast stands solid (#1699): the craft, a round and the pilot
// all meet it, and it is gone once its depot falls.
import { describe, expect, it } from 'vitest';
import { FIGHTER_SHAPE } from '../collision/fighterShape';
import { defaultGrazeTuning, type Contact } from '../collision/graze';
import { citySim } from '../city/simCity';
import { collapseBoxes, restoreBoxes, rubbleShape } from '../city/ruin';
import { fittingBoxes } from '../city/fittings';
import { STEP_MS } from '../loop';
import type { FlightState } from '../flight/model';
import type { Quat, Vec3 } from '../math';
import { footBoxes, groundBoxes } from '../world/city';
import { LAYER } from '../world/layers';
import { occluders, ray } from '../world/occlusion';
import { createFootWorld } from '../onfoot/world';
import { createPilot, PILOT } from '../onfoot/pilot';
import { walkTo } from '../onfoot/walk';
import { depotsOf } from './depots';
import { DEPOT_MAST, depotMast, MAST_TIERS, mastRing, mastSolids, type Mast } from './mast';

const SEED = 29;
const sim = citySim('', SEED, { lowPower: false, graze: defaultGrazeTuning });
const depot = depotsOf(sim.layout)[0]!;
const top = Math.max(...sim.layout.buildings[depot.building]!.parts.map((p) => p.y1));
const mast = depotMast(depot, top);
/** Along the front, left to right from the street (core/depot/mast). */
const side = { x: mast.out.z, z: -mast.out.x };

/** A heading on plan as the flight model's turn about y: +z ahead at 0. */
const heading = (dx: number, dz: number): Quat => {
	const a = Math.atan2(dx, dz);
	return { x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) };
};

const nearMast = (p: Vec3, m: Mast = mast, by = 2.5) => Math.hypot(p.x - m.x, p.z - m.z) <= by;

/** A fighter flown level at `y`, from 20 m out toward the street straight at the mast and 3 m past it. */
function flyAt(y: number): Contact[] {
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
function fireAt(up: number) {
	const y = mast.y + up;
	const from = { x: mast.x + mast.out.x * 30, y, z: mast.z + mast.out.z * 30 };
	const to = { x: mast.x - mast.out.x * 1.2, y, z: mast.z - mast.out.z * 1.2 };
	return ray(occluders(sim.world), from, to, 'playerRound');
}

const foot = createFootWorld(sim.layout, footBoxes(sim.world), { ground: groundBoxes(sim.world) });

/** The pilot on the roof, 3 m in from the mast along the front, walked at it and on 1.2 m past its middle. */
function walkAcross() {
	const start = { x: mast.x - side.x * 3, y: mast.y, z: mast.z - side.z * 3 };
	const goal = { x: mast.x + side.x * 1.2, z: mast.z + side.z * 1.2, within: 0.3 };
	const walked = walkTo(createPilot(start, Math.atan2(side.x, side.z)), [goal], foot, PILOT, {
		seconds: 6
	});
	const p = walked.pilot.position;
	return { reached: walked.reached, along: (p.x - mast.x) * side.x + (p.z - mast.z) * side.z };
}

describe('the depot comms mast stands solid (#1699)', () => {
	it('is built from depotMast: the lattice in tiers round its triangle, then the pole to the light', () => {
		const boxes = mastSolids(mast);
		expect(boxes.length).toBe(MAST_TIERS + 1);
		expect(boxes[0]!.center.y - boxes[0]!.half.y).toBeCloseTo(mast.y);
		expect(boxes[MAST_TIERS - 1]!.center.y + boxes[MAST_TIERS - 1]!.half.y).toBeCloseTo(mast.head);
		const pole = boxes[MAST_TIERS]!;
		expect(pole.center.y + pole.half.y).toBeCloseTo(mast.light.y);
		expect(pole.center.y - pole.half.y).toBeCloseTo(mast.head);
		// Each tier holds the lattice's legs at its foot: never thinner than drawn.
		for (let k = 0; k < MAST_TIERS; k++) {
			const b = boxes[k]!;
			for (const [x, z] of mastRing(mast, k / MAST_TIERS)) {
				expect(Math.abs(x - b.center.x)).toBeLessThanOrEqual(b.half.x + 1e-9);
				expect(Math.abs(z - b.center.z)).toBeLessThanOrEqual(b.half.z + 1e-9);
			}
			// And thin: no wider than its foot's side.
			expect(Math.max(b.half.x, b.half.z) * 2).toBeLessThanOrEqual(DEPOT_MAST.foot + 1e-9);
		}
	});

	it('is in the world as structure, one per depot, its depot’s fitting', () => {
		const depots = depotsOf(sim.layout);
		expect(depots.length).toBeGreaterThan(0);
		for (const d of depots) {
			const mine = fittingBoxes(sim.proxies, d.building);
			expect(mine.length).toBe(MAST_TIERS + 1);
			const entries = sim.world.boxes.filter((e) => mine.includes(e.box));
			for (const e of entries) expect(e.layers).toBe(LAYER.STRUCTURE);
		}
		// `?depotmast=off` takes the solids away with the drawn masts.
		const off = citySim('?depotmast=off', SEED, { lowPower: false, graze: defaultGrazeTuning });
		expect(off.world.boxes.length).toBe(sim.world.boxes.length - depots.length * (MAST_TIERS + 1));
	});

	it('stops the craft, a round and the pilot, and lets them all through once its depot falls', () => {
		const flyY = mast.y + 20;
		const hits = flyAt(flyY);
		expect(hits.some((c) => nearMast(c.point))).toBe(true);
		const round = fireAt(15);
		expect(round).not.toBeNull();
		expect(nearMast(round!.point, mast, 1.5)).toBe(true);
		const pole = fireAt(DEPOT_MAST.height - 1);
		expect(pole && nearMast(pole.point, mast, 0.5)).toBe(true);
		const blocked = walkAcross();
		expect(blocked.reached).toBe(0);
		expect(blocked.along).toBeLessThan(-0.5);

		const was = collapseBoxes(
			sim.layout,
			sim.proxies,
			depot.building,
			rubbleShape(sim.layout, depot.building)
		);
		try {
			expect(flyAt(flyY).some((c) => nearMast(c.point))).toBe(false);
			const through = fireAt(15);
			expect(through === null || !nearMast(through.point, mast, 1.5)).toBe(true);
			// The pilot on the pile where its roof was walks on past where it stood.
			expect(walkAcross().reached).toBe(1);
		} finally {
			restoreBoxes(was);
		}
		// A new run puts it back.
		expect(flyAt(flyY).some((c) => nearMast(c.point))).toBe(true);
		expect(fireAt(15)).not.toBeNull();
	});
});
