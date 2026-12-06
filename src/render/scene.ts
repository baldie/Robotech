import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { Engine } from '@babylonjs/core/Engines/engine';
import { Color3, Color4, Vector3 } from '@babylonjs/core/Maths/math';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import { Scene } from '@babylonjs/core/scene';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { storeBoneMatricesInTexture } from './boneMatrices';

export interface GameScene {
	readonly scene: Scene;
	/** Advance the visuals by one fixed simulation step. */
	step(): void;
	render(): void;
	dispose(): void;
}

/**
 * The placeholder scene for the tracer bullet: a lit ground plane and a single
 * rotating block. It exists to prove the whole path works - build, deploy,
 * load, render, input, resize - before any of it is worth optimising.
 */
export function createScene(engine: Engine, canvas: HTMLCanvasElement): GameScene {
	const scene = new Scene(engine);
	// A defect this scene cannot show yet, because it loads no models: a 90-bone
	// rig draws nothing at all on a minimum-spec device. See `./boneMatrices`.
	// Position within this function does not matter - the call covers skeletons
	// already in the scene and any added later - only that it happens before the
	// first model loads. Whatever replaces this placeholder keeps it. The other
	// half of the pair, `removeCdnDependencies`, lives in `src/main.ts`.
	storeBoneMatricesInTexture(scene);
	scene.clearColor = new Color4(0.02, 0.03, 0.05, 1);

	const camera = new ArcRotateCamera(
		'camera',
		-Math.PI / 2,
		Math.PI / 3,
		12,
		Vector3.Zero(),
		scene
	);
	camera.lowerRadiusLimit = 4;
	camera.upperRadiusLimit = 40;
	camera.upperBetaLimit = Math.PI / 2.1;
	camera.attachControl(canvas, true);

	const light = new HemisphericLight('light', new Vector3(0.4, 1, 0.2), scene);
	light.intensity = 0.9;

	const ground = CreateGround('ground', { width: 24, height: 24 }, scene);
	const groundMaterial = new StandardMaterial('ground', scene);
	groundMaterial.diffuseColor = new Color3(0.08, 0.1, 0.14);
	groundMaterial.specularColor = Color3.Black();
	ground.material = groundMaterial;

	const block: Mesh = CreateBox('block', { size: 2 }, scene);
	block.position.y = 1;
	const blockMaterial = new StandardMaterial('block', scene);
	blockMaterial.diffuseColor = new Color3(0.4, 0.62, 0.9);
	block.material = blockMaterial;

	/** Radians per fixed step. One rotation every four seconds. */
	const spinPerStep = (Math.PI * 2) / (60 * 4);

	return {
		scene,
		step() {
			block.rotation.y += spinPerStep;
		},
		render() {
			scene.render();
		},
		dispose() {
			scene.dispose();
		}
	};
}
