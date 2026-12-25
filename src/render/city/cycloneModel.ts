// The Cyclone and its rider (#3068): danyelon's VR-052 (CREDITS.md), cut down by
// tools/assets/blender/cyclone.py. Two skinned models, one draw a pass each, both
// with the clip `Change`: the motorcycle standing up as a Battloid round its
// rider. Both clips are in the bike's frame (y = 0 the road, front +z), so the
// two hang on one root and are scrubbed together, forward and back.
//
// The clip never moves `Steer` or the wheels: they are turned here, whatever the
// clip is doing. The paint is the maker's own (Taste.md, #277), in the cel bands
// every Veritech wears (#2839).
//
// Nothing here decides when: the caller says how far through the change, how far
// the bars are turned and how far the wheels have rolled.
import type { AnimationGroup } from '@babylonjs/core/Animations/animationGroup';
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { GLTFLoaderAnimationStartMode } from '@babylonjs/loaders/glTF/glTFFileLoader';
import '../gltf';
import { celCraft } from '../craftCel';
import { CYCLONE_MODEL, CYCLONE_RIDER_MODEL, modelRoot } from '../gameAssets';
import { tagWorld } from '../groups';
import { castShadow } from '../shadowPolicy';

/** The clip both files carry, and how long it runs (s). */
export const CHANGE_CLIP = 'Change';
export const CHANGE_SECONDS = 2.875;
/** The front wheel's turn at full lock (radians), as the stand-in's (cycloneView). */
export const LOCK = 0.35;
/** The wheels' radius as made (m): how far a turn of one takes the bike. */
export const WHEEL_RADIUS = 0.37;

/** Room for every pose of the change (m, the bike's frame): the skin leaves the mesh's own box. */
const REACH = { lo: [-1.5, 0, -1.4], hi: [1.5, 2.6, 2.1] } as const;

export interface CycloneModels {
	readonly cyclone: AssetContainer;
	readonly rider: AssetContainer;
}

export const CYCLONE_URLS = {
	cyclone: `${modelRoot(CYCLONE_MODEL)}cyclone.glb`,
	rider: `${modelRoot(CYCLONE_RIDER_MODEL)}rider.glb`
} as const;

/** Both files, loaded side by side; `urls` is a test's. */
export async function loadCyclone(
	scene: Scene,
	urls: Readonly<Record<keyof CycloneModels, string>> = CYCLONE_URLS
): Promise<CycloneModels> {
	// The loader plays a file's first clip unless told not to, and the rider on
	// foot stands as bound: no clip may have touched them.
	const options = {
		pluginExtension: '.glb',
		pluginOptions: { gltf: { animationStartMode: GLTFLoaderAnimationStartMode.NONE } }
	};
	const [cyclone, rider] = await Promise.all([
		LoadAssetContainerAsync(urls.cyclone, scene, options),
		LoadAssetContainerAsync(urls.rider, scene, options)
	]);
	return { cyclone, rider };
}

export interface CycloneModel {
	readonly root: TransformNode;
	readonly meshes: readonly AbstractMesh[];
	/** How far through the change: 0 the motorcycle .. 1 the Battloid. */
	change(k: number): void;
	/** The bars: -1 left .. 1 right, the front wheel with them. */
	steer(k: number): void;
	/** How far (m) the bike has rolled ahead. */
	roll(metres: number): void;
	dispose(): void;
}

/** One figure from a file: its meshes dressed, its clip held where `change` puts it. */
function figure(scene: Scene, from: AssetContainer, root: TransformNode) {
	const made = from.instantiateModelsToScene((name) => name, false, { doNotInstantiate: true });
	for (const node of made.rootNodes) node.parent = root;
	const nodes = root.getChildTransformNodes(false);
	const meshes = root.getChildMeshes(false).filter((m) => m.getTotalVertices() > 0);
	for (const mesh of meshes) {
		mesh.isPickable = false;
		// 58 joints are more than a small device's vertex uniforms should hold.
		if (mesh.skeleton) mesh.skeleton.useTextureToStoreBoneMatrices = true;
		mesh.buildBoundingInfo(new Vector3(...REACH.lo), new Vector3(...REACH.hi));
	}
	tagWorld(meshes);
	celCraft(meshes);
	castShadow(scene, meshes);
	const clip: AnimationGroup | undefined = made.animationGroups.find((g) => g.name === CHANGE_CLIP);
	if (!clip) console.warn(`Cyclone: no '${CHANGE_CLIP}' clip in ${meshes[0]?.name ?? 'the model'}`);
	return { made, nodes, meshes, clip };
}

/** Scrubs `clip` to `k` of its length without letting it play. */
function scrub(clip: AnimationGroup, k: number): void {
	const at = clip.from + (clip.to - clip.from) * Math.min(1, Math.max(0, k));
	if (!clip.isStarted) {
		clip.start(false, 1, clip.from, clip.to);
		clip.pause();
	}
	clip.goToFrame(at);
}

export function createCycloneModel(scene: Scene, from: CycloneModels): CycloneModel {
	const root = new TransformNode('Cyclone model', scene);
	const bike = figure(scene, from.cyclone, root);
	const seat = new TransformNode('Cyclone rider', scene);
	seat.parent = root;
	const rider = figure(scene, from.rider, seat);
	const clips = [bike.clip, rider.clip].filter((c) => c !== undefined);
	/** A joint the clip leaves alone, turned about one of its own axes from where it rests. */
	const free = (name: string, axis: Vector3) => {
		const node = bike.nodes.find((n) => n.name === name);
		if (!node) {
			console.warn(`Cyclone: the model has no joint ${name}`);
			return () => {};
		}
		const rest = node.rotationQuaternion?.clone() ?? Quaternion.Identity();
		const turn = new Quaternion();
		node.rotationQuaternion = rest.clone();
		return (angle: number) => {
			Quaternion.RotationAxisToRef(axis, angle, turn);
			rest.multiplyToRef(turn, node.rotationQuaternion!);
		};
	};
	const bars = free('Steer', Vector3.Up());
	const wheels = [free('Wheel.Front', Vector3.Right()), free('Wheel.Rear', Vector3.Right())];
	const change = (k: number) => clips.forEach((clip) => scrub(clip, k));
	change(0);
	return {
		root,
		meshes: [...bike.meshes, ...rider.meshes],
		change,
		// The file's left is +x: a turn to the right is a negative one about up.
		steer: (k) => bars(-k * LOCK),
		roll: (metres) => wheels.forEach((spin) => spin((metres / WHEEL_RADIUS) % (Math.PI * 2))),
		dispose() {
			bike.made.dispose();
			rider.made.dispose();
			root.dispose();
		}
	};
}

/** The rider without the Cyclone: standing on their soles at the root, arms out, as bound. */
export function createRiderAlone(
	scene: Scene,
	from: CycloneModels
): { readonly root: TransformNode; readonly meshes: readonly AbstractMesh[]; dispose(): void } {
	const root = new TransformNode('Cyclone rider alone', scene);
	const { made, meshes } = figure(scene, from.rider, root);
	return {
		root,
		meshes,
		dispose() {
			made.dispose();
			root.dispose();
		}
	};
}
