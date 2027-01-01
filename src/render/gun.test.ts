import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Shot } from '../core/gun/gun';
import { WORLD_GROUP } from './groups';
import { createGunView, GUN_LOOK, gunTriangles, TRACER_SLOTS } from './gun';

let engine: NullEngine;
let scene: Scene;
beforeEach(() => {
	engine = new NullEngine();
	scene = new Scene(engine);
});
afterEach(() => engine.dispose());

const eye = { x: 0, y: 10, z: -20 };
const muzzle = { x: 2, y: 8, z: 0 };
const pixel = 0.001;
const mesh = (name: string) => scene.getMeshByName(name) as Mesh;
const extent = (name: string) => {
	const p = mesh(name).getVerticesData(VertexBuffer.PositionKind)!;
	let max = 0;
	for (const v of p) max = Math.max(max, Math.abs(v));
	return max;
};
const shot = (z: number, lands: Shot['lands'] = 'world'): Shot => ({
	to: { x: 0, y: 10, z },
	travelMs: (z / 1500) * 1000,
	lands
});

it('is two meshes in the world group, hidden until something fires (#220)', () => {
	createGunView(scene);
	for (const name of ['gun tracers', 'gun flashes']) {
		expect(mesh(name).renderingGroupId).toBe(WORLD_GROUP);
		expect(mesh(name).isEnabled(false)).toBe(false);
	}
	expect(scene.meshes).toHaveLength(2);
});

it('flies a tracer from the muzzle to where the round lands, flashing the muzzle', () => {
	const view = createGunView(scene);
	view.fire([shot(300)], muzzle);
	view.frame(16, eye, pixel);
	expect(mesh('gun tracers').isEnabled(false)).toBe(true);
	expect(mesh('gun flashes').isEnabled(false)).toBe(true);
	// Partway out: no further than the round has flown.
	expect(extent('gun tracers')).toBeLessThan(40);
	view.frame(100, eye, pixel);
	expect(extent('gun tracers')).toBeGreaterThan(100);
	expect(extent('gun tracers')).toBeLessThan(300);
});

it('keeps the flash on a moving gun (#4386)', () => {
	const view = createGunView(scene);
	view.fire([shot(300)], muzzle);
	view.frame(1, eye, pixel, { x: 500, y: 8, z: 0 });
	expect(extent('gun flashes')).toBeGreaterThan(495);
});

it('pops a star where it lands, then clears everything', () => {
	const view = createGunView(scene);
	view.fire([shot(300)], muzzle);
	view.frame(210, eye, pixel);
	// Landed within one slow frame: the tracer still shows once, at its end, and the impact at 300 m.
	expect(mesh('gun tracers').isEnabled(false)).toBe(true);
	expect(extent('gun flashes')).toBeGreaterThan(295);
	view.frame(16, eye, pixel);
	expect(mesh('gun tracers').isEnabled(false)).toBe(false);
	view.frame(GUN_LOOK.impactMs + 1, eye, pixel);
	expect(mesh('gun flashes').isEnabled(false)).toBe(false);
});

it('pops nothing for a round spent past its range', () => {
	const view = createGunView(scene);
	view.fire([shot(900, 'none')], null);
	view.frame(700, eye, pixel);
	expect(mesh('gun flashes').isEnabled(false)).toBe(false);
});

it('holds a full second of fire in its pool, no slot reused before its round lands', () => {
	const view = createGunView(scene);
	for (let i = 0; i < 20; i++) {
		view.fire([shot(600)], muzzle);
		view.frame(50, eye, pixel);
	}
	expect(TRACER_SLOTS).toBeGreaterThanOrEqual(20 * 0.6 + 4);
	expect(scene.meshes).toHaveLength(2);
});

it('blooms the kill, and a reset clears it', () => {
	const view = createGunView(scene);
	view.kill({ x: 0, y: 40, z: 300 });
	view.frame(16, eye, pixel);
	expect(mesh('gun flashes').isEnabled(false)).toBe(true);
	view.reset();
	view.frame(16, eye, pixel);
	expect(mesh('gun flashes').isEnabled(false)).toBe(false);
});

describe('the Kanada look (#588)', () => {
	it('is the default, still two meshes, and draws no more than the clean look did', () => {
		createGunView(scene);
		expect(scene.meshes).toHaveLength(2);
		const kanada = gunTriangles('kanada');
		const clean = gunTriangles('clean');
		// #220 shipped 224 + 432: the Kanada look stays under that, whichever look is up.
		expect(kanada.tracers + kanada.stars).toBeLessThanOrEqual(656);
		expect(clean.tracers + clean.stars).toBeLessThanOrEqual(656);
		expect(mesh('gun tracers').getTotalIndices() / 3).toBe(kanada.tracers);
		expect(mesh('gun flashes').getTotalIndices() / 3).toBe(kanada.stars);
	});

	it('builds the clean look when asked', () => {
		createGunView(scene, GUN_LOOK, { fx: 'clean' });
		expect(mesh('gun tracers').getTotalIndices() / 3).toBe(gunTriangles('clean').tracers);
	});

	it('gives each round its own length', () => {
		const view = createGunView(scene);
		const lengths = new Set<number>();
		for (let i = 0; i < 6; i++) {
			view.fire([shot(600)], muzzle);
			view.frame(300, eye, pixel);
			// This round's slot: its rim's tail and head, down the line.
			const p = mesh('gun tracers').getVerticesData(VertexBuffer.PositionKind)!;
			const zs = Array.from({ length: 8 }, (_, v) => p[(i * 14 + v) * 3 + 2]!);
			lengths.add(Math.round(Math.max(...zs) - Math.min(...zs)));
			view.reset();
		}
		expect(lengths.size).toBeGreaterThan(1);
	});

	it('redraws an impact as it pops, and holds still while the world is frozen', () => {
		const view = createGunView(scene);
		view.fire([shot(30)], muzzle);
		view.frame(25, eye, pixel);
		const flashes = mesh('gun flashes');
		const snap = () => Array.from(flashes.getVerticesData(VertexBuffer.PositionKind)!);
		const a = snap();
		view.frame(0, eye, pixel);
		expect(snap()).toEqual(a);
		let changed = false;
		for (let f = 0; f < 5 && !changed; f++) {
			view.frame(16, eye, pixel);
			changed = snap().some((v, i) => v !== a[i]);
		}
		expect(changed).toBe(true);
	});

	it('holds the kill small, then releases it big', () => {
		const view = createGunView(scene);
		const at = { x: 0, y: 40, z: 300 };
		view.kill(at);
		view.frame(16, eye, pixel);
		const spread = () => {
			const p = mesh('gun flashes').getVerticesData(VertexBuffer.PositionKind)!;
			let r = 0;
			for (let i = 0; i < p.length; i += 3)
				if (p[i] !== 0 || p[i + 1] !== 0 || p[i + 2] !== 0)
					r = Math.max(r, Math.hypot(p[i]! - at.x, p[i + 1]! - at.y, p[i + 2]! - at.z));
			return r;
		};
		const held = spread();
		view.frame(120, eye, pixel);
		expect(spread()).toBeGreaterThan(held * 2);
	});

	it.each(['kanada', 'clean'] as const)(
		'scales the %s kill star width and height when a size is given (#3693)',
		(fx) => {
			const at = { x: 0, y: 40, z: 300 };
			const measure = (size?: number) => {
				const s = new Scene(engine);
				const view = createGunView(s, GUN_LOOK, { fx });
				view.kill(at, size);
				view.frame(16, eye, pixel);
				view.frame(180, eye, pixel);
				const p = (s.getMeshByName('gun flashes') as Mesh).getVerticesData(
					VertexBuffer.PositionKind
				)!;
				let minX = Infinity,
					maxX = -Infinity,
					minY = Infinity,
					maxY = -Infinity;
				for (let i = 0; i < p.length; i += 3) {
					if (p[i] === 0 && p[i + 1] === 0 && p[i + 2] === 0) continue;
					minX = Math.min(minX, p[i]!);
					maxX = Math.max(maxX, p[i]!);
					minY = Math.min(minY, p[i + 1]!);
					maxY = Math.max(maxY, p[i + 1]!);
				}
				s.dispose();
				return { width: maxX - minX, height: maxY - minY };
			};
			const full = measure();
			const half = measure(0.5);
			expect(half.width / full.width).toBeCloseTo(0.5, 4);
			expect(half.height / full.height).toBeCloseTo(0.5, 4);
		}
	);
});
