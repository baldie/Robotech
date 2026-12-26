// The pilot's hand blaster (#2896): the Gallant H-90 (#3245), BrunoJavierLorenzaLE3's
// (CREDITS.md), set straight, painted and slimmed by tools/assets/blender/gallant.py.
// In its file: metres, its barrel +z, its left +x, its sight +y, and its origin in
// the middle of what the hand closes round. It is skinned whole to one hand of the
// pilot's rig, so it goes where the fist does, inked, shaded and shadowed as the
// pilot is, in one draw. The pane at the back of its sight is lit.
//
// Where it sits in the hand is a look guess (taste:silhouettes), not yet seen by David.
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import type { Scene } from '@babylonjs/core/scene';
import '../gltf';
import { GALLANT_MODEL, modelRoot } from '../gameAssets';
import type { PilotPrimitive } from './pilotGeometry';

export const GALLANT_URL = `${modelRoot(GALLANT_MODEL)}gallant.glb`;
/** The middle of its muzzle, in its own frame (m): tools/assets/blender/gallant.py prints it. */
export const GALLANT_MUZZLE = [0.0014, 0.048, 0.2513] as const;

type Point = readonly [number, number, number];

/** The gun as loaded, in its own frame. */
export interface GunFile {
	readonly prims: readonly {
		readonly lit: boolean;
		readonly positions: ArrayLike<number>;
		readonly normals: ArrayLike<number>;
		readonly uvs: ArrayLike<number>;
		readonly indices: ArrayLike<number>;
	}[];
	readonly map: BaseTexture;
}

const loads = new WeakMap<Scene, Promise<GunFile>>();

/** The gun's file, fetched once a scene, which keeps its texture; `url` is a test's. */
export function loadGallant(scene: Scene, url = GALLANT_URL): Promise<GunFile> {
	const already = loads.get(scene);
	if (already) return already;
	const load = LoadAssetContainerAsync(url, scene, {
		pluginExtension: '.glb',
		// The shader reads colour in display values, as the pilot's own does (./pilotView).
		pluginOptions: { gltf: { useSRGBBuffers: false } }
	}).then((file): GunFile => {
		let map: BaseTexture | null = null;
		const prims = file.meshes.flatMap((mesh) => {
			const positions = mesh.getVerticesData('position');
			const normals = mesh.getVerticesData('normal');
			const uvs = mesh.getVerticesData('uv');
			const indices = mesh.getIndices();
			const paint = mesh.material as { albedoTexture?: BaseTexture | null } | null;
			if (!positions || !normals || !uvs || !indices || !paint?.albedoTexture) return [];
			map ??= paint.albedoTexture;
			return [{ lit: mesh.material!.name.endsWith('Lit'), positions, normals, uvs, indices }];
		});
		if (!map) throw new Error('the Gallant has no paint');
		// Its shapes are copied into the hand's mesh: only its texture is kept, by the scene.
		file.textures.splice(file.textures.indexOf(map), 1);
		scene.addTexture(map);
		file.dispose();
		return { prims, map };
	});
	loads.set(scene, load);
	// Whoever takes it reports a failure; the next to ask tries again.
	load.catch(() => loads.delete(scene));
	return load;
}

/**
 * Where a gun held in a hand is, in the hand joint's frame (m): the fingers run out
 * along the arm (`out`, -1 the right's -x, 1 the left's +x), the thumb is at +z and
 * the palm faces -y. `grip` is where its origin goes.
 */
export const inHand = (grip: Point, out: 1 | -1, [x, y, z]: Point): Point => [
	grip[0] + out * z,
	grip[1] + out * x,
	grip[2] + y
];

/**
 * The gun as the rig's primitives, in the hand whose joint is `joint` in the skin.
 * `toBind` takes a point of the joint's frame to the model's bind pose, which may be
 * turned from it, and `turnToBind` a direction.
 */
export function blasterPrimitives(
	{ prims }: Pick<GunFile, 'prims'>,
	grip: Point,
	out: 1 | -1,
	joint: number,
	toBind: (p: Point) => Point,
	turnToBind: (p: Point) => Point
): PilotPrimitive[] {
	const each = (from: ArrayLike<number>, make: (p: Point) => Point) => {
		const to: number[] = [];
		for (let i = 0; i < from.length; i += 3)
			to.push(...make([from[i]!, from[i + 1]!, from[i + 2]!]));
		return to;
	};
	return prims.map((p) => {
		const n = p.positions.length / 3;
		return {
			material: 'blaster',
			color: [1, 1, 1],
			lit: p.lit,
			positions: each(p.positions, (at) => toBind(inHand(grip, out, at))),
			normals: each(p.normals, (d) => turnToBind(inHand([0, 0, 0], out, d))),
			uvs: p.uvs,
			indices: p.indices,
			joints: Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : joint)),
			weights: Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : 1))
		};
	});
}

/**
 * The CVR-3 glove's fingers drawn in to go through the gun's frame: they are 95 mm from
 * the first to the last, and it is open 77. Metres in the hand joint's frame. From `from`
 * out along the arm to `to` it comes on, toward the first finger's middle at `first`,
 * leaving `share` of the distance to it; past `bend`, `reach` of what is left of the
 * fingers, short of the trigger's post.
 */
export const CLOSED = {
	from: 0.07,
	to: 0.12,
	first: 0.037,
	share: 0.74,
	bend: 0.12,
	reach: 0.6
} as const;

/** A point of the glove, closed round the gun. */
export function closed(out: 1 | -1, [x, y, z]: Point): Point {
	const c = CLOSED;
	const along = out * x;
	const t = Math.min(1, Math.max(0, (along - c.from) / (c.to - c.from)));
	const k = t * t * (3 - 2 * t) * (1 - c.share);
	return [
		out * (Math.min(along, c.bend) + Math.max(0, along - c.bend) * c.reach),
		y,
		z + (c.first - z) * k
	];
}
