// What space.test.ts and space.sweep.test.ts share (#2713).
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { CeilingBreach } from '../../core/arrival/arrival';

/** How far behind `breach`'s wall `mesh` reaches, at its deepest, metres. */
export function reach(mesh: AbstractMesh, breach: CeilingBreach): number {
	const p = mesh.getVerticesData('position')!;
	let deepest = -Infinity;
	for (let i = 0; i < p.length; i += 3) {
		const into =
			(p[i]! - breach.hole.x) * breach.heading.x + (p[i + 2]! - breach.hole.z) * breach.heading.z;
		deepest = Math.max(deepest, -into);
	}
	return deepest;
}
