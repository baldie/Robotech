/**
 * A shader compiled ahead of the play that first needs it (#3026).
 *
 * A material swapped on mid-play (the city's door cut, a raid's hole, the ace's
 * paint) used to link its program when play first asked for it. Where the browser
 * cannot link in the background (Firefox has no `KHR_parallel_shader_compile`),
 * asking at all stops the page until the link is done: 3.4 s at the first open
 * door. So the material stands from the load on a mesh of its own, one triangle
 * with no area: the load's precompile pass links it, the card's warm frames, which
 * draw with culling off (render/biomeReady), draw it, and no pixel ever shows it.
 * In play it is far under the world, culled. Babylon lets a program go with the
 * last material using it, so the mesh is kept, never disposed.
 */
import { Bone } from '@babylonjs/core/Bones/bone';
import { Skeleton } from '@babylonjs/core/Bones/skeleton';
import type { Material } from '@babylonjs/core/Materials/material';
import { Matrix } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import { WORLD_GROUP } from './groups';
import { noShadow } from './shadowPolicy';

/** Floats a vertex of each buffer the warmed shaders read. */
const FLOATS = {
	position: 3,
	normal: 3,
	uv: 2,
	uv2: 2,
	color: 4,
	face: 4,
	bary: 3
} as const;

/** Metres under the world: outside every camera's view. */
const DEPTH = 100_000;

export interface WarmOptions {
	/** The buffers the real meshes carry: the program is compiled for them. */
	readonly kinds: readonly (keyof typeof FLOATS)[];
	/** The real meshes are skinned, on a skeleton of this many bones. */
	readonly bones?: number;
	/** How many bones move a vertex (1, unless it says): Babylon compiles the skin for as many. */
	readonly influencers?: number;
}

/** Stands `material` in the scene so that whatever readies the scene compiles it. */
export function warmShader(
	scene: Scene,
	material: Material,
	{ kinds, bones, influencers = 1 }: WarmOptions
): Mesh {
	const name = `${material.name}, warm`;
	const mesh = new Mesh(name, scene);
	for (const kind of kinds) {
		mesh.setVerticesData(kind, new Float32Array(3 * FLOATS[kind]), false, FLOATS[kind]);
	}
	if (bones) {
		mesh.setVerticesData('matricesIndices', new Float32Array(12), false);
		mesh.setVerticesData('matricesWeights', new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]));
		const skeleton = new Skeleton(name, name, scene);
		for (let i = 0; i < bones; i++) new Bone(`${name} ${i}`, skeleton, null, Matrix.Identity());
		mesh.skeleton = skeleton;
		mesh.numBoneInfluencers = influencers;
	}
	mesh.setIndices([0, 1, 2]);
	mesh.position.y = -DEPTH;
	mesh.material = material;
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	noShadow([mesh], 'unseen');
	return mesh;
}
