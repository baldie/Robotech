import { Camera } from '@babylonjs/core/Cameras/camera';
import { Engine } from '@babylonjs/core/Engines/engine';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3, Color4, Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math';
import { ImportMeshAsync } from '@babylonjs/core/Loading/sceneLoader';
import { DracoDecoder } from '@babylonjs/core/Meshes/Compression/dracoDecoder';
import { SceneLoaderFlags } from '@babylonjs/core/Loading/sceneLoaderFlags';
import '@babylonjs/loaders/glTF/2.0/index.js';
import { neutralEnvironment } from './environment';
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

function paint(scene: Scene, name: string, hex: string, glow = 0): StandardMaterial {
	const m = new StandardMaterial(name, scene);
	m.diffuseColor = Color3.FromHexString(hex);
	m.emissiveColor = m.diffuseColor.scale(glow);
	m.specularColor.set(0.12, 0.15, 0.18);
	return m;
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

export async function createScene(engine: Engine): Promise<GameScene> {
	const scene = new Scene(engine);
	scene.clearColor = new Color4(0.022, 0.041, 0.073, 1);
	const camera = new ChaseCamera('chase', Vector3.Zero(), scene);
	camera.minZ = 0.5;
	camera.maxZ = 30000;
	camera.fov = 0.83;
	const light = new HemisphericLight('key', new Vector3(0.7, 1, -0.45), scene);
	light.intensity = 1.1;
	light.groundColor = new Color3(0.28, 0.31, 0.4);
	scene.environmentTexture = neutralEnvironment(scene);
	scene.environmentIntensity = 0.85;
	SceneLoaderFlags.ShowLoadingScreen = false;
	DracoDecoder.DefaultConfiguration = {
		wasmUrl: '/decoders/draco_wasm_wrapper_gltf.js',
		wasmBinaryUrl: '/decoders/draco_decoder_gltf.wasm',
		fallbackUrl: '/decoders/draco_decoder_gltf.js'
	};
	const fighter = new TransformNode('Flight pivot', scene);
	fighter.rotationQuaternion = Quaternion.Identity();
	const [hero, carrier] = await Promise.all(
		['vermillion', 'sdf1'].map((id) =>
			ImportMeshAsync('/assets/' + id + '/slice/scene.gltf', scene)
		)
	);
	const aircraft = hero!.meshes[0]!;
	// The authored fighter faces -Z in the loaded scene; flight advances along +Z.
	const aircraftHeading = new TransformNode('Aircraft alignment', scene);
	aircraftHeading.parent = fighter;
	aircraftHeading.rotation.y = Math.PI;
	aircraft.parent = aircraftHeading;
	const ship = carrier!.meshes[0]!;
	ship.position.set(-350, 0, 0);
	// The slice keeps the hull albedo but drops its metallic/roughness maps.
	// Source maps have zero metal except a few details on 1016, and mean
	// roughness between 0.29 and 0.38. Restore those ranges for painted armor.
	for (const mesh of carrier!.meshes) {
		const material = mesh.material;
		if (material instanceof PBRMaterial && !material.metallicTexture) {
			material.metallic = material.name === '1016' ? 0.067 : 0;
			material.roughness = 0.35;
		}
	}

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
