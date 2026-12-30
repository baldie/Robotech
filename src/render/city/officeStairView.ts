// The corporate office's exterior metal stair (#3444): drawn directly from the
// exact collision boxes of core/earth/officeStair in weathered galvanized steel,
// so what stops or supports the pilot is 1:1 with what is drawn (the roof's own cornice
// stands in for the top landing's last half metre).
//
// Render only reads: hides when the office building has collapsed.
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import type { Box } from '../../core/collision/proxy';
import { officeStairBoxes, type OfficeStair } from '../../core/earth/officeStair';
import type { Vec3 } from '../../core/math';
import { WORLD_GROUP } from '../groups';
import { castShadow } from '../shadowPolicy';
import { rgb, type RGB } from './geometry';
import type { CityLook } from './looks';
import { geometry, material } from './supplyView';

/** taste:materials — weathered exterior fire-escape steel, not yet seen by David. */
const STAIR_LOOK = {
	tread: rgb('#6f767c'),
	rail: rgb('#5a6268'),
	post: rgb('#4d5359')
} as const;

export interface OfficeStairView {
	readonly mesh: Mesh;
	frame(eye: Vec3, fallen?: boolean): void;
	dispose(): void;
}

export function createOfficeStairView(
	scene: Scene,
	stair: OfficeStair | undefined,
	look: CityLook
): OfficeStairView | null {
	if (!stair) return null;
	const mat = material(scene, look, 'Office stair', undefined, true);
	const g = geometry();
	const add = (boxes: readonly Box[], color: RGB) => {
		for (const { center: c, half: h } of boxes) g.box([c.x, c.y, c.z], [h.x, h.y, h.z], color);
	};
	const { walk, rails, posts } = officeStairBoxes(stair, true);
	add(walk, STAIR_LOOK.tread);
	add(rails, STAIR_LOOK.rail);
	add(posts, STAIR_LOOK.post);

	const mesh = new Mesh('Office stair', scene);
	const data = new VertexData();
	data.positions = g.positions;
	data.normals = g.normals;
	data.colors = g.colors;
	data.indices = Array.from({ length: g.positions.length / 3 }, (_, i) => i);
	data.applyToMesh(mesh, false);
	mesh.setVerticesData('bary', g.bary, false, 3);
	mesh.material = mat;
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	castShadow(scene, [mesh]);

	const eyeAt = new Vector3();
	return {
		mesh,
		frame(eye, fallen = false) {
			eyeAt.set(eye.x, eye.y, eye.z);
			mat.setVector3('eye', eyeAt);
			mesh.setEnabled(!fallen);
		},
		dispose() {
			mesh.dispose();
			mat.dispose();
		}
	};
}
