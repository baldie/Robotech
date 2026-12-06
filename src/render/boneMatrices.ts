/**
 * Keeping bone matrices out of the vertex uniform budget.
 *
 * A skinned mesh costs one mat4 — four vertex uniform vectors — per bone when
 * Babylon stores its bone matrices as shader uniforms. The hero rig
 * (`vermillion/rig`) has 90 joints, so about 360 vectors, and WebGL2 / GL ES 3.0
 * only guarantees a `MAX_VERTEX_UNIFORM_VECTORS` of 256. Some drivers fail
 * *silently* when a program exceeds that budget: no error, no fallback, just a
 * mech that never appears. That is board card `task-1796447894029-1`, and
 * `CONSTITUTION.md` §4's bar is a friend on an unknown device.
 *
 * The remedy is `skeleton.useTextureToStoreBoneMatrices = true`, which moves the
 * matrices into a float texture and off the uniform budget entirely.
 *
 * **Three things checked against the installed `@babylonjs/core` (9.38.1)
 * rather than assumed, because they change what this module is for:**
 *
 *  1. **The flag already defaults to `true`.** `Skeleton`'s constructor sets
 *     `_useTextureToStoreBoneMatrices = true`, so on this version the game is
 *     not misconfigured today. This module is therefore a *guard*, not a repair:
 *     it pins the invariant against a default that flips, a serialised scene
 *     that arrives with it off, and code that turns it off deliberately —
 *     Babylon's own `WebXRHandTracking` does exactly that.
 *  2. **`scene.onNewSkeletonAddedObservable` fires late.** `Scene.addSkeleton`
 *     notifies through `TimingTools.SetImmediate`, which is a `setTimeout(…, 1)`
 *     — so the observer runs a macrotask after the skeleton exists, not
 *     synchronously with it. Harmless here (a load takes far longer than a
 *     millisecond), but it is why the sweep below exists as well: calling this
 *     after a load fixes up everything already present, so the call is correct
 *     in either order.
 *  3. **The hardware can refuse.** `isUsingTextureForMatrices` is the flag AND
 *     `engineCaps.textureFloat && engineCaps.maxVertexTextureImageUnits > 0`.
 *     Where float textures are unavailable the matrices go back into uniforms
 *     and nothing here can help. Babylon 9.38.1 warns about precisely that case
 *     itself, from `PrepareDefinesForBones`, with the real caps and the
 *     multiview reserve in hand — better data than this module has — so it is
 *     left to do the reporting rather than duplicated with something worse.
 *
 * Deliberately one function in its own module with no top-level side effects:
 * `src/render/scene.ts` is being rewritten on `codex/flight-core`, and this has
 * to survive that as a single line at the call site.
 */
import type { Scene } from '@babylonjs/core/scene';
import type { Skeleton } from '@babylonjs/core/Bones/skeleton';

/**
 * Stores every skeleton's bone matrices in a texture — those in `scene` now and
 * any added later.
 *
 * Idempotent, and safe to call before or after a model loads. Returns a
 * function that stops watching for new skeletons; skeletons already configured
 * keep the setting.
 */
export function storeBoneMatricesInTexture(scene: Scene): () => void {
	for (const skeleton of scene.skeletons) {
		skeleton.useTextureToStoreBoneMatrices = true;
	}
	const observer = scene.onNewSkeletonAddedObservable.add((skeleton: Skeleton) => {
		skeleton.useTextureToStoreBoneMatrices = true;
	});
	return () => {
		scene.onNewSkeletonAddedObservable.remove(observer);
	};
}
