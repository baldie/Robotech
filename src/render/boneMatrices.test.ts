import { Skeleton } from '@babylonjs/core/Bones/skeleton';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { storeBoneMatricesInTexture } from './boneMatrices';

/**
 * A real `NullEngine` scene and real `Skeleton` objects rather than a stand-in.
 * The whole risk in this module is that the Babylon API is not shaped the way it
 * was described — a fake would agree with whatever shape the test author
 * imagined, which is the instrument-reporting-success failure this repo has
 * already paid for once.
 *
 * Every test switches the flag **off first**. `Skeleton`'s constructor already
 * sets it to `true` in 9.38.1, so a test that only asserted `true` afterwards
 * would pass against an empty function.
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

/**
 * `Scene.addSkeleton` notifies through `TimingTools.SetImmediate`, which is a
 * `setTimeout(…, 1)` — so a skeleton added after the call is configured a
 * macrotask later, not synchronously.
 */
const afterTheDeferredNotification = () => new Promise((resolve) => setTimeout(resolve, 20));

describe('storeBoneMatricesInTexture', () => {
	it('configures a skeleton that is already in the scene', () => {
		const skeleton = new Skeleton('rig', 'rig', scene);
		skeleton.useTextureToStoreBoneMatrices = false;

		storeBoneMatricesInTexture(scene);

		expect(skeleton.useTextureToStoreBoneMatrices).toBe(true);
	});

	it('configures a skeleton added after the call', async () => {
		storeBoneMatricesInTexture(scene);

		const skeleton = new Skeleton('rig', 'rig', scene);
		skeleton.useTextureToStoreBoneMatrices = false;
		// Still off: the notification has not been delivered yet. Asserted rather
		// than left implicit, because it is the one surprise in this API.
		expect(skeleton.useTextureToStoreBoneMatrices).toBe(false);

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

		const skeleton = new Skeleton('rig', 'rig', scene);
		skeleton.useTextureToStoreBoneMatrices = false;
		await afterTheDeferredNotification();

		expect(skeleton.useTextureToStoreBoneMatrices).toBe(false);
	});

	it('is safe to call twice over the same scene', async () => {
		const skeleton = new Skeleton('rig', 'rig', scene);
		skeleton.useTextureToStoreBoneMatrices = false;
		const first = storeBoneMatricesInTexture(scene);
		storeBoneMatricesInTexture(scene);
		first();

		const later = new Skeleton('later', 'later', scene);
		later.useTextureToStoreBoneMatrices = false;
		await afterTheDeferredNotification();

		expect(skeleton.useTextureToStoreBoneMatrices).toBe(true);
		expect(later.useTextureToStoreBoneMatrices).toBe(true);
	});

	/**
	 * The limit of the fix, pinned so nobody reads this module as a guarantee.
	 * `isUsingTextureForMatrices` is the flag AND the device's capabilities, and a
	 * `NullEngine` reports no float textures — the same answer a minimum-spec
	 * device without them gives. Where that is the answer, the matrices go back
	 * into vertex uniforms and this module cannot help; Babylon's own
	 * `PrepareDefinesForBones` warning is what reports it.
	 */
	it('cannot make a device store matrices in a texture if the device will not', () => {
		expect(engine.getCaps().textureFloat).toBe(false);
		const skeleton = new Skeleton('rig', 'rig', scene);

		storeBoneMatricesInTexture(scene);

		expect(skeleton.useTextureToStoreBoneMatrices).toBe(true);
		expect(skeleton.isUsingTextureForMatrices).toBe(false);
	});
});
