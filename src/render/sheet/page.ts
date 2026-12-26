// The page behind the check sheet (`npm run sheet`, tools/shot/sheet.ts, #3246): one model
// on a plain ground in the game's own cel bands, drawn from the side asked for with no
// perspective, so every picture is at one scale and can be measured. The game never loads it.
import '@babylonjs/core/Culling/ray';
import { Camera } from '@babylonjs/core/Cameras/camera';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Engine } from '@babylonjs/core/Engines/engine';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { CreateLineSystem } from '@babylonjs/core/Meshes/Builders/linesBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import '../gltf';
import { removeCdnDependencies } from '../decoders';
import { PREVIEWS, type PreviewFile } from '../city/modelPreviews';
import { celCraft } from '../craftCel';
import type { Box, SheetModel, SheetView } from './sheet';

declare global {
	interface Window {
		sheet: {
			open(model: string): Promise<SheetModel>;
			/** A PNG as a data URL. */
			draw(view: SheetView): Promise<string>;
		};
	}
}

const canvas = document.getElementById('view') as HTMLCanvasElement;
const engine = new Engine(canvas, true, { preserveDrawingBuffer: true });
const scene = new Scene(engine);
scene.useRightHandedSystem = false;
scene.clearColor = Color4.FromHexString('#8d9299ff');
const camera = new FreeCamera('eye', new Vector3(0, 2, 20), scene);
camera.mode = Camera.ORTHOGRAPHIC_CAMERA;
camera.minZ = 0.1;
camera.maxZ = 200;
/** How far off the eye is: near enough that no haze is on it. */
const OFF = 20;
// The sun rides over the eye's left shoulder, so no side is left in the dark.
const sun = new DirectionalLight('sun', new Vector3(0, -1, 0), scene);
sun.intensity = 1.9;
const sky = new HemisphericLight('sky', Vector3.Up(), scene);
sky.intensity = 0.9;
sky.groundColor = new Color3(0.55, 0.55, 0.6);

/** The ground: a line each metre, its middle ones darker. */
const REACH = 6;
const lines = (dark: boolean) => {
	const each = [];
	for (let n = -REACH; n <= REACH; n++)
		if ((n === 0) === dark)
			each.push(
				[new Vector3(n, 0, -REACH), new Vector3(n, 0, REACH)],
				[new Vector3(-REACH, 0, n), new Vector3(REACH, 0, n)]
			);
	const drawn = CreateLineSystem('metres', { lines: each }, scene);
	drawn.color = dark ? new Color3(0.2, 0.22, 0.26) : new Color3(0.42, 0.44, 0.48);
	return drawn;
};
const ground = [lines(false), lines(true)];

let pose: (act: string, k: number) => void = () => undefined;
let meshes: readonly AbstractMesh[] = [];

/** A model in no preview: any GLB, by its URL, still and in the game's cel bands. */
async function still(url: string): Promise<PreviewFile> {
	const file = await LoadAssetContainerAsync(url, scene, { pluginExtension: '.glb' });
	return {
		acts: { stand: 1 },
		poses: [],
		make() {
			const root = new TransformNode('model', scene);
			const made = file.instantiateModelsToScene((n) => n, false, { doNotInstantiate: true });
			for (const node of made.rootNodes) node.parent = root;
			const drawn = root.getChildMeshes(false).filter((m) => m.getTotalVertices() > 0);
			celCraft(drawn);
			return {
				root,
				meshes: drawn,
				pose: () => ({ ahead: 0, turned: 0 }),
				dispose: () => made.dispose()
			};
		},
		dispose: () => file.dispose()
	};
}

/** Its box as it is now, skinned or not. */
function boxNow(): Box {
	const lo = new Vector3(Infinity, Infinity, Infinity);
	const hi = lo.negate();
	const at = new Vector3();
	for (const mesh of meshes) {
		mesh.skeleton?.prepare(true);
		const own = mesh.skeleton
			? mesh.getPositionData(true)!
			: mesh.getVerticesData(VertexBuffer.PositionKind)!;
		const world = mesh.computeWorldMatrix(true);
		for (let i = 0; i < own.length; i += 3) {
			Vector3.TransformCoordinatesFromFloatsToRef(own[i]!, own[i + 1]!, own[i + 2]!, world, at);
			lo.minimizeInPlace(at);
			hi.maximizeInPlace(at);
		}
	}
	return [lo.x, lo.y, lo.z, hi.x, hi.y, hi.z];
}

window.sheet = {
	async open(model) {
		removeCdnDependencies();
		const preview = PREVIEWS.find((p) => p.word === model);
		const file = await (preview ? preview.load(scene) : still(model));
		const body = file.make();
		const [first] = Object.keys(file.acts);
		pose = (act, k) => void body.pose(act, k);
		meshes = body.meshes;
		pose(first!, 0);
		scene.render();
		return {
			poses: file.poses,
			box: boxNow(),
			triangles: meshes.reduce((sum, m) => sum + m.getTotalIndices() / 3, 0),
			draws: meshes.reduce((sum, m) => sum + (m.isVisible ? m.subMeshes.length : 0), 0)
		};
	},
	async draw({ from, pose: held, middle, across }) {
		if (held) pose(...held);
		const to = new Vector3(...middle);
		const eye = new Vector3(...from).normalize();
		camera.position = to.add(eye.scale(OFF));
		// Straight up or down its front is to the bottom, as on a plan.
		camera.upVector = Math.abs(eye.y) > 0.99 ? new Vector3(0, 0, -1) : Vector3.Up();
		camera.setTarget(to);
		const half = across / 2;
		[camera.orthoLeft, camera.orthoRight] = [-half, half];
		[camera.orthoBottom, camera.orthoTop] = [-half, half];
		const right = Vector3.Cross(camera.upVector, eye.negate()).normalize();
		sun.direction = eye
			.scale(-0.6)
			.addInPlace(right.scale(0.8))
			.addInPlace(camera.upVector.scale(-0.8))
			.normalize();
		for (const g of ground) g.isVisible = eye.y > -0.5;
		await scene.whenReadyAsync();
		// The bands read the lights once a frame, so the second has this view's.
		scene.render();
		scene.render();
		return canvas.toDataURL('image/png');
	}
};
document.body.dataset.ready = 'yes';
