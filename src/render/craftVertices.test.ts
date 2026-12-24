import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, describe, expect, it } from 'vitest';
import { joinIndices, ownVertices, unitNormals } from './craftVertices';

describe('craftVertices (#2869)', () => {
	let engine: NullEngine;
	afterEach(() => engine.dispose());
	const triangle = (normals: number[] | null) => {
		engine = new NullEngine();
		const mesh = new Mesh('part', new Scene(engine));
		mesh.setVerticesData(VertexBuffer.PositionKind, [0, 0, 0, 1, 0, 0, 0, 1, 0]);
		if (normals) mesh.setVerticesData(VertexBuffer.NormalKind, normals);
		mesh.setIndices([0, 1, 2]);
		return mesh;
	};

	it('copies a part once, however many merges read it', () => {
		const mesh = triangle([0, 0, 2, 0, 3, 0, 0, 0, 0]);
		const own = ownVertices(mesh, VertexBuffer.PositionKind);
		expect([...own]).toEqual([0, 0, 0, 1, 0, 0, 0, 1, 0]);
		expect(ownVertices(mesh, VertexBuffer.PositionKind)).toBe(own);
		expect([...unitNormals(mesh)]).toEqual([0, 0, 1, 0, 1, 0, 0, 0, 0]);
		expect(unitNormals(mesh)).toBe(unitNormals(mesh));
		// The snapshot bakes the normals as they came.
		expect([...ownVertices(mesh, VertexBuffer.NormalKind)]).toEqual([0, 0, 2, 0, 3, 0, 0, 0, 0]);
	});

	it('gives a part without normals zeros', () => {
		expect([...unitNormals(triangle(null))]).toEqual(Array(9).fill(0));
	});

	it('joins indices in 16 bits until the vertices need 32', () => {
		const mesh = triangle(null);
		const joined = joinIndices(
			[
				{ mesh, offset: 0 },
				{ mesh, offset: 3 }
			],
			6
		);
		expect(joined).toEqual(Uint16Array.from([0, 1, 2, 3, 4, 5]));
		expect(joinIndices([{ mesh, offset: 0 }], 65_535)).toBeInstanceOf(Uint16Array);
		const wide = joinIndices([{ mesh, offset: 65_533 }], 65_536);
		expect(wide).toEqual(Uint32Array.from([65_533, 65_534, 65_535]));
	});
});
