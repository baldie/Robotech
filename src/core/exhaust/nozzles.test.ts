import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../flight/model';
import { nozzleBasis, QUADRONO_NOZZLES, VERITECH_NOZZLES, type Nozzle } from './nozzles';

const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const length = (a: Vec3) => Math.sqrt(dot(a, a));

function mirrored(list: readonly Nozzle[]) {
	for (const n of list) {
		const twin = list.find(
			(m) =>
				m !== n &&
				m.group === n.group &&
				Math.abs(m.position.x + n.position.x) < 1e-9 &&
				m.position.y === n.position.y &&
				m.position.z === n.position.z
		);
		expect(twin, `mirror of ${JSON.stringify(n.position)}`).toBeDefined();
	}
}

describe.each([
	['Veritech', VERITECH_NOZZLES],
	['Female Power Armor', QUADRONO_NOZZLES]
])('%s nozzles', (_, list) => {
	it('point along unit directions with a positive radius', () => {
		for (const n of list) {
			expect(length(n.direction)).toBeCloseTo(1, 9);
			expect(n.radius).toBeGreaterThan(0);
		}
	});

	it('come in left-right pairs', () => mirrored(list));
});

describe('Veritech nozzles (measured off public/assets/vermillion, flight frame: nose +Z)', () => {
	it('puts the two main engines at the tail, firing aft', () => {
		const main = VERITECH_NOZZLES.filter((n) => n.group === 'main');
		expect(main).toHaveLength(2);
		for (const n of main) {
			// The model is 14.23 m long and centred, so the tail is at z = -7.1.
			expect(n.position.z).toBeLessThan(-6.5);
			expect(n.direction.z).toBeCloseTo(-1);
		}
	});

	it('lights the FAST pack boosters only as boost nozzles, ahead of the tail', () => {
		const boost = VERITECH_NOZZLES.filter((n) => n.group === 'boost');
		expect(boost).toHaveLength(2);
		for (const n of boost) {
			expect(n.position.z).toBeGreaterThan(-4);
			expect(n.position.y).toBeGreaterThan(1);
		}
	});
});

describe('Female Power Armor nozzles (measured off public/assets/meltrandi, upright, facing +Z)', () => {
	// mission.ts pitches the model 70 degrees nose-down about X to fly it.
	const pitch = (70 * Math.PI) / 180;
	const flown = (v: Vec3): Vec3 => ({
		x: v.x,
		y: v.y * Math.cos(pitch) - v.z * Math.sin(pitch),
		z: v.y * Math.sin(pitch) + v.z * Math.cos(pitch)
	});

	it('has two main backpack nozzles behind the torso', () => {
		const main = QUADRONO_NOZZLES.filter((n) => n.group === 'main');
		expect(main).toHaveLength(2);
		for (const n of main) expect(n.position.z).toBeLessThan(-3);
	});

	it('fires every nozzle mostly backward once pitched into flight', () => {
		for (const n of QUADRONO_NOZZLES) expect(flown(n.direction).z).toBeLessThan(-0.7);
	});

	it('puts the leg verniers at the feet', () => {
		const legs = QUADRONO_NOZZLES.filter((n) => n.group === 'vernier');
		expect(legs).toHaveLength(2);
		for (const n of legs) expect(n.position.y).toBeLessThan(-7.5);
	});
});

describe('nozzleBasis', () => {
	it('returns an orthonormal frame around the thrust axis', () => {
		for (const axis of [
			{ x: 0, y: 0, z: -1 },
			{ x: 0, y: -1, z: 0 },
			{ x: 0.6, y: -0.8, z: 0 }
		]) {
			const { side, up } = nozzleBasis(axis);
			expect(length(side)).toBeCloseTo(1, 9);
			expect(length(up)).toBeCloseTo(1, 9);
			expect(dot(side, axis)).toBeCloseTo(0, 9);
			expect(dot(up, axis)).toBeCloseTo(0, 9);
			expect(dot(side, up)).toBeCloseTo(0, 9);
		}
	});
});
