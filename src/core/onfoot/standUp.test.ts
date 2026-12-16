// Standing up under a low overhang (#1679): crouched under something lower
// than standing headroom, letting go of crouch or holding the suit radar must
// not stand the pilot into it, and a push out of a box must never become
// carried speed. Walked as a player does, on the fixed tick, through the
// game's own foot world: seed 1's building 25 has an open-well stair whose
// half landing is 1.575 m over the ground floor.
import { describe, expect, it } from 'vitest';
import { defaultGrazeTuning } from '../collision/graze';
import { box, type Box } from '../collision/proxy';
import { STEP_MS } from '../loop';
import { citySim } from '../city/simCity';
import { simFootWorld } from '../city/simFoot';
import {
	createPilot,
	headroomAt,
	PILOT,
	STAND_STILL,
	stepPilot,
	type FootIntent,
	type Pilot
} from './pilot';

const sim = citySim('', 1, { lowPower: false, graze: defaultGrazeTuning });
const world = simFootWorld(sim, '', false);
/** What run.ts hands the step: the foot world near the soles. */
const near = (p: Pilot): readonly Box[] =>
	world.near(p.position.x, p.position.z, 2.5, p.position.y - 3, p.position.y + PILOT.height + 3);

/** Seed 1, building 25: under the open well's half landing, on the ground floor. */
const UNDER = { x: -1071.68, z: -5.054 };
const FLOOR_Y = 0.3;
/** The half landing's underside: its centre 2.025, half height 0.15. */
const LANDING_UNDER = 1.875;

function crouchedUnder(): Pilot {
	let p: Pilot = { ...createPilot({ x: UNDER.x, y: FLOOR_Y, z: UNDER.z }, 0), crouch: 1 };
	for (let i = 0; i < 30; i++)
		p = stepPilot(p, { ...STAND_STILL, crouch: true }, STEP_MS, PILOT, near(p)).pilot;
	return p;
}

/** The fastest it moves on plan over `steps` steps of `intent`, and where it ends. */
function hold(p: Pilot, intent: FootIntent, steps: number) {
	let fastest = 0;
	for (let i = 0; i < steps; i++) {
		p = stepPilot(p, intent, STEP_MS, PILOT, near(p)).pilot;
		fastest = Math.max(fastest, Math.hypot(p.vx, p.vz));
	}
	return { pilot: p, fastest };
}

describe('standing up under a low overhang (#1679)', () => {
	it('the landing is there, between crouched and standing headroom', () => {
		const p = crouchedUnder();
		const over = near(p).filter(
			(b) =>
				Math.abs(b.center.x - UNDER.x) <= b.half.x &&
				Math.abs(b.center.z - UNDER.z) <= b.half.z &&
				b.center.y - b.half.y > FLOOR_Y + 1 &&
				b.center.y - b.half.y < FLOOR_Y + PILOT.headroom
		);
		expect(over.length).toBeGreaterThan(0);
		expect(p.position.y).toBeCloseTo(FLOOR_Y, 3);
	});

	it('letting go of crouch keeps it crouched where it is, not flung out', () => {
		const start = crouchedUnder();
		const { pilot, fastest } = hold(start, STAND_STILL, 120);
		expect(fastest).toBeLessThan(0.5);
		expect(
			Math.hypot(pilot.position.x - start.position.x, pilot.position.z - start.position.z)
		).toBeLessThan(0.1);
		// Only as far up as its headroom clears the landing's underside.
		expect(pilot.crouch ?? 0).toBeGreaterThan(0);
		expect(pilot.position.y + headroomAt(pilot.crouch ?? 0, PILOT)).toBeLessThanOrEqual(
			LANDING_UNDER + 1e-6
		);
	});

	it('holding the suit radar there does the same', () => {
		const start = crouchedUnder();
		const { pilot, fastest } = hold(start, { ...STAND_STILL, crouch: true, radar: true }, 120);
		expect(fastest).toBeLessThan(0.5);
		expect(
			Math.hypot(pilot.position.x - start.position.x, pilot.position.z - start.position.z)
		).toBeLessThan(0.1);
	});

	it('a slab 1.3 m up: crouched under it, let go, it stays put', () => {
		const floor = box({ x: 0, y: -1, z: 0 }, { x: 50, y: 1, z: 50 });
		const slab = box({ x: 0, y: 1.3 + 0.15, z: 0 }, { x: 1.35, y: 0.15, z: 0.65 });
		let p: Pilot = { ...createPilot({ x: 0, y: 0, z: 0.1 }, 0), crouch: 1 };
		let fastest = 0;
		for (let i = 0; i < 120; i++) {
			p = stepPilot(p, STAND_STILL, STEP_MS, PILOT, [floor, slab]).pilot;
			fastest = Math.max(fastest, Math.hypot(p.vx, p.vz));
		}
		expect(fastest).toBeLessThan(0.5);
		expect(Math.hypot(p.position.x, p.position.z - 0.1)).toBeLessThan(0.1);
		expect(p.position.y + headroomAt(p.crouch ?? 0, PILOT)).toBeLessThanOrEqual(1.3 + 1e-6);
		// Out from under it, it stands the rest of the way.
		for (let i = 0; i < 120; i++)
			p = stepPilot(p, { ...STAND_STILL, forward: -1, crouch: false }, STEP_MS, PILOT, [
				floor,
				slab
			]).pilot;
		expect(p.crouch ?? 0).toBeLessThan(0.05);
	});
});
