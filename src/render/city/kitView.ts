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
import type { Plane } from '@babylonjs/core/Maths/math.plane';
import type { Geometry } from '@babylonjs/core/Meshes/geometry';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Node } from '@babylonjs/core/node';
import type { Scene } from '@babylonjs/core/scene';
import '@babylonjs/core/Shaders/ShadersInclude/instancesDeclaration';
import '@babylonjs/core/Shaders/ShadersInclude/instancesVertex';
import '../gltf';
import {
	carTint,
	isCarItem,
	isPaintedItem,
	paintTags,
	roofTop,
	roofVertices
} from '../../core/city/carPaint';
import { isStreetLamp } from '../../core/city/blackout';
import type { Placement } from '../../core/city/dressing';
import {
	kitOverlay,
	kitUrl,
	LAMP_HEAD,
	LAMP_ITEM,
	SEALED_KITS,
	type ItemRef,
	type KitId
} from '../../core/city/kits';
import { isGlassPart } from '../../core/city/slots';
import { openSealedModel } from '../sealedModel';
import { GATHER_SLACK, LOW_POWER_CAST_NOTE, type StandIn } from '../../core/city/budget';
import { casting, noShadow, type ShadowOptOut } from '../shadowPolicy';
import { WORLD_GROUP } from '../groups';
import { inkGeometry } from './ink';
import { anySeen, placeSpheres, sphereOf, type ItemSphere } from './instanceCull';
import { drawnPositions, placementMatrix } from './kitFrame';
import type { DayMap } from './daylightView';
import type { CityLook } from './looks';
import { propFragment, propVertex } from './propShader';
import { rigOf } from './shadowRig';
import { coverMaterial, coverOptions } from './cover';
import { SHADOW_SAMPLERS, SHADOW_UNIFORMS } from './shadowShader';
import {
	cutHiddenFloors,
	cutSeatPlane,
	restsFlat,
	type CutGeometry,
	type SeatPlane
} from './hiddenFloors';
import { drawnRect, seatPlaneOf } from '../../core/city/prefabs';
import { coplanar, type OverlayKind } from '../coplanar';
import { sheenDefines } from './sheen';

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
	/**
	 * It rests a face flat on what it stands on (#1515, hiddenFloors restsFlat):
	 * drawn with the coplanar rule's pull, as a paper-thin piece is.
	 */
	readonly rests?: boolean;
}

export type KitItems = ReadonlyMap<ItemRef, ItemSource>;

// The pack's frame to the world as a kit item is drawn: engine-free, in kitFrame (#1413).
export { drawnPositions, instanceMatrix, placementMatrix } from './kitFrame';

const loads = new WeakMap<Scene, Map<KitId, Promise<KitItems>>>();

function whiteTexture(scene: Scene): RawTexture {
	return RawTexture.CreateRGBATexture(new Uint8Array([255, 255, 255, 255]), 1, 1, scene, false);
}

/**
 * The fold, in degrees, past which a kit's crease is inked. Foliage folds at
 * every facet: inked at the city's 40° a pine reads as a dark scribble.
 */
const CREASE: Partial<Record<KitId, number>> = { trees: 70, grove: 70 };
/**
 * ...and an item's: the Earth town's trees far off (#4294) are twenty-sided blobs, every fold of
 * them 42°. Inked, a tree darkened to a scribble as this copy took over from the finer, round one.
 */
export const creaseOf = (id: KitId, item: string): number =>
	CREASE[id] ?? (id === 'nature' && item.endsWith('.far') ? 70 : 40);

function vertexData(
	mesh: AbstractMesh,
	crease: number,
	seat: SeatPlane | null = null
): (ReturnType<typeof inkGeometry> & { readonly uv2: Float32Array | null }) | null {
	const positions = mesh.getVerticesData('position');
	const indices = mesh.getIndices();
	if (!positions || !indices || indices.length < 3) return null;
	const mirrored = drawnPositions(positions);
	// Mirroring turns every triangle over: turn it back.
	const flipped = new Uint32Array(indices.length);
	for (let i = 0; i < indices.length; i += 3) {
		flipped[i] = indices[i]!;
		flipped[i + 1] = indices[i + 2]!;
		flipped[i + 2] = indices[i + 1]!;
	}
	const inked = inkGeometry(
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
	// Floor faces hidden under another of the model's floors cut away (#1515): no
	// fight. Cut after inking, so a piece carries its face's ink coordinates and
	// the cut's own seams, inside a face, are never inked.
	let g = { ...inked, uv2 };
	const carried = () => [
		{ data: g.normals, size: 3 },
		{ data: g.uvs, size: 2 },
		{ data: g.colors, size: 4 },
		{ data: g.bary, size: 3 },
		g.uv2 ? { data: g.uv2, size: 2 } : null
	];
	const take = (cut: CutGeometry) => {
		if (!cut.cut) return;
		const [normals, uvs, colors, bary, cutUv2] = cut.attributes as [
			Float32Array,
			Float32Array,
			Float32Array,
			Float32Array,
			Float32Array
		];
		g = {
			positions: cut.positions,
			indices: cut.indices,
			normals,
			uvs,
			colors,
			bary,
			uv2: g.uv2 ? cutUv2 : null
		};
	};
	take(cutHiddenFloors(g.positions, g.indices, carried()));
	// A seated pre-built model's base in the pavement's plane, past the paving's
	// opening, cut where the pavement lies (#1515): no fight, nothing pulled.
	if (seat) take(cutSeatPlane(g.positions, g.indices, seat, carried()));
	return g;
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
		// Kept for `loadedKit`; a failed load is its callers' to handle.
		load.then(
			(items) => {
				let done = loaded.get(scene);
				if (!done) loaded.set(scene, (done = new Map()));
				done.set(id, items);
			},
			() => {}
		);
	}
	return load;
}
const loaded = new WeakMap<Scene, Map<KitId, KitItems>>();

/** A kit already in for this scene, there and then (#3162); null while it loads, or if it never did. */
export const loadedKit = (scene: Scene, id: KitId): KitItems | null =>
	loaded.get(scene)?.get(id) ?? null;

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
		const drawn: { positions: Float32Array; indices: ArrayLike<number> }[] = [];
		// A car's paint parts, for its roof (#2478): found once all are read.
		const painted: { mesh: Mesh; positions: Float32Array; tags: Float32Array }[] = [];
		let triangles = 0;
		// A pre-built model's seat on the pavement, in the frame it is drawn in (x negated).
		const seatAt = seatPlaneOf(`${id}/${node.name}`);
		const seat: SeatPlane | null = seatAt
			? { y: seatAt.y, ...(seatAt.open ? { open: drawnRect(seatAt.open) } : {}) }
			: null;
		prims.forEach((prim, k) => {
			const g = vertexData(prim, creaseOf(id, node.name), seat);
			if (!g) return;
			drawn.push(g);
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
			// By vertex, not by index (#1621): a cut model (#1515) has more vertices than indices.
			const verts = g.positions.length / 3;
			const paint =
				paintTags(ref, g.colors, g.uv2, verts, g.positions) ??
				(isPaintedItem(ref) ? new Float32Array(verts) : null);
			if (paint) mesh.setVerticesData('paint', paint, false, 1);
			if (paint && isCarItem(ref)) painted.push({ mesh, positions: g.positions, tags: paint });
			mesh.setEnabled(false);
			mesh.isPickable = false;
			const albedo = (prim.material as { albedoTexture?: BaseTexture | null } | null)
				?.albedoTexture;
			if (albedo) kept.add(albedo);
			const map = albedo ?? (white ??= whiteTexture(scene));
			parts.push(isGlassPart(g.uv2, verts) ? { mesh, map, glass: true } : { mesh, map });
			triangles += g.indices.length / 3;
		});
		if (painted.length) {
			// A far hull (two boxes) paints only its low body box, so it has no roof to find: no glint (#2478).
			const far = node.name.endsWith('.far');
			const top = far ? Infinity : roofTop(painted);
			for (const p of painted)
				p.mesh.setVerticesData('roof', roofVertices(p.positions, p.tags, top), false, 1);
		}
		if (parts.length)
			items.set(`${id}/${node.name}`, { parts, triangles, rests: restsFlat(drawn) });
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
	glass = false,
	carRoof = false,
	warmLamp = false,
	day: DayMap | null = null,
	rust = false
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
				...(carRoof ? ['roof'] : []),
				...(charred ? ['burnt'] : [])
			],
			defines: [
				...cover.defines,
				...(slotTint ? ['#define SLOT_TINT'] : []),
				...(charred ? ['#define CHAR'] : []),
				...(glass ? ['#define GLASS'] : []),
				// A car's up-facing paint glints (#2415); other tinted kits (building trim) never.
				...(carRoof ? ['#define CAR_ROOF'] : []),
				// City outlines and Glass and metal glints (#2249).
				...sheenDefines(look),
				// City lights (#2443): a street lamp's head burns warm.
				...(warmLamp ? ['#define WARM_LAMP'] : []),
				// An abandoned house's daylight (#2892).
				...(day?.defines ?? []),
				// Cars left for years (#2893): only a set that has one.
				...(rust ? ['#define RUST'] : [])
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
				...cover.uniforms,
				...(day?.uniforms ?? [])
			],
			samplers: ['map', ...(mode === 'full' ? SHADOW_SAMPLERS : []), ...(day?.samplers ?? [])],
			needAlphaBlending: glass
		}
	);
	day?.bind(m);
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
 * Breakable props (#224): writes the matrix of a placement that is broken into
 * `out` slot `at` and returns true; false (the common case) leaves it standing.
 */
export type Poser = (p: Placement, out: Float32Array, at: number) => boolean;

/**
 * Car hop (#2404): nudges a placement's drawn matrix, already written, in slot
 * `at` of `out`. The shadow casters never take it, so a nudge never redraws
 * the City shadows (#795).
 */
export type Nudge = (p: Placement, out: Float32Array, at: number) => void;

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

/** Whether the first `count` floats of `a` and `b` are the same. */
function sameMatrices(a: Float32Array, b: Float32Array, count: number): boolean {
	if (b.length < count) return false;
	for (let i = 0; i < count; i++) if (a[i] !== b[i]) return false;
	return true;
}

/** The shadow's own instances of an item (#334): its coarsest stand-in, within a shorter reach. */
interface Caster {
	readonly item: ItemRef;
	readonly reach: number;
	readonly meshes: Mesh[];
	/** The item's placements, as the view's: a `replace` swaps them for both (#1650). */
	fixed: Placement[];
	buffer: Float32Array;
	/**
	 * The matrices last uploaded, and how many (-1: upload next time): an
	 * unchanged frame uploads nothing, so the rig's #795 cache keeps its maps
	 * (review of #1663; the beacon is placed fresh each frame, a parked
	 * driven car posed the same).
	 */
	sent: Float32Array;
	sentCount: number;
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
	/** The sphere round the item, and round each instance uploaded: a camera none reach skips the draw. */
	readonly sphere: ItemSphere | null;
	spheres: Float32Array;
}

export interface InstanceSetOptions {
	readonly name: string;
	readonly look: CityLook;
	readonly parent: Mesh | null;
	/** The street's props take City shadows when it is on (#334); an interior's furniture does not. */
	readonly shaded?: boolean;
	/**
	 * Every set's items cast in the City shadows (#1650), as their coarsest
	 * stand-in within the kit's cast reach (core/city/budget castReachOf),
	 * unless this says otherwise: `hull`, the building's shadow hull casts for
	 * them (city/shadowHull.ts); a reason from shadowPolicy's list, they cast
	 * nothing (`perf` with its cost in `shadowNote`).
	 */
	readonly shadow?: ShadowOptOut | 'hull';
	readonly shadowNote?: string;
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
	/** The daylight its items are seen by (#2892): an abandoned house's. Absent: as ever. */
	readonly day?: DayMap | null;
}

/**
 * A set filled by `replace` alone, as an office's is floor by floor (#3095): an
 * item's meshes are made when it is first placed, not for every item of the kits
 * as the set is. An office's kits hold hundreds, a floor uses some of them, and
 * making them all took one long frame at every building approached. Indoor sets
 * only: nothing it draws casts, so it must say why (`shadow`).
 */
export interface LazySetOptions extends InstanceSetOptions {
	readonly lazy: true;
	readonly shadow: ShadowOptOut;
}

/**
 * Whether `p` is drawn from `eye`: between `n2` and `r2` of it (squared
 * metres), and not hidden. If so its matrix is in slot `at` of `out`: the
 * poser's, else its placement's. Reach is taken by where the matrix stands
 * (#1854): a car driven off, a prop knocked down the street, is in reach where
 * it is drawn, not where it was placed. The distance comes before the matrix:
 * a gather asks this of every placement in the city, and most are out of
 * reach. A slot left unused is written over by the next placement.
 */
function gathers(
	poser: Poser | null,
	hider: Hider | null,
	p: Placement,
	out: Float32Array,
	at: number,
	eye: Vector3,
	r2: number,
	n2: number
): boolean {
	const posed = !!poser?.(p, out, at);
	const o = at * 16;
	const d2 = posed
		? (out[o + 12]! - eye.x) ** 2 + (out[o + 13]! - eye.y) ** 2 + (out[o + 14]! - eye.z) ** 2
		: (p.x - eye.x) ** 2 + (p.y - eye.y) ** 2 + (p.z - eye.z) ** 2;
	if (d2 > r2 || d2 < n2 || hider?.(p)) return false;
	if (!posed) placementMatrix(out, at, p);
	return true;
}

/** A group to make: `item`'s placements, drawn as `drawn` from `near` out to `reach`. */
interface Planned {
	readonly item: ItemRef;
	readonly drawn: ItemRef;
	readonly reach: number;
	readonly near: number;
}

/**
 * Placements of kit items as thin instances: `update` uploads the ones within
 * reach of the eye. Each placement stays its own instance: a later change can
 * drop or swap one by rebuilding with a different list.
 */
export class InstanceSet {
	private readonly groups: Group[] = [];
	/** Each shared material this set uses, and how many parts claimed it (#3686). */
	private readonly materials = new Map<ShaderMaterial, number>();
	private readonly slack: number;
	private readonly casters: Caster[] = [];
	private poser: Poser | null = null;
	private charrer: Charrer | null = null;
	private tinter: Tinter | null = null;
	private hazard: Hazard | null = null;
	private hider: Hider | null = null;
	private nudge: Nudge | null = null;
	private aside: Placement | null = null;
	/** The kit geometries this set draws shared, its claim on each freed with it (#1251). */
	private readonly claims: Geometry[] = [];
	/** With `lazy` (#3095): the items not yet placed, whose groups are made when `replace` first is. */
	private readonly waiting = new Map<ItemRef, Planned[]>();
	/** The last eye written, for a material made after it. */
	private readonly eye = new Vector3();

	constructor(
		private readonly scene: Scene,
		private readonly sources: KitItems,
		placements: readonly Placement[],
		private readonly options: (InstanceSetOptions & { readonly lazy?: false }) | LazySetOptions
	) {
		this.slack = options.slack ?? GATHER_SLACK;
		const byItem = new Map<ItemRef, Placement[]>();
		for (const p of placements) {
			const list = byItem.get(p.item);
			if (list) list.push(p);
			else byItem.set(p.item, [p]);
		}
		const plan: Planned[] = [];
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
		for (const p of plan) {
			if (options.lazy) {
				const list = this.waiting.get(p.item);
				if (list) list.push(p);
				else this.waiting.set(p.item, [p]);
			} else this.addGroup(p, byItem.get(p.item) ?? []);
		}
		if (options.lazy) return;
		const all = this.groups.flatMap((g) => g.meshes);
		if (options.shadow === 'hull') {
			casting(all);
			return;
		}
		if (options.shadow) {
			noShadow(all, options.shadow, options.shadowNote);
			return;
		}
		const rig = rigOf(scene);
		if (!rig || rig.mode !== 'full') return;
		for (const [item, fixed] of byItem) {
			const views = this.groups.filter((g) => g.item === item).flatMap((g) => g.meshes);
			const reach = rig.castReach(item.split('/')[0]!);
			if (reach <= 0) {
				noShadow(views, 'perf', LOW_POWER_CAST_NOTE);
				continue;
			}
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
			casting(views);
			this.casters.push({
				item,
				reach,
				meshes,
				fixed,
				buffer,
				sent: new Float32Array(0),
				sentCount: -1
			});
		}
	}

	/** Makes one group: its meshes, on their materials, with room for `fixed`. Draws nothing until `updateFixed`. */
	private addGroup({ item, drawn, reach, near }: Planned, fixed: Placement[]): void {
		const options = this.options;
		const source = this.sources.get(drawn);
		if (!source) return;
		const buffer = new Float32Array(Math.max(1, fixed.length) * 16);
		const paint = isPaintedItem(drawn);
		const tints = paint ? new Float32Array(Math.max(1, fixed.length) * 4) : null;
		const chars = options.charrable?.(item) ? new Float32Array(Math.max(1, fixed.length)) : null;
		const meshes = source.parts.map(({ mesh, map, glass }, k) => {
			const m = shareMesh(mesh, `${options.name} ${drawn} ${k}`, options.parent ?? null);
			if (options.ownGeometry || !this.claim(mesh.geometry)) m.makeGeometryUnique();
			const material = sharedMaterial(
				this.scene,
				`${options.name} ${drawn} ${k}`,
				map,
				options.look,
				reach,
				near,
				paint,
				!!options.shaded,
				!!chars,
				!!glass,
				isCarItem(drawn),
				OVERLAY_OF[kitOverlay(drawn) ?? (source.rests ? 'flat' : 'none')],
				!!options.look.lights && isStreetLamp(item),
				options.day ?? null,
				!!chars && isCarItem(drawn) && fixed.some((p) => p.left)
			);
			this.materials.set(material, (this.materials.get(material) ?? 0) + 1);
			if (options.lazy) material.setVector3('eye', this.eye);
			m.material = material;
			m.renderingGroupId = WORLD_GROUP;
			m.isPickable = false;
			m.doNotSyncBoundingInfo = true;
			m.thinInstanceSetBuffer('matrix', buffer, 16, false);
			if (tints) m.thinInstanceSetBuffer('tint', tints, 4, false);
			if (chars) m.thinInstanceSetBuffer('burnt', chars, 1, false);
			m.thinInstanceCount = 0;
			m.setEnabled(false);
			return m;
		});
		const group: Group = {
			item,
			reach,
			near,
			meshes,
			fixed,
			buffer,
			tints,
			chars,
			count: 0,
			sphere: sphereOf(meshes),
			spheres: new Float32Array(Math.max(1, fixed.length) * 4)
		};
		this.groups.push(group);
		// A mesh's own bounds are one item at the origin: each camera asks the instances instead.
		for (const m of meshes) {
			const seen = (planes: Plane[]) =>
				!group.sphere || anySeen(group.spheres, group.count, planes, m.getWorldMatrix());
			m.isInFrustum = seen;
			for (const sub of m.subMeshes) sub.isInFrustum = () => true;
		}
		if (options.lazy) noShadow(meshes, options.shadow, options.shadowNote);
	}

	/**
	 * Makes the next group `placements` need and the set has not made yet (#3162):
	 * one kit item a call, in the order `replace` would. False once none is left:
	 * then `replace` with the same list makes nothing. Only a `lazy` set has any.
	 */
	makeNext(placements: readonly Placement[]): boolean {
		const wanted = new Set(placements.map((p) => p.item));
		for (const [item, plans] of this.waiting) {
			if (!wanted.has(item)) continue;
			this.waiting.delete(item);
			const fixed = placements.filter((p) => p.item === item);
			for (const p of plans) this.addGroup(p, fixed);
			return true;
		}
		return false;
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
		// In the order the set was given them, whatever order the floor lists them in.
		for (const [item, plans] of this.waiting) {
			const fixed = byItem.get(item);
			if (!fixed) continue;
			this.waiting.delete(item);
			for (const p of plans) this.addGroup(p, fixed);
		}
		for (const g of this.groups) {
			g.fixed = byItem.get(g.item) ?? [];
			if (g.fixed.length * 16 > g.buffer.length) {
				g.buffer = new Float32Array(g.fixed.length * 2 * 16);
				g.spheres = new Float32Array(g.fixed.length * 2 * 4);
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
		for (const c of this.casters) {
			c.fixed = byItem.get(c.item) ?? [];
			if (c.fixed.length * 16 > c.buffer.length) {
				c.buffer = new Float32Array(c.fixed.length * 2 * 16);
				for (const m of c.meshes) m.thinInstanceSetBuffer('matrix', c.buffer, 16, false);
				c.sentCount = -1;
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

	/** Car hop (#2404): drawn instances only, after the poser; the casters stand still. None set, no change. */
	setNudge(nudge: Nudge | null): void {
		this.nudge = nudge;
	}

	/** The placement this set's casters leave out (#2766): the driven car, which casts in its own fine map. */
	setCastAside(p: Placement | null): void {
		this.aside = p;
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
		const nudge = this.nudge;
		for (const g of this.groups) {
			if (only && !only.has(g.item)) continue;
			let n = 0;
			const r2 = (g.reach + this.slack) ** 2;
			// A stand-in fades in from 0.85 of the near reach; inside that, skip it.
			const n2 = Math.max(0, g.near * 0.85 - this.slack) ** 2;
			for (const p of g.fixed) {
				if (!gathers(poser, hider, p, g.buffer, n, eye, r2, n2)) continue;
				nudge?.(p, g.buffer, n);
				if (g.tints) {
					g.tints.set(this.tinter?.(p) ?? carTint(p), n * 4);
					// Below zero, a car left for years (#2893): rusted, its hazards dead.
					g.tints[n * 4 + 3] = p.left ? -1 : hazard ? hazard(p) : 0;
				}
				if (g.chars) g.chars[n] = charrer ? charrer(p) : 0;
				n++;
			}
			g.count = n;
			if (g.sphere) placeSpheres(g.sphere, g.buffer, n, g.spheres);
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
			if (only && !only.has(c.item)) continue;
			let n = 0;
			const r2 = (c.reach + GATHER_SLACK) ** 2;
			for (const p of c.fixed) {
				if (p !== this.aside && gathers(poser, hider, p, c.buffer, n, eye, r2, 0)) n++;
			}
			const changed = n !== c.sentCount || !sameMatrices(c.buffer, c.sent, n * 16);
			if (changed) {
				if (c.sent.length < n * 16) c.sent = new Float32Array(c.buffer.length);
				c.sent.set(c.buffer.subarray(0, n * 16));
				c.sentCount = n;
			}
			for (const m of c.meshes) {
				m.thinInstanceCount = n;
				if (n > 0 && changed) m.thinInstanceBufferUpdated('matrix');
				m.setEnabled(n > 0);
			}
		}
	}

	/** Every material's eye, for the ink's fade, the haze and the reach. */
	setEye(eye: Vector3): void {
		this.eye.copyFrom(eye);
		for (const m of this.materials.keys()) m.setVector3('eye', eye);
	}

	/** Every mesh the set draws with (#1747: the strike's Destroid, drawn through the hatch's portal). */
	meshes(): Mesh[] {
		return this.groups.flatMap((g) => g.meshes);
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
		for (const [m, count] of this.materials) releaseMaterial(m.getScene(), m, count);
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

export function shareMesh(source: Mesh, name: string, parent: Mesh | null): Mesh {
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
/** The coplanar rule's kind for each of core's kit overlays (#1515). */
const OVERLAY_OF: Record<'floor' | 'flat' | 'none', OverlayKind | null> = {
	floor: 'kitFloor',
	flat: 'kitFlat',
	none: null
};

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
	glass: boolean,
	carRoof: boolean,
	overlay: OverlayKind | null = null,
	warmLamp = false,
	day: DayMap | null = null,
	rust = false
): ShaderMaterial {
	let lookId = lookIds.get(look);
	if (lookId === undefined) lookIds.set(look, (lookId = nextLook++));
	const key = `${map.uniqueId}|${lookId}|${reach}|${near}|${+slotTint}|${+shaded}|${+charred}|${+glass}|${+carRoof}|${overlay ?? ''}|${+warmLamp}|${+rust}|${day?.id ?? ''}`;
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
			glass,
			carRoof,
			warmLamp,
			day,
			rust
		);
		// Floor tiles and paper-thin pieces in front of what they lie on, at any range (#1515).
		if (overlay) coplanar(material, overlay);
		shared = { material, users: 0 };
		byKey.set(key, shared);
		sharedByMaterial.set(material, { key, shared });
	}
	shared.users++;
	return shared.material;
}

/** Releases `count` claims on a shared prop material: disposed with the last (#3686). */
function releaseMaterial(scene: Scene, material: ShaderMaterial, count = 1): void {
	const entry = sharedByMaterial.get(material);
	if (!entry) {
		material.dispose();
		return;
	}
	if ((entry.shared.users -= count) > 0) return;
	sharedMaterials.get(scene)?.delete(entry.key);
	sharedByMaterial.delete(material);
	material.dispose();
}
