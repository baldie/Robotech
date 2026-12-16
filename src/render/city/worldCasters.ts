// Everything else that stands in the city and casts (#1650, shadowPolicy
// castShadow): the trams, the hangar's leaves, the depots' fittings, the
// strike's hatch, the billboards. Chosen per frame for each cascade like the
// foes (foeCasters.ts), the nearest first, under a triangle budget of their
// own, so a busy street never takes a foe's shadow away.
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Scene } from '@babylonjs/core/scene';
import { worldCasters } from '../shadowPolicy';

/**
 * Triangles of world casters a cascade draws (#1650): a tram is a few
 * thousand, a billboard a few hundred, a building sinking as it falls (#454)
 * the most, for the seconds it takes.
 */
export const WORLD_BUDGET = 40_000;
export const WORLD_BUDGET_LOW_POWER = 16_000;

/**
 * The world casters drawn this frame, into `out`: shown ones `near` lets in
 * (a cascade's square), nearest `focus` first, until `budget` triangles.
 */
export function gatherWorldCasters(
	scene: Scene,
	focus: { readonly x: number; readonly y: number; readonly z: number },
	budget: number,
	out: AbstractMesh[],
	near: (mesh: AbstractMesh) => boolean = () => true
): AbstractMesh[] {
	out.length = 0;
	const shown: { mesh: AbstractMesh; tris: number; d: number }[] = [];
	for (const mesh of worldCasters(scene)) {
		if (!mesh.isEnabled() || !mesh.isVisible || mesh.getTotalVertices() === 0) continue;
		const tris = mesh.getTotalIndices() / 3;
		if (!near(mesh)) continue;
		const c = mesh.getBoundingInfo().boundingSphere.centerWorld;
		shown.push({
			mesh,
			tris,
			d: (c.x - focus.x) ** 2 + (c.y - focus.y) ** 2 + (c.z - focus.z) ** 2
		});
	}
	shown.sort((a, b) => a.d - b.d);
	let spent = 0;
	for (const s of shown) {
		if (spent + s.tris > budget) continue;
		spent += s.tris;
		out.push(s.mesh);
	}
	return out;
}
