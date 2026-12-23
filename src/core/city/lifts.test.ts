// The lifts in the tall buildings (#465): which buildings have one, where its
// doors stand on every floor and on the roof, that a pilot walks into its car
// and, set down in it, stands on floor in clear air, and the ride:
// the floors counted as the car travels (#571). Ridden in the step:
// core/net/liftRide.test.
import { describe, expect, it } from 'vitest';
import { cityProxies } from './biome';
import { CAR_HEIGHT, interiorFor, SLAB, STOREY, type Interior } from './interior';
import { roofAccess } from './stairFrame';
import { hasTallLobby } from './tallLobby';
import { macrossCity } from './levels';
import {
	carStop,
	carAt,
	floorAt,
	hasLift,
	inCar,
	liftFor,
	LIFTS,
	toDoors,
	startTrip,
	stepTrip,
	travelling,
	rideAt,
	rideSeconds,
	type Lift,
	type LiftTrip
} from './lifts';
import { walkTo } from '../onfoot/walk';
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
		// A good share have a roof to go to: glass roofs and round towers' too, since #1259.
		expect(lifts.filter((l) => l.inside.roof).length).toBeGreaterThan(lifts.length / 2);
	});

	it('goes up to the roof wherever its stair can come out there (#1259)', () => {
		for (const { inside } of lifts) {
			const b = layout.buildings[inside.id]!;
			const open = roofAccess(layout.seed, inside.id, b) !== null;
			// No way up only where the roof cannot take one: a slope, a dome, a pad, a sealed crown, or no room.
			expect(inside.roof !== null, `building ${inside.id}`).toBe(open);
			if (inside.roof) expect(inside.roof.y).toBe(inside.floors.at(-1)!.ceiling + SLAB);
		}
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
			// Where the pilot rides is in the car, inside the shaft; the landing in front is not.
			expect(inCar(lift, s.stand[0], s.stand[1])).toBe(true);
			const inShaft = (x: number, z: number) =>
				x > shaft!.x0 && x < shaft!.x1 && z > shaft!.z0 && z < shaft!.z1;
			expect(inShaft(s.stand[0], s.stand[1])).toBe(true);
			expect(inCar(lift, m[0] + out[0] * 0.6, m[1] + out[1] * 0.6)).toBe(false);
			const h = inside.stair.hole;
			expect(
				s.stand[0] > h.x0 - 0.5 && s.stand[0] < h.x1 + 0.5 && s.stand[1] > h.z0 && s.stand[1] < h.z1
			).toBe(false);
		}
	});

	it('is walked into through its doors from the stair, and out again, on every floor and on the roof (#571, #577)', () => {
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
				// To the landing in front of the doors, then in.
				const m = [(s.door.a[0] + s.door.b[0]) / 2, (s.door.a[1] + s.door.b[1]) / 2];
				const landing = {
					x: m[0]! + s.door.out[0] * 0.8,
					z: m[1]! + s.door.out[1] * 0.8,
					within: 0.3
				};
				const to = walkTo(
					from,
					[landing, { x: s.stand[0], z: s.stand[1], within: 0.3 }],
					world,
					PILOT,
					{ seconds: 12 }
				);
				const where = `building ${lift.id} stop ${s.label}`;
				expect(to.reached, where).toBe(2);
				expect(to.pilot.position.y, where).toBeCloseTo(s.y, 3);
				const p = to.pilot.position;
				expect(carStop(lift, p.x, p.y, p.z), where).toBe(lift.stops.indexOf(s));
				// And back out onto the landing: the doorway is open both ways (#577).
				const back = walkTo(to.pilot, [landing], world, PILOT, { seconds: 6 });
				expect(back.reached, `${where}, out`).toBe(1);
				const q = back.pilot.position;
				expect(carStop(lift, q.x, q.y, q.z), `${where}, out`).toBe(-1);
				expect(q.y, `${where}, out`).toBeCloseTo(s.y, 3);
				walked++;
			}
		}
		expect(walked).toBeGreaterThan(30);
	}, 60_000);

	it('sets a pilot down in its car, on the floor, in clear air, on every stop', () => {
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
				expect(carStop(lift, pilot.position.x, pilot.position.y, pilot.position.z)).toBe(
					lift.stops.indexOf(s)
				);
				expect(toDoors(s, s.stand[0], s.stand[1])).toBeCloseTo(LIFTS.stand, 6);
				checked++;
			}
		}
		expect(checked).toBeGreaterThan(40);
	}, 60_000);

	it('takes no stop a floor up or down, nor outside the car, even at its open doors (#571)', () => {
		const { lift } = lifts[0]!;
		const s = lift.stops[1]!;
		expect(carStop(lift, s.stand[0], s.y, s.stand[1])).toBe(1);
		expect(carStop(lift, s.stand[0], s.y + 4, s.stand[1])).not.toBe(1);
		expect(carStop(lift, s.stand[0] + 10, s.y, s.stand[1] + 10)).toBe(-1);
		const m = [(s.door.a[0] + s.door.b[0]) / 2, (s.door.a[1] + s.door.b[1]) / 2] as const;
		expect(carStop(lift, m[0] + s.door.out[0] * 0.5, s.y, m[1] + s.door.out[1] * 0.5)).toBe(-1);
	});

	it('knows the floor a pilot is on, for the box over the doors (#571)', () => {
		const { lift } = lifts[0]!;
		lift.stops.forEach((s, i) => {
			expect(floorAt(lift, s.y)).toBe(i);
			expect(floorAt(lift, s.y + 0.4)).toBe(i);
		});
	});
});

describe('a ride in real time (#634)', () => {
	const { lift } = lifts.find((l) => l.inside.roof)!;
	const roof = lift.stops.length - 1;

	it('eases in and out at a lift’s speed, from rest to rest, and lands on the metre', () => {
		for (const d of [4, 12, 40, 160, -4, -60]) {
			const T = rideSeconds(d);
			expect(rideAt(d, 0)).toBeCloseTo(0, 12);
			expect(rideAt(d, T)).toBeCloseTo(d, 9);
			expect(rideAt(d, T + 5)).toBeCloseTo(d, 9);
			const dt = 0.01;
			let last = 0;
			let fastest = 0;
			let v0 = 0;
			for (let t = dt; t <= T + 1e-9; t += dt) {
				const x = rideAt(d, t);
				const v = (x - last) / dt;
				// Always on toward the floor picked, never back.
				expect(v * Math.sign(d)).toBeGreaterThanOrEqual(-1e-9);
				// Never faster than a lift goes, never a jolt harder than it pulls.
				fastest = Math.max(fastest, Math.abs(v));
				expect(Math.abs(v - v0) / dt).toBeLessThanOrEqual(LIFTS.accel * 1.05);
				v0 = v;
				last = x;
			}
			expect(fastest).toBeLessThanOrEqual(LIFTS.speed + 1e-6);
			// It starts and stops gently: slow in the first and last tenth of a second.
			expect(Math.abs(rideAt(d, 0.1))).toBeLessThan(0.1);
			expect(Math.abs(d - rideAt(d, T - 0.1))).toBeLessThan(0.1);
		}
		// A floor is a few seconds; the tallest tower is a long ride, but a ride.
		expect(rideSeconds(4)).toBeGreaterThan(1.5);
		expect(rideSeconds(4)).toBeLessThan(3);
		expect(rideSeconds(170)).toBeLessThan(30);
	});

	/** The ride from stop `from` to `to`, a frame at a time: where it was on each, till it landed. */
	function ridden(lift: Lift, from: number, to: number) {
		const frames: { trip: LiftTrip; car: number; floor: number }[] = [];
		let trip = startTrip(lift, from, to);
		while (trip) {
			const car = carAt(lift, trip);
			frames.push({ trip, car, floor: floorAt(lift, car) });
			trip = stepTrip(lift, trip, 16);
		}
		return frames;
	}
	/** The floors the box over the doors shows, each once as it comes. */
	const shown = (frames: ReturnType<typeof ridden>) =>
		frames.map((f) => f.floor).filter((v, i, a) => i === 0 || a[i - 1] !== v);

	it('closes the doors, carries the pilot up the shaft counting the floors, and stops on the one picked', () => {
		const frames = ridden(lift, 0, roof);
		const shut = frames.filter((f) => !travelling(f.trip));
		expect(shut.length * 16).toBeCloseTo(LIFTS.shut * 1000, -2);
		expect(shut.every((f) => f.car === lift.stops[0]!.y && f.floor === 0)).toBe(true);
		// Up, never back, at most the lift's speed a frame, and no jump at the end.
		const ys = [...frames.map((f) => f.car), lift.stops[roof]!.y];
		for (let i = 1; i < ys.length; i++) {
			expect(ys[i]!).toBeGreaterThanOrEqual(ys[i - 1]! - 1e-9);
			expect(ys[i]! - ys[i - 1]!).toBeLessThanOrEqual(LIFTS.speed * 0.016 + 1e-6);
		}
		// The box counts every stop once, in order: a storey a lift skips is never shown (#633).
		expect(shown(frames)).toEqual(lift.stops.map((_, i) => i));
		expect(frames.length * 16).toBeCloseTo(
			(LIFTS.shut + rideSeconds(lift.stops[roof]!.y - lift.stops[0]!.y)) * 1000,
			-2
		);
		// Down counts down.
		expect(shown(ridden(lift, roof, 0))).toEqual(lift.stops.map((_, i) => roof - i));
	});

	it('rides up through a double-height lobby (#633): stops 1, 2, 3 from the street, no storey counted that is not there', () => {
		const tall = lifts.find(
			({ inside }) => hasTallLobby(layout.buildings[inside.id]!) && inside.floors.length >= 4
		);
		expect(tall).toBeDefined();
		const { inside, lift } = tall!;
		const [lobby, next] = inside.floors;
		// The lobby is two storeys tall; the next stop is the floor over it, numbered 2.
		expect(lobby!.ceiling - lobby!.y).toBeGreaterThan(2 * STOREY - 1);
		expect(lift.stops.filter((s) => s.label !== 'R').map((s) => s.label)).toEqual(
			inside.floors.map((_, k) => String(k + 1))
		);
		expect(lift.stops[1]!.y).toBe(next!.y);
		// The car is a car in the lobby too, not the lobby's height (render/city/liftCarView).
		for (const s of lift.stops) expect(s.ceiling - s.y).toBeLessThanOrEqual(CAR_HEIGHT + 1e-9);
		expect(lift.stops[0]!.ceiling - lift.stops[0]!.y).toBeCloseTo(CAR_HEIGHT, 9);
		// Up from the street to the third stop: the box reads 1, 2, 3 and nothing else.
		// Nearest stop all the way: through the lobby's 8 m the box stays on 1 until halfway, then 2.
		const frames = ridden(lift, 0, 2);
		expect(shown(frames).map((k) => lift.stops[k]!.label)).toEqual(['1', '2', '3']);
		expect(frames.at(-1)!.car).toBeCloseTo(inside.floors[2]!.y, 1);
	});

	it('lands on a long step, and goes nowhere to the floor it is on or to none', () => {
		expect(stepTrip(lift, startTrip(lift, roof, 0)!, 60_000)).toBeNull();
		expect(startTrip(lift, 1, 1)).toBeNull();
		expect(startTrip(lift, 1, -1)).toBeNull();
		expect(startTrip(lift, 1, roof + 1)).toBeNull();
	});
});
