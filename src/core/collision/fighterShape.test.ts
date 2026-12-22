import { describe, expect, it } from 'vitest';
import type { FlightState } from '../flight/model';
import { STEP_MS } from '../loop';
import { multiply, type Quat, type Vec3 } from '../math';
import { FIGHTER_SHAPE, pickFighterShape } from './fighterShape';
import { createGraze, defaultGrazeTuning, type Graze } from './graze';
import { box, shapeExtent, shapeReach, type Shape } from './proxy';

/** The fighter's model, as measured in the flight frame (fighterShape.ts). */
const MESH = { span: 6.54, top: 2.59, bottom: -2.59, nose: 7.12, tail: -7.11 };

const LEVEL: Quat = { x: 0, y: 0, z: 0, w: 1 };
/** Nose along +x, wings level. */
const EAST: Quat = { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 };
/** Nose along +x, rolled 90 degrees: a wing straight up. */
const KNIFE: Quat = multiply(EAST, { x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 });

/** Level flight along +x at `speed`, `steps` steps from `from`; every contact on the way. */
function pass(graze: Graze, from: Vec3, orientation: Quat, shape: Shape | null, steps = 60) {
	const speed = 200;
	let state: FlightState = { position: from, orientation, speed };
	const contacts = [];
	for (let i = 0; i < steps; i++) {
		const p = state.position;
		const d = speed * (STEP_MS / 1000);
		const next = { ...state, position: { x: p.x + d, y: p.y, z: p.z } };
		const result = graze(state, next, STEP_MS, shape);
		if (result.contact) contacts.push(result.contact);
		state = result.state;
	}
	return contacts;
}

/** A bridge's deck: 1.2 m of slab across the path at x = 0, its underside at `underside`. */
const deck = (underside: number) =>
	box({ x: 0, y: underside + 0.6, z: 0 }, { x: 3, y: 0.6, z: 40 });

describe("the fighter's shape (#721)", () => {
	it('hugs the model: as far as its wingtips, nose and tail, and barely over its fins', () => {
		const e = shapeExtent(FIGHTER_SHAPE, LEVEL);
		expect(e.x).toBeGreaterThanOrEqual(MESH.span);
		expect(e.y).toBeGreaterThanOrEqual(MESH.top);
		// The old sphere stood 4.4 m over the fins; the shape, a fraction of a metre.
		expect(e.y - MESH.top).toBeLessThan(0.25);
		expect(e.y).toBeLessThan(defaultGrazeTuning.radius - 4);
		let nose = -Infinity;
		let tail = Infinity;
		for (const b of FIGHTER_SHAPE) {
			nose = Math.max(nose, b.at.z + b.radius);
			tail = Math.min(tail, b.at.z - b.radius);
		}
		expect(nose).toBeGreaterThanOrEqual(MESH.nose);
		expect(tail).toBeLessThanOrEqual(MESH.tail);
		expect(shapeReach(FIGHTER_SHAPE)).toBeLessThan(8.5);
	});

	it('is left and right alike', () => {
		const key = (x: number, b: (typeof FIGHTER_SHAPE)[number]) =>
			`${x},${b.at.y},${b.at.z},${b.radius}`;
		const left = FIGHTER_SHAPE.map((b) => key(-b.at.x, b)).sort();
		const right = FIGHTER_SHAPE.map((b) => key(b.at.x, b)).sort();
		expect(left).toEqual(right);
	});

	it("is the fighter's unless ?fighterbox=old asks for the old sphere", () => {
		expect(pickFighterShape('')).toBe(FIGHTER_SHAPE);
		expect(pickFighterShape('?fighterbox=new')).toBe(FIGHTER_SHAPE);
		expect(pickFighterShape('?fighterbox=old')).toBeNull();
		expect(pickFighterShape('?biome=city&fighterbox=OLD')).toBeNull();
	});
});

describe('flying level under a bridge (#721)', () => {
	const graze = createGraze([deck(MESH.top)], { ...defaultGrazeTuning });
	const under = (clearance: number, shape: Shape | null) =>
		pass(
			createGraze([deck(MESH.top + clearance)], { ...defaultGrazeTuning }),
			{ x: -100, y: 0, z: 0 },
			EAST,
			shape
		);

	it('passes clean with a metre between the fins and the deck, and the old sphere did not', () => {
		expect(under(1, FIGHTER_SHAPE)).toEqual([]);
		// David's report: the sphere touched the deck with 4.4 m of air over the fins.
		expect(under(1, null).length).toBeGreaterThan(0);
		expect(under(4.3, null).length).toBeGreaterThan(0);
		expect(under(4.5, null)).toEqual([]);
	});

	it('passes clean with a quarter of a metre', () => {
		expect(under(0.25, FIGHTER_SHAPE)).toEqual([]);
	});

	it('still grazes a deck the fins touch or cut into', () => {
		for (const clearance of [0.15, 0, -0.5, -1.5]) {
			const contacts = under(clearance, FIGHTER_SHAPE);
			expect(contacts.length, `clearance ${clearance}`).toBeGreaterThan(0);
			// Pushed down (and back, at the deck's edge), off it.
			expect(contacts[0]!.normal.y).toBeLessThan(0);
		}
		// The contact is on the deck's underside, not 7 m off it.
		const touch = pass(graze, { x: -100, y: -0.1, z: 0 }, EAST, FIGHTER_SHAPE)[0]!.point;
		expect(touch.y).toBeCloseTo(MESH.top, 0);
	});

	it('is never pushed through the deck at boost', () => {
		const boostGraze = createGraze([deck(1)], { ...defaultGrazeTuning });
		let state: FlightState = { position: { x: -50, y: 0, z: 0 }, orientation: EAST, speed: 320 };
		for (let i = 0; i < 60; i++) {
			const d = 320 * (STEP_MS / 1000);
			const next = { ...state, position: { ...state.position, x: state.position.x + d } };
			state = boostGraze(state, next, STEP_MS, FIGHTER_SHAPE).state;
			expect(state.position.y).toBeLessThan(1);
		}
		expect(state.position.x).toBeGreaterThan(50);
	});
});

describe('the wings still graze (#721)', () => {
	/** A wall along x, its face `gap` metres to the side of the fighter's centre line. */
	const beside = (gap: number, orientation: Quat) =>
		pass(
			createGraze([box({ x: 0, y: 0, z: gap + 5 }, { x: 40, y: 40, z: 5 })], {
				...defaultGrazeTuning
			}),
			{ x: -100, y: 0, z: 0 },
			orientation,
			FIGHTER_SHAPE
		);
	it('scrapes a wall a wingtip reaches, and clears one past it', () => {
		// Flying along x wings level: a wing points along z, at the wall.
		expect(beside(6, EAST).length).toBeGreaterThan(0);
		expect(beside(7, EAST)).toEqual([]);
	});

	it("knife-edge, a wing scrapes a deck it reaches and the sphere's height no longer matters", () => {
		// A wing straight up, its tip 6.54 m over the centre.
		const contacts = pass(
			createGraze([deck(6)], { ...defaultGrazeTuning }),
			{ x: -100, y: 0, z: 0 },
			KNIFE,
			FIGHTER_SHAPE
		);
		expect(contacts.length).toBeGreaterThan(0);
		expect(
			pass(
				createGraze([deck(7)], { ...defaultGrazeTuning }),
				{ x: -100, y: 0, z: 0 },
				KNIFE,
				FIGHTER_SHAPE
			)
		).toEqual([]);
	});
});
