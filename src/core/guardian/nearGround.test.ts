/**
 * A walking machine looks only at the boxes round it (#2999): the same steps
 * over the real city end in exactly the same state as looking at every box,
 * while a building comes down and once it has been put back too.
 */
import { describe, expect, it } from 'vitest';
import { seeded } from '../breach/random';
import { cityProxies } from '../city/biome';
import { macrossCity } from '../city/levels';
import { footprintOf, restoreBoxes, rubbleShape, saveBoxes, sinkBoxes } from '../city/ruin';
import { createGraze, defaultGrazeTuning } from '../collision/graze';
import { nearColumns } from '../collision/near';
import type { Box } from '../collision/proxy';
import { reachOf } from '../collision/reach';
import type { FlightState } from '../flight/model';
import type { InputIntent } from '../input/intent';
import { STEP_MS } from '../loop';
import { lookRotation } from '../mission/sequencer';
import {
	createMode,
	defaultGuardianTuning,
	stepGuardian,
	tapForm,
	type ModeState
} from './guardian';

const layout = macrossCity(5);
const boxes = cityProxies(layout);
const near = nearColumns(boxes);
const base = {
	graze: createGraze(boxes, defaultGrazeTuning),
	grazeRadius: defaultGrazeTuning.radius,
	ground: boxes,
	minSpeed: 40
};
const tuning = defaultGuardianTuning;

/** Every box whose plan reach covers a point within `reach` of (x, z), the slow way. */
const covering = (x: number, z: number, reach: number): Box[] =>
	boxes.filter((b) => {
		const r = reachOf(b);
		return Math.abs(x - b.center.x) <= r.x + reach && Math.abs(z - b.center.z) <= r.z + reach;
	});

function missed(rnd: () => number, n: number): number {
	let out = 0;
	for (let i = 0; i < n; i++) {
		const c = boxes[Math.floor(rnd() * boxes.length)]!.center;
		const x = c.x + (rnd() - 0.5) * 120,
			z = c.z + (rnd() - 0.5) * 120;
		const got = near(x, z, 20);
		const all = new Set(got);
		out += covering(x, z, 20).filter((b) => !all.has(b)).length;
		// In the order they were given: the legs' shoves depend on it.
		const at = got.map((b) => boxes.indexOf(b));
		expect(at).toEqual([...at].sort((p, q) => p - q));
	}
	return out;
}

/** Walks, turns, boosts and drops from over building `id`, with and without the grid. */
function walkBoth(id: number, seed: number, street: boolean): number {
	const f = footprintOf(layout.buildings[id]!);
	const rnd = seeded(seed);
	const from = {
		x: f.x0 + (f.x1 - f.x0) * rnd() * 1.4,
		// On the street, or up over the roofs and falling.
		y: street ? 7 : 10 + rnd() * 25,
		z: f.z0 + (f.z1 - f.z0) * rnd() * 1.4
	};
	const a = rnd() * Math.PI * 2;
	const craft: FlightState = {
		position: from,
		orientation: lookRotation({ x: Math.sin(a), y: 0, z: Math.cos(a) }),
		speed: rnd() * 40
	};
	const mode: ModeState = { ...tapForm(createMode()), progress: 1 };
	let every = { mode, craft },
		grid = { mode, craft };
	let grounded = 0;
	for (let i = 0; i < 120; i++) {
		const intent: InputIntent = {
			pitch: i % 50 < 40 ? -1 : 1,
			yaw: Math.sin(i / 20),
			roll: 0,
			throttle: 0,
			boost: i % 60 > 45
		};
		const a1 = stepGuardian(every.mode, every.craft, intent, STEP_MS, tuning, base);
		const b1 = stepGuardian(grid.mode, grid.craft, intent, STEP_MS, tuning, { ...base, near });
		expect(b1).toEqual(a1);
		every = a1;
		grid = b1;
		if (a1.mode.grounded) grounded++;
	}
	return grounded;
}

describe('the ground round a walking machine (#2999)', () => {
	it('misses no box, whole, sinking and rubble, and steps the same through each', () => {
		// Tall ones, spread over the city.
		const ids = layout.buildings
			.flatMap((b, id) => (b.parts.some((p) => p.y1 - p.y0 > 20) ? [id] : []))
			.filter((_, i) => i % 25 === 0)
			.slice(0, 4);
		expect(ids.length).toBeGreaterThan(3);
		expect(missed(seeded(1), 60)).toBe(0);
		let grounded = 0;
		for (const id of ids) grounded += walkBoth(id, id + 1, true);
		const was = ids.map((id) => saveBoxes(layout, boxes, id));
		for (const drop of [6, 25, Infinity]) {
			for (const id of ids) sinkBoxes(layout, boxes, id, rubbleShape(layout, id), drop);
			expect(missed(seeded(2), 40)).toBe(0);
			for (const id of ids) grounded += walkBoth(id, id + 2, drop !== 6);
		}
		was.forEach(restoreBoxes);
		expect(missed(seeded(3), 40)).toBe(0);
		// The runs were on the ground for a good part of it, not only falling.
		expect(grounded).toBeGreaterThan(500);
	});

	it('looks at a small part of the city', () => {
		const c = footprintOf(layout.buildings[10]!);
		expect(near(c.x0, c.z0, 20).length).toBeLessThan(boxes.length / 10);
	});
});
