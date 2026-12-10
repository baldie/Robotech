// The doors in the street doorways (#420, #529): one mesh of `slots` pairs of
// quads, one draw call, each pair a doorway's two leaves standing just proud
// of the facade. As it opens each leaf slides sideways from the centre seam
// into the wall, the jamb clipping it (core/city/shutters doorLeaves): the
// quad narrows toward its jamb and its face slides with it, so nothing pokes
// past the doorway and an open door is nothing at all. Unused slots fold to
// nothing. Unlit, as flat as the city's cel bands, and seen from both sides:
// from a lobby too. Reused by #465's lift doors.
import { Constants } from '@babylonjs/core/Engines/constants';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3 } from '@babylonjs/core/Maths/math';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import { doorLeaves, type DrawnShutter } from '../../core/city/shutters';
import { decalDepth } from '../decalDepth';
import { WORLD_GROUP } from '../groups';
import { SHUTTER_TEXELS, shutterTexels } from './shutterTexture';

/** Metres a shutter stands proud of its facade, outward: clear of the wall's own face. */
export const SHUTTER_PROUD = 0.04;

export interface ShutterView {
	/** Draws these (at most the view's slots), or none. */
	frame(shutters: readonly DrawnShutter[]): void;
	/** Triangles the mesh costs while any is drawn. */
	readonly triangles: number;
	/** How many drew last frame: for a headless check. */
	readonly drawn: number;
	/** The rendering group it draws in: WORLD_GROUP, or CAR_GROUP while a lift car rides (#634). */
	group(id: number): void;
	dispose(): void;
}

export function createShutterView(scene: Scene, slots: number, name = 'Shutters'): ShutterView {
	const quads = slots * 2;
	const positions = new Float32Array(quads * 4 * 3);
	const uvs = new Float32Array(quads * 4 * 2);
	const colors = new Float32Array(quads * 4 * 4).fill(1);
	const indices: number[] = [];
	for (let q = 0; q < quads; q++) {
		const i = q * 4;
		indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
	}
	const mesh = new Mesh(name, scene);
	const data = new VertexData();
	data.positions = positions;
	data.uvs = uvs;
	data.colors = colors;
	data.indices = indices;
	data.applyToMesh(mesh, true);
	mesh.hasVertexAlpha = true;
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	// Moves every frame and is never far: not worth a bounding box.
	mesh.alwaysSelectAsActiveMesh = true;
	mesh.setEnabled(false);

	const { width, height } = SHUTTER_TEXELS;
	const texture = new RawTexture(
		shutterTexels(),
		width,
		height,
		Constants.TEXTUREFORMAT_RGBA,
		scene,
		true,
		false,
		Texture.TRILINEAR_SAMPLINGMODE
	);
	texture.name = 'Door leaf';
	texture.hasAlpha = true;
	texture.wrapU = texture.wrapV = Texture.CLAMP_ADDRESSMODE;
	const material = new StandardMaterial('Shutters', scene);
	material.diffuseTexture = texture;
	material.useAlphaFromDiffuseTexture = true;
	// Unlit: the face as painted (StandardMaterial then draws emissive times the texture).
	material.disableLighting = true;
	material.emissiveColor = Color3.White();
	material.diffuseColor = Color3.Black();
	material.specularColor = Color3.Black();
	material.backFaceCulling = false;
	// A few centimetres off its wall: past a kilometre that is under a depth step (#486).
	decalDepth(material);
	mesh.material = material;

	let drawn = 0;
	return {
		triangles: quads * 2,
		get drawn() {
			return drawn;
		},
		frame(shutters) {
			drawn = Math.min(shutters.length, slots);
			if (!drawn) {
				mesh.setEnabled(false);
				return;
			}
			positions.fill(0);
			for (let s = 0; s < drawn; s++) {
				const { door, open, alpha } = shutters[s]!;
				const ox = door.out[0] * SHUTTER_PROUD,
					oz = door.out[1] * SHUTTER_PROUD;
				const dx = door.b[0] - door.a[0],
					dz = door.b[1] - door.a[1];
				const leaves = doorLeaves(open);
				for (let l = 0; l < 2; l++) {
					const { from, to, uFrom, uTo } = leaves[l]!;
					const x0 = door.a[0] + dx * from + ox,
						z0 = door.a[1] + dz * from + oz,
						x1 = door.a[0] + dx * to + ox,
						z1 = door.a[1] + dz * to + oz;
					const q = s * 2 + l;
					positions.set(
						[x0, door.y0, z0, x1, door.y0, z1, x1, door.y1, z1, x0, door.y1, z0],
						q * 12
					);
					uvs.set([uFrom, 0, uTo, 0, uTo, 1, uFrom, 1], q * 8);
					for (let k = 0; k < 4; k++) colors[q * 16 + k * 4 + 3] = alpha;
				}
			}
			mesh.updateVerticesData(VertexBuffer.PositionKind, positions);
			mesh.updateVerticesData(VertexBuffer.UVKind, uvs);
			mesh.updateVerticesData(VertexBuffer.ColorKind, colors);
			mesh.setEnabled(true);
		},
		group(id) {
			mesh.renderingGroupId = id;
		},
		dispose() {
			mesh.dispose();
			material.dispose();
			texture.dispose();
		}
	};
}
