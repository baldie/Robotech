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

/**
 * A pool still empty (#2954): its thin-instance buffer is set, its count 0. Babylon then
 * calls it a plain mesh, but it only ever draws instanced: left to that, the shader it
 * needs compiled on the first shot, hole or puff.
 */
function emptyPool(mesh: AbstractMesh): mesh is Mesh {
	return !mesh.hasThinInstances && mesh.isVerticesDataPresent(POOL_BUFFER);
}

/** Starts compiling an empty pool's shader as it will draw; true if any was not ready. */
function precompilePool(mesh: Mesh): boolean {
	const forced = mesh.forcedInstanceCount;
	// Nothing draws in between: the check reads the defines, and the count goes back.
	mesh.forcedInstanceCount = 1;
	try {
		return !mesh.isReady(true, true);
	} finally {
		mesh.forcedInstanceCount = forced;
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
			if (precompilePool(mesh)) started++;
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
