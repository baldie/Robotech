import { Constants } from '@babylonjs/core/Engines/constants';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Vector2, Vector3 } from '@babylonjs/core/Maths/math';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { STAR_RADIUS } from '../sky';
import { createBattle, FIRE_RADIUS, STAR_MARGIN } from './index';
import { BATTLE_LIGHT, generateBattle, LOOKS, shipOutline } from './plan';
import { DEBRIS_QUADS, SMOKE_SEGMENTS, SMOKE_SEGMENTS_LOW } from './effects';
import { generateSalvos } from './salvos';

let engine: NullEngine;
beforeEach(() => {
	engine = new NullEngine();
});
afterEach(() => engine.dispose());

function sceneWithCamera() {
	const scene = new Scene(engine);
	new FreeCamera('eye', Vector3.Zero(), scene);
	return scene;
}

describe('createBattle', () => {
	it('builds the planned ships, tracers and flashes, in 16-bit indices, and renders', () => {
		for (const look of [LOOKS.a, LOOKS.c, LOOKS.d]) {
			const scene = sceneWithCamera();
			const plan = generateBattle(look);
			const meshes = createBattle(scene, look);
			const byName = (name: string) => meshes.find((m) => m.name === name)!;

			const pieces = plan.ships.flatMap((ship) => shipOutline(ship.seed));
			const shipVertices = pieces.reduce((n, p) => n + p.points.length, 0);
			const shipIndices = pieces.reduce((n, p) => n + (p.points.length - 2) * 3, 0);
			expect(byName('battle ships').getTotalVertices()).toBe(shipVertices);
			expect(byName('battle ships').getTotalIndices()).toBe(shipIndices);
			expect(byName('battle fire').getTotalVertices()).toBe(plan.tracers.length * 4);
			expect(byName('battle fire').getTotalIndices()).toBe(plan.tracers.length * 6);
			const flashes = meshes.find((m) => m.name === 'battle flashes');
			expect(flashes?.getTotalVertices() ?? 0).toBe(plan.flashes.length * 4);
			expect(flashes?.getTotalIndices() ?? 0).toBe(plan.flashes.length * 6);

			for (const mesh of meshes) {
				// 16-bit indices, which every device can draw (as the sky, #59 review).
				expect(mesh.getIndices()).toBeInstanceOf(Uint16Array);
				expect(mesh.infiniteDistance).toBe(true);
			}
			expect(() => scene.render()).not.toThrow();
			expect(() => scene.render()).not.toThrow();
			scene.dispose();
		}
	});

	it('adds explosion debris and missile salvos, each one mesh, and renders (#197)', () => {
		const scene = sceneWithCamera();
		const look = LOOKS.c;
		const plan = generateBattle(look);
		const missiles = generateSalvos(look, plan, { lowPower: false }).reduce(
			(n, s) => n + s.missiles.length,
			0
		);
		const meshes = createBattle(scene, look);
		const byName = (name: string) => meshes.find((m) => m.name === name);
		expect(byName('battle debris')!.getTotalVertices()).toBe(
			plan.flashes.length * DEBRIS_QUADS * 4
		);
		expect(byName('battle smoke')!.getTotalVertices()).toBe(missiles * (SMOKE_SEGMENTS + 1) * 2);
		expect(byName('battle missiles')!.getTotalVertices()).toBe(missiles * 8);
		for (const name of ['battle debris', 'battle smoke', 'battle missiles']) {
			expect(byName(name)!.getIndices()).toBeInstanceOf(Uint16Array);
			expect(byName(name)!.infiniteDistance).toBe(true);
		}
		// The smoke draws first, so the fire lands over it.
		expect(byName('battle smoke')!.alphaIndex).toBeLessThan(byName('battle fire')!.alphaIndex);
		expect(() => scene.render()).not.toThrow();
		scene.dispose();
	});

	it('a low-power device gets half the missiles and coarser smoke', () => {
		const scene = sceneWithCamera();
		const look = LOOKS.c;
		const missiles = generateSalvos(look, generateBattle(look), { lowPower: true }).reduce(
			(n, s) => n + s.missiles.length,
			0
		);
		const smoke = createBattle(scene, look, { lowPower: true }).find(
			(m) => m.name === 'battle smoke'
		)!;
		expect(smoke.getTotalVertices()).toBe(missiles * (SMOKE_SEGMENTS_LOW + 1) * 2);
		scene.dispose();
	});

	it('?explosions=off and ?salvos=off build exactly the battle of before #197', () => {
		const scene = sceneWithCamera();
		const names = createBattle(scene, LOOKS.c, { explosions: false, salvos: false }).map(
			(m) => m.name
		);
		expect(names).toEqual(['battle ships', 'battle fire', 'battle flashes']);
		scene.dispose();
	});

	it('refuses a battle that would overflow 16-bit indices', () => {
		const scene = sceneWithCamera();
		const flood = { ...LOOKS.a.fronts[0]!, lanes: 5000, dashesPerLane: 4 };
		expect(() => createBattle(scene, { ...LOOKS.a, fronts: [flood] })).toThrow(/16-bit/);
		scene.dispose();
	});

	it('paints the hulls in draw order, so a near cruiser’s far ends cannot sink behind another (#126)', () => {
		const scene = sceneWithCamera();
		const meshes = createBattle(scene, LOOKS.d);
		const hulls = meshes.find((m) => m.name === 'battle ships')!.material!;
		expect(hulls.depthFunction).toBe(Constants.ALWAYS);
		scene.dispose();
	});

	it('keeps every hull vertex inside the stars and behind the fire, in every look (#132 review)', () => {
		for (const look of Object.values(LOOKS)) {
			if (look.fronts.length === 0) continue;
			const scene = sceneWithCamera();
			const ships = createBattle(scene, look).find((m) => m.name === 'battle ships')!;
			const p = ships.getVerticesData(VertexBuffer.PositionKind)!;
			let far = 0,
				near = Infinity;
			for (let i = 0; i < p.length; i += 3) {
				const r = Math.hypot(p[i]!, p[i + 1]!, p[i + 2]!);
				far = Math.max(far, r);
				near = Math.min(near, r);
			}
			// A flat cruiser's ends lie farther than its shell; a star there would speck through it.
			expect(far, look.id).toBeLessThanOrEqual(STAR_RADIUS - STAR_MARGIN);
			expect(near, look.id).toBeGreaterThan(FIRE_RADIUS);
			scene.dispose();
		}
	});

	it('builds nothing with ?battle=off', () => {
		const scene = sceneWithCamera();
		expect(createBattle(scene, LOOKS.off)).toEqual([]);
		expect(scene.meshes).toHaveLength(0);
		expect(() => scene.render()).not.toThrow();
		scene.dispose();
	});

	it('sets time and pixel size before the frame draws, so the first frame has wide tracers', () => {
		const scene = sceneWithCamera();
		const meshes = createBattle(scene, LOOKS.a);
		const fire = meshes.find((m) => m.name === 'battle fire')!.material as ShaderMaterial;
		const pixel = vi.spyOn(fire, 'setVector2');
		const time = vi.spyOn(fire, 'setFloat');
		// Before rendering: binding the material uploads what is already set, so
		// a value set from onBind arrives a frame late and the first frame gets 0.
		scene.onBeforeRenderObservable.notifyObservers(scene);
		expect(pixel).toHaveBeenCalledWith('pixel', expect.any(Vector2));
		const [, size] = pixel.mock.calls[0]!;
		expect((size as Vector2).x).toBeGreaterThan(0);
		expect((size as Vector2).y).toBeGreaterThan(0);
		expect(time).toHaveBeenCalledWith('time', expect.any(Number));
		scene.dispose();
	});

	it('gives the explosions the battle light, so every crescent faces the same way', () => {
		const scene = sceneWithCamera();
		const set = vi.spyOn(ShaderMaterial.prototype, 'setVector3');
		const meshes = createBattle(scene, LOOKS.a);
		const flashes = meshes.find((m) => m.name === 'battle flashes')!.material as ShaderMaterial;
		const call = set.mock.calls.find(
			([name], i) => name === 'light' && set.mock.contexts[i] === flashes
		);
		expect((call?.[1] as Vector3 | undefined)?.asArray()).toEqual([...BATTLE_LIGHT]);
		expect(flashes.options.uniforms).toContain('light');
		set.mockRestore();
		scene.dispose();
	});
});
