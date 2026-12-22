/**
 * The boost wake (#2403): a low full-boost pass down a street breaks the
 * panes on both facades behind the fighter, a beat late; a high pass, or one
 * off the burner, breaks none.
 */
import { describe, expect, it } from 'vitest';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning } from '../flight/model';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { defaultMissionTuning } from '../mission/sequencer';
import { createRun, stepRun, type RunInput, type RunRules } from '../run';
import {
	BOOST_WAKE,
	NO_WAKE,
	pickBoostWake,
	stepBoostWake,
	type BoostWakeRules,
	type BoostWakeState
} from './boostWake';
import { Glass } from './glass';
import type { Building, CityLayout, Part } from './layout';

const flat: BoostWakeRules = { tuning: BOOST_WAKE, street: () => 0 };

/** Boost's speed (m/s, flight/model boostSpeed) as a step's travel. */
const STEP_M = (defaultTuning.boostSpeed * STEP_MS) / 1000;

const tower = (z0: number, z1: number): Building =>
	({
		lot: { x0: 0, x1: 300, z0, z1 },
		archetype: 'block',
		roof: 'bare',
		parapet: false,
		parts: [
			{
				x0: 0,
				x1: 300,
				z0,
				z1,
				y0: 0,
				y1: 80,
				shape: 'box',
				facade: 'curtain',
				color: 0,
				shops: false
			} satisfies Part
		]
	}) as unknown as Building;

/** A street canyon 24 m wide down x, between two curtain-walled towers 80 m tall. */
const canyon = {
	buildings: [tower(0, 30), tower(54, 84)],
	streets: []
} as unknown as CityLayout;
const MID_Z = 42;

/** Flies down the canyon at `y` for `steps`, boost `live`, and breaks what the wake says. */
function pass(y: number, steps: number, live = true) {
	const glass = new Glass(canyon, { lowPower: false });
	let state: BoostWakeState = NO_WAKE;
	let clock = 0;
	const laidAt: { x: number; clock: number }[] = [];
	const broke: { x: number; at: number; craftX: number }[] = [];
	for (let i = 0; i < steps; i++) {
		const from: Vec3 = { x: 20 + i * STEP_M, y, z: MID_Z };
		const to: Vec3 = { x: from.x + STEP_M, y, z: MID_Z };
		clock += STEP_MS;
		const before = state.laid;
		const next = stepBoostWake(state, from, to, live, clock, flat);
		state = next.state;
		if (state.laid > before) laidAt.push({ x: to.x, clock });
		for (const at of next.due) {
			glass.hit('wake', at, clock);
			broke.push({ x: at.x, at: clock, craftX: to.x });
		}
	}
	const panes = glass.due(Infinity).map((b) => b.pane);
	return { panes, broke, laidAt, state };
}

describe('the boost wake (#2403)', () => {
	it('a low boost pass breaks a line of panes on both facades, at or below the fighter', () => {
		const { panes, broke } = pass(12, 120);
		expect(panes.length).toBeGreaterThan(40);
		const south = panes.filter((p) => p.out[1] > 0.5);
		const north = panes.filter((p) => p.out[1] < -0.5);
		expect(south.length).toBeGreaterThan(10);
		expect(north.length).toBeGreaterThan(10);
		for (const p of panes) expect(p.y - p.height / 2).toBeLessThanOrEqual(12);
		// A line down the street: from near the start to near where the fighter is.
		const xs = panes.map((p) => p.x);
		expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(100);
		// Behind the fighter: every point breaks well back of where it is.
		for (const b of broke) expect(b.craftX - b.x).toBeGreaterThan(0.2 * defaultTuning.boostSpeed);
	});

	it('breaks each point 0.25 to 0.4 s after the fighter passed it', () => {
		const state0 = NO_WAKE;
		const a = { x: 0, y: 10, z: 0 };
		const b = { x: STEP_M * 2, y: 10, z: 0 };
		const laid = stepBoostWake(state0, a, b, true, 1000, flat).state;
		expect(laid.pending.length).toBeGreaterThan(0);
		for (const p of laid.pending) {
			expect(p.due).toBeGreaterThanOrEqual(1250);
			expect(p.due).toBeLessThanOrEqual(1400);
		}
		// Off the burner, the laid points still come due.
		const later = stepBoostWake(laid, b, b, false, 1401, flat);
		expect(later.due).toHaveLength(laid.pending.length);
		expect(later.state.pending).toHaveLength(0);
	});

	it('a pass over the roofline, or off the burner, breaks none', () => {
		// The same street, low: it does break (so the nones below are the rule's, not a dead wake).
		expect(pass(12, 120).panes.length).toBeGreaterThan(0);
		expect(pass(BOOST_WAKE.ceiling + 5, 120).panes).toHaveLength(0);
		expect(pass(12, 120, false).panes).toHaveLength(0);
		// On the street itself (wheels down) neither.
		expect(pass(0.5, 120).panes).toHaveLength(0);
	});

	it('lays the same points for the same path: seeded, no clock but the run’s', () => {
		const one = pass(12, 60);
		const two = pass(12, 60);
		expect(one.state.laid).toBeGreaterThan(0);
		expect(two.state).toEqual(one.state);
		expect(two.panes.map((p) => p.id)).toEqual(one.panes.map((p) => p.id));
	});

	it('never floods: a jump lays at most `perStep` points', () => {
		const next = stepBoostWake(
			NO_WAKE,
			{ x: 0, y: 10, z: 0 },
			{ x: 500, y: 10, z: 0 },
			true,
			0,
			flat
		);
		expect(next.state.pending.length).toBe(BOOST_WAKE.perStep);
	});

	it('is on for everyone, `?boostwake=off` the kill switch (#2476)', () => {
		expect(pickBoostWake('')).toBe(true);
		// An old link's or a stored pick's word changes nothing.
		expect(pickBoostWake('?boostwake=on')).toBe(true);
		for (const word of ['off', 'OFF', '0', 'false'])
			expect(pickBoostWake(`?boostwake=${word}`), word).toBe(false);
	});
});

describe('the boost wake in the run (#2403)', () => {
	const passThrough: Graze = (_, after) => ({ state: after, contact: null });
	const rules = (y: number, wake: boolean): RunRules => ({
		fly: createArcadeModel(defaultTuning),
		hull: { sealed: passThrough, open: passThrough },
		flight: { ...defaultTuning },
		graze: { ...defaultGrazeTuning },
		mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
		intro: null,
		spawn: { position: { x: 0, y, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } },
		boostWake: wake ? flat : null
	});
	const fly = (boost: boolean): RunInput => ({
		launch: () => false,
		intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 1, boost }),
		transform: () => false,
		fire: () => false
	});
	function points(y: number, boost: boolean, wake = true): Vec3[] {
		const r = rules(y, wake);
		let run = createRun(r, 'deck');
		const out: Vec3[] = [];
		for (let i = 0; i < 120; i++) {
			const s = stepRun(run, fly(boost), r);
			run = s.run;
			out.push(...(s.boostWake ?? []));
		}
		return out;
	}

	it('says where the wake breaks the glass, on the tick, only low and on the burner', () => {
		const low = points(12, true);
		expect(low.length).toBeGreaterThan(5);
		for (const at of low) expect(at.y).toBeLessThanOrEqual(BOOST_WAKE.ceiling);
		expect(points(BOOST_WAKE.ceiling + 20, true)).toHaveLength(0);
		expect(points(12, false)).toHaveLength(0);
		// The kill switch, `?boostwake=off`: no wake at all.
		expect(points(12, true, false)).toHaveLength(0);
	});
});
