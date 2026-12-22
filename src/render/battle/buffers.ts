// Vertex buffers for the battle's camera-relative meshes, shared by index.ts
// and effects.ts.
import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import { BACKDROP_GROUP } from '../groups';

/**
 * Every mesh here is addressed by 16-bit indices, so devices without 32-bit
 * index support (OES_element_index_uint) still draw it, like the sky.
 */
export const MAX_VERTICES = 65536;

export function indices16(indices: ArrayLike<number>, vertices: number, name: string): Uint16Array {
	if (vertices > MAX_VERTICES) {
		throw new Error(`${name}: ${vertices} vertices overflow 16-bit indices (max ${MAX_VERTICES})`);
	}
	return Uint16Array.from(indices);
}

/** One vertex attribute buffer, written quad by quad. */
export class Attribute {
	readonly data: Float32Array;
	constructor(
		readonly kind: string,
		readonly stride: number,
		vertices: number
	) {
		this.data = new Float32Array(vertices * stride);
	}
	set(vertex: number, ...values: number[]): void {
		this.data.set(values, vertex * this.stride);
	}
}

export function quadIndices(quads: number, name: string): Uint16Array {
	const indices: number[] = [];
	for (let i = 0; i < quads; i++) {
		indices.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
	}
	return indices16(indices, quads * 4, name);
}

export function finish(mesh: Mesh, attributes: Attribute[], indices: Uint16Array): Mesh {
	for (const a of attributes) mesh.setVerticesData(a.kind, a.data, false, a.stride);
	mesh.setIndices(indices);
	mesh.infiniteDistance = true;
	mesh.alwaysSelectAsActiveMesh = true;
	mesh.renderingGroupId = BACKDROP_GROUP;
	mesh.isPickable = false;
	return mesh;
}

export function additive(
	scene: Scene,
	name: string,
	vertex: string,
	fragment: string,
	attributes: string[]
) {
	const material = new ShaderMaterial(
		name,
		scene,
		{ vertexSource: vertex, fragmentSource: fragment },
		{
			attributes,
			uniforms: ['worldViewProjection', 'pixel', 'time', 'light'],
			needAlphaBlending: true
		}
	);
	material.alphaMode = Constants.ALPHA_ADD;
	material.backFaceCulling = false;
	material.disableDepthWrite = true;
	return material;
}
