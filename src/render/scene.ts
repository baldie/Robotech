import { Camera } from '@babylonjs/core/Cameras/camera';
import { Engine } from '@babylonjs/core/Engines/engine';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3, Color4, Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import type { ChaseView } from '../core/camera/chase';
import type { FlightState } from '../core/flight/model';

export interface GameScene {
	readonly scene: Scene;
	render(pose: FlightState, chase: ChaseView): void;
	dispose(): void;
}

class ChaseCamera extends Camera {
	readonly aim = Vector3.Zero();
	private readonly view = Matrix.Identity();

	override _getViewMatrix(): Matrix {
		Matrix.LookAtLHToRef(this.position, this.aim, this.upVector, this.view);
		return this.view;
	}
}

// Cross-sections run from stern to nose. Bevelled shoulders catch light during a roll.
type Section = [
	z: number,
	halfWidth: number,
	halfHeight: number,
	centerY?: number,
	centerX?: number
];

function hull(name: string, sections: Section[], material: StandardMaterial): Mesh {
	const positions: number[] = [];
	const indices: number[] = [];
	const outline = [
		[-0.72, 1],
		[0.72, 1],
		[1, 0.4],
		[1, -0.4],
		[0.72, -1],
		[-0.72, -1],
		[-1, -0.4],
		[-1, 0.4]
	];
	for (const [z, w, h, y = 0, x = 0] of sections) {
		for (const [dx, dy] of outline as [number, number][]) positions.push(x + dx * w, y + dy * h, z);
	}
	const last = positions.length / 3 - 8;
	for (let i = 1; i < 7; i++) indices.push(0, i + 1, i, last, last + i, last + i + 1);
	for (let base = 0; base < last; base += 8) {
		for (let i = 0; i < 8; i++) {
			const a = base + i,
				b = base + ((i + 1) % 8);
			indices.push(a, b, b + 8, a, b + 8, a + 8);
		}
	}
	const mesh = new Mesh(name, material.getScene());
	const data = new VertexData();
	data.positions = positions;
	data.indices = indices;
	const normals: number[] = [];
	VertexData.ComputeNormals(positions, indices, normals);
	data.normals = normals;
	data.applyToMesh(mesh);
	mesh.convertToFlatShadedMesh();
	mesh.material = material;
	return mesh;
}

function box(
	mat: StandardMaterial,
	x: number,
	y: number,
	z: number,
	width: number,
	height: number,
	depth: number
): Mesh {
	const part = CreateBox(mat.name, { width, height, depth }, mat.getScene());
	part.removeVerticesData('uv');
	part.position.set(x, y, z);
	part.material = mat;
	return part;
}

function paint(scene: Scene, name: string, hex: string, glow = 0): StandardMaterial {
	const m = new StandardMaterial(name, scene);
	m.diffuseColor = Color3.FromHexString(hex);
	m.emissiveColor = m.diffuseColor.scale(glow);
	m.specularColor.set(0.12, 0.15, 0.18);
	return m;
}

// Batch by material: all repeated windows, seams and lamps share their respective draw calls.
function assemble(parts: Mesh[], parent?: TransformNode) {
	const batches = new Map<StandardMaterial, Mesh[]>();
	for (const part of parts) {
		const mat = part.material as StandardMaterial;
		const batch = batches.get(mat);
		if (batch) batch.push(part);
		else batches.set(mat, [part]);
	}
	for (const group of batches.values()) {
		const mesh = group.length === 1 ? group[0]! : Mesh.MergeMeshes(group)!;
		mesh.parent = parent ?? null;
		if (!parent) mesh.freezeWorldMatrix();
	}
}

function createFighter(scene: Scene) {
	const fighter = new TransformNode('fighter proxy', scene);
	fighter.rotationQuaternion = Quaternion.Identity();
	const shell = paint(scene, 'ceramic ivory', '#e5e8db');
	const frame = paint(scene, 'engine graphite', '#37495b');
	const orange = paint(scene, 'signal vermilion', '#ef522e', 0.1);
	const glass = paint(scene, 'cockpit glazing', '#397e9a', 0.16);
	const burn = paint(scene, 'engine light', '#75dbff', 0.95);
	const parts = [
		hull(
			'spine',
			[
				[-6.7, 1.25, 0.65],
				[-2, 1.5, 0.9],
				[2.5, 1.05, 0.75],
				[5.1, 0.57, 0.41]
			],
			shell
		),
		hull(
			'nose flash',
			[
				[5.1, 0.57, 0.41],
				[7.115, 0.035, 0.04]
			],
			orange
		),
		hull(
			'canopy',
			[
				[-0.9, 0.69, 0.18, 0.9],
				[0.4, 0.76, 0.5, 1.03],
				[2.8, 0.55, 0.32, 0.8],
				[4.15, 0.31, 0.08, 0.61]
			],
			glass
		)
	];
	for (const side of [-1, 1]) {
		parts.push(
			hull(
				'swept wing',
				[
					[-4.1, 2.6, 0.12, 0, side * 4],
					[-2.9, 2.68, 0.15, 0, side * 4.28],
					[1.9, 0.6, 0.24, 0, side * 1.63]
				],
				shell
			),
			hull(
				'wingtip recognition panel',
				[
					[-4.1, 0.36, 0.145, 0, side * 6.25],
					[-2.9, 0.38, 0.17, 0, side * 6.58],
					[-2.1, 0.13, 0.15, 0, side * 6.02]
				],
				side < 0 ? orange : frame
			),
			hull(
				'engine nacelle',
				[
					[-7.115, 0.77, 0.66, -0.22, side * 1.75],
					[-4.9, 0.94, 0.85, -0.18, side * 1.75],
					[0.4, 0.74, 0.59, -0.14, side * 1.5],
					[2.1, 0.61, 0.43, -0.17, side * 1.39]
				],
				frame
			),
			box(burn, side * 1.75, -0.22, -7.116, 1.04, 0.57, 0.03),
			hull(
				'canted rudder',
				[
					[-6.4, 0.12, 1.1, 1.62, side * 2.04],
					[-5.4, 0.17, 1.4, 1.82, side * 2.04],
					[-3.1, 0.16, 0.24, 0.85, side * 1.86]
				],
				orange
			)
		);
	}
	assemble(parts, fighter);
	return fighter;
}

function createLandmark(scene: Scene) {
	const steel = paint(scene, 'hull slate', '#546f87');
	const armor = paint(scene, 'armor panels', '#8099a6');
	const recess = paint(scene, 'hangar recess', '#263b4a');
	const ivory = paint(scene, 'flight markings', '#d5d6bf');
	const amber = paint(scene, 'approach lamps', '#ffac51', 0.85);
	const windows = paint(scene, 'lit ports', '#9ae6e4', 0.85);
	const x = -185;
	const sections: Section[] = [
		[-605, 90, 35],
		[-518, 125, 51],
		[-355, 132, 58],
		[255, 132, 58],
		[490, 105, 44],
		[605, 24, 18]
	];
	const body = hull('1210 m carrier hull', sections, steel);
	body.position.set(x, -58, 0);
	const parts = [body];
	// Long, raised deck shoulder and the observation island break the broadside silhouette.
	const shoulder = hull(
		'starboard shoulder',
		[
			[-545, 18, 13],
			[-466, 26, 20],
			[362, 26, 20],
			[493, 12, 10]
		],
		armor
	);
	shoulder.position.set(x + 96, -18, 0);
	parts.push(
		shoulder,
		box(recess, x - 18, 6, 56, 49, 23, 120),
		box(armor, x - 18, 21, 73, 40, 13, 66),
		box(recess, x - 18, 31, 82, 46, 8, 55),
		box(windows, x + 5.1, 31, 82, 0.5, 2.2, 43),
		box(armor, x - 19, 44, 72, 4, 25, 4)
	);
	for (let z = -445; z <= 350; z += 48) {
		parts.push(
			box(recess, x + 122.3, -17, z, 1, 9, 33),
			box(amber, x + 123, -13.8, z + 10, 0.8, 0.9, 7),
			box(ivory, x + 97, 2.2, z, 16, 0.45, 2.4),
			box(amber, x + 110, 2.2, z, 2, 0.5, 4)
		);
		for (let port = 0; port < 4; port++)
			parts.push(box(windows, x + 123, -17.5, z - 13 + port * 5, 0.7, 1.25, 2.2));
	}
	for (let z = -465; z <= 390; z += 40) {
		parts.push(box(ivory, x + 53, 0.35, z, 2, 0.45, 19), box(armor, x + 6, 0.32, z, 46, 0.42, 1.2));
	}
	assemble(parts);
}

// A fixed celestial sphere follows the camera in translation; banking rotates the star field.
function createStars(scene: Scene) {
	let seed = 7301;
	const random = () => {
		seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
		return seed / 4294967296;
	};
	const positions: number[] = [],
		colors: number[] = [],
		indices: number[] = [];
	for (let i = 0; i < 2300; i++) {
		const y = random() * 2 - 1,
			angle = random() * Math.PI * 2,
			radial = Math.sqrt(1 - y * y);
		const center = new Vector3(Math.cos(angle) * radial, y, Math.sin(angle) * radial).scaleInPlace(
			5500
		);
		const right = new Vector3(-Math.sin(angle), 0, Math.cos(angle));
		const up = Vector3.Cross(center, right).normalize();
		const size = 2.5 + random() ** 3 * 7;
		const tone = 0.28 + random() * 0.65;
		for (const [dx, dy] of [
			[0, 1],
			[-0.88, -0.6],
			[0.88, -0.6]
		] as const) {
			const p = center.add(right.scale(dx * size)).addInPlace(up.scale(dy * size));
			positions.push(p.x, p.y, p.z);
			colors.push(tone * 0.84, tone * 0.91, tone, 1);
		}
		indices.push(i * 3, i * 3 + 1, i * 3 + 2);
	}
	const stars = new Mesh('stars', scene);
	const vertices = new VertexData();
	vertices.positions = positions;
	vertices.indices = indices;
	vertices.colors = colors;
	vertices.applyToMesh(stars);
	const glow = paint(scene, 'starlight', '#ffffff', 1);
	glow.backFaceCulling = false;
	glow.disableLighting = true;
	stars.material = glow;
	stars.infiniteDistance = true;
	return stars;
}

export function createScene(engine: Engine): GameScene {
	const scene = new Scene(engine);
	scene.clearColor = new Color4(0.022, 0.041, 0.073, 1);
	const camera = new ChaseCamera('chase', Vector3.Zero(), scene);
	camera.minZ = 0.5;
	camera.maxZ = 30000;
	camera.fov = 0.83;
	const light = new HemisphericLight('key', new Vector3(0.7, 1, -0.45), scene);
	light.intensity = 1.1;
	light.groundColor = new Color3(0.28, 0.31, 0.4);
	const fighter = createFighter(scene);
	createLandmark(scene);
	createStars(scene);
	return {
		scene,
		render(pose, chase) {
			fighter.position.copyFromFloats(pose.position.x, pose.position.y, pose.position.z);
			const q = pose.orientation;
			fighter.rotationQuaternion!.set(q.x, q.y, q.z, q.w);
			camera.position.copyFromFloats(chase.eye.x, chase.eye.y, chase.eye.z);
			camera.aim.copyFromFloats(chase.target.x, chase.target.y, chase.target.z);
			camera.upVector.copyFromFloats(chase.up.x, chase.up.y, chase.up.z);
			camera.fovMode =
				engine.getRenderWidth() >= engine.getRenderHeight()
					? Camera.FOVMODE_VERTICAL_FIXED
					: Camera.FOVMODE_HORIZONTAL_FIXED;
			camera.getViewMatrix(true);
			scene.render();
		},
		dispose: () => scene.dispose()
	};
}
