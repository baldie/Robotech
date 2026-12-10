// The lifts in the tall buildings (#465): which buildings have one, where its
// doors stand on every floor and on the roof, that a pilot put down in front of
// them stands on floor in clear air, and the ride's beats.
import { describe, expect, it } from 'vitest';
import { cityProxies } from './biome';
import { type Interior } from './interior';
import { createLiftRide, hasLift, liftFor, LIFTS, stopAt, toDoors, type Lift } from './lifts';
import { walkTo } from '../onfoot/walk';
import { createFootWorld } from '../onfoot/world';
import { createPilot, PILOT, STAND_STILL, stepPilot } from '../onfoot/pilot';
import { STEP_MS } from '../loop';
import { interiorFor, macrossCity } from './city.fixtures';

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

	it('puts the doors on its own shaft at the stair’s near end, onto the landing (#533)', () => {
		for (const { inside, lift } of lifts) {
			const shaft = inside.stair.shaft;
			expect(shaft, `building ${inside.id}`).not.toBeNull();
			const core = inside.stair.core;
			const s = lift.stops[0]!;
			const { a, b, out } = s.door;
			expect(Math.hypot(out[0], out[1])).toBeCloseTo(1, 9);
			// Both sides on the shaft's outline, on the face whose normal is `out`: away from the shaft.
			for (const p of [a, b]) {
				const onX = Math.abs(p[0] - shaft!.x0) < 1e-6 || Math.abs(p[0] - shaft!.x1) < 1e-6;
				const onZ = Math.abs(p[1] - shaft!.z0) < 1e-6 || Math.abs(p[1] - shaft!.z1) < 1e-6;
				expect(onX || onZ).toBe(true);
			}
			const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as const;
			const c = [(shaft!.x0 + shaft!.x1) / 2, (shaft!.z0 + shaft!.z1) / 2] as const;
			expect((m[0] - c[0]) * out[0] + (m[1] - c[1]) * out[1]).toBeGreaterThan(0);
			expect(Math.hypot(b[0] - a[0], b[1] - a[1])).toBeCloseTo(LIFTS.width, 9);
			// The shaft and where you stand before it are the stair's footprint, off the hole.
			const inCore = (x: number, z: number) =>
				x >= core.x0 - 1e-6 && x <= core.x1 + 1e-6 && z >= core.z0 - 1e-6 && z <= core.z1 + 1e-6;
			expect(inCore(shaft!.x0, shaft!.z0) && inCore(shaft!.x1, shaft!.z1)).toBe(true);
			expect(inCore(s.stand[0], s.stand[1])).toBe(true);
			const h = inside.stair.hole;
			expect(
				s.stand[0] > h.x0 - 0.5 && s.stand[0] < h.x1 + 0.5 && s.stand[1] > h.z0 && s.stand[1] < h.z1
			).toBe(false);
		}
	});

	it('is walked to from the spine, on every floor and on the roof', () => {
		const world = createFootWorld(layout, cityProxies(layout));
		let walked = 0;
		for (const { inside, lift } of lifts.filter((_, i) => i % 10 === 0)) {
			for (const s of lift.stops) {
				const start = createPilot({ x: inside.stair.door[0], y: s.y, z: inside.stair.door[1] }, 0);
				// On the roof, from inside the headhouse's door.
				const from =
					s.label === 'R' && inside.roof
						? createPilot(
								{
									x: (inside.roof.door.a[0] + inside.roof.door.b[0]) / 2 - inside.roof.door.out[0],
									y: s.y,
									z: (inside.roof.door.a[1] + inside.roof.door.b[1]) / 2 - inside.roof.door.out[1]
								},
								0
							)
						: start;
				const to = walkTo(from, [{ x: s.stand[0], z: s.stand[1], within: 0.3 }], world, PILOT, {
					seconds: 10
				});
				const where = `building ${lift.id} stop ${s.label}`;
				expect(to.reached, where).toBe(1);
				expect(to.pilot.position.y, where).toBeCloseTo(s.y, 3);
				walked++;
			}
		}
		expect(walked).toBeGreaterThan(30);
	}, 60_000);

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
