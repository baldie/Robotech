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
 * **What this module actually is: a tripwire on a dependency default.** In the
 * installed `@babylonjs/core` (9.38.1) `Skeleton`'s constructor already sets
 * `_useTextureToStoreBoneMatrices = true`, so the game is not misconfigured
 * today and this function changes nothing as things stand. One justification
 * survives scrutiny — that the default is Babylon's to change, and if it ever
 * goes back to uniforms the hero rig stops rendering on a minimum-spec device
 * with nothing in the build to say so. Two more were claimed here earlier and
 * are false: `Skeleton.serialize` does not write the flag and `Skeleton.Parse`
 * does not read it, so a loaded scene cannot arrive with it off; and the one
 * place in Babylon that sets it to `false`, `WebXRHandTracking`, is unreachable
 * in a game with no WebXR.
 *
 * So **the test file is the part worth keeping.** It pins two facts that will
 * move with nobody looking:
 *
 *  1. **Babylon's current default**, so a version that flips it turns a test red
 *     instead of a mech invisible.
 *  2. **The limit of the remedy.** `isUsingTextureForMatrices` is the flag AND
 *     `engineCaps.textureFloat && engineCaps.maxVertexTextureImageUnits > 0`.
 *     Where either is missing the matrices go back into uniforms, and Babylon
 *     9.38.1 only warns (from `PrepareDefinesForBones`). Issue #6 closed that
 *     hole: on such a device this module skins over-budget meshes on the CPU.
 *
 * One more measured fact, because it shapes the implementation:
 * `scene.onNewSkeletonAddedObservable` fires **late**. `Scene.addSkeleton`
 * notifies through `TimingTools.SetImmediate`, a `setTimeout(…, 1)`, so the
 * observer runs a macrotask after the skeleton exists rather than synchronously
 * with it. Harmless (a load takes far longer than a millisecond), but it is why
 * the sweep below exists as well: calling this after a load fixes up everything
 * already present, so the call is correct in either order.
 *
 * Deliberately one function in its own module with no top-level side effects:
 * `src/render/scene.ts` is being rewritten on `codex/flight-core`, and this has
 * to survive that as a single line at the call site.
 */
import type { Scene } from '@babylonjs/core/scene';
import type { Skeleton } from '@babylonjs/core/Bones/skeleton';

/**
 * Babylon's reserve for the rest of the vertex stage, `_BoneUniformBaseReserve`
 * in `PrepareDefinesForBones` (9.38.1). Restated because it is not exported.
 */
const VERTEX_UNIFORM_RESERVE = 40;

/**
 * Whether `bones` bone matrices fit a device's vertex uniforms, by the arithmetic
 * Babylon itself warns with: one mat4 (four vectors) per bone plus one, against
 * `maxVertexUniformVectors` less the reserve. 53 bones is the most that fits the
 * WebGL2 minimum of 256; the 90-joint hero rig fits neither that nor WebGL1's 128.
 */
export function boneUniformsFit(bones: number, maxVertexUniformVectors: number): boolean {
	return (bones + 1) * 4 <= maxVertexUniformVectors - VERTEX_UNIFORM_RESERVE;
}

/**
 * Stores every skeleton's bone matrices in a texture — those in `scene` now and
 * any added later — and, on a device that cannot, skins on the CPU any mesh
 * whose bones would overflow the vertex uniforms (issue #6).
 *
 * The CPU half exists for the one case the texture cannot reach: no float
 * textures or no vertex texture units (WebGL1 permits zero). There Babylon puts
 * the matrices back into uniforms and only warns, and a driver may then draw
 * nothing at all. CPU skinning is slower; an invisible mech is worse. It is
 * decided per frame, before the frame's meshes are evaluated, because the glTF
 * loader assigns a mesh its skeleton at a moment no observable announces — and
 * it is installed only on such a device, so everywhere else it costs nothing.
 *
 * Idempotent, and safe to call before or after a model loads. Returns a
 * function that stops watching; meshes and skeletons already configured keep
 * their setting.
 */
export function storeBoneMatricesInTexture(scene: Scene): () => void {
	for (const skeleton of scene.skeletons) {
		skeleton.useTextureToStoreBoneMatrices = true;
	}
	const observer = scene.onNewSkeletonAddedObservable.add((skeleton: Skeleton) => {
		skeleton.useTextureToStoreBoneMatrices = true;
	});
	const caps = scene.getEngine().getCaps();
	const textureUsable = caps.textureFloat && caps.maxVertexTextureImageUnits > 0;
	const frames = textureUsable
		? null
		: scene.onBeforeRenderObservable.add(() => skinOnCpuWhereUniformsOverflow(scene));
	return () => {
		scene.onNewSkeletonAddedObservable.remove(observer);
		scene.onBeforeRenderObservable.remove(frames);
	};
}

function skinOnCpuWhereUniformsOverflow(scene: Scene): void {
	const budget = scene.getEngine().getCaps().maxVertexUniformVectors;
	for (const mesh of scene.meshes) {
		const skeleton = mesh.skeleton;
		if (!skeleton || !mesh.computeBonesUsingShaders || skeleton.isUsingTextureForMatrices) continue;
		if (!boneUniformsFit(skeleton.bones.length, budget)) mesh.computeBonesUsingShaders = false;
	}
}
