// The Invid hive as drawn (#4365): on the solids it is met by, its light and flowers off the run.
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import { HIVE } from '../../core/earth/hive';
import { INVID_WAVES } from '../../core/earth/invidWaves';
import { townLayout } from '../../core/earth/town';
import type { Waves } from '../../core/waves/waves';
import { chamberShape, createHiveView, domeShape, glowOf, HIVE_LOOK } from './hiveView';
import { CITY_LOOK } from './looks';

const layout = townLayout(5, false, true, true, false, true);
const hive = layout.hive!;
const wave = (phase: Waves['phase'], phaseMs: number, index = 1): Waves => ({
	index,
	phase,
	phaseMs,
	escorts: [],
	seed: 1
});

describe('the Invid hive, drawn (#4365)', () => {
	it('swells no further off its solids than a hand’s reach, and is no taller', () => {
		const { shell, seams } = domeShape(hive);
		for (const g of [shell, seams]) {
			expect([...g.positions, ...g.normals, ...g.colors].every(Number.isFinite)).toBe(true);
			for (let i = 0; i < g.positions.length; i += 3) {
				const [x, y, z] = [0, 1, 2].map((k) => g.positions[i + k]!) as [number, number, number];
				expect(y).toBeLessThan(HIVE.dome.tall + HIVE_LOOK.swells + 0.01);
				const b = hive.dome;
				const p = { x: x - b.center.x, y: y - b.center.y, z: z - b.center.z };
				for (const { normal: n, offset } of b.cuts!)
					expect(n.x * p.x + n.y * p.y + n.z * p.z - offset).toBeLessThan(HIVE_LOOK.swells + 0.01);
			}
		}
	});

	it('has its ways in open, and a chamber behind them no nearer its middle than what is met (#4366)', () => {
		const { shell, seams } = domeShape(hive);
		const inside = chamberShape(hive);
		const at = (g: { positions: number[] }, i: number) => {
			const [x, y, z] = [0, 1, 2].map((k) => g.positions[i + k]!) as [number, number, number];
			return { x: x - hive.x, y, z: z - hive.z };
		};
		for (const { gap, outline } of HIVE.doors) {
			const a = hive.gaps[gap]!;
			const [half, tall] = [outline.at(-1)![0], Math.max(...outline.map(([, y]) => y))];
			for (const g of [shell, seams, inside.wall, inside.seams])
				for (let i = 0; i < g.positions.length; i += 9) {
					const [p, q, r] = [at(g, i), at(g, i + 3), at(g, i + 6)];
					const [x, y, z] = (['x', 'y', 'z'] as const).map((k) => (p[k] + q[k] + r[k]) / 3);
					const along = x! * Math.sin(a) + z! * Math.cos(a);
					const across = x! * Math.cos(a) - z! * Math.sin(a);
					const shut = along > 0 && Math.abs(across) < half * 0.5 && y! < tall * 0.8;
					expect(shut, `a face across way ${gap}`).toBe(false);
				}
		}
		for (let i = 0; i < inside.wall.positions.length; i += 3) {
			const p = at(inside.wall, i);
			const b = hive.chamber;
			const q = { x: p.x + hive.x - b.center.x, y: p.y - b.center.y, z: p.z + hive.z - b.center.z };
			const out = Math.max(
				...b.cuts!.map(({ normal: n, offset }) => n.x * q.x + n.y * q.y + n.z * q.z - offset)
			);
			expect(out).toBeGreaterThan(-0.3);
			expect(out).toBeLessThan(0.01);
		}
	});

	it('lights up as a wave is due, brightest as it leaves, and beats when alarmed', () => {
		const { calm, waking, alarm } = HIVE_LOOK;
		expect(glowOf({ alarm: null }, null, 0)).toBe(calm);
		expect(glowOf({ alarm: null }, wave('quiet', 1000), 0)).toBe(calm);
		const due = glowOf({ alarm: null }, wave('quiet', INVID_WAVES.quietMs - 5000), 0);
		expect(due).toBeGreaterThan(calm);
		expect(glowOf({ alarm: null }, wave('fighting', 100), 0)).toBeCloseTo(waking);
		expect(glowOf({ alarm: null }, wave('fighting', 60_000), 0)).toBe(calm);
		const set = { alarm: { at: { x: 0, y: 0, z: 0 }, ms: 0, quietMs: 0 } };
		const beats = Array.from({ length: 40 }, (_, k) => glowOf(set, null, k * 50));
		expect(Math.max(...beats)).toBeGreaterThan(alarm - 0.05);
		expect(Math.min(...beats)).toBeLessThan(calm + 0.05);
	});

	it('shuts its flowers when alarmed, draws none from far off, and is few draws and triangles', () => {
		const scene = new Scene(new NullEngine());
		const view = createHiveView(scene, layout, CITY_LOOK, false)!;
		const on = () => view.meshes.filter((m) => m.name.startsWith('Hive flowers') && m.isEnabled());
		const near = { x: hive.x + 100, y: 2, z: hive.z };
		view.frame({ alarm: null }, null, 0, near);
		expect(on().length).toBe(HIVE_LOOK.shapes);
		expect(on().every((m) => !m.name.endsWith('shut'))).toBe(true);
		view.frame({ alarm: { at: near, ms: 0, quietMs: 0 } }, null, 0, near);
		expect(on().length).toBe(HIVE_LOOK.shapes);
		expect(on().every((m) => m.name.endsWith('shut'))).toBe(true);
		const drawn = view.meshes.filter((m) => m.isEnabled());
		const tris = drawn.reduce(
			(n, m) => n + (m.getTotalIndices() / 3) * Math.max(1, m.thinInstanceCount),
			0
		);
		expect(tris).toBeLessThan(70_000);
		expect(drawn.length).toBeLessThanOrEqual(9);
		view.frame({ alarm: null }, null, 0, { ...near, x: hive.x + HIVE_LOOK.flowers.reach + 50 });
		expect(on()).toEqual([]);
		view.dispose();
		const light = createHiveView(scene, layout, CITY_LOOK, true)!;
		light.frame({ alarm: null }, null, 0, near);
		const some = light.meshes.filter((m) => m.isEnabled());
		const few = some.reduce(
			(n, m) => n + (m.getTotalIndices() / 3) * Math.max(1, m.thinInstanceCount),
			0
		);
		expect(few, 'on a weak device').toBeLessThan(50_000);
		light.dispose();
		expect(createHiveView(scene, {}, CITY_LOOK, false)).toBeNull();
	});
});
