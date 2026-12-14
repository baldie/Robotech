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
import type { Geometry } from '@babylonjs/core/Meshes/geometry';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Node } from '@babylonjs/core/node';
import type { Scene } from '@babylonjs/core/scene';
import '@babylonjs/core/Shaders/ShadersInclude/instancesDeclaration';
import '@babylonjs/core/Shaders/ShadersInclude/instancesVertex';
import '@babylonjs/loaders/glTF/2.0/index.js';
import { carTint, isPaintedItem, paintTags } from '../../core/city/carPaint';
import type { Placement } from '../../core/city/dressing';
import {
	kitUrl,
	LAMP_HEAD,
	LAMP_ITEM,
	SEALED_KITS,
	type ItemRef,
	type KitId
} from '../../core/city/kits';
import { isGlassPart } from '../../core/city/slots';
import { openSealedModel } from '../sealedModel';
import { GATHER_SLACK, type StandIn } from '../../core/city/budget';
import { WORLD_GROUP } from '../groups';
import { inkGeometry } from './ink';
import type { CityLook } from './looks';
import { propFragment, propVertex } from './propShader';
import { rigOf } from './shadowRig';
import { coverMaterial, coverOptions } from './cover';
import { SHADOW_SAMPLERS, SHADOW_UNIFORMS } from './shadowShader';

/**
 * One item, ready to instance: a mesh per texture, disabled, never drawn
 * itself. `glass` (#1081): the part is see-through glass (core/city/slots
 * isGlassPart), drawn blended over what is behind it.
 */
export interface ItemSource {
	readonly parts: readonly {
		readonly mesh: Mesh;
		readonly map: BaseTexture;
		readonly glass?: boolean;
	}[];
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
const CREASE: Partial<Record<KitId, number>> = { trees: 70, grove: 70 };

function vertexData(
	mesh: AbstractMesh,
	crease: number
): (ReturnType<typeof inkGeometry> & { readonly uv2: Float32Array | null }) | null {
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
	const g = inkGeometry(
		{
			positions: mirrored,
			indices: flipped,
			uvs: mesh.getVerticesData('uv'),
			colors: mesh.getVerticesData('color')
		},
		crease
	);
	// The baked slot codes (core/city/slots), one corner per vertex as inkGeometry lays them out.
	const slots = mesh.getVerticesData('uv2');
	let uv2: Float32Array | null = null;
	if (slots) {
		uv2 = new Float32Array(flipped.length * 2);
		for (let k = 0; k < flipped.length; k++) uv2[k * 2] = slots[flipped[k]! * 2]!;
	}
	return { ...g, uv2 };
}

/**
 * An item the game builds itself (#386), from geometry already in Babylon's
 * frame (no glTF mirror): inked as a kit's is, one part, the white map.
 */
export function proceduralSource(
	scene: Scene,
	name: string,
	geo: { positions: Float32Array; indices: Uint32Array; colors: Float32Array }
): ItemSource {
	const g = inkGeometry({ positions: geo.positions, indices: geo.indices, colors: geo.colors }, 40);
	const mesh = new Mesh(name, scene);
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
	return { parts: [{ mesh, map: whiteTexture(scene) }], triangles: g.indices.length / 3 };
}

/** Milliseconds of a kit's inking done before it gives the frame back (#675). */
const KIT_SLICE_MS = 4;

/**
 * Gives the event loop back for a task, so a frame can render: a message
 * rather than a timer, which a test's fake clock (tools/visual) would hold.
 */
function yieldTask(): Promise<void> {
	return new Promise((resolve) => {
		const channel = new MessageChannel();
		channel.port1.onmessage = () => {
			channel.port1.close();
			resolve();
		};
		channel.port2.postMessage(null);
	});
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
	// A sealed kit (#632) is opened in memory and handed over as bytes: no glb url.
	const source = SEALED_KITS.includes(id) ? await openSealedModel(id) : kitUrl(id);
	const container = await LoadAssetContainerAsync(source, scene, {
		pluginOptions: { gltf: { useSRGBBuffers: false } },
		...(typeof source === 'string' ? {} : { pluginExtension: '.glb', name: id })
	});
	const items = new Map<ItemRef, ItemSource>();
	const kept = new Set<BaseTexture>();
	let white: RawTexture | null = null;
	const roots: Node[] = [...container.transformNodes, ...container.meshes].filter(
		(n) => n.parent?.name === '__root__'
	);
	// Inking a kit's every item (vertexData) took a few hundred milliseconds on a
	// phone, in one go, the first time a kind of building was walked into (#675):
	// it gives the frame back every few milliseconds instead. The same items.
	let since = performance.now();
	for (const node of roots) {
		if (performance.now() - since > KIT_SLICE_MS) {
			await yieldTask();
			since = performance.now();
		}
		const prims = [node as AbstractMesh, ...node.getChildMeshes(false)].filter(
			(m) => typeof m.getTotalVertices === 'function' && m.getTotalVertices() > 0
		);
		const parts: { mesh: Mesh; map: BaseTexture; glass?: boolean }[] = [];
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
			// Every part of a painted item carries the weights its material reads (none tinted, all 0).
			const ref: ItemRef = `${id}/${node.name}`;
			const paint =
				paintTags(ref, g.colors, g.uv2, g.indices.length, g.positions) ??
				(isPaintedItem(ref) ? new Float32Array(g.indices.length) : null);
			if (paint) mesh.setVerticesData('paint', paint, false, 1);
			mesh.setEnabled(false);
			mesh.isPickable = false;
			const albedo = (prim.material as { albedoTexture?: BaseTexture | null } | null)
				?.albedoTexture;
			if (albedo) kept.add(albedo);
			const map = albedo ?? (white ??= whiteTexture(scene));
			parts.push(isGlassPart(g.uv2, g.indices.length) ? { mesh, map, glass: true } : { mesh, map });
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
	near = 0,
	slotTint = false,
	shaded = false,
	charred = false,
	glass = false
): ShaderMaterial {
	const rig = shaded ? rigOf(scene) : null;
	const mode = rig?.mode ?? 'off';
	// A car stopped in the tunnel is under its roof (#1085, cover.ts).
	const cover = coverOptions(scene);
	const m = new ShaderMaterial(
		name,
		scene,
		{ vertexSource: propVertex(mode), fragmentSource: propFragment(mode) },
		{
			attributes: [
				'position',
				'normal',
				'uv',
				'color',
				'bary',
				...(slotTint ? ['paint', 'tint'] : []),
				...(charred ? ['burnt'] : [])
			],
			defines: [
				...cover.defines,
				...(slotTint ? ['#define SLOT_TINT'] : []),
				...(charred ? ['#define CHAR'] : []),
				...(glass ? ['#define GLASS'] : [])
			],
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
				'bands',
				...(mode === 'off' ? [] : SHADOW_UNIFORMS),
				...cover.uniforms
			],
			samplers: mode === 'full' ? ['map', ...SHADOW_SAMPLERS] : ['map'],
			needAlphaBlending: glass
		}
	);
	rig?.receive(m, 'prop');
	// The props' bands sit above the city's: the roof's light lifted by as much.
	coverMaterial(scene, m, PROP_BANDS[1] / look.bands[2]);
	m.setTexture('map', map);
	m.setFloat('reach', reach);
	m.setFloat('near', near);
	m.setVector3('key', new Vector3(...look.key).normalize());
	m.setVector3('haze', new Vector3(...look.haze));
	m.setVector3('hazeRange', new Vector3(...look.hazeRange));
	m.setVector3('ink', new Vector3(look.ink, look.inkWidth, look.inkFade));
	m.setVector3('bands', new Vector3(look.bands[0], ...PROP_BANDS));
	// Some packs' parts are single planes (a screen, a lamp's face): seen from both sides.
	m.backFaceCulling = false;
	m.alphaMode = Constants.ALPHA_DISABLE;
	if (glass) {
		// See-through glass (#1081): blended after the opaque props, writing no
		// depth. Every pane is the one colour at the one alpha, so the order the
		// panes blend in (within a car, or one car's behind another's) does not
		// change the result, and nothing needs sorting; the body's depth still
		// hides the glass behind it.
		m.alphaMode = Constants.ALPHA_COMBINE;
		m.disableDepthWrite = true;
	}
	return m;
}

/**
 * The props' darkest and brightest band, brighter than the city's (`look.bands`):
 * a pack's white car is a 0.9 texel, and under the city's 0.7–0.93 a bonnet in
 * the middle band read mid-grey (#330). Here it reads near-white, and the shade
 * side stays a step down.
 */
export const PROP_BANDS = [0.82, 1] as const;

/**
 * Row-major, as Babylon's: the yaw about +y, a uniform scale, then the
 * position. `stretch` scales the item's own x on top (a wall panel cut to its
 * run, #417), and `tall` its own y (a tower's fin run up its storeys, #1052).
 */
export function instanceMatrix(
	out: Float32Array,
	at: number,
	x: number,
	y: number,
	z: number,
	yaw: number,
	scale: number,
	stretch = 1,
	tip = 0,
	tall = 1,
	roll = 0
): void {
	const c = Math.cos(yaw) * scale;
	const s = Math.sin(yaw) * scale;
	if (roll) {
		rolledMatrix(out, at, x, y, z, yaw, scale, stretch, tip, tall, roll);
		return;
	}
	if (!tip) {
		out.set(
			[c * stretch, 0, -s * stretch, 0, 0, scale * tall, 0, 0, s, 0, c, 0, x, y, z, 1],
			at * 16
		);
		return;
	}
	// Knocked over (#531): turned about its own x by `tip`, then by the yaw.
	const ct = Math.cos(tip),
		st = Math.sin(tip);
	out.set(
		[
			c * stretch,
			0,
			-s * stretch,
			0,
			s * st * tall,
			scale * ct * tall,
			c * st * tall,
			0,
			s * ct,
			-scale * st,
			c * ct,
			0,
			x,
			y,
			z,
			1
		],
		at * 16
	);
}

/**
 * The general case (#1280): turned about its own z by `roll`, then about its
 * own x by `tip`, then about +y by `yaw`; scaled first, its own x by `stretch`
 * and its own y by `tall`. Each row is one of its own axes in the world.
 */
function rolledMatrix(
	out: Float32Array,
	at: number,
	x: number,
	y: number,
	z: number,
	yaw: number,
	scale: number,
	stretch: number,
	tip: number,
	tall: number,
	roll: number
): void {
	const cy = Math.cos(yaw),
		sy = Math.sin(yaw),
		ct = Math.cos(tip),
		st = Math.sin(tip),
		cr = Math.cos(roll),
		sr = Math.sin(roll);
	// An axis (a, b, c) in its own frame, rolled, tipped, then turned, times k.
	const axis = (a: number, b: number, k: number): [number, number, number] => {
		// After the roll (z unchanged, 0 for x and y), the tip about x.
		const ry = b * ct,
			rz = b * st;
		return [(a * cy + rz * sy) * k, ry * k, (-a * sy + rz * cy) * k];
	};
	const ax = axis(cr, sr, scale * stretch);
	const ay = axis(-sr, cr, scale * tall);
	// Its own z: untouched by the roll, tipped to (0, -st, ct), turned.
	const az: [number, number, number] = [ct * sy * scale, -st * scale, ct * cy * scale];
	out.set([...ax, 0, ...ay, 0, ...az, 0, x, y, z, 1], at * 16);
}

/** A placement's matrix into `out` slot `at`: its yaw, scale, stretch and tall (#1052), (#531) its tip and rise, and (#1280) its roll. */
export function placementMatrix(out: Float32Array, at: number, p: Placement): void {
	instanceMatrix(
		out,
		at,
		p.x,
		p.y + (p.rise ?? 0),
		p.z,
		p.yaw,
		p.scale,
		p.stretch,
		p.tip,
		p.tall,
		p.roll
	);
}

/**
 * Breakable props (#224): writes the matrix of a placement that is broken into
 * `out` slot `at` and returns true; false (the common case) leaves it standing.
 */
export type Poser = (p: Placement, out: Float32Array, at: number) => boolean;

/** Burnt trees (#480): how charred a placement is, 0 to 1; -1, a street lamp out (#1055). */
export type Charrer = (p: Placement) => number;
/** A slot tint of its own (#1051): the facade relief's trim, per building; null keeps the car paint. */
export type Tinter = (p: Placement) => readonly number[] | null;
/** Car hazard lights (#807): 1 while a car's lamps are lit amber, else 0. */
export type Hazard = (p: Placement) => number;

/**
 * Placements not drawn now (#1044): a car blown to rubble, and the rubble of
 * a car still standing. A hidden one is not uploaded at all: no triangles.
 */
export type Hider = (p: Placement) => boolean;

/** The shadow's own instances of an item (#334): its coarsest stand-in, within a shorter reach. */
interface Caster {
	readonly reach: number;
	readonly meshes: Mesh[];
	readonly fixed: Placement[];
	readonly buffer: Float32Array;
}

interface Group {
	readonly item: ItemRef;
	readonly reach: number;
	/** A far stand-in's: the near item's reach, inside which it is not drawn. 0 otherwise. */
	readonly near: number;
	readonly meshes: Mesh[];
	fixed: Placement[];
	buffer: Float32Array;
	/**
	 * Slot tint: one tint (rgb) per instance, in the matrices' order, and (a)
	 * whether its hazards are lit (#807); null for items with nothing tinted.
	 * A car's paint (#358); a kit's tinted slots (core/city/slots, #1043) take
	 * the same tint until their slice gives them their own.
	 */
	tints: Float32Array | null;
	/** Burnt trees (#480): one char (0-1) per instance, in the matrices' order; null for items that never burn. */
	chars: Float32Array | null;
	count: number;
}

export interface InstanceSetOptions {
	readonly name: string;
	readonly look: CityLook;
	readonly parent: Mesh | null;
	/** The street's props take City shadows when it is on (#334); an interior's furniture does not. */
	readonly shaded?: boolean;
	/** Metres within which an item is drawn. */
	readonly reach: (item: ItemRef) => number;
	/**
	 * The coarser stand-ins drawn for an item past its reach, nearest first
	 * (core/city/budget.ts standInsOf); none by default.
	 */
	readonly standIns?: (item: ItemRef) => readonly StandIn[];
	/** Metres past its reach an item is still uploaded, so the eye can move between uploads (default GATHER_SLACK). */
	readonly slack?: number;
	/** Items that can burn (#480): their instances carry a char. None by default. */
	readonly charrable?: (item: ItemRef) => boolean;
	/**
	 * Its own vertex buffers for every item (#655): set when another set may
	 * draw the same item at once (the cassette's desk beside the offices').
	 * A clone shares its source's geometry, and the thin instances' matrices
	 * live on the geometry: two sets of one item would draw each other's.
	 */
	readonly ownGeometry?: boolean;
}

/**
 * Placements of kit items as thin instances: `update` uploads the ones within
 * reach of the eye. Each placement stays its own instance: a later change can
 * drop or swap one by rebuilding with a different list.
 */
export class InstanceSet {
	private readonly groups: Group[] = [];
	private readonly materials = new Set<ShaderMaterial>();
	private readonly slack: number;
	private readonly casters: Caster[] = [];
	private poser: Poser | null = null;
	private charrer: Charrer | null = null;
	private tinter: Tinter | null = null;
	private hazard: Hazard | null = null;
	private hider: Hider | null = null;
	/** The kit geometries this set draws shared, its claim on each freed with it (#1251). */
	private readonly claims: Geometry[] = [];

	constructor(
		scene: Scene,
		sources: KitItems,
		placements: readonly Placement[],
		options: InstanceSetOptions
	) {
		this.slack = options.slack ?? GATHER_SLACK;
		const byItem = new Map<ItemRef, Placement[]>();
		for (const p of placements) {
			const list = byItem.get(p.item);
			if (list) list.push(p);
			else byItem.set(p.item, [p]);
		}
		const plan: { item: ItemRef; drawn: ItemRef; reach: number; near: number }[] = [];
		for (const item of byItem.keys()) {
			const reach = options.reach(item);
			plan.push({ item, drawn: item, reach, near: 0 });
			for (const s of options.standIns?.(item) ?? [])
				if (sources.has(s.item)) plan.push({ item, drawn: s.item, reach: s.reach, near: s.near });
		}
		// Thin instances' matrices live on the geometry, not the mesh: two groups
		// drawing one geometry draw each other's instances, and the one set last
		// disposes the other's buffer. So the first group of any live set to draw
		// a kit model shares its geometry (#675: no copy in the common case), and
		// every other gets its own: a second group of this set (a car's far hull
		// stands in for it shut and open, #1044), or another set drawing the same
		// item at once (two buildings' offices, the street's vending machines and
		// an office's: #1251, pieces solid but not drawn).
		for (const { item, drawn, reach, near } of plan) {
			const source = sources.get(drawn);
			if (!source) continue;
			const fixed = byItem.get(item) ?? [];
			const buffer = new Float32Array(Math.max(1, fixed.length) * 16);
			const paint = isPaintedItem(drawn);
			const tints = paint ? new Float32Array(Math.max(1, fixed.length) * 4) : null;
			const chars = options.charrable?.(item) ? new Float32Array(Math.max(1, fixed.length)) : null;
			const meshes = source.parts.map(({ mesh, map, glass }, k) => {
				const m = shareMesh(mesh, `${options.name} ${drawn} ${k}`, options.parent ?? null);
				if (options.ownGeometry || !this.claim(mesh.geometry)) m.makeGeometryUnique();
				const material = sharedMaterial(
					scene,
					`${options.name} ${drawn} ${k}`,
					map,
					options.look,
					reach,
					near,
					paint,
					!!options.shaded,
					!!chars,
					!!glass
				);
				this.materials.add(material);
				m.material = material;
				m.renderingGroupId = WORLD_GROUP;
				m.isPickable = false;
				m.alwaysSelectAsActiveMesh = true;
				m.doNotSyncBoundingInfo = true;
				m.thinInstanceSetBuffer('matrix', buffer, 16, false);
				if (tints) m.thinInstanceSetBuffer('tint', tints, 4, false);
				if (chars) m.thinInstanceSetBuffer('burnt', chars, 1, false);
				m.thinInstanceCount = 0;
				m.setEnabled(false);
				return m;
			});
			this.groups.push({ item, reach, near, meshes, fixed, buffer, tints, chars, count: 0 });
		}
		const rig = options.shaded ? rigOf(scene) : null;
		if (!rig) return;
		for (const [item, fixed] of byItem) {
			const reach = rig.castReach(item.split('/')[0]!);
			if (reach <= 0) continue;
			// A shadow is a silhouette: the coarsest model the kit has will do. Its own
			// copy only: a pack lamp's far T-lamp and lit head (#1045) are no lamp's shadow.
			const drawn =
				(options.standIns?.(item) ?? [])
					.map((s) => s.item)
					.filter((i) => i !== LAMP_ITEM && i !== LAMP_HEAD)
					.reverse()
					.find((i) => sources.has(i)) ?? item;
			const source = sources.get(drawn);
			if (!source) continue;
			const buffer = new Float32Array(Math.max(1, fixed.length) * 16);
			const meshes = source.parts.map(({ mesh }, k) => {
				const m = shareMesh(mesh, `${options.name} ${drawn} shadow ${k}`, options.parent ?? null);
				// Its own vertex buffers: drawn by two shaders, the view's and the shadow's, a shared one mixed their instances.
				m.makeGeometryUnique();
				m.renderingGroupId = WORLD_GROUP;
				m.isPickable = false;
				m.alwaysSelectAsActiveMesh = true;
				m.doNotSyncBoundingInfo = true;
				m.thinInstanceSetBuffer('matrix', buffer, 16, false);
				m.thinInstanceCount = 0;
				m.setEnabled(false);
				return m;
			});
			rig.cast(meshes);
			this.casters.push({ reach, meshes, fixed, buffer });
		}
	}

	/**
	 * Swaps the placements for a new list (an interior's floors coming and
	 * going, #317). Only items the set was built with are drawn; a buffer
	 * grows when a list outgrows it. Upload with `updateFixed` after.
	 */
	replace(placements: readonly Placement[]): void {
		const byItem = new Map<ItemRef, Placement[]>();
		for (const p of placements) {
			const list = byItem.get(p.item);
			if (list) list.push(p);
			else byItem.set(p.item, [p]);
		}
		for (const g of this.groups) {
			g.fixed = byItem.get(g.item) ?? [];
			if (g.fixed.length * 16 > g.buffer.length) {
				g.buffer = new Float32Array(g.fixed.length * 2 * 16);
				for (const m of g.meshes) m.thinInstanceSetBuffer('matrix', g.buffer, 16, false);
				if (g.tints) {
					g.tints = new Float32Array(g.fixed.length * 2 * 4);
					for (const m of g.meshes) m.thinInstanceSetBuffer('tint', g.tints, 4, false);
				}
				if (g.chars) {
					g.chars = new Float32Array(g.fixed.length * 2);
					for (const m of g.meshes) m.thinInstanceSetBuffer('burnt', g.chars, 1, false);
				}
			}
		}
	}

	/** Breakable props (#224): a placement the poser writes is drawn with its matrix. None set, no change. */
	setPoser(poser: Poser | null): void {
		this.poser = poser;
	}

	/** Burnt trees (#480): a charrable placement is drawn as charred as this says. None set, none is. */
	/** Each placement's own slot tint (#1051); none set, the car paint. */
	setTinter(tinter: Tinter | null): void {
		this.tinter = tinter;
	}

	setCharrer(charrer: Charrer | null): void {
		this.charrer = charrer;
	}

	/** Car hazard lights (#807): a car the hazard lights is drawn with its lamps amber. None set, none is. */
	setHazard(hazard: Hazard | null): void {
		this.hazard = hazard;
	}

	/** Blown cars and their rubble (#1044): a placement the hider names is not drawn. None set, all are. */
	setHider(hider: Hider | null): void {
		this.hider = hider;
	}

	/**
	 * Uploads the fixed instances within reach of `eye`; with `only`, just the
	 * items named (a broken prop moving, #224).
	 */
	updateFixed(eye: Vector3, only?: ReadonlySet<ItemRef>): void {
		const poser = this.poser;
		const charrer = this.charrer;
		const hazard = this.hazard;
		const hider = this.hider;
		for (const g of this.groups) {
			if (only && !only.has(g.item)) continue;
			let n = 0;
			const r2 = (g.reach + this.slack) ** 2;
			// A stand-in fades in from 0.85 of the near reach; inside that, skip it.
			const n2 = Math.max(0, g.near * 0.85 - this.slack) ** 2;
			for (const p of g.fixed) {
				const dx = p.x - eye.x,
					dy = p.y - eye.y,
					dz = p.z - eye.z;
				const d2 = dx * dx + dy * dy + dz * dz;
				if (d2 > r2 || d2 < n2 || hider?.(p)) continue;
				if (g.tints) {
					g.tints.set(this.tinter?.(p) ?? carTint(p), n * 4);
					g.tints[n * 4 + 3] = hazard ? hazard(p) : 0;
				}
				if (g.chars) g.chars[n] = charrer ? charrer(p) : 0;
				if (!poser || !poser(p, g.buffer, n)) placementMatrix(g.buffer, n, p);
				n++;
			}
			g.count = n;
			for (const m of g.meshes) {
				m.thinInstanceCount = n;
				// None drawn, nothing to upload (#675): an office's set has a group
				// for every item of its kits, most of them empty on any one floor.
				if (n > 0) {
					m.thinInstanceBufferUpdated('matrix');
					if (g.tints) m.thinInstanceBufferUpdated('tint');
					if (g.chars) m.thinInstanceBufferUpdated('burnt');
				}
				m.setEnabled(n > 0);
			}
		}
		this.updateCasters(eye, only);
	}

	/** Uploads the shadow casters within reach of `eye`. */
	private updateCasters(eye: Vector3, only?: ReadonlySet<ItemRef>): void {
		const poser = this.poser;
		const hider = this.hider;
		for (const c of this.casters) {
			if (only && !c.fixed.some((p) => only.has(p.item))) continue;
			let n = 0;
			const r2 = (c.reach + GATHER_SLACK) ** 2;
			for (const p of c.fixed) {
				const dx = p.x - eye.x,
					dy = p.y - eye.y,
					dz = p.z - eye.z;
				if (dx * dx + dy * dy + dz * dz > r2 || hider?.(p)) continue;
				if (!poser || !poser(p, c.buffer, n)) placementMatrix(c.buffer, n, p);
				n++;
			}
			for (const m of c.meshes) {
				m.thinInstanceCount = n;
				if (n > 0) m.thinInstanceBufferUpdated('matrix');
				m.setEnabled(n > 0);
			}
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

	/** Takes `geometry` for this set's thin instances if no live set has: false, it must draw a copy. */
	private claim(geometry: Geometry | null): boolean {
		if (!geometry || claimed.has(geometry)) return false;
		claimed.set(geometry, this);
		this.claims.push(geometry);
		return true;
	}

	dispose(): void {
		for (const geometry of this.claims)
			if (claimed.get(geometry) === this) claimed.delete(geometry);
		this.claims.length = 0;
		for (const g of this.groups) for (const m of g.meshes) m.dispose(false, false);
		for (const c of this.casters) for (const m of c.meshes) m.dispose(false, false);
		for (const m of this.materials) releaseMaterial(m.getScene(), m);
		this.materials.clear();
	}
}

/**
 * A new mesh drawing `source`'s geometry, shared, as `source.clone` would
 * give, without the clone's deep copy of every property (#675): an office's
 * InstanceSet makes a few hundred, and on a phone the copies alone took
 * hundreds of milliseconds on walking up to a building.
 */
/** Which live InstanceSet draws its thin instances on a kit geometry itself (#1251). */
const claimed = new WeakMap<Geometry, InstanceSet>();

function shareMesh(source: Mesh, name: string, parent: Mesh | null): Mesh {
	const m = new Mesh(name, source.getScene(), parent);
	source.geometry?.applyToMesh(m);
	return m;
}

interface Shared {
	readonly material: ShaderMaterial;
	users: number;
}
const sharedMaterials = new WeakMap<Scene, Map<string, Shared>>();
const sharedByMaterial = new WeakMap<ShaderMaterial, { key: string; shared: Shared }>();
const lookIds = new WeakMap<CityLook, number>();
let nextLook = 0;

/**
 * The prop material for these settings, shared by every InstanceSet that asks
 * for the same (#675): a building's furniture made anew on each visit reuses
 * the materials (and their compiled shaders) of the last, instead of making a
 * few hundred more, each of which marked the whole scene's meshes dirty.
 * The settings are all a prop material holds but its eye, which every set
 * writes the same each frame. Released with `releaseMaterial`.
 */
function sharedMaterial(
	scene: Scene,
	name: string,
	map: BaseTexture,
	look: CityLook,
	reach: number,
	near: number,
	slotTint: boolean,
	shaded: boolean,
	charred: boolean,
	glass: boolean
): ShaderMaterial {
	let lookId = lookIds.get(look);
	if (lookId === undefined) lookIds.set(look, (lookId = nextLook++));
	const key = `${map.uniqueId}|${lookId}|${reach}|${near}|${+slotTint}|${+shaded}|${+charred}|${+glass}`;
	let byKey = sharedMaterials.get(scene);
	if (!byKey) sharedMaterials.set(scene, (byKey = new Map()));
	let shared = byKey.get(key);
	if (!shared || shared.material.getScene() !== scene) {
		const material = propMaterial(
			scene,
			name,
			map,
			look,
			reach,
			near,
			slotTint,
			shaded,
			charred,
			glass
		);
		shared = { material, users: 0 };
		byKey.set(key, shared);
		sharedByMaterial.set(material, { key, shared });
	}
	shared.users++;
	return shared.material;
}

/** One user fewer of a shared prop material: disposed with the last. */
function releaseMaterial(scene: Scene, material: ShaderMaterial): void {
	const entry = sharedByMaterial.get(material);
	if (!entry) {
		material.dispose();
		return;
	}
	if (--entry.shared.users > 0) return;
	sharedMaterials.get(scene)?.delete(entry.key);
	sharedByMaterial.delete(material);
	material.dispose();
}
