import { describe, expect, it } from 'vitest';
import { box, type Box } from '../collision/proxy';
import { citySim } from '../city/simCity';
import { simFootWorld } from '../city/simFoot';
import { defaultGrazeTuning as GRAZE } from '../collision/graze';
import { levelsOf, stairOf, TRAM } from '../city/levels';
import { STEP_MS } from '../loop';
import type { FootSurroundings } from '../onfoot/exit';
import { DRIVE, stepDrive, type Drive } from './drive';
import { driveFence, fenceWorld, STAIR_HEADROOM } from './fence';
import { crawl } from './gasButton.checks';

// The sedan's footprint (rivercars/sedan): the dark car of #1855.
const car = { hw: 1.04, hd: 2.4, h: 1.47 };
const at = (x: number, z: number, heading: number): Drive => ({
	id: 0,
	cls: 'car',
	x,
	y: 0,
	z,
	heading,
	health: DRIVE.classes.car.health,
	dead: false,
	vx: 6 * Math.sin(heading),
	vz: 6 * Math.cos(heading),
	vy: 0,
	steer: 0,
	seat: 'driver',
	roll: 0,
	pitch: 0,
	gas: 0,
	boost: 0
});
const drive = (d: Drive, world: FootSurroundings, fence: FootSurroundings | null, steps = 360) => {
	for (let i = 0; i < steps; i++)
		d = stepDrive(
			d,
			car,
			crawl(d, 0.3 * DRIVE.classes.car.top),
			world,
			STEP_MS,
			DRIVE,
			fence
		).drive;
	return d;
};

describe('a car between two poles (#1855)', () => {
	it('drives straight through a gap of its width and a metre each side between two tram pylons', () => {
		const street: Box = box({ x: 0, y: -1, z: 0 }, { x: 500, y: 1, z: 500 });
		const gap = 2 * car.hw + 2;
		const pylon = (x: number) => box({ x, y: 14, z: 0 }, { x: TRAM.pylon, y: 14, z: TRAM.pylon });
		const poles = [pylon(-gap / 2 - TRAM.pylon), pylon(gap / 2 + TRAM.pylon)];
		const world: FootSurroundings = { near: () => [street, ...poles] };
		const d = drive(at(0, -10, 0), world, null);
		expect(d.z).toBeGreaterThan(10);
		expect(Math.abs(d.x)).toBeLessThan(0.05);
	});

	describe('under a station stair, in the city (seed 5)', () => {
		const search = '?biome=city&cityseed=5';
		const sim = citySim(search, 5, { lowPower: true, graze: GRAZE });
		const world = simFootWorld(sim, search, true);
		const fence = fenceWorld(driveFence(sim.layout));
		const tram = levelsOf(sim.layout).tram!;
		const station = tram.stations.find((s) => s.x0 > 0)!;
		const parts = stairOf(tram, station);
		// The mid landing's two posts, at the stair's far end from its station.
		const far = parts.posts.slice(0, 2);
		const toward = Math.sign((station.x0 + station.x1) / 2 - far[0]!.x0);
		const farX = toward > 0 ? far[0]!.x0 : far[0]!.x1;

		it('fences only the foot of the first flight, where a car could climb it', () => {
			const f = driveFence(sim.layout).find(
				(r) =>
					r.kind === 'stairs' &&
					r.x0 >= parts.rect.x0 &&
					r.x1 <= parts.rect.x1 &&
					r.z0 >= parts.rect.z0
			)!;
			expect(f.x1 - f.x0).toBeLessThan(6);
			for (const st of parts.steps)
				if (st.y - 0.35 < STAIR_HEADROOM)
					expect(st.x0 >= f.x0 - 1e-9 && st.x1 <= f.x1 + 1e-9).toBe(true);
		});

		it('drives along the crown between the mid landing’s posts, under the stair', () => {
			const start = farX - toward * 8;
			const d = drive(
				at(start, tram.z, toward > 0 ? Math.PI / 2 : -Math.PI / 2),
				world,
				fence,
				150
			);
			// Past the posts' line by a car's length and more, under the high flights.
			expect((d.x - farX) * toward).toBeGreaterThan(car.hd * 2);
		});

		it('crosses the road under the stair’s high middle', () => {
			const x = farX + toward * 6;
			const d = drive(at(x, tram.z - 10, 0), world, fence);
			expect(d.z).toBeGreaterThan(tram.z + 6);
			expect(Math.abs(d.x - x)).toBeLessThan(0.5);
		});
	});
});
