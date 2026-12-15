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

/** Starts compiling every mesh's shader that is not ready; returns how many were started. */
export function precompile(scene: Scene): number {
	let started = 0;
	for (const mesh of scene.meshes) {
		const material = mesh.material;
		if (!material || !mesh.subMeshes?.length || mesh.getTotalVertices() === 0) continue;
		// A complete check: the material for each submesh (and the shadows it casts), which
		// starts the compile of what is not ready.
		if (mesh.isDisposed() || mesh.isReady(true)) continue;
		started++;
		material
			.forceCompilationAsync(mesh, { useInstances: instanced(mesh) })
			.catch((error: unknown) => {
				console.warn(`A shader did not compile ahead (${material.name}).`, error);
			});
	}
	return started;
}
