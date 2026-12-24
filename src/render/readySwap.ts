/**
 * A material put on meshes only once its shader is compiled for them (#2458).
 *
 * Babylon draws nothing of a mesh whose material is not ready, so a material
 * made mid-play and swapped straight on blanks the mesh for every frame its
 * compile takes: tens to hundreds of milliseconds on a desktop's ANGLE. The
 * door cut's variant of the city's shader (#222), made the first time the
 * pilot came to a door, took every city tile off the screen that way: the
 * depot's walls went, and the street's opening over its stair showed the room
 * below. The load's precompile (render/precompile) only sees the materials
 * meshes already wear.
 *
 * Asking `isReady` starts the compile; until it is done the meshes keep the
 * material they had, so the swap lands a few frames late instead of blank.
 * The caller asks again each frame till it lands.
 *
 * This keeps the old look up; it does not make the compile free. A browser with no
 * background link (Firefox) finishes it inside the first ask, stopping the page for
 * as long as it takes: 3.4 s at the first open door (#3026). So a material swapped
 * on in play is also stood in the scene at the load (render/warmShader).
 */
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';

/** The little of a material this needs: Babylon's `ShaderMaterial` (whose effect is its own, not the mesh's). */
export interface Swappable {
	isReady(mesh?: AbstractMesh, useInstances?: boolean): boolean;
}

/**
 * Puts `next` on every one of `meshes` once it is ready for all of them, all
 * at once; returns whether they wear it now. Only for a shader material: a
 * standard or PBR one keeps its effect on the mesh's submeshes, which asking
 * it here would overwrite.
 */
export function swapWhenReady<M extends Swappable>(
	meshes: readonly { material: unknown }[],
	next: M
): boolean {
	if (meshes.every((m) => m.material === next)) return true;
	if (!meshes.every((m) => next.isReady(m as unknown as AbstractMesh))) return false;
	for (const m of meshes) m.material = next;
	return true;
}
