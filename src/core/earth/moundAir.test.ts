// The Cyclone over Earth's own ground (#3267): it may leave the ground off a
// slope, and a low dune at an easy speed is none; a heap of rubble is one since #3827
// (rubbleRamp.test). Its real rules, its real land.
import { describe, expect, it } from 'vitest';
import { citySim } from '../city/simCity';
import { simFootWorld } from '../city/simFoot';
import { defaultGrazeTuning as GRAZE } from '../collision/graze';
import { box, type Box } from '../collision/proxy';
import { boardCar, cycloneAt, DRIVE, stepDrive, type Drive } from '../drive';
import { STEP_MS } from '../loop';
import type { FootSurroundings } from '../onfoot/exit';
import { flightIn, walkSurface } from '../world/flight';
import type { MoundKind } from './land';
import { crawl } from '../drive/gasButton.checks';

const search = '?biome=earth&cityseed=5';
const sim = citySim(search, 5, { lowPower: true, graze: GRAZE });
const world = simFootWorld(sim, search, true);
const bike = cycloneAt(0, { x: 0, y: 0, z: 0 }, 0);
const mounds = (kind: MoundKind) => sim.layout.land!.filter((m) => m.kind === kind);

/** Ridden straight at `speed` over (x, z) from `out` m short of it to as far past, throttle and all. */
function over(
	at: { x: number; z: number },
	heading: number,
	speed: number,
	out: number,
	w: FootSurroundings = world
) {
	const [s, c] = [Math.sin(heading), Math.cos(heading)];
	let d: Drive = {
		...boardCar({ car: bike, runs: true }, undefined),
		x: at.x - s * out,
		y: 0,
		z: at.z - c * out,
		heading,
		vx: s * speed,
		vz: c * speed
	};
	const all: Drive[] = [];
	for (let i = 0; i < 900 && (d.x - at.x) * s + (d.z - at.z) * c < out; i++)
		all.push((d = stepDrive(d, bike, crawl(d, speed), w, STEP_MS, DRIVE).drive));
	return { air: all.filter((q) => q.air).length };
}
const WAYS = [0, 1, 2, 3].map((k) => (k * Math.PI) / 2 + 0.3);

/** It can: off a 1:6 ramp it does. */
function leavesARamp(speed: number) {
	const boxes: Box[] = [
		box({ x: 0, y: -1, z: 0 }, { x: 500, y: 1, z: 500 }),
		...walkSurface(flightIn({ x0: -10, x1: 10, z0: -18, z1: 0 }, 'z1', 0, 3, 12, true))
	];
	expect(over({ x: 0, z: 0 }, 0, speed, 30, { near: () => boxes }).air).toBeGreaterThan(10);
}

describe('the Cyclone over Earth’s ground (#3267)', () => {
	it('at an easy speed it rides a low dune on its wheels', () => {
		leavesARamp(12);
		const dunes = mounds('dune').slice(0, 40);
		expect(dunes.length).toBe(40);
		let flown = 0;
		for (const m of dunes) for (const way of WAYS) flown += over(m.box.center, way, 12, 45).air;
		// Where a dune's flats meet at a sharp enough angle it may skip: under a step a crossing, not one a crest.
		expect(flown).toBeLessThan(dunes.length * WAYS.length);
	});
});
