// The mesa as drawn (#2905): on the solids it is met by, and dark in its bend.
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import { FALL_MS, fromMesa, MESA_TALL, TUNNEL, YARD_MIDDLE } from '../../core/earth/mesa';
import { CITY_LOOK } from './looks';
import { createMesaView, dayAt, mesaGeometry } from './mesaView';

const look = CITY_LOOK;

describe('the mesa, drawn (#2905)', () => {
	it('is flat faces to its flat top, with no corner out of place', () => {
		for (const side of ['town', 'yard'] as const) {
			const { positions, normals, colors, bary } = mesaGeometry(side);
			expect([...positions, ...normals, ...colors, ...bary].every(Number.isFinite)).toBe(true);
			const heights = positions.filter((_, i) => i % 3 === 1);
			expect(Math.max(...heights)).toBeCloseTo(MESA_TALL.cap, 3);
			expect(positions.length / 9).toBeLessThan(2500);
		}
	});

	it('loses the day into the bend, and has it again at either end', () => {
		const [yard, , , town] = TUNNEL.line;
		expect(dayAt(yard.x)).toBe(1);
		expect(dayAt(town.x)).toBe(1);
		expect(dayAt(TUNNEL.swap)).toBeLessThan(0.6);
	});

	it('draws the yard only for an eye in it, and drops the rocks when the run says', () => {
		const scene = new Scene(new NullEngine());
		const view = createMesaView(scene, { yard: true }, look)!;
		const at = (name: string) => view.meshes.find((m) => m.name === name)!;
		const inYard = { ...YARD_MIDDLE, y: 2 };
		view.frame({ outMs: 0, shutAt: null }, 5000, inYard);
		expect(at('Yard mesa').isEnabled()).toBe(true);
		expect(at('Mesa rock 0').position.y).toBeGreaterThan(5);
		const out = { ...fromMesa('town', 40, 0), y: 2 };
		view.frame({ outMs: 0, shutAt: 5000 }, 5000 + FALL_MS, out);
		expect(at('Yard mesa').isEnabled()).toBe(false);
		expect(at('Yard fence').isEnabled()).toBe(false);
		for (const m of view.meshes) if (m.name.startsWith('Mesa rock')) expect(m.position.y).toBe(0);
		view.dispose();
		expect(createMesaView(scene, undefined, look)).toBeNull();
	});

	it('has the rocks down, as their solids are, for a run that keeps no way in', () => {
		const view = createMesaView(new Scene(new NullEngine()), { yard: false }, look)!;
		view.frame(undefined, 0, { ...fromMesa('town', 40, 0), y: 2 });
		const rocks = view.meshes.filter((m) => m.name.startsWith('Mesa rock'));
		expect(rocks.length).toBeGreaterThan(0);
		for (const m of rocks) expect(m.position.y).toBe(0);
		view.dispose();
	});
});
