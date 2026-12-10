// The shutters in the street doors (#420): one mesh of `slots` quads, one draw
// call, each quad a doorway's shutter standing just proud of the facade. Its
// foot rises as it opens and the face goes up with it (the panel slides up
// into the lintel), so an open one is a strip of hazard band under the head.
// Unused slots fold to nothing. Unlit, as flat as the city's cel bands, and
// seen from both sides: from a lobby too. Reused by #465's lift doors.
import { Constants } from '@babylonjs/core/Engines/constants';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3 } from '@babylonjs/core/Maths/math';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import type { DrawnShutter } from '../../core/city/shutters';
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
	dispose(): void;
}

export function createShutterView(scene: Scene, slots: number, name = 'Shutters'): ShutterView {
	const positions = new Float32Array(slots * 4 * 3);
	const uvs = new Float32Array(slots * 4 * 2);
	const colors = new Float32Array(slots * 4 * 4).fill(1);
	const indices: number[] = [];
	for (let s = 0; s < slots; s++) {
		const i = s * 4;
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
	texture.name = 'Shutter face';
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
		triangles: slots * 2,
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
				const ax = door.a[0] + ox,
					az = door.a[1] + oz,
					bx = door.b[0] + ox,
					bz = door.b[1] + oz;
				const foot = door.y0 + (door.y1 - door.y0) * open;
				const p = s * 12;
				positions.set([ax, foot, az, bx, foot, bz, bx, door.y1, bz, ax, door.y1, az], p);
				// The panel's foot (v 0) at the foot; up the face, what is still showing.
				const t = s * 8;
				uvs.set([0, 0, 1, 0, 1, 1 - open, 0, 1 - open], t);
				const c = s * 16;
				for (let k = 0; k < 4; k++) colors[c + k * 4 + 3] = alpha;
			}
			mesh.updateVerticesData(VertexBuffer.PositionKind, positions);
			mesh.updateVerticesData(VertexBuffer.UVKind, uvs);
			mesh.updateVerticesData(VertexBuffer.ColorKind, colors);
			mesh.setEnabled(true);
		},
		dispose() {
			mesh.dispose();
			material.dispose();
			texture.dispose();
		}
	};
}
