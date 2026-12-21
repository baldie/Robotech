import { describe, expect, it } from 'vitest';
import { box, type Box } from '../collision/proxy';
import type { Placement } from '../city/dressing';
import { STEP_MS } from '../loop';
import type { FootSurroundings } from '../onfoot/exit';
import {
	boardCar,
	drivableCars,
	SCRAPE_SLIDE,
	STILL,
	stepDrive,
	type Drive,
	type DriveScrape
} from './drive';

// A car's side dragged along a wall reports where, and stops when they part (#2175).
const street: Box = box({ x: 0, y: -1, z: 0 }, { x: 500, y: 1, z: 500 });
const wall: Box = box({ x: 0, y: 2, z: 30 }, { x: 50, y: 2, z: 0.5 });
const open: FootSurroundings = { near: () => [street] };
const walled: FootSurroundings = { near: () => [street, wall] };
const hatch: Placement = { item: 'rivercars/hatch', x: 0, y: 0, z: 0, yaw: 0, scale: 1, prop: 0 };
const cars = drivableCars([hatch]);
const gas = { ...STILL, forward: 1 };

function run(d: Drive, steps: number, world: FootSurroundings, intent = gas) {
	const scrapes: (DriveScrape | undefined)[] = [];
	for (let i = 0; i < steps; i++) {
		const s = stepDrive(d, cars[0]!, intent, world, STEP_MS);
		d = s.drive;
		scrapes.push(s.event.scrape);
	}
	return { d, scrapes };
}

describe('a driven car scraping a wall (#2175)', () => {
	it('reports the slide along the face, at the wall, facing the car', () => {
		const fast = run(boardCar({ car: cars[0]!, runs: true }, []), 150, open).d;
		const { scrapes } = run({ ...fast, heading: 0.4 }, 120, walled);
		const seen = scrapes.filter((s): s is DriveScrape => !!s);
		expect(seen.length).toBeGreaterThan(10);
		for (const s of seen) {
			expect(s.speed).toBeGreaterThanOrEqual(SCRAPE_SLIDE);
			// The wall's near face is z 29.5; the touch is on it, the normal back toward the car.
			expect(s.at.z).toBeGreaterThan(28.5);
			expect(s.at.z).toBeLessThan(30);
			expect(s.nz).toBeLessThan(-0.9);
		}
	});

	it('stops once the car pulls away, and never in the open', () => {
		const fast = run(boardCar({ car: cars[0]!, runs: true }, []), 150, open).d;
		const along = run({ ...fast, heading: 0.4 }, 60, walled).d;
		const away = run({ ...along, heading: Math.PI - 0.3, vx: 0, vz: -5 }, 60, walled).scrapes;
		expect(away.slice(10).every((s) => !s)).toBe(true);
		expect(run(fast, 60, open).scrapes.every((s) => !s)).toBe(true);
	});

	it('is no scrape leaning on a wall at a standstill', () => {
		const parked = boardCar({ car: cars[0]!, runs: true }, []);
		const against = { ...parked, z: 28.6 };
		const { scrapes } = run(against, 30, walled, { ...STILL, forward: 1 });
		// Pushing nose-first into it: into the wall, not along it.
		expect(scrapes.filter(Boolean).length).toBeLessThan(3);
	});
});
