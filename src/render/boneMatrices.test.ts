import { Skeleton } from '@babylonjs/core/Bones/skeleton';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { storeBoneMatricesInTexture } from './boneMatrices';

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
	 * into vertex uniforms and nothing in this repo can help; Babylon's own
	 * `PrepareDefinesForBones` warning is what reports it.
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
