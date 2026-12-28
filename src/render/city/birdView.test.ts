import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import { flightMs, type Flock, type Perch } from '../../core/earth/birds';
import { auditShadows } from '../shadowPolicy';
import { BIRD_LOOK, createBirdView } from './birdView';
import { CITY_LOOK } from './looks';
import { MapState } from './shadowRefresh';

const PERCHES: Perch[] = [0, 1, 2, 3, 4, 5].map((k) => ({
	x: 60 * k,
	y: 4 + k,
	z: 0,
	kind: 'roof',
	of: k,
	yaw: 0,
	half: 2.5
}));
const SIT: Flock[] = [0, 1, 2, 3, 4].map((at) => ({ at }));
const EYE = { x: 0, y: 2, z: -20 };
const make = (low = false) => {
	const scene = new Scene(new NullEngine());
	const view = createBirdView(scene, PERCHES, CITY_LOOK, low);
	expect(view).not.toBeNull();
	return { scene, view: view! };
};

describe('the birds, drawn (#3239)', () => {
	it('are about 60 in one mesh of few triangles that casts a shadow, and half that on a phone', () => {
		for (const low of [false, true]) {
			const { scene, view } = make(low);
			view.frame(SIT, 0, EYE);
			expect(scene.meshes).toEqual([view.mesh]);
			expect(auditShadows(scene)).toEqual([]);
			expect(view.drawn()).toHaveLength(5 * (low ? BIRD_LOOK.flockLow : BIRD_LOOK.flock));
			expect(view.drawn().length).toBe(low ? 30 : 60);
			expect(view.mesh.getTotalIndices() / 3).toBeLessThan(1400);
			view.frame(undefined, 0, EYE);
			expect(view.mesh.isEnabled()).toBe(false);
		}
	});

	it('make the shadow maps redraw while they fly, and not once they have settled (#3526)', () => {
		const { view } = make();
		const state = new MapState();
		const light = new Float32Array(16);
		const seen = () =>
			state.changed(light, 0, [{ mesh: view.mesh, world: view.mesh.getWorldMatrix().m }]);
		const flocks: Flock[] = [{ at: 5, from: 0, upAt: 1000 }, ...SIT.slice(1)];
		const of = flightMs(PERCHES[0]!, PERCHES[5]!);
		view.frame(SIT, 0, EYE);
		seen();
		view.frame(SIT, 0, EYE);
		expect(seen()).toBe(false);
		let redrawn = 0;
		let frames = 0;
		for (let ms = 1000; ms < 1000 + of; ms += 1000 / 60, frames++) {
			view.frame(flocks, ms, EYE);
			if (seen()) redrawn++;
		}
		expect(redrawn).toBeGreaterThan(frames * 0.9);
		view.frame(flocks, 1000 + of + 500, EYE);
		seen();
		view.frame(flocks, 1000 + of + 1000, EYE);
		expect(seen()).toBe(false);
	});

	it('sit in a line along their perch', () => {
		const { view } = make();
		view.frame(SIT, 0, EYE);
		view.drawn().forEach((b, i) => {
			const p = PERCHES[Math.floor(i / BIRD_LOOK.flock)]!;
			expect(Math.abs(b.x - p.x)).toBeLessThanOrEqual(p.half);
			expect(b.z).toBeCloseTo(p.z);
			expect(b.y).toBeCloseTo(p.y + 0.13);
		});
	});

	it('sit round the top of a tree, lower the further out', () => {
		const tree: Perch = { ...PERCHES[0]!, kind: 'tree', half: 1.1 };
		const view = createBirdView(new Scene(new NullEngine()), [tree], CITY_LOOK, false);
		expect(view).not.toBeNull();
		view!.frame([{ at: 0 }], 0, EYE);
		const out = view!.drawn().map((b) => ({ r: Math.hypot(b.x - tree.x, b.z - tree.z), y: b.y }));
		expect(Math.max(...out.map((b) => b.r))).toBeLessThanOrEqual(1.1);
		const byReach = [...out].sort((a, b) => a.r - b.r).map((b) => b.y);
		expect(byReach).toEqual([...byReach].sort((a, b) => b - a));
	});

	it('go up apart, never jump, and are in line again on the other perch; the rest never stir', () => {
		const { view } = make();
		const flocks: Flock[] = [{ at: 5, from: 0, upAt: 1000 }, ...SIT.slice(1)];
		const n = BIRD_LOOK.flock;
		view.frame(flocks, 1000, EYE);
		const rest = view.drawn().slice(n);
		let was = view.drawn().slice(0, n);
		const of = flightMs(PERCHES[0]!, PERCHES[5]!);
		let widest = 0;
		for (let ms = 1000; ms <= 1000 + of + 50; ms += 1000 / 60) {
			view.frame(flocks, ms, EYE);
			const now = view.drawn().slice(0, n);
			now.forEach((b, i) =>
				expect(Math.hypot(b.x - was[i]!.x, b.y - was[i]!.y, b.z - was[i]!.z)).toBeLessThan(1.8)
			);
			widest = Math.max(
				widest,
				Math.max(...now.map((b) => b.z)) - Math.min(...now.map((b) => b.z))
			);
			was = now;
		}
		expect(widest).toBeGreaterThan(4);
		for (const b of was) expect(Math.abs(b.x - PERCHES[5]!.x)).toBeLessThanOrEqual(2.5);
		expect(view.drawn().slice(n)).toEqual(rest);
		const at = view.mesh.getVerticesData(VertexBuffer.PositionKind)!;
		expect([...at].every(Number.isFinite)).toBe(true);
	});
});
