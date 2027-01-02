// Macross City (#216): the shell the interior biome stands on, drawn from a
// seeded layout (core/city/layout) as a dozen merged tiles in one cel shader,
// the hold around it, lane paint, shop lettering and the window wall's glass.
// Loaded only for `?biome=city` (main.ts imports this module on demand), so
// the space boot path never pays for it.
//
// The window wall is a gap in the hold with a faint pane over it: the sky,
// Earth and the battle draw in the backdrop group before the world
// (render/groups.ts), so through the glass the fight goes on, unchanged.
import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { Color3, Vector2, Vector3, Vector4 } from '@babylonjs/core/Maths/math';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import {
	CITY,
	ROOF_LABELS,
	SIGN_LABELS,
	WHITE_DRAGON,
	type CityLayout,
	type Sign
} from '../../core/city/layout';
import { levelsOf, TRACKS } from '../../core/city/levels';
import { localeOf } from '../../core/world/locale';
import { NO_HOLDS, tramState } from '../../core/city/trams';
import { doorCutBox } from '../../core/city/doorCut';
import { swapWhenReady } from '../readySwap';
import { relist } from '../lightOrder';
import { warmShader } from '../warmShader';
import { createSeeMask, SEE_CELL, SEE_INWARD, type SeeMask } from '../../core/city/seeMask';
import type { ShipHit } from '../../core/city/shipHits';
import { WORLD_GROUP } from '../groups';
import { ASPHALT_SIZE, asphaltTexels } from './asphalt';
import { CREEPER_DEFINE, HIVE_DEFINE, LAND_DEFINE } from './land';
import { OLD_ROAD_SIZE, oldPaved, oldRoadDefine, oldRoadTexels, oldStreets } from './oldRoad';
import { createBeacons } from './beacons';
import type { Beacon } from './build';
import { buildCity, SIGN_DEPTH, SIGN_INKS } from './build';
import { LEAF_SLIDE, trainGeometry } from './trains';
import { Geo, rgb } from './geometry';
import {
	cityFragment,
	CITY_VERTEX,
	GLASS_FRAGMENT,
	SIGN_FRAGMENT,
	SIMPLE_VERTEX,
	TRAIN_GLASS_FRAGMENT
} from './shader';
import { rigOf } from './shadowRig';
import { coverMaterial, coverOptions } from './cover';
import type { DayMap } from './daylightView';
import { SHADOW_SAMPLERS, SHADOW_UNIFORMS } from './shadowShader';
import type { CityLook } from './looks';
import { coplanar } from '../coplanar';
import { IndexEditor } from './indexEditor';
import { fitAspect, letter, onSignFonts, signFace, signWords, type LetteredQuad } from './signText';
import { casting, castShadow, noShadow } from '../shadowPolicy';
import { roughDefines } from './roughness';
import { sheenDefines } from './sheen';
import { roofLights, WARM_DEFINE, warmthOf } from './cityLights';

export interface CityView {
	readonly meshes: readonly Mesh[];
	/** What the city costs: triangles and meshes (one draw call each when in view). */
	readonly stats: { readonly triangles: number; readonly meshes: number };
	/**
	 * Opens one street door in the facades (#222) while the pilot is at it, so
	 * the doorway shows the lobby beyond; null closes it. The cut is its own
	 * shader variant, swapped in only then: the city draws as ever otherwise.
	 */
	door?(door: DoorCut | null): void;
	/**
	 * Opens up to DOOR_CUTS street doors at once (#410), the first first; none
	 * closes them all. `door` is this with one.
	 */
	doors?(doors: readonly DoorCut[]): void;
	/**
	 * The hold's wall cut out in each way in through it (#1398): the end
	 * wall's doorway and every raid's hole, where the space diorama's box
	 * stands behind (render/arrival/space). Up to BREACH_CUTS; none puts the
	 * wall back whole. Only the hold's own mesh draws the cut.
	 */
	breaches?(cuts: readonly BreachCut[]): void;
	/** Building destruction (#454): the city drawn with each building's rubble ready to swap in. */
	readonly ruins?: CityRuins;
	/**
	 * Every building inside (#629): the windows of these buildings left clear,
	 * for their rooms drawn behind. Only with `see` on; absent otherwise.
	 */
	seeInto?(ids: ReadonlySet<number>): void;
	/**
	 * The plan `seeInto` marks, as the shader reads it (#651): for the broken
	 * glass, whose holes open onto the same rooms. Only with `see` on.
	 */
	readonly seen?: { readonly texture: RawTexture; readonly rect: Vector4 };
	/**
	 * A hit on the hull outside (#743, core/city/shipHits): the ceiling's bay
	 * lights blink in a ripple from it. Null, or a hit over, puts them back.
	 */
	shipHit?(hit: ShipHit | null): void;
	/**
	 * The trams' time (#932, #1016): from this frame each train is drawn where
	 * the run puts it `seconds` in, its doors held `holds` (ms, one per track, none when omitted,
	 * core/city/trams), so a pilot in a car stands in the car drawn. Their own
	 * clock runs on from there between calls (and slows with MIA, #460).
	 */
	tramAt?(seconds: number, holds?: readonly [number, number]): void;
	/** Each train's state as drawn this frame (#1016), by track; empty with no tram. For the sound and the checks. */
	readonly trams?: () => readonly import('../../core/city/trams').TramState[];
}

/** A building sinking (#581): drawn on a mesh of its own, moved as it goes down. */
export interface SinkingBuilding {
	/** Puts it (dx, dy, dz) m from where it stood. */
	move(dx: number, dy: number, dz: number): void;
}

/** The shell's side of a building coming down (#454). */
export interface CityRuins {
	/**
	 * A building starts to come down (#581): its triangles leave the tiles,
	 * with its dressing, awnings, boards, signs and beacons, and it is drawn
	 * on a mesh of its own for `move` to shake and sink, until `fell`. The
	 * frame draws no more than before: what the mesh draws, the tiles do not.
	 */
	sink(id: number): SinkingBuilding | null;
	/** Swaps a building for its rubble, inside its own triangles, and takes its dressing, awnings, boards, signs and beacons with it. */
	fell(id: number): void;
	/** A new run: every building stands again. */
	reset(): void;
	/**
	 * Triangles a building's rubble leaves unspent of all it drew (#1291): the
	 * room for the facade relief's debris on its heap, so the swap never costs more.
	 */
	debrisRoom?(id: number): number;
}

/** How many street doors the facade can stand open at once (#410). */
export const DOOR_CUTS = 4;

/** How many ways in the hold's wall can be cut out in at once (#1398): the doors and a raid's holes. */
export const BREACH_CUTS = 8;

/** A way in through the hold's wall (#1398): its centre on the wall, the unit across it (x, z), half across and up. */
export interface BreachCut {
	readonly centre: { readonly x: number; readonly y: number; readonly z: number };
	readonly across: { readonly x: number; readonly z: number };
	readonly u: number;
	readonly v: number;
}

/** A breach cut's reach through the wall's plane, metres each side: the wall's face and no more. */
const BREACH_CUT_DEPTH = 0.5;

/** A street door on the facade plane: its two sides, its outward normal, its heights. */
export interface DoorCut {
	readonly a: readonly [number, number];
	readonly b: readonly [number, number];
	readonly out: readonly [number, number];
	readonly y0: number;
	readonly y1: number;
}

export interface CityOptions {
	readonly lowPower: boolean;
	readonly look: CityLook;
	/** Building destruction (#454, standard since #619): off, the city is drawn as ever. */
	readonly ruins?: boolean;
	/** Every building inside (#629): windows that can be seen through. Off, the city is drawn as ever. */
	readonly see?: boolean;
	/** The hold dressed as a ship's inside (#670): standard; false with `?holddress=off`. */
	readonly holdDress?: boolean;
	/** A door where each bridge meets a building (#866): standard; false with `?bridgedoors=off`. */
	readonly bridgeDoors?: boolean;
	/** Closed doors where the roads meet the hold's walls (#863): standard; false with `?enddoors=off`. */
	readonly endDoors?: boolean;
}

const uniforms = [
	'world',
	'viewProjection',
	'eye',
	'key',
	'haze',
	'hazeRange',
	'ink',
	'bands',
	'glassTint',
	'curtainTint',
	'tram',
	'pixel',
	'clock',
	'shipHit',
	'atmos'
];

/** The `atmos` uniform (shader.ts ATMOS_DECL, #2248): all zero without the look's atmosphere. */
function atmosOf(look: CityLook): Vector4 {
	const a = look.atmosphere;
	return a ? new Vector4(a.fog, a.fogHeight, a.lampGlow, 0) : new Vector4(0, 1, 0, 0);
}

/** One asphalt texture a scene, made in code (asphalt.ts): every city material shares it. */
const asphaltOf = new WeakMap<Scene, RawTexture>();
function asphaltTexture(scene: Scene): RawTexture {
	let texture = asphaltOf.get(scene);
	if (texture) return texture;
	texture = roadTexture(scene, 'City asphalt', asphaltTexels(), ASPHALT_SIZE);
	asphaltOf.set(scene, texture);
	return texture;
}

/** A road's texture from its texels: tiling, mipmapped, and sharp at a slant. */
function roadTexture(scene: Scene, name: string, texels: Uint8Array, size: number): RawTexture {
	const texture = new RawTexture(
		texels,
		size,
		size,
		Constants.TEXTUREFORMAT_RGBA,
		scene,
		true,
		false,
		Texture.TRILINEAR_SAMPLINGMODE
	);
	texture.name = name;
	texture.wrapU = texture.wrapV = Texture.WRAP_ADDRESSMODE;
	// Read at a slant down every street: anisotropy keeps it from blurring or crawling.
	texture.anisotropicFilteringLevel = 8;
	return texture;
}

/**
 * The city's cel material. `shaded` (the street's, not an interior's) takes the
 * shadows and contact bands when City shadows is on (#334, shadowRig.ts).
 */
export function cityMaterial(
	scene: Scene,
	name: string,
	look: CityLook,
	{
		hole = false,
		cuts = DOOR_CUTS,
		shaded = false,
		see = null,
		day = null,
		old = null,
		creepers = false
	}: {
		hole?: boolean;
		cuts?: number;
		shaded?: boolean;
		see?: SeePlan | null;
		/** The daylight it is seen by (#2892): an abandoned house's rooms. */
		day?: DayMap | null;
		/** The ground of a place left for years (#2893): its streets, broken (oldRoad.ts). */
		old?: CityLayout | null;
		/** Creepers up its walls (#2891, land.ts): an overgrown town's. */
		creepers?: boolean;
	} = {}
): ShaderMaterial {
	const rig = shaded ? rigOf(scene) : null;
	const mode = rig?.mode ?? 'off';
	// A low sun (#2890) colours what no shadow map covers: a room.
	const lowSun = mode === 'full' ? undefined : look.sun;
	// The street's takes the covered spaces (#1085, cover.ts); an interior's never.
	const cover = shaded ? coverOptions(scene) : { defines: [], uniforms: [] };
	const m = new ShaderMaterial(
		name,
		scene,
		{ vertexSource: CITY_VERTEX, fragmentSource: cityFragment(mode) },
		{
			attributes: ['position', 'normal', 'color', 'uv', 'uv2', 'face'],
			uniforms: [
				...(hole ? [...uniforms, 'holes', 'holeAxes'] : uniforms),
				...(mode === 'off' ? [] : SHADOW_UNIFORMS),
				...cover.uniforms,
				...(lowSun ? ['sunTone', 'sunShade'] : []),
				...(see ? ['seeRect'] : []),
				...(day?.uniforms ?? []),
				...(old ? ['oldStreets', 'oldPaved'] : []),
				...(old?.land ? ['stormRise'] : []),
				...(old?.hive ? ['hiveAt'] : []),
				...(look.lights ? ['warmth'] : [])
			],
			samplers: [
				...(mode === 'off'
					? ['asphalt']
					: mode === 'contact'
						? ['asphalt', 'contact']
						: ['asphalt', 'contact', ...SHADOW_SAMPLERS]),
				...(see ? ['seeMask'] : []),
				...(day?.samplers ?? []),
				...(old ? ['oldRoad'] : [])
			],
			defines: [
				...cover.defines,
				...(old ? [oldRoadDefine(old.streets.length)] : []),
				...(old?.land ? [LAND_DEFINE] : []),
				...(old?.hive ? [HIVE_DEFINE] : []),
				...(creepers ? [CREEPER_DEFINE] : []),
				...(lowSun ? ['#define LOW_SUN'] : []),
				...(hole ? ['#define HOLE', `#define HOLES ${cuts}`] : []),
				...(see ? ['#define SEE', `#define SEE_INWARD ${SEE_INWARD.toFixed(2)}`] : []),
				// `?glassfix=off` (#933): the facades' glass open to their far corners, as before.
				...(look.openEnds ? ['#define GLASS_OPEN_ENDS'] : []),
				// City outlines and Glass and metal glints (#2249).
				...sheenDefines(look),
				...(look.lights ? [WARM_DEFINE] : []),
				// Rough and smooth patches on the street's asphalt and concrete (#2444).
				...(shaded ? roughDefines(look.rough) : []),
				...(day?.defines ?? [])
			]
		}
	);
	if (see) {
		m.setTexture('seeMask', see.texture);
		m.setVector4('seeRect', see.rect);
	}
	day?.bind(m);
	if (old) {
		m.setArray4('oldStreets', oldStreets(old));
		m.setArray2('oldPaved', oldPaved(old));
		if (old.hive) m.setVector2('hiveAt', new Vector2(old.hive.x, old.hive.z));
		// The place's own, so it goes with the material that draws it.
		const road = roadTexture(scene, 'Old road', oldRoadTexels(), OLD_ROAD_SIZE);
		m.setTexture('oldRoad', road);
		m.onDisposeObservable.addOnce(() => road.dispose());
	}
	rig?.receive(m, 'city');
	if (shaded) coverMaterial(scene, m);
	m.setTexture('asphalt', asphaltTexture(scene));
	if (lowSun) {
		m.setVector3('sunTone', new Vector3(...lowSun.lit));
		m.setVector3('sunShade', new Vector3(...lowSun.shade));
	}
	m.setVector3('key', new Vector3(...look.key).normalize());
	m.setVector3('haze', new Vector3(...look.haze));
	m.setVector3('hazeRange', new Vector3(...look.hazeRange));
	m.setVector3('ink', new Vector3(look.ink, look.inkWidth, look.inkFade));
	m.setVector3('bands', new Vector3(...look.bands));
	m.setVector3('glassTint', new Vector3(...look.glass));
	m.setVector3('curtainTint', new Vector3(...look.curtain));
	m.setFloat('tram', 0);
	m.setFloat('pixel', 0.0015);
	m.setFloat('clock', 0);
	m.setVector4('shipHit', new Vector4(0, 0, 0, 0));
	m.setVector4('atmos', atmosOf(look));
	if (look.lights) m.setVector3('warmth', new Vector3(...warmthOf(look.lights)));
	return m;
}

/** Every building inside (#629): the plan of the lots seen into, on the GPU. */
interface SeePlan {
	readonly mask: SeeMask;
	readonly texture: RawTexture;
	readonly rect: Vector4;
}

function seePlan(scene: Scene, layout: CityLayout): SeePlan {
	const mask = createSeeMask(layout);
	const texture = new RawTexture(
		mask.data,
		mask.width,
		mask.height,
		Constants.TEXTUREFORMAT_LUMINANCE,
		scene,
		false,
		false,
		Texture.NEAREST_SAMPLINGMODE
	);
	texture.name = 'City windows seen into';
	texture.wrapU = texture.wrapV = Texture.CLAMP_ADDRESSMODE;
	const rect = new Vector4(
		mask.x0,
		mask.z0,
		1 / (mask.width * SEE_CELL),
		1 / (mask.height * SEE_CELL)
	);
	return { mask, texture, rect };
}

/**
 * Whether a geometry has anything to draw (#1384). A mesh made from none is a
 * draw call for nothing and Babylon warns 'Setting vertex data kind position
 * with an empty array': build no mesh for it.
 */
export const hasGeometry = (geo: Geo): boolean =>
	geo.positions.length > 0 && geo.indices.length > 0;

/** The buffers `toMesh` gives a mesh: what the city's shader is compiled for. */
const CITY_KINDS = ['position', 'normal', 'uv', 'uv2', 'color', 'face'] as const;

export function toMesh(
	geo: Geo,
	name: string,
	scene: Scene,
	editable = false,
	/** Its faces' patterns rewritten in place later (#626, the ceiling lights): a dynamic face buffer. */
	liveFaces = false
): Mesh {
	const steps = toMeshSteps(geo, name, scene, editable, liveFaces);
	for (;;) {
		const r = steps.next();
		if (r.done) return r.value;
	}
}

/**
 * `toMesh` a buffer a `next()` (#2704), so a building's inside is not handed to
 * the GPU in one frame. The mesh is off until it is whole; given up on
 * (`return()`) or thrown out of half way, it is disposed.
 */
export function* toMeshSteps(
	geo: Geo,
	name: string,
	scene: Scene,
	editable = false,
	liveFaces = false
): Generator<void, Mesh, void> {
	const mesh = new Mesh(name, scene);
	mesh.setEnabled(false);
	let whole = false;
	try {
		mesh.setVerticesData('position', geo.positions);
		yield;
		mesh.setVerticesData('normal', geo.normals);
		yield;
		mesh.setVerticesData('uv', geo.uvs);
		yield;
		mesh.setVerticesData('uv2', geo.uv2s);
		yield;
		mesh.setVerticesData('color', geo.colors, false, 4);
		yield;
		// Its triangles rewritten in place later (#454, IndexEditor): a dynamic index buffer.
		mesh.setIndices(geo.indices, editable ? geo.vertexCount : null, editable);
		yield;
		if (geo.faces.length) mesh.setVerticesData('face', geo.faces, liveFaces, 4);
		// On the GPU now: let go of the CPU copies. Babylon keeps a non-updatable
		// buffer's data for life otherwise, tens of megabytes for a whole city.
		mesh.geometry?.clearCachedData();
		mesh.renderingGroupId = WORLD_GROUP;
		mesh.isPickable = false;
		mesh.freezeWorldMatrix();
		mesh.doNotSyncBoundingInfo = true;
		mesh.setEnabled(true);
		whole = true;
		return mesh;
	} finally {
		if (!whole) mesh.dispose();
	}
}

/** Whether a red warning light stands over this building's lot. */
const redLit = (b: CityLayout['buildings'][number], beacons: readonly Beacon[]): boolean =>
	beacons.some((l) => l.x >= b.lot.x0 && l.x <= b.lot.x1 && l.z >= b.lot.z0 && l.z <= b.lot.z1);

export function createCity(
	scene: Scene,
	layout: CityLayout,
	{
		lowPower,
		look,
		ruins: withRuins = false,
		see: seeOn = false,
		holdDress: dressed = true,
		bridgeDoors = true,
		endDoors = true
	}: CityOptions
): CityView {
	const geometry = buildCity(layout, {
		lowPower,
		palette: look.palette,
		ruins: withRuins,
		holdDress: dressed,
		bridgeDoors,
		endDoors
	});
	const see = seeOn ? seePlan(scene, layout) : null;
	const creepers = !!layout.land;
	const material = cityMaterial(scene, 'City', look, { shaded: true, see, creepers });
	const paint = cityMaterial(scene, 'City paint', look, { shaded: true });
	// Lane paint lies on the road: pulled forward in depth instead of lifted off it.
	coplanar(paint, 'lanePaint');
	// Daylight for the PBR fighter, which the space lights leave dark in here.
	// Only the world in here: not the backdrop seen through the window.
	const lit = scene.meshes.filter((m) => m.renderingGroupId === WORLD_GROUP);
	const daylight = new HemisphericLight('City daylight', new Vector3(0.2, 1, 0.1), scene);
	daylight.intensity = look.daylight;
	daylight.diffuse = new Color3(1, 0.98, 0.94);
	daylight.groundColor = new Color3(0.45, 0.47, 0.5);
	daylight.specular = Color3.Black();
	const meshes: Mesh[] = [];
	const tiles: Mesh[] = [];
	// Building destruction (#454): each tile's triangles, to rewrite as buildings fall.
	const editors = new Map<number, IndexEditor>();
	geometry.tiles.forEach((tile, i) => {
		if (!tile.indices.length) return;
		const mesh = toMesh(tile, `City tile ${i}`, scene, withRuins);
		mesh.material = material;
		meshes.push(mesh);
		tiles.push(mesh);
		// Its buildings cast through their shadow hulls (shadowHull.ts, #1650).
		casting([mesh]);
		if (withRuins) editors.set(i, new IndexEditor(mesh, tile.indices));
	});
	// The door cut (#222): made with the city and compiled behind the card, not at the
	// first door, where a browser that links as it is asked stood still for it (#3026).
	const holed = cityMaterial(scene, 'City, a door open', look, {
		hole: true,
		shaded: true,
		see,
		creepers
	});
	warmShader(scene, holed, { kinds: CITY_KINDS });
	// And the uncut one kept: where only the tiles wear it, as on Earth, an open door leaves
	// it unused, Babylon drops it, and the next building to sink compiles it again mid-play (#3562).
	warmShader(scene, material, { kinds: CITY_KINDS });
	let cut = false;
	const holeData: number[] = new Array<number>(DOOR_CUTS * 4).fill(0);
	const axesData: number[] = new Array<number>(DOOR_CUTS * 4).fill(0);
	const hold = toMesh(geometry.hold, 'City hold', scene);
	// A place left for years has its streets drawn broken (#2893): the ground's own material, and only there.
	const plate = localeOf(layout).abandoned
		? cityMaterial(scene, 'City ground, old road', look, { shaded: true, old: layout })
		: material;
	hold.material = plate;
	// The ways in cut through its wall (#1398): only a city entered through them asks for any.
	let holdCut: ShaderMaterial | null = null;
	// Whether the hold should wear it: put on once compiled (#2458, render/readySwap).
	let holdCutWanted = false;
	// Whether a frame has drawn the city yet.
	let drawn = false;
	// The hold encloses the camera: never culled.
	hold.alwaysSelectAsActiveMesh = true;
	// The hold's walls and roof stand for the horizon round the city, and enclose the sun's whole square (#1650).
	noShadow([hold], 'sky');
	meshes.push(hold);
	// None where every street's paint has worn away (#2893).
	if (hasGeometry(geometry.markings)) {
		const lanes = toMesh(geometry.markings, 'City lanes', scene);
		lanes.material = paint;
		noShadow([lanes], 'ground');
		meshes.push(lanes);
	}

	// Only a place with a window wall has a pane in it (#2808).
	if (localeOf(layout).windowDepth > 0) meshes.push(windowGlass(scene, layout, look));
	const lettered: number[] = [];
	const signs = signMesh(scene, geometry.signs, look, lettered, withRuins);
	if (signs) meshes.push(signs);
	// City lights (#2443): amber lights on the lower roofs, drawn with the red ones, gone with their building.
	const amber = look.lights
		? roofLights(
				layout.buildings,
				look.lights,
				new Set(layout.buildings.flatMap((b, i) => (redLit(b, geometry.beacons) ? [i] : [])))
			)
		: [];
	const roofed = {
		...geometry,
		beacons: [...geometry.beacons, ...amber.map((l) => ({ ...l, phase: 0, amber: true }))],
		beaconOwners: [...(geometry.beaconOwners ?? []), ...amber.map((l) => l.owner)]
	};
	const beacons = createBeacons(scene, roofed.beacons);
	if (beacons) meshes.push(beacons.mesh);
	const ruins = withRuins
		? cityRuins(roofed, editors, signs, lettered, beacons?.mesh ?? null, (geo, id) => {
				const mesh = toMesh(geo, `City building ${id}, sinking`, scene);
				mesh.material = material;
				// Its hull stops casting as it falls (#454): the sinking body casts instead (#1650).
				castShadow(scene, [mesh]);
				return mesh;
			})
		: undefined;

	daylight.includedOnlyMeshes = [...lit, ...meshes];
	// The craft among them has drawn without it (#3027).
	relist(daylight);
	const signMaterial = (signs?.material as ShaderMaterial | undefined) ?? null;
	// The eye uniform follows the camera, for the ink's fade and the haze.
	const eye = new Vector3();
	// A hit on the hull outside (#743): none until one lands.
	const shipHitNow = new Vector4(0, 0, 0, 0);
	// The trams' trains (#297, #1016) run on the frame clock: each its own meshes.
	const line = levelsOf(layout).tram;
	const trains = line ? createTrains(scene, line, material, look) : null;
	if (trains) meshes.push(...trains.meshes);
	let seconds = 0;
	// The trains' own time (#932): the run's when it gives it, running on between.
	let tramSeconds = 0;
	let tramSet: number | null = null;
	let tramHolds: readonly [number, number] = NO_HOLDS;
	let tramStates: import('../../core/city/trams').TramState[] = [];
	scene.onBeforeRenderObservable.add(() => {
		const dt = Math.min(scene.getEngine().getDeltaTime(), 250) / 1000;
		seconds += dt;
		tramSeconds = tramSet ?? tramSeconds + dt;
		tramSet = null;
		if (line && trains) {
			tramStates = TRACKS.map((k) => tramState(line, k, tramSeconds, tramHolds[k]));
			trains.place(tramStates);
		}
		beacons?.setTime(seconds);
		const camera = scene.activeCamera;
		if (!camera) return;
		eye.copyFrom(camera.globalPosition);
		material.setVector3('eye', eye);
		if (plate !== material) plate.setVector3('eye', eye);
		holed.setVector3('eye', eye);
		holdCut?.setVector3('eye', eye);
		paint.setVector3('eye', eye);
		signMaterial?.setVector3('eye', eye);
		beacons?.setEye(eye);
		// Metres a pixel spans per metre of distance, for the plated walls (shader.ts).
		const pixel = (2 * Math.tan(camera.fov / 2)) / Math.max(scene.getEngine().getRenderHeight(), 1);
		material.setFloat('pixel', pixel);
		if (plate !== material) plate.setFloat('pixel', pixel);
		holed.setFloat('pixel', pixel);
		holdCut?.setFloat('pixel', pixel);
		if (holdCutWanted && holdCut) swapWhenReady([hold], holdCut);
		drawn = true;
	});

	const triangles = meshes.reduce((n, m) => n + m.getTotalIndices() / 3, 0);
	return {
		meshes,
		stats: { triangles, meshes: meshes.length },
		door(door) {
			doors(door ? [door] : []);
		},
		doors,
		breaches(cuts) {
			// Made at the first call, which is the load's, even with nothing to cut yet: a
			// raid's first hole then finds its shader compiled (#3026).
			if (!holdCut) {
				holdCut = cityMaterial(scene, 'City hold, its breaches cut', look, {
					hole: true,
					cuts: BREACH_CUTS,
					shaded: true,
					see
				});
				holdCut.setVector4('shipHit', shipHitNow);
				warmShader(scene, holdCut, { kinds: CITY_KINDS });
			}
			if (!cuts.length) {
				holdCutWanted = false;
				hold.material = plate;
				return;
			}
			const centres = new Array<number>(BREACH_CUTS * 4).fill(0);
			const axes = new Array<number>(BREACH_CUTS * 4).fill(0);
			// Past the limit keep the first (the doors') and the newest: the hole the raid is
			// looking at is the last one (#2559); the old ones' shutters are shut.
			const kept =
				cuts.length > BREACH_CUTS
					? [cuts[0]!, ...cuts.slice(cuts.length - (BREACH_CUTS - 1))]
					: cuts;
			kept.forEach((c, i) => {
				centres.splice(i * 4, 4, c.centre.x, c.centre.y, c.centre.z, c.u);
				axes.splice(i * 4, 4, c.across.x, c.across.z, c.v, BREACH_CUT_DEPTH);
			});
			holdCut.setArray4('holes', centres);
			holdCut.setArray4('holeAxes', axes);
			holdCutWanted = true;
			// Before the first frame (the doors' cut, at load) straight on: the load's
			// precompile and wait cover it. Mid-play (a raid's first hole) not before its
			// shader is compiled (#2458): the frame's check puts it on then.
			if (drawn) swapWhenReady([hold], holdCut);
			else hold.material = holdCut;
		},
		...(ruins ? { ruins } : {}),
		shipHit(hit) {
			shipHitNow.set(hit?.x ?? 0, hit?.z ?? 0, hit?.s ?? 0, hit?.seed ?? 0);
			material.setVector4('shipHit', shipHitNow);
			holed.setVector4('shipHit', shipHitNow);
			holdCut?.setVector4('shipHit', shipHitNow);
		},
		tramAt(at, holds) {
			tramSet = at;
			// No holds means none held (a new run starts without any): never keep last run's.
			tramHolds = holds ?? NO_HOLDS;
		},
		trams: () => tramStates,
		...(see
			? {
					seeInto(ids: ReadonlySet<number>) {
						if (see.mask.set(ids)) see.texture.update(see.mask.data);
					},
					seen: { texture: see.texture, rect: see.rect }
				}
			: {})
	};

	function doors(list: readonly DoorCut[]) {
		if (list.length) {
			holeData.fill(0);
			axesData.fill(0);
			list.slice(0, DOOR_CUTS).forEach((door, i) => {
				// A hair inside the doorway (#1250): the jambs, deck and lintel on its edges stay whole.
				const c = doorCutBox(door);
				holeData.splice(i * 4, 4, c.center[0], c.center[1], c.center[2], c.halfWidth);
				axesData.splice(i * 4, 4, c.along[0], c.along[1], c.halfHeight, c.halfDepth);
			});
			holed.setArray4('holes', holeData);
			holed.setArray4('holeAxes', axesData);
		}
		const want = list.length > 0;
		if (want === cut) return;
		// The cut's shader is compiled at the load (#3026). Were it not (no card, a kill
		// switch), the tiles keep the city's till it is: Babylon draws none meanwhile (#2458).
		// The foot stage calls this every frame, so the swap lands once it is.
		if (!swapWhenReady(tiles, want ? holed : material)) return;
		cut = want;
	}
}

/**
 * The trams' trains (#1016): each train's body (the city's material), its
 * island-side leaves in two meshes that slide apart, and its glass, all moved
 * along x each frame to where the clock puts it (`place`). Exported for its test
 * (tramCasters.test.ts, #1856).
 */
export function createTrains(
	scene: Scene,
	line: NonNullable<ReturnType<typeof levelsOf>['tram']>,
	material: ShaderMaterial,
	look: CityLook
): { meshes: Mesh[]; place(states: readonly { x: number; doors: number }[]): void } {
	const glass = new ShaderMaterial(
		'Tram glass',
		scene,
		{ vertexSource: SIMPLE_VERTEX, fragmentSource: TRAIN_GLASS_FRAGMENT },
		{
			attributes: ['position', 'uv', 'color'],
			uniforms: ['world', 'viewProjection', 'tint', 'alpha'],
			needAlphaBlending: true
		}
	);
	glass.setVector3('tint', new Vector3(...look.windowTint));
	glass.setFloat('alpha', 0.3);
	glass.alphaMode = Constants.ALPHA_COMBINE;
	glass.backFaceCulling = false;
	const moving = (mesh: Mesh) => {
		mesh.unfreezeWorldMatrix();
		// Its bounds follow it (#1856): toMesh pins them where the mesh was built, so the
		// shadow rig's square and nearest-first pick (worldCasters.ts) saw the train at x 0.
		mesh.doNotSyncBoundingInfo = false;
		// Wherever the train is, it is drawn: six meshes a train cost nothing to keep.
		mesh.alwaysSelectAsActiveMesh = true;
		return mesh;
	};
	const trains = TRACKS.map((k) => {
		const geo = trainGeometry(line, k);
		const body = moving(toMesh(geo.body, `Tram ${k}`, scene));
		body.material = material;
		const leaves = geo.leaves.map((g, i) => {
			const m = moving(toMesh(g, `Tram ${k} doors ${i ? '+' : '-'}`, scene));
			m.material = material;
			return m;
		});
		const pane = moving(toMesh(geo.glass, `Tram ${k} windows`, scene));
		pane.material = glass;
		noShadow([pane], 'glass');
		// The cars and their doors cast wherever they run (#1650).
		castShadow(scene, [body, ...leaves]);
		return { body, leaves, pane };
	});
	const slide = LEAF_SLIDE;
	return {
		meshes: trains.flatMap((t) => [t.body, ...t.leaves, t.pane]),
		place(states) {
			trains.forEach((t, k) => {
				const s = states[k];
				if (!s) return;
				t.body.position.x = s.x;
				t.pane.position.x = s.x;
				t.leaves[0]!.position.x = s.x - s.doors * slide;
				t.leaves[1]!.position.x = s.x + s.doors * slide;
			});
		}
	};
}

function windowGlass(scene: Scene, layout: CityLayout, look: CityLook): Mesh {
	const g = new Geo();
	const ww = layout.windowWall;
	const x = ww.x - 3;
	// Faces the city (-x).
	g.quad(
		[x, ww.sill, CITY.z1],
		[x, ww.sill, CITY.z0],
		[x, CITY.ceiling, CITY.z0],
		[x, CITY.ceiling, CITY.z1],
		{
			color: [1, 1, 1],
			pattern: 0
		}
	);
	const mesh = toMesh(g, 'City window glass', scene);
	const m = new ShaderMaterial(
		'City window glass',
		scene,
		{ vertexSource: SIMPLE_VERTEX, fragmentSource: GLASS_FRAGMENT },
		{
			attributes: ['position', 'uv', 'color'],
			uniforms: ['world', 'viewProjection', 'tint', 'alpha'],
			needAlphaBlending: true
		}
	);
	m.setVector3('tint', new Vector3(...look.windowTint));
	m.setFloat('alpha', look.windowAlpha);
	m.alphaMode = Constants.ALPHA_COMBINE;
	m.backFaceCulling = false;
	mesh.material = m;
	mesh.alwaysSelectAsActiveMesh = true;
	return mesh;
}

/** Atlas cells: one label each, white letters on clear. */
const ATLAS_W = 1024;
const ATLAS_H = 512;
const CELL_W = 256;
const CELL_H = 64;
const LABELS: readonly string[] = [...new Set([...SIGN_LABELS, WHITE_DRAGON, ...ROOF_LABELS])];

function signAtlas(scene: Scene): DynamicTexture {
	const texture = new DynamicTexture(
		'City signs',
		{ width: ATLAS_W, height: ATLAS_H },
		scene,
		true
	);
	const ctx = texture.getContext() as unknown as CanvasRenderingContext2D;
	const draw = () => {
		drawSignAtlas(ctx);
		texture.update(true);
	};
	draw();
	// Drawn again in the signs' own faces when they arrive (signText.ts).
	onSignFonts(draw);
	texture.hasAlpha = true;
	return texture;
}

/** The city signs' atlas: each label in its own face, white on clear, centred in its cell (signText.ts). */
export function drawSignAtlas(ctx: CanvasRenderingContext2D): void {
	ctx.clearRect(0, 0, ATLAS_W, ATLAS_H);
	LABELS.forEach((label, i) => {
		const face = signFace(label);
		letter(
			ctx,
			signWords(label, face),
			face,
			{
				cx: (i % 4) * CELL_W + CELL_W / 2,
				cy: Math.floor(i / 4) * CELL_H + CELL_H / 2,
				w: CELL_W - 20,
				h: CELL_H - 12
			},
			{ fill: '#ffffff' }
		);
	});
}

/**
 * Where a sign's lettering sits on its board (#995): the cell's own 4:1,
 * fitted inside the board's face and centred, so a long low board never
 * stretches its letters wide.
 */
export function signLettering(s: Pick<Sign, 'width' | 'height'>): { w: number; h: number } {
	return fitAspect(CELL_W / CELL_H, s.width * 0.92, s.height * 0.9);
}

/** Every city sign's lettered quad, for signText.test.ts. */
export function citySignQuads(signs: readonly Sign[]): LetteredQuad[] {
	return signs
		.filter((s) => LABELS.includes(s.label))
		.map((s) => {
			const { w, h } = signLettering(s);
			const kind = s.roof ? 'roof sign' : s.label === WHITE_DRAGON ? 'White Dragon' : 'shop sign';
			return { kind, label: s.label, w, h, cellW: CELL_W, cellH: CELL_H };
		});
}

/** The shell's side of building destruction (#454): which triangles go, and what takes their place. */
function cityRuins(
	geometry: ReturnType<typeof buildCity>,
	tiles: ReadonlyMap<number, IndexEditor>,
	signs: Mesh | null,
	lettered: readonly number[],
	beacons: Mesh | null,
	meshOf: (geo: Geo, id: number) => Mesh
): CityRuins {
	const ruins = geometry.ruins ?? [];
	// The buildings sinking now (#581), each on its own mesh.
	const sunk = new Map<number, Mesh>();
	const drop = (id: number) => {
		sunk.get(id)?.dispose();
		sunk.delete(id);
	};
	const quads = (mesh: Mesh | null, n: number) => {
		if (!mesh || !n) return null;
		const indices = new Uint32Array(n * 6);
		for (let i = 0; i < n; i++)
			indices.set(
				[0, 1, 2, 0, 2, 3].map((k) => i * 4 + k),
				i * 6
			);
		mesh.setIndices(indices, n * 4, true);
		mesh.geometry?.clearCachedData();
		return new IndexEditor(mesh, indices);
	};
	const signEdit = quads(signs, lettered.length);
	const beaconEdit = quads(beacons, geometry.beacons.length);
	const all = [...tiles.values(), signEdit, beaconEdit].filter((e) => e !== null);
	/** Its triangles out of the tiles, the body's `body` (its rubble, or none); its signs and beacons out too. */
	const write = (id: number, body: ArrayLike<number>) => {
		const r = ruins[id];
		if (!r) return;
		r.ranges.forEach((range, k) =>
			tiles.get(range.tile)?.write(range.start, range.count, k === 0 ? body : [])
		);
		lettered.forEach((sign, q) => {
			if (geometry.signOwners?.[sign] === id) signEdit?.write(q * 6, 6);
		});
		geometry.beaconOwners?.forEach((owner, q) => {
			if (owner === id) beaconEdit?.write(q * 6, 6);
		});
		for (const e of all) e.flush();
	};
	return {
		sink(id) {
			if (!ruins[id] || !geometry.sinking) return null;
			const geo = geometry.sinking(id);
			if (!geo.indices.length) return null;
			write(id, []);
			drop(id);
			const mesh = meshOf(geo, id);
			// It moves: its world matrix follows, and it is always drawn while it sinks.
			mesh.unfreezeWorldMatrix();
			mesh.alwaysSelectAsActiveMesh = true;
			sunk.set(id, mesh);
			return {
				move(dx, dy, dz) {
					mesh.position.set(dx, dy, dz);
				}
			};
		},
		fell(id) {
			const r = ruins[id];
			if (!r) return;
			write(id, r.rubble);
			drop(id);
		},
		debrisRoom(id) {
			const r = ruins[id];
			if (!r) return 0;
			const own = r.ranges.reduce((n, range) => n + range.count, 0);
			return Math.max(0, (own - r.rubble.length) / 3);
		},
		reset() {
			for (const id of [...sunk.keys()]) drop(id);
			for (const e of all) {
				e.restore();
				e.flush();
			}
		}
	};
}

function signMesh(
	scene: Scene,
	signs: CityLayout['signs'],
	look: CityLook,
	lettered: number[] = [],
	editable = false
): Mesh | null {
	// No canvas to letter them on (node, the tests): the boards still stand.
	const canvas = typeof document !== 'undefined' || typeof OffscreenCanvas !== 'undefined';
	if (!signs.length || !canvas) return null;
	const g = new Geo();
	for (const [k, s] of signs.entries()) {
		const i = LABELS.indexOf(s.label);
		if (i < 0) continue;
		lettered.push(k);
		const u0 = ((i % 4) * CELL_W) / ATLAS_W;
		const u1 = u0 + CELL_W / ATLAS_W;
		// DynamicTexture is flipped: row 0 is the top of the canvas.
		const v1 = 1 - (Math.floor(i / 4) * CELL_H) / ATLAS_H;
		const v0 = v1 - CELL_H / ATLAS_H;
		// Lettering at the cell's own 4:1, as large as the board holds, centred (#995).
		const { w, h } = signLettering(s);
		const z = SIGN_DEPTH + 0.06;
		const y = s.height / 2;
		g.place = { x: s.x, y: s.y, z: s.z, yaw: s.yaw, size: 1 };
		g.quad(
			[w / 2, y - h / 2, z],
			[-w / 2, y - h / 2, z],
			[-w / 2, y + h / 2, z],
			[w / 2, y + h / 2, z],
			{
				color: rgb(SIGN_INKS[s.style] ?? '#dde1e6'),
				pattern: 0
			},
			[
				[u0, v0],
				[u1, v0],
				[u1, v1],
				[u0, v1]
			]
		);
	}
	const mesh = toMesh(g, 'City signs', scene, editable);
	// Flush on their buildings' walls: the hull's shadow is theirs (shadowHull.ts, #1650).
	casting([mesh]);
	const m = new ShaderMaterial(
		'City signs',
		scene,
		{ vertexSource: SIMPLE_VERTEX, fragmentSource: SIGN_FRAGMENT },
		{
			attributes: ['position', 'uv', 'color'],
			uniforms: ['world', 'viewProjection', 'eye', 'haze', 'hazeRange', 'atmos'],
			samplers: ['atlas']
		}
	);
	m.setTexture('atlas', signAtlas(scene));
	m.setVector3('haze', new Vector3(...look.haze));
	m.setVector3('hazeRange', new Vector3(...look.hazeRange));
	m.setVector4('atmos', atmosOf(look));
	coplanar(m, 'sign');
	mesh.material = m;
	return mesh;
}
