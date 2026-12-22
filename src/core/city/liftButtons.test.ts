// The lift's floor buttons on the car's wall (#577): laid out as the floor
// grid was (#514), on the wall beside the doors inside the car, and picked by
// the reticle's line.
import { describe, expect, it } from 'vitest';
import { interiorFor } from './interior';
import { macrossCity } from './levels';
import {
	aimedButton,
	buttonCell,
	buttonCentre,
	buttonColumns,
	buttonPanel,
	LIFT_BUTTONS
} from './liftButtons';
import { hasLift, inCar, liftFor, LIFTS, type Lift } from './lifts';

const layout = macrossCity(1);
const lifts: Lift[] = [];
layout.buildings.forEach((b, id) => {
	if (!hasLift(b)) return;
	const lift = liftFor(layout, interiorFor(layout, id));
	if (lift) lifts.push(lift);
});

describe('the lift buttons (#577)', () => {
	it('lays the floors out as the grid was: the street bottom left, rows up, the roof last', () => {
		expect(buttonColumns(3)).toBe(2);
		expect(buttonColumns(9)).toBe(2);
		expect(buttonColumns(19)).toBe(3);
		expect(buttonColumns(45)).toBe(5);
		expect(buttonCell(0, 3)).toEqual({ col: 0, row: 0 });
		expect(buttonCell(4, 3)).toEqual({ col: 1, row: 1 });
		for (const n of [2, 8, 26, 45]) {
			const cols = buttonColumns(n);
			expect(Math.ceil(n / cols)).toBeLessThanOrEqual(Math.max(LIFT_BUTTONS.rows, 1));
			expect(buttonCell(n - 1, cols).row).toBe(Math.ceil(n / cols) - 1);
		}
	});

	it('sits on the car’s own wall beside the doors, inside the car, under the ceiling, on every lift', () => {
		expect(lifts.length).toBeGreaterThan(5);
		for (const lift of lifts) {
			lift.stops.forEach((s, at) => {
				const p = buttonPanel(lift, at);
				const where = `building ${lift.id} stop ${s.label}`;
				// Every button is in the car, a hand's breadth off the wall.
				for (let i = 0; i < p.n; i++) {
					const [x, y, z] = buttonCentre(p, i);
					expect(inCar(lift, x, z), where).toBe(true);
					expect(y, where).toBeGreaterThan(s.y + 0.8);
					expect(y, where).toBeLessThan(s.y + LIFTS.height);
				}
				// Clear of the doorway: its near edge past the door's side.
				const m = [(s.door.a[0] + s.door.b[0]) / 2, (s.door.a[1] + s.door.b[1]) / 2];
				const off = (p.centre[0] - m[0]!) * p.right[0] + (p.centre[2] - m[1]!) * p.right[1];
				expect(off - p.width / 2, where).toBeGreaterThan(LIFTS.width / 2);
				// Facing into the car: against the doors' way out.
				expect(p.normal[0] * s.door.out[0] + p.normal[1] * s.door.out[1]).toBeCloseTo(-1, 9);
			});
		}
	});

	it('picks the button the reticle’s line rests on, from where the pilot rides', () => {
		for (const lift of lifts.filter((_, i) => i % 5 === 0)) {
			const s = lift.stops[0]!;
			const p = buttonPanel(lift, 0);
			// The camera, a little behind and over the rider.
			const eye = {
				x: s.stand[0] - s.door.out[0] * 0.6,
				y: s.y + 1.7,
				z: s.stand[1] - s.door.out[1] * 0.6
			};
			for (let i = 0; i < p.n; i++) {
				const [x, y, z] = buttonCentre(p, i);
				const dir = { x: x - eye.x, y: y - eye.y, z: z - eye.z };
				expect(aimedButton(p, eye, dir), `building ${lift.id} button ${i}`).toBe(i);
				// Looking away: none.
				expect(aimedButton(p, eye, { x: -dir.x, y: -dir.y, z: -dir.z })).toBe(-1);
			}
			// Past the panel's edge, or at its back: none.
			const [x, y, z] = buttonCentre(p, 0);
			const below = { x: x - eye.x, y: y - LIFT_BUTTONS.pitch - eye.y, z: z - eye.z };
			expect(aimedButton(p, eye, below)).toBe(-1);
			const behind = { x: x + s.door.out[0], y, z: z + s.door.out[1] };
			expect(aimedButton(p, behind, { x: x - behind.x, y: 0, z: z - behind.z })).toBe(-1);
		}
	});
});
