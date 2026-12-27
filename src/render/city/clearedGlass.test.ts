import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Scene } from '@babylonjs/core/scene';
import { expect, it, vi } from 'vitest';
import { cityProxies } from '../../core/city/biome';
import { Panes, type Pane } from '../../core/city/glass';
import { interiorFor } from '../../core/city/interior';
import { macrossCity } from '../../core/city/levels';
import { NO_STREAM } from '../../core/city/stream';
import { createFootWorld } from '../../core/onfoot/world';
import { clearedGlassOf } from './clearedGlass';
import { createInsideViews } from './insideViews';
import { buildInterior } from './interior';
import { CITY_LOOK } from './looks';

const layout = macrossCity(5, { avenue: false, hull: false });
const id = layout.buildings.findIndex(
	(b, k) => !b.prefab && !b.depot && interiorFor(layout, k).floors.length > 3
);
const panes = new Panes(layout).ofBuilding(id);
/** A shopfront pane of its street storey, and the window nearest it. */
const pane = panes.find((p) => p.shop)!;
const near = panes
	.filter((p) => p !== pane)
	.sort(
		(a, b) =>
			Math.hypot(a.x - pane.x, a.y - pane.y, a.z - pane.z) -
			Math.hypot(b.x - pane.x, b.y - pane.y, b.z - pane.z)
	)[0]!;

/** How many triangles of `indices` have their middle in `p`'s glass. */
function inPane(positions: ArrayLike<number>, indices: ArrayLike<number>, p: Pane): number {
	let n = 0;
	for (let i = 0; i < indices.length; i += 3) {
		const [a, b, c] = [indices[i]!, indices[i + 1]!, indices[i + 2]!];
		// Every corner on one vertex draws nothing.
		if (a === b && b === c) continue;
		const mid = (k: number) =>
			(positions[a * 3 + k]! + positions[b * 3 + k]! + positions[c * 3 + k]!) / 3;
		const [dx, dy, dz] = [mid(0) - p.x, mid(1) - p.y, mid(2) - p.z];
		const u = dx * p.along[0] + dz * p.along[1];
		const v = dx * p.out[0] + dz * p.out[1];
		if (Math.abs(u) < p.width / 2 && Math.abs(dy) < p.height / 2 && Math.abs(v) < 0.1) n++;
	}
	return n;
}

it("a cleared window's pane is gone from its building's inside, the next one's still there, until a new run (#3389)", () => {
	vi.spyOn(BaseTexture.prototype, 'isReady').mockReturnValue(true);
	const engine = new NullEngine();
	const scene = new Scene(engine);
	const camera = new FreeCamera('eye', new Vector3(0, 2, 0), scene);
	const geometry = buildInterior(interiorFor(layout, id), layout.buildings[id]!, {
		palette: CITY_LOOK.palette,
		lights: CITY_LOOK.lights,
		leaves: false
	}).glass;
	const { positions } = geometry;
	/** The glass's triangles as last handed to the GPU. */
	let drawn: number[] = Array.from(geometry.indices);
	vi.spyOn(engine, 'updateDynamicIndexBuffer').mockImplementation((_, indices) => {
		drawn = Array.from(indices as ArrayLike<number>);
	});
	const world = createFootWorld(layout, cityProxies(layout), { stream: NO_STREAM });
	world.interior(id);
	const show = () => {
		const v = createInsideViews(scene, world, CITY_LOOK, { street: true });
		for (let k = 0; !v.drawn().has(id) && k < 5000; k++)
			v.frame(-1, [], 0, () => 0, Infinity, [id]);
		return v;
	};
	const frame = () => {
		scene.activeCamera = camera;
		scene.onBeforeRenderObservable.notifyObservers(scene);
	};
	const count = () => [inPane(positions, drawn, pane), inPane(positions, drawn, near)];
	const cleared = clearedGlassOf(layout);
	const [had, beside] = count();
	expect(had).toBeGreaterThan(0);
	expect(beside).toBeGreaterThan(0);

	const v = show();
	frame();
	expect(count()).toEqual([had, beside]);
	cleared.add(pane);
	frame();
	expect(count()).toEqual([0, beside]);
	// Streamed out and in again, it is still gone.
	v.dispose();
	drawn = Array.from(geometry.indices);
	const again = show();
	frame();
	expect(count()).toEqual([0, beside]);
	cleared.reset();
	frame();
	expect(count()).toEqual([had, beside]);
	again.dispose();
	scene.dispose();
	engine.dispose();
	vi.restoreAllMocks();
});
