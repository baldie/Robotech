// The enemies the city's shadow pass draws (#1131): every foe the foe views
// registered (casters.ts), whatever its kind, chosen per frame by the
// shadows' budget; and the other players' bodies in the multiplayer tracer
// (#1645, casters.ts remoteCasters), under the same budget. Kept apart from
// shadowRig.ts so a test can run it on a plain scene.
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Scene } from '@babylonjs/core/scene';
import { foeCasters, remoteCasters } from '../casters';
import { boxInSquare, FOE_PART_MAX } from './shadowMath';

/**
 * The foes' (and remote bodies') meshes that cast this frame, into `out`:
 * each shown foe's drawn parts, the foe nearest `focus` first, whole foes only, until `budget`
 * triangles are spent. `near` may leave a foe out (a cascade's square).
 */
export function gatherFoeCasters(
	scene: Scene,
	focus: { readonly x: number; readonly y: number; readonly z: number },
	budget: number,
	out: AbstractMesh[],
	near: (mesh: AbstractMesh) => boolean = () => true
): AbstractMesh[] {
	out.length = 0;
	const shown: { parts: AbstractMesh[]; tris: number; d: number }[] = [];
	const sets = [foeCasters(scene), remoteCasters(scene)];
	for (const set of sets)
		for (const foe of set) {
			const parts: AbstractMesh[] = [];
			let tris = 0;
			let d = Infinity;
			for (const mesh of foe.meshes) {
				if (mesh.isDisposed() || !mesh.isEnabled() || !mesh.isVisible) continue;
				if (mesh.getTotalVertices() === 0) continue;
				const n = mesh.getTotalIndices() / 3;
				if (n > FOE_PART_MAX) continue;
				const c = mesh.getBoundingInfo().boundingSphere.centerWorld;
				if (!near(mesh)) continue;
				d = Math.min(d, (c.x - focus.x) ** 2 + (c.y - focus.y) ** 2 + (c.z - focus.z) ** 2);
				parts.push(mesh);
				tris += n;
			}
			if (parts.length) shown.push({ parts, tris, d });
		}
	shown.sort((a, b) => a.d - b.d);
	let spent = 0;
	for (const foe of shown) {
		if (spent + foe.tris > budget) continue;
		spent += foe.tris;
		out.push(...foe.parts);
	}
	return out;
}

/**
 * Whether a mesh's world box reaches the square of the cascade whose light
 * matrix is in `matrix` (shadowMath lightMatrix), read each call: the rig
 * copies each cascade's matrix in before it gathers for it.
 */
export function inSquareOf(matrix: Float32Array): (mesh: AbstractMesh) => boolean {
	const bounds: [number, number, number, number, number, number] = [0, 0, 0, 0, 0, 0];
	return (mesh) => {
		const box = mesh.getBoundingInfo().boundingBox;
		const lo = box.minimumWorld;
		const hi = box.maximumWorld;
		bounds[0] = lo.x;
		bounds[1] = lo.y;
		bounds[2] = lo.z;
		bounds[3] = hi.x;
		bounds[4] = hi.y;
		bounds[5] = hi.z;
		return boxInSquare(matrix, bounds);
	};
}
