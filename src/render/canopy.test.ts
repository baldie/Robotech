import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { TransmissionHelper } from '@babylonjs/loaders/glTF/2.0/Extensions/transmissionHelper';
import { PBRMaterialLoadingAdapter } from '@babylonjs/loaders/glTF/2.0/pbrMaterialLoadingAdapter';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	CANOPY_LOOKS,
	CITY_CANOPY,
	DEFAULT_CANOPY,
	LOW_POWER_CANOPY,
	pickCanopy,
	tuneCanopy
} from './canopy';

let engine: NullEngine;
let scene: Scene;

beforeEach(() => {
	// Babylon defers through TimingTools.SetImmediate, a setTimeout. Faked, the
	// tests decide when deferred work runs instead of racing it (#173).
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
	engine = new NullEngine();
	scene = new Scene(engine);
	new FreeCamera('eye', new Vector3(0, 0, -10), scene);
});

afterEach(() => {
	engine.dispose();
	// Babylon's SetImmediate queue is module-wide and schedules a timer only
	// when it is empty: drop a pending fake timer and the queue stalls for good.
	vi.runAllTimers();
	vi.useRealTimers();
});

function box(name: string): Mesh {
	const mesh = CreateBox(name, {}, scene);
	mesh.material = new PBRMaterial(name, scene);
	return mesh;
}

/**
 * The fighter as the glTF loader leaves it: hull, a transmissive canopy, and
 * the helper, which sorts the meshes and hands the glass its target a tick
 * later. tuneCanopy runs before that tick, as scene.ts may.
 */
function fighterAndBackdrop() {
	const hull = box('hull');
	const canopy = box('canopy');
	const glass = canopy.material as PBRMaterial;
	glass.subSurface.isRefractionEnabled = true;
	glass.subSurface.refractionIntensity = 0.9;
	const earth = box('earth');
	// What KHR_materials_transmission does on load (ensureTransmissionHelper).
	const helper = new TransmissionHelper({}, scene);
	helper.addMaterialImpl({ materialClass: PBRMaterial, adapterClass: PBRMaterialLoadingAdapter });
	return { hull, canopy, glass, earth, helper };
}

/**
 * Runs every deferred step to the end. A mesh reaches the helper in two
 * chained SetImmediate hops (the scene announces it a tick late, then the
 * helper sorts it a tick after that), so one real 10 ms timer raced them and
 * lost whenever the event loop stalled (#173). Draining the fake timers runs
 * however many hops there are, in order.
 */
const tick = () => vi.runAllTimersAsync();

/** The target the glass samples, reached the public way. */
function targetOf(glass: PBRMaterial): RenderTargetTexture {
	const target = glass.subSurface.refractionTexture;
	if (!(target instanceof RenderTargetTexture)) throw new Error('the glass has no target');
	return target;
}

/** How many times each mesh is drawn in one frame, over every pass. */
function drawsPerFrame(meshes: readonly Mesh[]): number[] {
	// The first frame compiles: the canopy and its target join from the second.
	scene.render();
	const counts = meshes.map(() => 0);
	const observers = meshes.map((mesh, i) => mesh.onBeforeRenderObservable.add(() => counts[i]!++));
	scene.render();
	observers.forEach((o, i) => meshes[i]!.onBeforeRenderObservable.remove(o));
	return counts;
}

describe('tuneCanopy (#164)', () => {
	it('fighter: draws the rest of the scene once a frame, not again for the canopy', async () => {
		const { hull, canopy, earth } = fighterAndBackdrop();
		await tick();
		// What the helper does left alone: every opaque mesh drawn twice.
		expect(drawsPerFrame([earth])).toEqual([2]);

		tuneCanopy(scene, [hull, canopy], CANOPY_LOOKS.fighter);

		expect(drawsPerFrame([earth, canopy])).toEqual([1, 1]);
	});

	it('fighter: still refracts the fighter itself through the canopy', async () => {
		const { hull, canopy, glass } = fighterAndBackdrop();
		tuneCanopy(scene, [hull, canopy], CANOPY_LOOKS.fighter);
		await tick();

		expect(drawsPerFrame([hull])).toEqual([2]);
		expect(targetOf(glass).renderList?.map((m) => m.name)).toEqual(['hull']);
	});

	it('fighter: draws what stands for its hidden parts while the load warms up, and never after (#4325)', async () => {
		const { hull, canopy, glass } = fighterAndBackdrop();
		const stand = box('hidden paint, warm');
		tuneCanopy(scene, [hull, canopy], CANOPY_LOOKS.fighter, [], () => [stand]);
		await tick();
		const names = () => (scene.render(), targetOf(glass).renderList?.map((m) => m.name));
		// The loading card's warm frames draw with culling off (render/biomeReady).
		scene.skipFrustumClipping = true;
		expect(names()).toEqual(['hull', 'hidden paint, warm']);
		scene.skipFrustumClipping = false;
		expect(names()).toEqual(['hull']);
	});

	it('fighter: a mesh added later stays out of the canopy pass', async () => {
		const { hull, canopy } = fighterAndBackdrop();
		tuneCanopy(scene, [hull, canopy], CANOPY_LOOKS.fighter);
		await tick();
		scene.render();

		const late = box('intruder');
		await tick();

		expect(drawsPerFrame([late])).toEqual([1]);
	});

	it('a cheaper full-scene look keeps every mesh, late ones too, in a smaller target', async () => {
		const look = CANOPY_LOOKS.soft;
		const { hull, canopy, glass } = fighterAndBackdrop();
		tuneCanopy(scene, [hull, canopy], look);
		await tick();
		box('intruder');
		await tick();
		scene.render();

		const target = targetOf(glass);
		expect(target.renderList?.map((m) => m.name)).toEqual(
			expect.arrayContaining(['hull', 'earth', 'intruder'])
		);
		expect(target.getRenderSize()).toBe(look.size);
		expect(target.samples).toBe(look.samples);
		expect(target.refreshRate).toBe(look.refreshRate);
	});

	it('keeps the stencilled meshes out of a full-scene pass, late ones too (#195)', async () => {
		const { hull, canopy, glass } = fighterAndBackdrop();
		// The breach's city draws only through a stencil the target does not have.
		const early = box('breach city');
		const late = box('breach towers');
		tuneCanopy(scene, [hull, canopy], CANOPY_LOOKS.soft, [early, late]);
		await tick();
		scene.render();
		const names = () => targetOf(glass).renderList?.map((m) => m.name);
		expect(names()).toEqual(expect.arrayContaining(['hull', 'earth']));
		expect(names()).not.toContain('breach city');
		expect(names()).not.toContain('breach towers');
		// A material change makes the helper file the mesh again.
		late.material = new PBRMaterial('swapped', scene);
		await tick();
		scene.render();
		expect(names()).not.toContain('breach towers');
	});

	it('survives the helper re-creating its target', async () => {
		const { hull, canopy, glass, earth, helper } = fighterAndBackdrop();
		tuneCanopy(scene, [hull, canopy], CANOPY_LOOKS.fighter);
		await tick();
		scene.render();
		const first = targetOf(glass);

		// A size change rebuilds the target and re-points the glass at the new one.
		helper.updateOptions({ renderSize: 2048 });
		expect(targetOf(glass)).not.toBe(first);

		expect(drawsPerFrame([earth])).toEqual([1]);
		expect(targetOf(glass).renderList?.map((m) => m.name)).toEqual(['hull']);
		expect(targetOf(glass).getRenderSize()).toBe(CANOPY_LOOKS.fighter.size);
	});

	it('scene: leaves the helper as the loader set it up', async () => {
		const { hull, canopy, glass, earth } = fighterAndBackdrop();
		tuneCanopy(scene, [hull, canopy], CANOPY_LOOKS.scene);
		await tick();

		expect(drawsPerFrame([earth])).toEqual([2]);
		expect(targetOf(glass).getRenderSize()).toBe(1024);
		expect(targetOf(glass).samples).toBe(4);
	});

	it('does nothing when no model asked for transmission', () => {
		const hull = box('hull');
		expect(() => tuneCanopy(scene, [hull], CANOPY_LOOKS.fighter)).not.toThrow();
		expect(drawsPerFrame([hull])).toEqual([1]);
	});
});

describe('the city canopy (#1240)', () => {
	/** Each frame's draws of `mesh` over `frames` frames, after the first (which compiles). */
	function drawsOverFrames(mesh: Mesh, frames: number): number[] {
		scene.render();
		const out: number[] = [];
		let n = 0;
		const o = mesh.onBeforeRenderObservable.add(() => n++);
		for (let f = 0; f < frames; f++) {
			n = 0;
			scene.render();
			out.push(n);
		}
		mesh.onBeforeRenderObservable.remove(o);
		return out;
	}

	it('draws the city once every frame, never a second time behind the glass', async () => {
		const { hull, canopy } = fighterAndBackdrop();
		const block = box('city block');
		tuneCanopy(scene, [hull, canopy], pickCanopy('', false, true));
		await tick();
		// On main the `soft` look drew it again every other frame: [2, 1, 2, 1, ...].
		expect(drawsOverFrames(block, 6)).toEqual([1, 1, 1, 1, 1, 1]);
	});

	it('still refracts the fighter, and ?canopy= still wins', () => {
		expect(pickCanopy('', false, true)).toBe(CANOPY_LOOKS[CITY_CANOPY]);
		expect(CANOPY_LOOKS[CITY_CANOPY].everything).toBe(false);
		expect(pickCanopy('?canopy=soft', false, true)).toBe(CANOPY_LOOKS.soft);
		expect(pickCanopy('', true, true)).toBe(CANOPY_LOOKS[LOW_POWER_CANOPY]);
		// Off the city (the deck, over the Earth), today's look.
		expect(pickCanopy('', false, false)).toBe(CANOPY_LOOKS[DEFAULT_CANOPY]);
	});
});

describe('pickCanopy', () => {
	it('takes ?canopy=, else the default, else on low power the cheapest look', () => {
		expect(pickCanopy('?canopy=scene', false)).toBe(CANOPY_LOOKS.scene);
		expect(pickCanopy('?canopy=fighter', true)).toBe(CANOPY_LOOKS.fighter);
		expect(pickCanopy('', false)).toBe(CANOPY_LOOKS[DEFAULT_CANOPY]);
		expect(pickCanopy('?canopy=nonsense', false)).toBe(CANOPY_LOOKS[DEFAULT_CANOPY]);
		expect(pickCanopy('', true)).toBe(CANOPY_LOOKS[LOW_POWER_CANOPY]);
	});

	it('the low-power look is the cheapest per frame', () => {
		const cost = (l: (typeof CANOPY_LOOKS)[keyof typeof CANOPY_LOOKS]) =>
			(l.size * l.size * l.samples) / l.refreshRate;
		const cheapest = Math.min(...Object.values(CANOPY_LOOKS).map(cost));
		expect(cost(CANOPY_LOOKS[LOW_POWER_CANOPY])).toBe(cheapest);
	});
});
