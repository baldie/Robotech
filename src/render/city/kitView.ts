// David's prop kits on screen (#318): each kit's glb loaded once per scene,
// its items turned into inked, cel-shaded source meshes (ink.ts,
// propShader.ts), and an InstanceSet that thin-instances placements of them:
// one draw call per item and texture, however many stand in the city.
//
// Only the instances within an item's reach of the eye are uploaded, and the
// shader shrinks them away over the last of it, so a frame pays for what is
// near: the budget is in tools/assets/kit.test.ts and src/core/city/budget.
//
// Handedness: the kits are glTF (right-handed) and the city Babylon's
// left-handed frame. Rather than carry the loader's mirrored root, x is
// mirrored here, which keeps each item's front on +z (see kits.ts).
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Constants } from '@babylonjs/core/Engines/constants';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Node } from '@babylonjs/core/node';
import type { Scene } from '@babylonjs/core/scene';
import '@babylonjs/core/Shaders/ShadersInclude/instancesDeclaration';
import '@babylonjs/core/Shaders/ShadersInclude/instancesVertex';
import '@babylonjs/loaders/glTF/2.0/index.js';
import type { Placement } from '../../core/city/dressing';
import { kitUrl, type ItemRef, type KitId } from '../../core/city/kits';
import { GATHER_SLACK, type StandIn } from '../../core/city/budget';
import { WORLD_GROUP } from '../groups';
import { inkGeometry } from './ink';
import type { CityLook } from './looks';
import { PROP_FRAGMENT, PROP_VERTEX } from './propShader';

/** One item, ready to instance: a mesh per texture, disabled, never drawn itself. */
export interface ItemSource {
	readonly parts: readonly { readonly mesh: Mesh; readonly map: BaseTexture }[];
	readonly triangles: number;
}

export type KitItems = ReadonlyMap<ItemRef, ItemSource>;

const loads = new WeakMap<Scene, Map<KitId, Promise<KitItems>>>();

function whiteTexture(scene: Scene): RawTexture {
	return RawTexture.CreateRGBATexture(new Uint8Array([255, 255, 255, 255]), 1, 1, scene, false);
}

/**
 * The fold, in degrees, past which a kit's crease is inked. Foliage folds at
 * every facet: inked at the city's 40° a pine reads as a dark scribble.
 */
const CREASE: Partial<Record<KitId, number>> = { trees: 70 };

function vertexData(mesh: AbstractMesh, crease: number): ReturnType<typeof inkGeometry> | null {
	const positions = mesh.getVerticesData('position');
	const indices = mesh.getIndices();
	if (!positions || !indices || indices.length < 3) return null;
	const mirrored = Float32Array.from(positions);
	for (let i = 0; i < mirrored.length; i += 3) mirrored[i] = -mirrored[i]!;
	// Mirroring turns every triangle over: turn it back.
	const flipped = new Uint32Array(indices.length);
	for (let i = 0; i < indices.length; i += 3) {
		flipped[i] = indices[i]!;
		flipped[i + 1] = indices[i + 2]!;
		flipped[i + 2] = indices[i + 1]!;
	}
	return inkGeometry(
		{
			positions: mirrored,
			indices: flipped,
			uvs: mesh.getVerticesData('uv'),
			colors: mesh.getVerticesData('color')
		},
		crease
	);
}

/** Loads a kit once per scene; every caller shares the one promise. */
export function loadKit(scene: Scene, id: KitId): Promise<KitItems> {
	let perScene = loads.get(scene);
	if (!perScene) loads.set(scene, (perScene = new Map()));
	let load = perScene.get(id);
	if (!load) {
		load = buildKit(scene, id);
		perScene.set(id, load);
	}
	return load;
}

async function buildKit(scene: Scene, id: KitId): Promise<KitItems> {
	// Textures as stored, in display values, as the prop shader reads them and
	// the vertex colours are. An sRGB buffer would hand it linear values, and
	// every textured kit came out darker and muddier than its pack (#330).
	const container = await LoadAssetContainerAsync(kitUrl(id), scene, {
		pluginOptions: { gltf: { useSRGBBuffers: false } }
	});
	const items = new Map<ItemRef, ItemSource>();
	const kept = new Set<BaseTexture>();
	let white: RawTexture | null = null;
	const roots: Node[] = [...container.transformNodes, ...container.meshes].filter(
		(n) => n.parent?.name === '__root__'
	);
	for (const node of roots) {
		const prims = [node as AbstractMesh, ...node.getChildMeshes(false)].filter(
			(m) => typeof m.getTotalVertices === 'function' && m.getTotalVertices() > 0
		);
		const parts: { mesh: Mesh; map: BaseTexture }[] = [];
		let triangles = 0;
		prims.forEach((prim, k) => {
			const g = vertexData(prim, CREASE[id] ?? 40);
			if (!g) return;
			const mesh = new Mesh(`${id}/${node.name} ${k}`, scene);
			const data = new VertexData();
			data.positions = g.positions;
			data.normals = g.normals;
			data.uvs = g.uvs;
			data.colors = g.colors;
			data.indices = g.indices;
			data.applyToMesh(mesh, false);
			mesh.setVerticesData('bary', g.bary, false, 3);
			mesh.setEnabled(false);
			mesh.isPickable = false;
			const albedo = (prim.material as { albedoTexture?: BaseTexture | null } | null)
				?.albedoTexture;
			if (albedo) kept.add(albedo);
			const map = albedo ?? (white ??= whiteTexture(scene));
			parts.push({ mesh, map });
			triangles += g.indices.length / 3;
		});
		if (parts.length) items.set(`${id}/${node.name}`, { parts, triangles });
	}
	container.textures = container.textures.filter((t) => !kept.has(t));
	container.dispose();
	// In before anything instances them, so no frame draws a prop untextured.
	await Promise.all(
		[...kept].map(
			(t) =>
				new Promise<void>((resolve) =>
					t.isReady()
						? resolve()
						: ((
								t as { onLoadObservable?: { addOnce(f: () => void): void } }
							).onLoadObservable?.addOnce(resolve) ?? resolve())
				)
		)
	);
	return items;
}

export function propMaterial(
	scene: Scene,
	name: string,
	map: BaseTexture,
	look: CityLook,
	reach: number,
	near = 0
): ShaderMaterial {
	const m = new ShaderMaterial(
		name,
		scene,
		{ vertexSource: PROP_VERTEX, fragmentSource: PROP_FRAGMENT },
		{
			attributes: ['position', 'normal', 'uv', 'color', 'bary'],
			uniforms: [
				'world',
				'viewProjection',
				'eye',
				'reach',
				'near',
				'key',
				'haze',
				'hazeRange',
				'ink',
				'bands'
			],
			samplers: ['map']
		}
	);
	m.setTexture('map', map);
	m.setFloat('reach', reach);
	m.setFloat('near', near);
	m.setVector3('key', new Vector3(...look.key).normalize());
	m.setVector3('haze', new Vector3(...look.haze));
	m.setVector3('hazeRange', new Vector3(...look.hazeRange));
	m.setVector3('ink', new Vector3(look.ink, look.inkWidth, look.inkFade));
	m.setVector3('bands', new Vector3(...look.bands));
	// Some packs' parts are single planes (a screen, a lamp's face): seen from both sides.
	m.backFaceCulling = false;
	m.alphaMode = Constants.ALPHA_DISABLE;
	return m;
}

/** Row-major, as Babylon's: the yaw about +y, a uniform scale, then the position. */
export function instanceMatrix(
	out: Float32Array,
	at: number,
	x: number,
	y: number,
	z: number,
	yaw: number,
	scale: number
): void {
	const c = Math.cos(yaw) * scale;
	const s = Math.sin(yaw) * scale;
	out.set([c, 0, -s, 0, 0, scale, 0, 0, s, 0, c, 0, x, y, z, 1], at * 16);
}

interface Group {
	readonly item: ItemRef;
	readonly reach: number;
	/** A far stand-in's: the near item's reach, inside which it is not drawn. 0 otherwise. */
	readonly near: number;
	readonly meshes: Mesh[];
	/** The placements of this item that never move. */
	readonly fixed: Placement[];
	/** Room for everything: fixed and moving. */
	readonly buffer: Float32Array;
	count: number;
	moving: number;
}

/** A moving instance this frame (a car in traffic). */
export interface Mover {
	readonly item: ItemRef;
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly yaw: number;
}

export interface InstanceSetOptions {
	readonly name: string;
	readonly look: CityLook;
	readonly parent: Mesh | null;
	/** Metres within which an item is drawn. */
	readonly reach: (item: ItemRef) => number;
	/**
	 * The coarser stand-ins drawn for an item past its reach, nearest first
	 * (core/city/budget.ts standInsOf); none by default.
	 */
	readonly standIns?: (item: ItemRef) => readonly StandIn[];
	/** How many movers an item may have at once. */
	readonly movers?: (item: ItemRef) => number;
}

/**
 * Placements of kit items as thin instances: `update` uploads the ones within
 * reach of the eye. Each placement stays its own instance: a later change can
 * drop or swap one by rebuilding with a different list.
 */
export class InstanceSet {
	private readonly groups: Group[] = [];
	private readonly materials: ShaderMaterial[] = [];

	constructor(
		scene: Scene,
		sources: KitItems,
		placements: readonly Placement[],
		options: InstanceSetOptions
	) {
		const byItem = new Map<ItemRef, Placement[]>();
		for (const p of placements) {
			const list = byItem.get(p.item);
			if (list) list.push(p);
			else byItem.set(p.item, [p]);
		}
		const items = new Set<ItemRef>([...byItem.keys()]);
		for (const [item] of sources) if ((options.movers?.(item) ?? 0) > 0) items.add(item);
		const plan: { item: ItemRef; drawn: ItemRef; reach: number; near: number }[] = [];
		for (const item of items) {
			const reach = options.reach(item);
			plan.push({ item, drawn: item, reach, near: 0 });
			for (const s of options.standIns?.(item) ?? [])
				if (sources.has(s.item)) plan.push({ item, drawn: s.item, reach: s.reach, near: s.near });
		}
		for (const { item, drawn, reach, near } of plan) {
			const source = sources.get(drawn);
			if (!source) continue;
			const fixed = byItem.get(item) ?? [];
			const movers = near > 0 ? 0 : (options.movers?.(item) ?? 0);
			const capacity = Math.max(1, fixed.length + movers);
			const buffer = new Float32Array(capacity * 16);
			const meshes = source.parts.map(({ mesh, map }, k) => {
				const m = mesh.clone(`${options.name} ${drawn} ${k}`, options.parent ?? null);
				const material = propMaterial(
					scene,
					`${options.name} ${drawn} ${k}`,
					map,
					options.look,
					reach,
					near
				);
				this.materials.push(material);
				m.material = material;
				m.renderingGroupId = WORLD_GROUP;
				m.isPickable = false;
				m.alwaysSelectAsActiveMesh = true;
				m.doNotSyncBoundingInfo = true;
				m.thinInstanceSetBuffer('matrix', buffer, 16, false);
				m.thinInstanceCount = 0;
				m.setEnabled(false);
				return m;
			});
			this.groups.push({ item, reach, near, meshes, fixed, buffer, count: 0, moving: 0 });
		}
	}

	/** Uploads the fixed instances within reach of `eye`. */
	updateFixed(eye: Vector3): void {
		for (const g of this.groups) {
			let n = 0;
			const r2 = (g.reach + GATHER_SLACK) ** 2;
			// A stand-in fades in from 0.85 of the near reach; inside that, skip it.
			const n2 = Math.max(0, g.near * 0.85 - GATHER_SLACK) ** 2;
			for (const p of g.fixed) {
				const dx = p.x - eye.x,
					dy = p.y - eye.y,
					dz = p.z - eye.z;
				const d2 = dx * dx + dy * dy + dz * dz;
				if (d2 > r2 || d2 < n2) continue;
				instanceMatrix(g.buffer, n++, p.x, p.y, p.z, p.yaw, p.scale);
			}
			g.count = n;
			g.moving = 0;
			this.flush(g);
		}
	}

	/** Uploads this frame's movers within reach, after the fixed ones. */
	updateMovers(eye: Vector3, movers: readonly Mover[]): void {
		for (const g of this.groups) {
			const before = g.moving;
			let n = g.count;
			const cap = g.buffer.length / 16;
			const r2 = g.reach ** 2;
			for (const m of movers) {
				if (m.item !== g.item || g.near > 0 || n >= cap) continue;
				const dx = m.x - eye.x,
					dy = m.y - eye.y,
					dz = m.z - eye.z;
				if (dx * dx + dy * dy + dz * dz > r2) continue;
				instanceMatrix(g.buffer, n++, m.x, m.y, m.z, m.yaw, 1);
			}
			g.moving = n - g.count;
			if (g.moving || before) this.flush(g, n);
		}
	}

	private flush(g: Group, total = g.count + g.moving): void {
		for (const m of g.meshes) {
			m.thinInstanceCount = total;
			m.thinInstanceBufferUpdated('matrix');
			m.setEnabled(total > 0);
		}
	}

	/** Every material's eye, for the ink's fade, the haze and the reach. */
	setEye(eye: Vector3): void {
		for (const m of this.materials) m.setVector3('eye', eye);
	}

	/** Draw calls and triangles this frame. */
	stats(): { drawCalls: number; triangles: number } {
		let drawCalls = 0,
			triangles = 0;
		for (const g of this.groups)
			for (const m of g.meshes)
				if (m.isEnabled() && m.thinInstanceCount > 0) {
					drawCalls++;
					triangles += (m.getTotalIndices() / 3) * m.thinInstanceCount;
				}
		return { drawCalls, triangles };
	}

	dispose(): void {
		for (const g of this.groups) for (const m of g.meshes) m.dispose(false, false);
		for (const m of this.materials) m.dispose();
	}
}
