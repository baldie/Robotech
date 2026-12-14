import { describe, expect, it } from 'vitest';
import { faces, pickUseFacing, spot, USE_FACING } from './facing';

const deg = (d: number) => (d * Math.PI) / 180;
const half = USE_FACING;

describe('faces (#1175)', () => {
	it('takes a point straight ahead and leaves one behind', () => {
		const at = { x: 0, z: 0 };
		expect(faces(at, 0, half, spot({ x: 0, z: 3 }))).toBe(true);
		expect(faces(at, 0, half, spot({ x: 0, z: -3 }))).toBe(false);
		expect(faces(at, Math.PI, half, spot({ x: 0, z: -3 }))).toBe(true);
	});

	it('draws the line at the half-angle', () => {
		const at = { x: 0, z: 0 };
		const off = (a: number) => spot({ x: 10 * Math.sin(a), z: 10 * Math.cos(a) }, 0);
		expect(faces(at, 0, half, off(half - deg(2)))).toBe(true);
		expect(faces(at, 0, half, off(half + deg(2)))).toBe(false);
		expect(faces(at, 0, half, off(-half + deg(2)))).toBe(true);
		expect(faces(at, 0, half, off(-half - deg(2)))).toBe(false);
	});

	it('counts any part of a long thing: beside a hull, looking along it', () => {
		// The Veritech's Guardian box, 2.4 by 4.2 half, heading +z; the pilot at its side.
		const hull = { x: 0, z: 0, hx: 2.4, hz: 4.2, heading: 0 };
		const at = { x: 4.4, z: 0.5 };
		expect(faces(at, 0, half, hull)).toBe(true);
		expect(faces(at, -Math.PI / 2, half, hull)).toBe(true);
		expect(faces(at, Math.PI / 2, half, hull)).toBe(false);
	});

	it('turns with the thing', () => {
		// Turned a right angle, the hull lies along x: 4 m in front of a pilot at z = -4.
		const hull = { x: 0, z: 0, hx: 0.5, hz: 6, heading: Math.PI / 2 };
		expect(faces({ x: 0, z: -4 }, 0, deg(10), hull)).toBe(true);
		expect(faces({ x: 0, z: -4 }, Math.PI, deg(10), hull)).toBe(false);
		// Unturned, it would reach nowhere near a narrow cone looking along +x from (4, -4).
		expect(faces({ x: 4, z: -4 }, Math.PI / 2, deg(5), { ...hull, heading: 0 })).toBe(false);
	});

	it('crosses a wide thing with only the cone between its corners', () => {
		// A wall 40 m wide 5 m ahead: no corner in a 5° cone, the axis crosses it.
		const wall = { x: 0, z: 5, hx: 20, hz: 0.2 };
		expect(faces({ x: 0, z: 0 }, 0, deg(5), wall)).toBe(true);
	});

	it('is facing when standing on it', () => {
		expect(faces({ x: 0.1, z: 0 }, Math.PI, half, spot({ x: 0, z: 0 }))).toBe(true);
	});

	it('pickUseFacing: standard on, ?usefacing=off off', () => {
		expect(pickUseFacing('')).toBe(USE_FACING);
		expect(pickUseFacing('?usefacing=off')).toBeNull();
		expect(pickUseFacing('?usefacing=0')).toBeNull();
	});
});
