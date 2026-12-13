import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../loop';
import { carried, NO_MOVERS } from '../world/movers';
import { LAYER } from '../world/layers';
import { PILOT } from '../onfoot/pilot';
import {
	levelsOf,
	macrossCity,
	PLATFORM_EDGE,
	platformTop,
	TRACKS,
	trackSide,
	trackZ,
	TRAM
} from './levels';
import {
	CABIN,
	carFittings,
	carSpans,
	doorSide,
	doorSpans,
	holdTrams,
	inDoorway,
	NO_HOLDS,
	runAt,
	runTime,
	SOLID_FITTINGS,
	TRAM_CAR,
	TRAM_FIT,
	TRAM_DOORS,
	tramEvent,
	tramFrame,
	tramState,
	trackOffset,
	trainSolids
} from './trams';

/**
 * The trams (#1016) off the run: both trains, every station, both
 * directions. The walked ride through the run's fixed steps is
 * trams.run.test.ts.
 */
const tram = levelsOf(macrossCity(7)).tram!;
const stops = tram.stations.map((s) => (s.x0 + s.x1) / 2);
const dt = STEP_MS / 1000;
/** One full round of the line, there and back, in fixed steps. */
const cycle = 2 * trackOffset(tram, 1);

/** The most the acceleration may change over a fixed step: a smooth ramp's, with room. */
const JERK = ((TRAM.accel * Math.PI) / ((TRAM.speed * Math.PI) / (2 * TRAM.accel))) * 1.05;

describe('the trams (#1016)', () => {
	it('ramps smoothly: no step in speed or in acceleration, never over the top speed', () => {
		for (const d of [60, 250, 400, 900]) {
			let was = runAt(d, 0);
			for (let t = dt; t <= runTime(d) + dt; t += dt) {
				const now = runAt(d, t);
				expect(now.v).toBeLessThanOrEqual(TRAM.speed + 1e-9);
				expect(Math.abs(now.a)).toBeLessThanOrEqual(TRAM.accel + 1e-9);
				expect(Math.abs(now.v - was.v)).toBeLessThanOrEqual(TRAM.accel * dt + 1e-9);
				expect(Math.abs(now.a - was.a)).toBeLessThanOrEqual(JERK * dt + 1e-9);
				// The speed is the position's own.
				expect(Math.abs((now.x - was.x) / dt - (now.v + was.v) / 2)).toBeLessThan(0.05);
				was = now;
			}
			expect(was.x).toBeCloseTo(d, 9);
			expect(was.v).toBe(0);
		}
	});

	it('runs each train through every station both ways, its doors open only standing, the second the other way', () => {
		for (const k of TRACKS) {
			let was = tramState(tram, k, 0);
			const arrived: string[] = [];
			let departs = 0;
			let opposite = 0,
				moving = 0,
				heading = 0;
			for (let t = dt; t <= cycle + dt; t += dt) {
				const now = tramState(tram, k, t);
				// Smooth along the line too, through every stop and turn.
				expect(Math.abs(now.v - was.v)).toBeLessThanOrEqual(TRAM.accel * dt + 1e-9);
				expect(Math.abs(now.a - was.a)).toBeLessThanOrEqual(JERK * dt + 1e-9);
				expect(Math.abs(now.x - was.x)).toBeLessThanOrEqual(TRAM.speed * dt + 1e-9);
				// Doors: shut whenever it moves; open only in a dwell.
				if (now.v !== 0) expect(now.doors).toBe(0);
				if (now.stop < 0) expect(now.doors).toBe(0);
				const e = tramEvent(was, now);
				if (now.v !== 0) heading = Math.sign(now.v);
				// (Its first arrival may come as the round starts, before it was seen to move.)
				if (e === 'arrive' && heading !== 0) arrived.push(`${now.stop}:${heading}`);
				if (e === 'depart') departs++;
				const other = tramState(tram, k === 0 ? 1 : 0, t);
				if (now.v !== 0 && other.v !== 0) {
					moving++;
					if (Math.sign(now.v) !== Math.sign(other.v)) opposite++;
				}
				was = now;
			}
			// Every station, from both directions where it has two.
			for (const [i] of stops.entries()) {
				const ways = new Set(arrived.filter((a) => a.startsWith(`${i}:`)));
				expect(ways.size, `track ${k} station ${i}`).toBe(
					i === 0 || i === stops.length - 1 ? 1 : 2
				);
			}
			expect(departs).toBe(arrived.length);
			// The two trains mostly pass one another, running opposite ways.
			expect(opposite / moving).toBeGreaterThan(0.6);
		}
	});

	it('opens and shuts its doors by themselves through a dwell, and departs with them shut', () => {
		const { openAt, travel, closeAt } = TRAM_DOORS;
		for (const k of TRACKS)
			for (let t = 0; t < cycle; t += 0.5) {
				const s = tramState(tram, k, t);
				if (s.stop < 0) continue;
				if (s.dwell < openAt) expect(s.doors).toBe(0);
				if (s.dwell > openAt + travel && s.dwell < closeAt) expect(s.doors).toBe(1);
				if (s.dwell > closeAt + travel) expect(s.doors).toBe(0);
			}
		expect(closeAt + travel).toBeLessThan(TRAM.dwell);
	});

	it('makes each car solid: a floor at the island’s height, shut doors, and open ones that are not', () => {
		for (const k of TRACKS) {
			const leaves = (doors: number) =>
				trainSolids(tram, k, stops[1]!, doors).filter((s) => {
					const b = s.box;
					// In a doorway on the island side, below the lintel.
					const side = doorSide(k);
					const wall = trackZ(tram, k) + side * (TRAM.car.width / 2 - TRAM_CAR.wall / 2);
					return (
						Math.abs(b.center.z - wall) < 0.1 &&
						b.center.y < platformTop(tram) + TRAM_CAR.door.height / 2 + 0.01 &&
						doorSpans().some((d) => {
							const x = b.center.x - stops[1]!;
							return x > d.a && x < d.b;
						})
					);
				});
			expect(leaves(0).length).toBe(2 * doorSpans().length);
			expect(leaves(1)).toEqual([]);
			const solids = trainSolids(tram, k, stops[1]!, 0);
			// Every box is a moving one, standing in the street's solids.
			for (const s of solids) expect(s.layers & (LAYER.MOVING | LAYER.STRUCTURE)).toBeTruthy();
			// The floors and roofs: every carrying box but the benches and consoles (#1088).
			const floors = solids.filter((s) => s.carries && s.box.half.x > TRAM.car.length / 3);
			expect(floors.length).toBe(2 * TRAM.cars);
			expect(
				Math.max(...floors.map((s) => s.box.center.y - s.box.half.y + 2 * s.box.half.y))
			).toBeCloseTo(TRAM.y + TRAM.car.height, 6);
			// The floor's top is the island's.
			const floor = floors.find((s) => s.box.center.y < tram.y + 2)!;
			expect(floor.box.center.y + floor.box.half.y).toBeCloseTo(platformTop(tram), 9);
			// The step plate reaches over the island's edge: no gap to fall in.
			const plates = solids.filter((s) => !s.carries && s.layers & LAYER.DECK);
			for (const p of plates) {
				const near = Math.abs(p.box.center.z - tram.z) - p.box.half.z;
				expect(near).toBeLessThan(PLATFORM_EDGE);
			}
		}
	});

	it('lets a pilot through every open doorway at a stride, and meets them at the wall beside it (#1087)', () => {
		const floor = platformTop(tram);
		/** The solids, not floors or plates, a pilot standing at (x, z) on the floor would be in. */
		const meets = (solids: ReturnType<typeof trainSolids>, x: number, z: number) =>
			solids.filter((s) => {
				const b = s.box;
				if (s.carries || s.layers & LAYER.DECK) return false;
				if (
					b.center.y + b.half.y <= floor + PILOT.stepUp ||
					b.center.y - b.half.y >= floor + PILOT.height
				)
					return false;
				const dx = Math.max(0, Math.abs(x - b.center.x) - b.half.x);
				const dz = Math.max(0, Math.abs(z - b.center.z) - b.half.z);
				return Math.hypot(dx, dz) < PILOT.radius;
			});
		for (const k of TRACKS) {
			const x = stops[1]!;
			const c = trackZ(tram, k);
			// From the island's edge to the car's middle, in steps under a stride.
			const path = (along: number, doors: number) => {
				const solids = trainSolids(tram, k, x, doors);
				const hits: number[] = [];
				const z0 = tram.z + trackSide(k) * (PLATFORM_EDGE - 0.4);
				for (let i = 0; i <= 40; i++) {
					const z = z0 + ((c - z0) * i) / 40;
					if (meets(solids, x + along, z).length) hits.push(z);
				}
				return hits;
			};
			for (const d of doorSpans()) {
				const mid = (d.a + d.b) / 2;
				expect(path(mid, 1), `track ${k}: open door at ${mid}`).toEqual([]);
				// A stride either side of the middle still clears the jambs.
				const room = TRAM_CAR.door.width / 2 - PILOT.radius - 0.05;
				expect(path(mid - room, 1)).toEqual([]);
				expect(path(mid + room, 1)).toEqual([]);
				expect(path(mid, 0).length, `track ${k}: shut door at ${mid}`).toBeGreaterThan(0);
			}
			// Between a car's doors the wall is solid.
			for (const car of carSpans()) expect(path((car.a + car.b) / 2, 1).length).toBeGreaterThan(0);
		}
	});

	it('carries what stands on a car, and nothing that does not', () => {
		for (const k of TRACKS) {
			// Mid-run, between two stations.
			const t = trackOffset(tram, k) + TRAM.dwell + 8;
			const was = tramFrame(tram, t);
			const now = tramFrame(tram, t + dt);
			const a = tramState(tram, k, t),
				b = tramState(tram, k, t + dt);
			expect(a.v).not.toBe(0);
			const inside = { x: a.x + 2, y: platformTop(tram), z: trackZ(tram, k) };
			expect(carried(was, now, inside)?.x).toBeCloseTo(b.x - a.x, 9);
			// Mid-jump, up to the reach.
			expect(carried(was, now, { ...inside, y: inside.y + 1 }, 2)?.x).toBeCloseTo(b.x - a.x, 9);
			// Inside its cabin (#1137), at any height, with no reach at all.
			expect(carried(was, now, { ...inside, y: inside.y + 1 })?.x).toBeCloseTo(b.x - a.x, 9);
			// Well over its roof, not.
			expect(carried(was, now, { ...inside, y: TRAM.y + TRAM.car.height + 1 })).toBeNull();
			// On the roof too; not on the island beside it, nor in the street under it.
			const roof = { ...inside, y: TRAM.y + TRAM.car.height };
			expect(carried(was, now, roof)?.x).toBeCloseTo(b.x - a.x, 9);
			expect(carried(was, now, { ...inside, z: tram.z })).toBeNull();
			expect(carried(was, now, { ...inside, y: 0 })).toBeNull();
			expect(carried(NO_MOVERS, NO_MOVERS, inside)).toBeNull();
		}
	});

	it('opens its doors again for a body in a doorway as they close, and never moves for it', () => {
		for (const k of TRACKS)
			for (const [i] of stops.entries()) {
				// The train's first dwell at station i.
				let t = 0;
				while (tramState(tram, k, t).stop !== i) t += 0.25;
				const s0 = tramState(tram, k, t);
				const start = t - s0.dwell;
				const closing = start + TRAM_DOORS.closeAt + 0.5;
				const s = tramState(tram, k, closing);
				expect(s.doors).toBeGreaterThan(0);
				expect(s.doors).toBeLessThan(1);
				const door = doorSpans()[2]!;
				const side = doorSide(k);
				const body = {
					x: s.x + (door.a + door.b) / 2,
					y: platformTop(tram),
					z: trackZ(tram, k) + side * (TRAM.car.width / 2)
				};
				expect(inDoorway(tram, k, s.x, body)).toBe(true);
				const held = holdTrams(tram, NO_HOLDS, closing, [body]);
				expect(held[k]).toBeGreaterThan(0);
				expect(held[k === 0 ? 1 : 0]).toBe(0);
				const after = tramState(tram, k, closing, held[k]);
				// As open as they were, now opening: the same place, standing.
				expect(after.x).toBe(s.x);
				expect(after.stop).toBe(i);
				expect(after.doors).toBeCloseTo(s.doors, 6);
				expect(tramState(tram, k, closing + 0.2, held[k]).doors).toBeGreaterThan(after.doors);
				// Held every step the body stays, the doors never shut on it.
				let h = held;
				for (let u = closing; u < closing + 20; u += dt) {
					h = holdTrams(tram, h, u, [body]);
					const now = tramState(tram, k, u, h[k]);
					expect(now.stop).toBe(i);
					expect(now.doors).toBeGreaterThan(0.2);
				}
				// Gone from the doorway, they shut and it leaves.
				let left = false;
				for (let u = closing + 20; u < closing + 40; u += dt) {
					h = holdTrams(tram, h, u, [{ ...body, z: tram.z }]);
					if (tramState(tram, k, u, h[k]).stop < 0) left = true;
				}
				expect(left).toBe(true);
				// A body away from the doors holds nothing.
				expect(holdTrams(tram, NO_HOLDS, closing, [{ ...body, x: body.x + 40 }])).toEqual(NO_HOLDS);
			}
	});
});

describe('the cars’ furnishings (#1088)', () => {
	const kinds = (index: number) => new Set(carFittings(index).map((f) => f.kind));

	it('furnishes every car: benches both sides, poles, rails and straps, lights, ads, a map over each door; a console only at the train’s ends', () => {
		for (const [index] of carSpans().entries()) {
			const fits = carFittings(index);
			for (const k of [
				'seat',
				'back',
				'pole',
				'rail',
				'hanger',
				'band',
				'handle',
				'light',
				'ad',
				'map'
			] as const)
				expect(kinds(index).has(k), `car ${index}: ${k}`).toBe(true);
			for (const s of [-1, 1]) {
				const seats = fits.filter((f) => f.kind === 'seat' && Math.sign(f.z0 + f.z1) === s);
				// A bench either side of each door: doors + 1 on each wall.
				expect(seats.length).toBe(TRAM_CAR.doors.length + 1);
			}
			expect(fits.filter((f) => f.kind === 'map').length).toBe(2 * TRAM_CAR.doors.length);
			const consoles = fits.filter((f) => f.kind === 'console');
			const ends = (index === 0 ? 1 : 0) + (index === TRAM.cars - 1 ? 1 : 0);
			expect(consoles.length, `car ${index}'s consoles`).toBe(ends);
			for (const c of consoles) {
				const half = TRAM.car.length / 2 - TRAM_CAR.end;
				const end = index === 0 ? -half : half;
				expect(Math.min(Math.abs(c.x0 - end), Math.abs(c.x1 - end))).toBeCloseTo(0, 9);
			}
			// Everything inside the cabin: within the walls, under the ceiling, between the end walls.
			for (const f of fits) {
				expect(Math.max(Math.abs(f.z0), Math.abs(f.z1))).toBeLessThanOrEqual(CABIN.inner + 1e-9);
				expect(f.y0).toBeGreaterThanOrEqual(0);
				expect(f.y1).toBeLessThanOrEqual(CABIN.ceiling + 1e-9);
				expect(Math.max(Math.abs(f.x0), Math.abs(f.x1))).toBeLessThanOrEqual(
					TRAM.car.length / 2 - TRAM_CAR.end + 1e-9
				);
			}
		}
	});

	it('makes the benches, poles and console solid, the benches over a step, the rest only drawn', () => {
		expect(TRAM_FIT.seat.top).toBeGreaterThan(PILOT.stepUp);
		for (const k of TRACKS) {
			const x = stops[1]!;
			const solids = trainSolids(tram, k, x, 1);
			const c = trackZ(tram, k);
			const floor = platformTop(tram);
			for (const [index, car] of carSpans().entries()) {
				const mid = x + (car.a + car.b) / 2;
				for (const f of carFittings(index)) {
					const hit = solids.some(
						(s) =>
							Math.abs(s.box.center.x - (mid + (f.x0 + f.x1) / 2)) < 1e-9 &&
							Math.abs(s.box.center.y - (floor + (f.y0 + f.y1) / 2)) < 1e-9 &&
							Math.abs(s.box.center.z - (c + (f.z0 + f.z1) / 2)) < 1e-9
					);
					expect(hit, `track ${k}, car ${index}: ${f.kind}`).toBe(SOLID_FITTINGS.has(f.kind));
				}
			}
		}
	});

	it.each(TRACKS.map((k) => [k]))(
		'track %i: the aisle runs clear end to end, and every doorway clear to it, at the pilot’s width',
		(k) => {
			const x = stops[1]!;
			const c = trackZ(tram, k);
			const floor = platformTop(tram);
			const fittings = trainSolids(tram, k, x, 1).filter(
				(s) =>
					// The fittings: not the floor, walls, roof, ends or plates.
					s.box.center.y - s.box.half.y >= floor - 1e-9 &&
					Math.abs(s.box.center.z - c) + s.box.half.z < CABIN.inner + 0.01 &&
					2 * s.box.half.x < TRAM.car.length / 2
			);
			expect(fittings.length).toBeGreaterThan(0);
			const meets = (px: number, pz: number) =>
				fittings.filter((s) => {
					const b = s.box;
					if (b.center.y + b.half.y <= floor + PILOT.stepUp) return false;
					const dx = Math.max(0, Math.abs(px - b.center.x) - b.half.x);
					const dz = Math.max(0, Math.abs(pz - b.center.z) - b.half.z);
					return Math.hypot(dx, dz) < PILOT.radius;
				}).length;
			const half = TRAM.car.length / 2 - TRAM_CAR.end;
			for (const [index, car] of carSpans().entries()) {
				const mid = x + (car.a + car.b) / 2;
				// The check sees them: the mid-bench pole, and a bench, against the aisle's edge.
				const front = CABIN.inner - TRAM_FIT.seat.depth;
				expect(meets(mid, c + front - 0.1)).toBeGreaterThan(0);
				expect(meets(mid + 1, c - front - 0.1)).toBeGreaterThan(0);
				// Down the middle, from the console (or end wall) to the other, a pilot's width in.
				const from = mid - half + PILOT.radius + (index === 0 ? TRAM_FIT.console.depth : 0);
				const to =
					mid + half - PILOT.radius - (index === TRAM.cars - 1 ? TRAM_FIT.console.depth : 0);
				for (let i = 0; i <= 80; i++) {
					const px = from + ((to - from) * i) / 80;
					expect(meets(px, c), `car ${index}: the aisle at ${(px - mid).toFixed(2)}`).toBe(0);
					// The aisle is wider than one pilot: a little either side of the middle too.
					expect(meets(px, c + 0.4)).toBe(0);
					expect(meets(px, c - 0.4)).toBe(0);
				}
			}
			// From each doorway on the island side, its middle and a stride either side, to the middle.
			const z0 = tram.z + trackSide(k) * (PLATFORM_EDGE - 0.4);
			const room = TRAM_CAR.door.width / 2 - PILOT.radius - 0.05;
			for (const d of doorSpans())
				for (const along of [-room, 0, room]) {
					const px = x + (d.a + d.b) / 2 + along;
					for (let i = 0; i <= 40; i++) {
						const pz = z0 + ((c - z0) * i) / 40;
						expect(meets(px, pz), `door at ${d.a.toFixed(2)}, ${along}`).toBe(0);
					}
				}
		}
	);
});
