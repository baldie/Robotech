// The Invid hive as drawn (#4365): on the solids it is met by, its light and flowers off the run.
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import { flowerSize } from '../../core/earth/flowerSize';
import { fromHive, HIVE, wallAt } from '../../core/earth/hive';
import { INVID_WAVES } from '../../core/earth/invidWaves';
import { townLayout } from '../../core/earth/town';
import type { Waves } from '../../core/waves/waves';
import { chamberShape } from './hiveChamber';
import { LIP_IN, waysOf } from './hiveWays';
import { createHiveView, domeShape, glowOf, HIVE_LOOK } from './hiveView';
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
			for (const g of [shell, seams, inside.wall])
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
			// Its skin lies back in the wall, and a way's lip turns in to it: no further than the wall is thick.
			expect(out).toBeLessThan(HIVE.shell.wall);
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
		// The chamber has a limit of its own, below (#4367), its pods in hivePods.test.ts (#4502) and the stalks in hiveStalks.test.ts (#4529): seen or not, the rest keeps to what it had.
		const drawn = view.meshes.filter(
			(m) => m.isEnabled() && !/chamber|pod|sleeper|stalks/.test(m.name)
		);
		const tris = drawn.reduce(
			(n, m) => n + (m.getTotalIndices() / 3) * Math.max(1, m.thinInstanceCount),
			0
		);
		expect(tris).toBeLessThan(70_000);
		expect(drawn.length).toBeLessThanOrEqual(5);
		view.frame({ alarm: null }, null, 0, { ...near, x: hive.x + HIVE_LOOK.flowers.reach + 50 });
		expect(on()).toEqual([]);
		view.dispose();
		const light = createHiveView(scene, layout, CITY_LOOK, true)!;
		light.frame({ alarm: null }, null, 0, near);
		const some = light.meshes.filter(
			(m) => m.isEnabled() && !/chamber|pod|sleeper|stalks/.test(m.name)
		);
		const few = some.reduce(
			(n, m) => n + (m.getTotalIndices() / 3) * Math.max(1, m.thinInstanceCount),
			0
		);
		expect(few, 'on a weak device').toBeLessThan(50_000);
		light.dispose();
		expect(createHiveView(scene, {}, CITY_LOOK, false)).toBeNull();
	});

	it('draws its flowers bigger the nearer they stand to the dome (#4520)', () => {
		const scene = new Scene(new NullEngine());
		const view = createHiveView(scene, layout, CITY_LOOK, false)!;
		const drawn = view.meshes.filter((m) => m.name.startsWith('Hive flowers'));
		const all = drawn.flatMap((m) =>
			m.thinInstanceGetWorldMatrices().map((at) => {
				const { x, z } = at.getTranslation();
				return { far: fromHive(hive, { x, z }), size: Math.cbrt(at.determinant()) };
			})
		);
		expect(all.length).toBe(2 * layout.flowers!.filter((p) => p.kind === 'hive').length);
		for (const { far, size } of all) expect(size).toBeCloseTo(flowerSize(far), 3);
		view.dispose();
	});

	it('draws its chamber in two draws and few triangles, and only for who can see in (#4367)', () => {
		const scene = new Scene(new NullEngine());
		const view = createHiveView(scene, layout, CITY_LOOK, false)!;
		const within = view.meshes.filter((m) => m.name.includes('chamber'));
		expect(within.length).toBe(2);
		expect(within.reduce((n, m) => n + m.getTotalIndices() / 3, 0)).toBeLessThan(26_000);
		const seen = (x: number, z: number, y = 2) => {
			view.frame({ alarm: null }, null, 0, { x: hive.x + x, y, z: hive.z + z });
			expect(new Set(within.map((m) => m.isEnabled())).size).toBe(1);
			return within[0]!.isEnabled();
		};
		const out = (gap: number, r: number) =>
			seen(Math.sin(hive.gaps[gap]!) * r, Math.cos(hive.gaps[gap]!) * r);
		for (const r of [0, 20, 39, 42, 46, 100, 200, 400]) expect(out(0, r), `${r} m out`).toBe(true);
		for (const r of [39, 42, 46, 80]) expect(out(1, r), `${r} m out by the low way`).toBe(true);
		// Behind it, and over it.
		expect(out(0, -60)).toBe(false);
		expect(seen(0, 0, HIVE.dome.tall + 20)).toBe(false);
		view.dispose();
		scene.dispose();
	});

	it('shares no side of a way in between the chamber’s lip and the throat (#4367)', () => {
		const view = createHiveView(new Scene(new NullEngine()), layout, CITY_LOOK, false)!;
		const named = (name: string) =>
			view.meshes.find((m) => m.name === name)!.getVerticesData('position')!;
		const ways = waysOf(hive);
		/** How far into the wall the corners on a way's sides are (m). */
		const depths = (at: ArrayLike<number>, w: number) => {
			const a = hive.gaps[HIVE.doors[w]!.gap]!;
			const [s, c] = [Math.sin(a), Math.cos(a)];
			const out: number[] = [];
			for (let i = 0; i < at.length; i += 3) {
				const p = [at[i]!, at[i + 1]!, at[i + 2]!] as const;
				const off = ways[w]!.sides.map((side) => side(p));
				if (!ways[w]!.before(p) || Math.abs(Math.max(...off)) > 0.005) continue;
				const [x, z] = [p[0] - hive.x, p[2] - hive.z];
				out.push(x * s + z * c - wallAt(hive.chamber, hive, a, x * c - z * s, p[1]));
			}
			return out;
		};
		HIVE.doors.forEach((_, w) => {
			const [lip, throat] = [named('Invid hive: chamber'), named('Invid hive')].map((m) =>
				depths(m, w)
			) as [number[], number[]];
			expect(lip.length).toBeGreaterThan(20);
			expect(Math.max(...lip)).toBeCloseTo(LIP_IN, 1);
			expect(Math.min(...throat)).toBeCloseTo(LIP_IN, 1);
		});
		view.dispose();
	});

	it('keeps amber for protoculture and cyan for the ways out, where you fight (#4367)', () => {
		const { wall, floor } = chamberShape(hive);
		const wide = (gap: number) => Math.atan2(9 + 12, 38) + (gap ? 0 : 0.1);
		for (const g of [wall, floor])
			for (let i = 0; i < g.positions.length / 3; i++) {
				const [r, gr, b, light] = [0, 1, 2, 3].map((k) => g.colors[i * 4 + k]!) as [
					number,
					number,
					number,
					number
				];
				const [x, y, z] = [0, 1, 2].map((k) => g.positions[i * 3 + k]!) as [number, number, number];
				if (light < 0.9 || y > 30) continue;
				expect(r > 0.4 && gr > 0.3 * r && b < 0.5 * gr, 'amber').toBe(false);
				// A comb's: as green as it is blue, near enough, and hardly red. A spark is bluer.
				if (!(gr > 0.3 && gr > 0.85 * b && r < 0.4 * gr)) continue;
				const a = Math.atan2(x - hive.x, z - hive.z);
				const off = HIVE.doors.map(({ gap }) =>
					Math.abs(Math.atan2(Math.sin(a - hive.gaps[gap]!), Math.cos(a - hive.gaps[gap]!)))
				);
				expect(
					off.some((o, k) => o < wide(k)),
					'cyan'
				).toBe(true);
			}
	});

	it('is the same chamber each time it is made, and sound in other towns (#4367)', () => {
		expect(chamberShape(hive)).toEqual(chamberShape(hive));
		for (const seed of [2, 13, 22]) {
			const other = townLayout(seed, false, true, true, false, true).hive;
			if (!other) continue;
			const { wall, floor } = chamberShape(other);
			for (const g of [wall, floor]) {
				expect([...g.positions, ...g.normals, ...g.colors].every(Number.isFinite)).toBe(true);
				expect(g.positions.length / 9).toBeGreaterThan(3000);
			}
			for (let i = 1; i < floor.positions.length; i += 3) expect(floor.positions[i]).toBe(0.02);
		}
	});
});
