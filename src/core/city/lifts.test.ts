// The lifts in the tall buildings (#465): which buildings have one, where its
// doors stand on every floor and on the roof, that a pilot put down in front of
// them stands on floor in clear air, and the ride's beats.
import { describe, expect, it } from 'vitest';
import { cityProxies } from './biome';
import { interiorFor, type Interior } from './interior';
import { macrossCity } from './levels';
import { createLiftRide, hasLift, liftFor, LIFTS, stopAt, toDoors, type Lift } from './lifts';
import { CORE } from './stairFrame';
import { createFootWorld } from '../onfoot/world';
import { createPilot, PILOT, STAND_STILL, stepPilot } from '../onfoot/pilot';
import { STEP_MS } from '../loop';

const layout = macrossCity(1);
const lifts: { inside: Interior; lift: Lift }[] = [];
layout.buildings.forEach((b, id) => {
	if (!hasLift(b)) return;
	const inside = interiorFor(layout, id);
	const lift = liftFor(layout, inside);
	if (lift) lifts.push({ inside, lift });
});

describe('the lifts (#465)', () => {
	it('stands one in every building 28 m and up, and in none lower', () => {
		expect(lifts.length).toBeGreaterThan(5);
		layout.buildings.forEach((b, id) => {
			const tall = b.parts.at(-1)!.y1 - b.parts[0]!.y0 >= 28;
			expect(hasLift(b), `building ${id}`).toBe(tall);
			if (!tall) expect(liftFor(layout, interiorFor(layout, id))).toBeNull();
		});
	});

	it('stops at every floor, street first, and on the roof where the stair comes out there', () => {
		for (const { inside, lift } of lifts) {
			const floors = inside.floors.map((f) => f.y);
			const roof = inside.roof ? [inside.roof.y] : [];
			expect(lift.stops.map((s) => s.y)).toEqual([...floors, ...roof]);
			expect(lift.stops[0]!.label).toBe('1');
			if (inside.roof) expect(lift.stops.at(-1)!.label).toBe('R');
			for (const s of lift.stops) {
				expect(s.door.y0).toBe(s.y);
				expect(s.door.y1 - s.door.y0).toBeCloseTo(LIFTS.height, 9);
			}
		}
		// A good share have a roof to go to.
		expect(lifts.filter((l) => l.inside.roof).length).toBeGreaterThan(lifts.length / 3);
	});

	it('puts the doors on the core’s front face, beside the stair door and clear of it', () => {
		for (const { inside, lift } of lifts) {
			const core = inside.stair.core;
			const s = lift.stops[0]!;
			const { a, b, out } = s.door;
			// Both sides on the core's outline, on the face whose normal is `out`.
			for (const p of [a, b]) {
				const onX = Math.abs(p[0] - core.x0) < 1e-6 || Math.abs(p[0] - core.x1) < 1e-6;
				const onZ = Math.abs(p[1] - core.z0) < 1e-6 || Math.abs(p[1] - core.z1) < 1e-6;
				expect(onX || onZ).toBe(true);
			}
			expect(Math.hypot(out[0], out[1])).toBeCloseTo(1, 9);
			// The stair's door is in front of the same face, its middle the core's.
			const stairDoor = inside.stair.door;
			const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as const;
			const toStair = [stairDoor[0] - m[0], stairDoor[1] - m[1]] as const;
			// Out from the same face: the stair's door is level with the lift's, along it, not behind.
			const across = toStair[0] * out[0] + toStair[1] * out[1];
			expect(across).toBeCloseTo(0.8, 6);
			const along = Math.hypot(toStair[0] - across * out[0], toStair[1] - across * out[1]);
			expect(along).toBeCloseTo((LIFTS.a0 + LIFTS.a1) / 2, 6);
			// Clear of the stair door's 1.2 m and inside the core's 3.4 m.
			expect(LIFTS.a0).toBeGreaterThan(0.6 + 0.1);
			expect(LIFTS.a1).toBeLessThan(CORE.a - 0.1);
			expect(Math.hypot(b[0] - a[0], b[1] - a[1])).toBeCloseTo(LIFTS.a1 - LIFTS.a0, 9);
		}
	});

	it('sets a pilot down in front of the doors, on the floor, in clear air, on every stop', () => {
		const world = createFootWorld(layout, cityProxies(layout));
		let checked = 0;
		// Every eighth: all of them (some 4,000 stops) pass too, in 13 s.
		for (const { lift } of lifts.filter((_, i) => i % 8 === 0)) {
			for (const s of lift.stops) {
				let pilot = createPilot({ x: s.stand[0], y: s.y, z: s.stand[1] }, s.facing);
				for (let i = 0; i < 30; i++) {
					const p = pilot.position;
					const boxes = world.near(p.x, p.z, 2.5, p.y - 3, p.y + PILOT.height + 3);
					pilot = stepPilot(pilot, STAND_STILL, STEP_MS, PILOT, boxes).pilot;
				}
				const where = `building ${lift.id} stop ${s.label}`;
				expect(pilot.grounded, where).toBe(true);
				expect(pilot.position.y, where).toBeCloseTo(s.y, 3);
				// Not pushed out of the way: nothing stands there.
				expect(
					Math.hypot(pilot.position.x - s.stand[0], pilot.position.z - s.stand[1]),
					where
				).toBeLessThan(0.02);
				// And it is the stop the pilot rides from.
				expect(
					stopAt(lift, pilot.position.x, pilot.position.y, pilot.position.z, LIFTS.panel)
				).toBe(lift.stops.indexOf(s));
				expect(toDoors(s, s.stand[0], s.stand[1])).toBeCloseTo(LIFTS.stand, 6);
				checked++;
			}
		}
		expect(checked).toBeGreaterThan(40);
	}, 60_000);

	it('takes no stop a floor up or down, nor out of reach', () => {
		const { lift } = lifts[0]!;
		const s = lift.stops[1]!;
		expect(stopAt(lift, s.stand[0], s.y + 4, s.stand[1], LIFTS.panel)).not.toBe(1);
		expect(stopAt(lift, s.stand[0] + 10, s.y, s.stand[1] + 10, LIFTS.panel)).toBe(-1);
	});
});

describe('a ride (#465)', () => {
	const { lift } = lifts.find((l) => l.inside.roof)!;
	const roof = lift.stops.length - 1;

	it('closes the doors, goes to black, moves the pilot once, and comes back on the new floor', () => {
		const ride = createLiftRide();
		expect(ride.go(lift, 0, roof)).toBe(true);
		expect(ride.riding).toBe(true);
		// Mid-ride, another press does nothing.
		expect(ride.go(lift, 0, 1)).toBe(false);
		const frames = [];
		for (let t = 0; t < 3000; t += 16) frames.push(ride.step(16));
		const warps = frames.filter((f) => f.warp);
		expect(warps).toHaveLength(1);
		const w = warps[0]!.warp!;
		expect(w.y).toBe(lift.stops[roof]!.y);
		expect([w.x, w.z]).toEqual(lift.stops[roof]!.stand);
		// Black when it moves; the doors being left are held shut until then.
		expect(warps[0]!.fade).toBeCloseTo(1, 6);
		const before = frames.slice(0, frames.indexOf(warps[0]!));
		expect(before.every((f) => f.shut === 0)).toBe(true);
		expect(before.slice(0, 20).every((f) => f.fade === 0)).toBe(true);
		// The whole ride is short, and it ends clear.
		const done = frames.findIndex((f) => f.phase === 'idle');
		expect(done * 16).toBeLessThan(2000);
		expect(done * 16).toBeGreaterThan(1000);
		expect(frames.at(-1)).toMatchObject({ phase: 'idle', fade: 0, warp: null });
		expect(ride.riding).toBe(false);
	});

	it('never loses the move to a long frame', () => {
		const ride = createLiftRide();
		ride.go(lift, roof, 0);
		const f = ride.step(5000);
		expect(f.warp).toMatchObject({ y: lift.stops[0]!.y });
		expect(ride.riding).toBe(false);
	});

	it('goes nowhere to the floor it is on, and stops dead on a reset', () => {
		const ride = createLiftRide();
		expect(ride.go(lift, 1, 1)).toBe(false);
		ride.go(lift, 1, 2);
		ride.step(100);
		ride.reset();
		expect(ride.riding).toBe(false);
		expect(ride.step(2000).warp).toBeNull();
	});
});
