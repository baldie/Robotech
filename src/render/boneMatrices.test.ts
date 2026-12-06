import { Skeleton } from '@babylonjs/core/Bones/skeleton';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Bone } from '@babylonjs/core/Bones/bone';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { boneUniformsFit, storeBoneMatricesInTexture } from './boneMatrices';

/**
 * A real `NullEngine` scene and real `Skeleton` objects rather than a stand-in.
 * The whole risk here is that the Babylon API is not shaped the way it was
 * described — a fake would agree with whatever shape the test author imagined,
 * which is the instrument-reporting-success failure this repo has already paid
 * for once.
 *
 * Two blocks, because they fail for different reasons. The first pins facts
 * about `@babylonjs/core` that the module's existence depends on; a red there
 * means the dependency moved, and should be read as news rather than as a bug.
 * The second tests the module, and every test in it switches the flag **off
 * first** — the constructor already sets it to `true` in 9.38.1, so a test that
 * only asserted `true` afterwards would pass against an empty function.
 */
let engine: NullEngine;
let scene: Scene;

beforeEach(() => {
	engine = new NullEngine();
	scene = new Scene(engine);
});

afterEach(() => {
	scene.dispose();
	engine.dispose();
});

const afterTheDeferredNotification = () => new Promise((resolve) => setTimeout(resolve, 20));

/**
 * A skeleton switched off *before* the scene is told about it, which is the only
 * way to test the observer without depending on when it fires. Built in a scene
 * nothing is watching, then added to the one under test through the same public
 * `addSkeleton` the glTF loader's `new Skeleton(…, scene)` ends up calling.
 */
function addUnconfiguredSkeleton(target: Scene, name = 'rig'): Skeleton {
	const skeleton = new Skeleton(name, name, new Scene(engine));
	skeleton.useTextureToStoreBoneMatrices = false;
	target.addSkeleton(skeleton);
	return skeleton;
}

describe('what @babylonjs/core 9.38.1 does', () => {
	/**
	 * The fact that makes this module a tripwire rather than a repair: nothing is
	 * misconfigured today. If a Babylon version flips this back to vertex
	 * uniforms, this test goes red — which is the whole point of writing it down,
	 * because the alternative signal is a hero rig that silently stops rendering
	 * on a minimum-spec device.
	 */
	it('already defaults a skeleton to storing bone matrices in a texture', () => {
		expect(new Skeleton('rig', 'rig', scene).useTextureToStoreBoneMatrices).toBe(true);
	});

	/**
	 * The surprise in this API, and the reason the module sweeps `scene.skeletons`
	 * as well as observing. A red here because `seen` is already populated means
	 * Babylon has made the notification synchronous: the module is still correct
	 * either way, and only this test needs updating.
	 */
	it('notifies about a new skeleton a macrotask later, not synchronously', async () => {
		const seen: string[] = [];
		scene.onNewSkeletonAddedObservable.add((skeleton) => seen.push(skeleton.name));

		const added = new Skeleton('rig', 'rig', scene);

		expect(scene.skeletons).toContain(added);
		expect(seen).toEqual([]);
		await afterTheDeferredNotification();
		expect(seen).toEqual(['rig']);
	});

	/**
	 * The limit of the remedy, pinned so nobody reads the module as a guarantee.
	 * `isUsingTextureForMatrices` is the flag AND the device's capabilities, and a
	 * `NullEngine` reports no float textures — the same answer a minimum-spec
	 * device without them gives. Where that is the answer the matrices go back
	 * into vertex uniforms; the CPU-skinning fallback tested below is what keeps
	 * an over-budget mesh drawing there.
	 */
	it('still will not use a texture on a device that cannot', () => {
		expect(engine.getCaps().textureFloat).toBe(false);
		const skeleton = new Skeleton('rig', 'rig', scene);
		skeleton.useTextureToStoreBoneMatrices = false;

		storeBoneMatricesInTexture(scene);

		expect(skeleton.useTextureToStoreBoneMatrices).toBe(true);
		expect(skeleton.isUsingTextureForMatrices).toBe(false);
	});
});

describe('storeBoneMatricesInTexture', () => {
	it('configures a skeleton that is already in the scene', () => {
		const skeleton = new Skeleton('rig', 'rig', scene);
		skeleton.useTextureToStoreBoneMatrices = false;

		storeBoneMatricesInTexture(scene);

		expect(skeleton.useTextureToStoreBoneMatrices).toBe(true);
	});

	it('configures a skeleton added after the call', async () => {
		storeBoneMatricesInTexture(scene);

		const skeleton = addUnconfiguredSkeleton(scene);
		await afterTheDeferredNotification();

		expect(skeleton.useTextureToStoreBoneMatrices).toBe(true);
	});

	it('sweeps every skeleton present, not just the first', () => {
		for (const name of ['one', 'two', 'three']) new Skeleton(name, name, scene);
		for (const skeleton of scene.skeletons) skeleton.useTextureToStoreBoneMatrices = false;

		storeBoneMatricesInTexture(scene);

		expect(scene.skeletons).toHaveLength(3);
		for (const skeleton of scene.skeletons) {
			expect(skeleton.useTextureToStoreBoneMatrices).toBe(true);
		}
	});

	it('stops watching once its returned disposer is called', async () => {
		const stop = storeBoneMatricesInTexture(scene);
		stop();

		const skeleton = addUnconfiguredSkeleton(scene);
		await afterTheDeferredNotification();

		expect(skeleton.useTextureToStoreBoneMatrices).toBe(false);
	});

	it('is safe to call twice over the same scene', async () => {
		const present = new Skeleton('rig', 'rig', scene);
		present.useTextureToStoreBoneMatrices = false;
		const first = storeBoneMatricesInTexture(scene);
		storeBoneMatricesInTexture(scene);
		first();

		const later = addUnconfiguredSkeleton(scene, 'later');
		await afterTheDeferredNotification();

		expect(present.useTextureToStoreBoneMatrices).toBe(true);
		expect(later.useTextureToStoreBoneMatrices).toBe(true);
	});
});

/**
 * Issue #6, the last hole. Where a device cannot store bone matrices in a
 * texture (`isUsingTextureForMatrices` false: no float textures, or no vertex
 * texture units — WebGL1 allows zero), Babylon puts them back into vertex
 * uniforms and only warns. The 90-joint hero rig then wants 364 vectors against
 * a WebGL1 minimum of 128 and draws nothing. Skinning on the CPU instead costs
 * frame time but keeps the mech on screen.
 *
 * A `NullEngine` reports no float textures, so it *is* that device; the tests
 * set `maxVertexUniformVectors` to the budgets they need.
 */
function skinnedMesh(target: Scene, bones: number, name = 'hero'): Mesh {
	const skeleton = new Skeleton(`${name}-skeleton`, `${name}-skeleton`, target);
	let parent: Bone | null = null;
	for (let i = 0; i < bones; i++) parent = new Bone(`joint${i}`, skeleton, parent);
	const mesh = new Mesh(name, target);
	mesh.skeleton = skeleton;
	if (!target.activeCamera) new FreeCamera('eye', Vector3.Zero(), target);
	return mesh;
}

describe('boneUniformsFit', () => {
	// Babylon's own arithmetic in `PrepareDefinesForBones`: (bones + 1) mat4s
	// against the device's vectors less a 40-vector reserve for the rest of the
	// vertex stage.
	it('says the 90-joint hero rig does not fit WebGL2 or WebGL1 minimums', () => {
		expect(boneUniformsFit(90, 256)).toBe(false);
		expect(boneUniformsFit(90, 128)).toBe(false);
	});

	it('says it fits a desktop GPU, and where the line is at 256', () => {
		expect(boneUniformsFit(90, 4096)).toBe(true);
		expect(boneUniformsFit(53, 256)).toBe(true);
		expect(boneUniformsFit(54, 256)).toBe(false);
	});
});

describe('on a device that cannot store bone matrices in a texture', () => {
	it('skins on the CPU a mesh whose bones would overflow the vertex uniforms', () => {
		engine.getCaps().maxVertexUniformVectors = 128;
		storeBoneMatricesInTexture(scene);
		const hero = skinnedMesh(scene, 90);
		expect(hero.skeleton!.isUsingTextureForMatrices).toBe(false);
		expect(hero.computeBonesUsingShaders).toBe(true);

		scene.render();

		expect(hero.computeBonesUsingShaders).toBe(false);
	});

	it('leaves a skeleton that fits on the GPU', () => {
		engine.getCaps().maxVertexUniformVectors = 4096;
		storeBoneMatricesInTexture(scene);
		const small = skinnedMesh(scene, 90);

		scene.render();

		expect(small.computeBonesUsingShaders).toBe(true);
	});

	it('also catches a mesh that was skinned before the call', () => {
		engine.getCaps().maxVertexUniformVectors = 256;
		const hero = skinnedMesh(scene, 90);
		storeBoneMatricesInTexture(scene);

		scene.render();

		expect(hero.computeBonesUsingShaders).toBe(false);
	});

	it('stops once its disposer is called', () => {
		engine.getCaps().maxVertexUniformVectors = 128;
		storeBoneMatricesInTexture(scene)();
		const hero = skinnedMesh(scene, 90);

		scene.render();

		expect(hero.computeBonesUsingShaders).toBe(true);
	});
});

describe('on a device that can store bone matrices in a texture', () => {
	it('does not watch frames at all, whatever the uniform budget', () => {
		const caps = engine.getCaps();
		caps.textureFloat = true;
		caps.maxVertexUniformVectors = 128;
		const before = scene.onBeforeRenderObservable.observers.length;

		storeBoneMatricesInTexture(scene);
		const hero = skinnedMesh(scene, 90);
		scene.render();

		expect(hero.skeleton!.isUsingTextureForMatrices).toBe(true);
		expect(hero.computeBonesUsingShaders).toBe(true);
		expect(scene.onBeforeRenderObservable.observers.length).toBe(before);
	});
});
