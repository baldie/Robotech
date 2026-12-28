/**
 * Shaders compiled while the load screen is still up (#795). A mesh built at
 * load but first drawn later (the glass that breaks, the scorch, the wounded
 * smoke, a craft snapshot) compiled its shader the first frame it drew: a
 * 25-110 ms frame mid-play. Here every mesh whose material is not ready for it
 * starts compiling before the first frame, as it will draw (instanced or not).
 * Nothing draws differently: only when the shader is compiled changes.
 */
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';

/**
 * Whether to precompile at load: the standard since David's phone test on
 * 2026-12-12 ("excellent frame rate", #795). `?precompile=off` is the kill switch.
 */
export function pickPrecompile(search: string): boolean {
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return new URLSearchParams(search).get('precompile') !== 'off';
}

/** Whether a mesh draws its material instanced: thin instances or instances of it. */
function instanced(mesh: AbstractMesh): boolean {
	const m = mesh as unknown as Partial<Mesh>;
	return !!m.hasThinInstances || (m.instances?.length ?? 0) > 0;
}

/** The vertex buffer a `matrix` thin-instance buffer is bound as. */
const POOL_BUFFER = 'world0';

/** What the ready asks need of a mesh; a test's stand-in may have none of it. */
type Poolable = Partial<
	Pick<Mesh, 'hasThinInstances' | 'isVerticesDataPresent' | 'forcedInstanceCount'>
>;

/**
 * A pool still empty (#2954): its thin-instance buffer is set, its count 0. Babylon then
 * calls it a plain mesh, but it only ever draws instanced: left to that, the shader it
 * needs compiled on the first shot, hole or puff.
 */
function emptyPool(mesh: Poolable): boolean {
	return !mesh.hasThinInstances && !!mesh.isVerticesDataPresent?.(POOL_BUFFER);
}

/**
 * Asks something of `meshes` with every empty pool among them counted as it will draw:
 * holding an instance. Every ready check of ours goes through here (#3412). Asked as the
 * plain mesh it never is, a pool gets a shader it never uses; one whose instances have
 * colours, asked as a pool before, gets one that cannot compile (Babylon keeps the colours'
 * define and drops the instances'), and a scene with one such shader is never ready again.
 */
export function askAsDrawn<T>(meshes: readonly Poolable[], ask: () => T): T {
	const pools = meshes.filter(emptyPool);
	const forced = pools.map((pool) => pool.forcedInstanceCount ?? 0);
	// Nothing draws in between: the check reads the defines, and the counts go back.
	for (const pool of pools) pool.forcedInstanceCount = 1;
	try {
		return ask();
	} finally {
		pools.forEach((pool, k) => (pool.forcedInstanceCount = forced[k]!));
	}
}

/** Starts compiling every mesh's shader that is not ready; returns how many were started. */
export function precompile(scene: Scene): number {
	let started = 0;
	for (const mesh of scene.meshes) {
		const material = mesh.material;
		if (!material || !mesh.subMeshes?.length || mesh.getTotalVertices() === 0) continue;
		if (mesh.isDisposed()) continue;
		if (emptyPool(mesh)) {
			if (!askAsDrawn([mesh], () => (mesh as Mesh).isReady(true, true))) started++;
			continue;
		}
		// A complete check: the material for each submesh (and the shadows it casts), which
		// starts the compile of what is not ready.
		if (mesh.isReady(true)) continue;
		started++;
		material
			.forceCompilationAsync(mesh, { useInstances: instanced(mesh) })
			.catch((error: unknown) => {
				console.warn(`A shader did not compile ahead (${material.name}).`, error);
			});
	}
	return started;
}
