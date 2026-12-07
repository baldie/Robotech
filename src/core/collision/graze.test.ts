import { describe, expect, it } from 'vitest';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning, type FlightState } from '../flight/model';
import { rotateVector } from '../math';
import type { InputIntent } from '../input/intent';
import { STEP_MS } from '../loop';
import { createGraze, defaultGrazeTuning, shakeFor } from './graze';
import { box } from './proxy';

const wall = box({ x: 0, y: 0, z: 100 }, { x: 500, y: 500, z: 5 });
const tuning = { ...defaultGrazeTuning };
const collide = createGraze([wall], tuning);
const fly = createArcadeModel(defaultTuning);
const boost: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 1, boost: true };
const surface = 95 - tuning.radius;

function headingFor(angle: number) {
	// Rotate about Y so the nose points `angle` radians off +Z towards +X.
	return { x: 0, y: Math.sin(angle / 2), z: 0, w: Math.cos(angle / 2) };
}

function run(state: FlightState, steps: number) {
	const contacts = [];
	for (let i = 0; i < steps; i++) {
		const moved = collide(state, fly(state, boost, STEP_MS), STEP_MS);
		state = moved.state;
		if (moved.contact) contacts.push(moved.contact);
		expect(state.position.z).toBeLessThanOrEqual(surface + 1e-6);
	}
	return { state, contacts };
}

describe('grazing a proxy', () => {
	it('passes a clear step through untouched', () => {
		const state: FlightState = {
			position: { x: 0, y: 0, z: 0 },
			orientation: headingFor(0),
			speed: 100
		};
		const next = fly(state, boost, STEP_MS);
		const moved = collide(state, next, STEP_MS);
		expect(moved.state).toBe(next);
		expect(moved.contact).toBeNull();
	});

	it('never stops, resets or slows the craft when it flies head-on into the hull at boost', () => {
		const start: FlightState = {
			position: { x: 0, y: 0, z: 0 },
			orientation: headingFor(0),
			speed: 320
		};
		const { state, contacts } = run(start, 240);
		expect(contacts.length).toBeGreaterThan(0);
		expect(state.speed).toBeCloseTo(320);
		// It is deflected along the wall and keeps travelling.
		const forward = rotateVector(state.orientation, { x: 0, y: 0, z: 1 });
		expect(forward.z).toBeLessThan(0.05);
		const lastTwo = run(state, 2).state.position;
		expect(Math.hypot(lastTwo.x - state.position.x, lastTwo.y - state.position.y)).toBeGreaterThan(
			5
		);
	});

	it('scrapes along the hull at a shallow angle and keeps the along-wall progress', () => {
		const start: FlightState = {
			position: { x: 0, y: 0, z: surface - 1 },
			orientation: headingFor(Math.PI / 2 - 0.2),
			speed: 200
		};
		const { state, contacts } = run(start, 60);
		expect(contacts.length).toBeGreaterThan(0);
		expect(state.position.x).toBeGreaterThan(190);
		expect(state.position.z).toBeCloseTo(surface, 1);
	});

	it('reports harder hits with a greater impact speed than shallow ones', () => {
		const at = (angle: number) => {
			const state: FlightState = {
				position: { x: 0, y: 0, z: surface - 0.1 },
				orientation: headingFor(angle),
				speed: 300
			};
			return collide(state, fly(state, boost, STEP_MS), STEP_MS).contact!;
		};
		const square = at(0);
		const glancing = at(Math.PI / 2 - 0.1);
		expect(square.normal).toEqual({ x: 0, y: 0, z: -1 });
		expect(square.impactSpeed).toBeGreaterThan(250);
		expect(glancing.impactSpeed).toBeLessThan(square.impactSpeed / 5);
		expect(glancing.impactSpeed).toBeGreaterThan(0);
	});

	it('turns the nose away from the hull rather than pinning it', () => {
		const state: FlightState = {
			position: { x: 0, y: 0, z: surface - 1 },
			orientation: headingFor(0.4),
			speed: 200
		};
		const moved = collide(state, fly(state, boost, STEP_MS), STEP_MS);
		const before = rotateVector(state.orientation, { x: 0, y: 0, z: 1 });
		const after = rotateVector(moved.state.orientation, { x: 0, y: 0, z: 1 });
		expect(after.z).toBeLessThan(before.z);
		expect(after.x).toBeGreaterThan(before.x);
		expect(Math.hypot(after.x, after.y, after.z)).toBeCloseTo(1);
	});
});

describe('shake for a contact', () => {
	const contact = (impactSpeed: number) => ({
		point: { x: 0, y: 0, z: 0 },
		normal: { x: 0, y: 0, z: -1 },
		impactSpeed
	});

	it('is always felt, grows with impact speed and is capped', () => {
		expect(shakeFor(contact(0), tuning)).toBe(tuning.scrapeShake);
		expect(shakeFor(contact(100), tuning)).toBeGreaterThan(shakeFor(contact(10), tuning));
		expect(shakeFor(contact(1e6), tuning)).toBe(tuning.maxShake);
	});
});
