// The city's cast shadows and contact shading (#334): everything that happens
// per frame and per device. Behind Options > Experimental > City shadows; with
// it off nothing here is built and the city is drawn exactly as before.
//
// How it works. The sun is CITY_LOOK.key, the one the cel bands already use.
// Casters (shadowHull.ts's massing of every building, the highway and the
// bridges; the trees and bigger props, as their coarsest stand-in models, and
// only inside the reach where the draw has them wholly drawn, so a prop
// dissolving out (#353) never leaves a full shadow behind; the player's craft
// in every form) are drawn into one or two small maps from
// the sun, as packed depth, each fitted to a square around the player or the
// camera's view and snapped to whole texels so an edge never swims. The
// city's and the props' shaders read the maps back with a thresholded test
// (shadowShader.ts): one flat, darker tone with hard edges, never black.
//
// Cost. A cascade is one render pass of what its square can see, so the hulls
// are culled by tile against the square and the props by a reach per kit,
// far shorter than their draw reach. A desktop gets two cascades (a tight one
// round the player, a wide one for the view), a touch device one wide map at
// a quarter of the texels, WebGL 1 none: contact shading only (0013).
import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color4, Matrix, Vector3, Vector4 } from '@babylonjs/core/Maths/math';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import '@babylonjs/core/Shaders/ShadersInclude/instancesDeclaration';
import '@babylonjs/core/Shaders/ShadersInclude/instancesVertex';
import '@babylonjs/core/Shaders/ShadersInclude/bonesDeclaration';
import '@babylonjs/core/Shaders/ShadersInclude/bonesVertex';
import type { CityLayout } from '../../core/city/layout';
import { builtOf, localeOf } from '../../core/world/locale';
import { castReachOf } from '../../core/city/budget';
import { carCaster, craftMeshes, pilotCaster, playerFocus, remoteCasters } from '../casters';
import { besideCar, carSquare } from './carSquare';
import { pilotGroup } from './pilotGroup';
import { WORLD_GROUP } from '../groups';
import { warmShader } from '../warmShader';
import { bindOwnBones } from '../ownBones';
import {
	buildingFeet,
	contactField,
	contactGrid,
	paintFeet,
	PROP_REACH,
	propFeet,
	type Standing
} from './contact';
import type { CityLook } from './looks';
import {
	CASTER_FRAGMENT,
	CASTER_VERTEX,
	INSTANCE_CASTER_VERTEX,
	SKIN_CASTER_VERTEX,
	type ShadeMode
} from './shadowShader';
import { shadowHulls, type HullTile } from './shadowHull';
import { IndexEditor } from './indexEditor';
import { createCityCraftCaster, type CityCraftCaster } from './craftCaster';
import { gatherFoeCasters, inSquareOf } from './foeCasters';
import { gatherWorldCasters, WORLD_BUDGET, WORLD_BUDGET_LOW_POWER } from './worldCasters';
import { cityRigCasts } from '../shadowPolicy';
import { indoorsAt } from '../../core/city/surface';
import { undergroundAt, undergrounds } from '../../core/onfoot/overheadDust';
import { castFocus } from './shadowFocus';
import { MapState, type Drawn } from './shadowRefresh';
import { shadowTone } from './shadowLook';
import { BAKED_AO_STRENGTH, bakeOpenness } from './ambient';
import {
	boxInSquare,
	CAR_MAP,
	cascadeCenter,
	cascadesFor,
	CRAFT_BUDGET,
	CRAFT_BUDGET_LOW_POWER,
	CRAFT_PART_MAX,
	DEPTH_RANGE,
	farMapFor,
	type FarMap,
	FOE_BUDGET,
	FOE_BUDGET_LOW_POWER,
	lightMatrix,
	pilotMapFor
} from './shadowMath';

export interface RigOptions {
	readonly lowPower: boolean;
	readonly look: CityLook;
	/** The depots' comms masts cast (#1617): false with `?depotmast=off`, which takes them away. */
	readonly masts?: boolean;
}

/** What the rig costs a frame, for the numbers in the PR and the debug log. */
export interface RigStats {
	readonly cascades: number;
	/** Draw calls and triangles each cascade's last pass drew. */
	readonly passes: readonly {
		drawCalls: number;
		triangles: number;
		/** Of the triangles: the hulls', the props', the craft's and the enemies' (#1131). */
		hull: number;
		props: number;
		craft: number;
		foes: number;
	}[];
	readonly hullTriangles: number;
	/** The pilot's map (#935): passes drawn since the rig was made, and whether it is in use now. */
	readonly pilot: { readonly passes: number; readonly on: boolean };
	/** The driven car's map (#2766), in the pilot's slot: the same, and the metres its texel covers now. */
	readonly car: { readonly passes: number; readonly on: boolean; readonly texel: number };
	/** The far map (#2442): passes drawn since the rig was made; null on WebGL 1. */
	readonly far: { readonly passes: number; readonly size: number } | null;
}

export interface ShadowRig {
	readonly mode: ShadeMode;
	/** Where the kits stand, once they are placed: the street's contact bands go round them too. */
	setPlacements(placements: readonly Standing[]): void;
	/** The hull meshes: add them to the city's, so the arrival hides and shows them with it. */
	readonly meshes: readonly Mesh[];
	/** Wires a city or prop material to the maps and the contact field. */
	receive(material: ShaderMaterial, kind: 'city' | 'prop'): void;
	/** Metres from the eye the kit's props cast, 0 for none: the shadows' own reach, inside the draw's. */
	castReach(kit: string): number;
	/** Lets meshes cast: thin-instanced stand-ins, drawn by the shadow passes and never by the cameras. */
	cast(meshes: readonly Mesh[]): void;
	stats(): RigStats;
	/** The look's sun moved or changed colour (#4264): its shade, and with `turned` its direction, which draws the far map again. */
	relight(turned: boolean): void;
	/** A building fallen (#454): its hull casts no more, until `stand`. */
	fell(id: number): void;
	/** A new run: every building casts again. */
	stand(): void;
	/**
	 * How far a body with its feet at (x, y, z) is in the open, where the maps
	 * are the light (#3016): 1 outdoors, 0 indoors or in an underground room,
	 * in steps through a doorway. The hulls are solid, so the maps have every
	 * inside in shadow, and the insides are drawn without them.
	 */
	openAir(x: number, y: number, z: number): number;
	dispose(): void;
}

const rigs = new WeakMap<Scene, ShadowRig>();

/** The rig of a scene, if the toggle is on and the city has made one. */
export function rigOf(scene: Scene): ShadowRig | null {
	return rigs.get(scene) ?? null;
}

/** Metres round a body's middle `openAir` asks: less than a wall keeps the pilot off it, so only a doorway is between. */
const DOORWAY = 0.25;

const HIDDEN_FROM_CAMERAS = 0x10000000;
/** The mesh an instance draws through, or the mesh itself. */
const sourceOf = (mesh: AbstractMesh): AbstractMesh =>
	(mesh as { sourceMesh?: AbstractMesh }).sourceMesh ?? mesh;

export function createShadowRig(
	scene: Scene,
	layout: CityLayout,
	{ lowPower, look, masts = true }: RigOptions
): ShadowRig {
	const engine = scene.getEngine();
	const cascades = cascadesFor(lowPower, engine.version >= 2);
	const mode: ShadeMode = cascades.length ? 'full' : 'contact';
	const craftBudget = lowPower ? CRAFT_BUDGET_LOW_POWER : CRAFT_BUDGET;
	const foeBudget = lowPower ? FOE_BUDGET_LOW_POWER : FOE_BUDGET;
	const worldBudget = lowPower ? WORLD_BUDGET_LOW_POWER : WORLD_BUDGET;

	// The street's contact field.
	const locale = localeOf(layout);
	const grid = contactGrid(builtOf(locale));
	const data = contactField(buildingFeet(layout), [], grid);
	// City shading, baked (#2303, standard): worked out once here.
	bakeOpenness(data, layout);
	const contact = new RawTexture(
		data,
		grid.width,
		grid.height,
		Constants.TEXTUREFORMAT_RGBA,
		scene,
		false,
		false,
		Texture.BILINEAR_SAMPLINGMODE
	);
	contact.name = 'City contact';
	contact.wrapU = contact.wrapV = Texture.CLAMP_ADDRESSMODE;
	const contactBox = new Vector4(
		grid.x0,
		grid.z0,
		1 / (grid.width * grid.texel),
		1 / (grid.height * grid.texel)
	);

	const spaces = undergrounds(layout);
	const fallen = new Set<number>();
	/** The buildings that stand: what a body can be inside of. */
	let homes = layout.buildings;
	const refit = () => {
		homes = layout.buildings.filter((_, id) => !fallen.has(id));
	};

	const receivers: ShaderMaterial[] = [];
	const meshes: Mesh[] = [];
	const eye = new Vector3();
	const focus = new Vector3();
	const tone = new Vector4(...shadowTone(look.bands[1], look.sun));
	const sunWarmth = new Vector3(...(look.sun?.lit ?? [1, 1, 1])).subtractFromFloats(1, 1, 1);

	// Per cascade: the map, its matrix and info as the shaders read them.
	const maps: RenderTargetTexture[] = [];
	const matrices = cascades.map(() => Matrix.Identity());
	const raw = cascades.map(() => new Float32Array(16));
	const infos = cascades.map(
		(c) => new Vector4(c.size, (2 * c.half) / c.size, c.bias / c.range, 1)
	);
	const passes = cascades.map(() => ({
		drawCalls: 0,
		triangles: 0,
		hull: 0,
		props: 0,
		craft: 0,
		foes: 0
	}));
	// Per cascade: what went into its map last, gathered once a frame, and whether its last pass left a caster out.
	const states = cascades.map(() => new MapState());
	const gathers: (() => readonly Drawn[])[] = [];
	const stale = cascades.map(() => true);
	let drawing = false;

	const casterMaterials: ShaderMaterial[] = [];
	const hullMaterial = new ShaderMaterial(
		'City shadow hull',
		scene,
		{ vertexSource: CASTER_VERTEX, fragmentSource: CASTER_FRAGMENT },
		{ attributes: ['position'], uniforms: ['world', 'shadowM'] }
	);
	hullMaterial.backFaceCulling = false;
	casterMaterials.push(hullMaterial);
	const propCaster = new ShaderMaterial(
		'City shadow props',
		scene,
		{ vertexSource: INSTANCE_CASTER_VERTEX, fragmentSource: CASTER_FRAGMENT },
		{ attributes: ['position'], uniforms: ['world', 'shadowM'] }
	);
	propCaster.backFaceCulling = false;
	casterMaterials.push(propCaster);

	// Babylon makes this shader again for a caster with painted vertices, though a depth reads no
	// paint: made behind the card, not at the armour's first salvo (#4416).
	const painted = cascades.length
		? warmShader(scene, hullMaterial, { kinds: ['position', 'color'] })
		: null;
	const tiles: { mesh: Mesh; bounds: HullTile['bounds'] }[] = [];
	const hullRuns: { id: number; start: number; count: number; editor: IndexEditor }[] = [];
	let hullTriangles = 0;
	if (cascades.length) {
		for (const [i, tile] of shadowHulls(layout, masts).entries()) {
			const mesh = new Mesh(`City shadow hull ${i}`, scene);
			const vertices = new VertexData();
			vertices.positions = tile.positions;
			vertices.indices = tile.indices;
			vertices.applyToMesh(mesh, false);
			// Rewritten as buildings fall (#454): a dynamic index buffer, and its copy.
			mesh.setIndices(tile.indices, tile.positions.length / 3, true);
			mesh.geometry?.clearCachedData();
			const editor = new IndexEditor(mesh, tile.indices);
			for (const b of tile.buildings) hullRuns.push({ ...b, editor });
			mesh.material = hullMaterial;
			// Drawn by the shadow passes only: the cameras' layer mask never matches.
			mesh.layerMask = HIDDEN_FROM_CAMERAS;
			mesh.renderingGroupId = WORLD_GROUP;
			mesh.isPickable = false;
			mesh.alwaysSelectAsActiveMesh = true;
			mesh.freezeWorldMatrix();
			mesh.doNotSyncBoundingInfo = true;
			tiles.push({ mesh, bounds: tile.bounds });
			meshes.push(mesh);
			hullTriangles += tile.indices.length / 3;
		}
	}

	const propMeshes: Mesh[] = [];
	/** Counts every change to the hulls' indices and the props' instances (#795). */
	let edits = 0;
	/** Of those, the hulls' alone: what the far map (#2442) is drawn again for. */
	let hullEdits = 0;
	let craftVersion = 0;
	let craftEnabled = -1;
	let craftList: AbstractMesh[] = [];
	let craftStandIn: CityCraftCaster | null = null;
	const craftMaterialSet = new WeakSet<AbstractMesh>();

	function castCraft(mesh: AbstractMesh) {
		const source = sourceOf(mesh);
		if (craftMaterialSet.has(source)) return;
		craftMaterialSet.add(source);
		for (const map of maps) map.setMaterialForRendering(source, hullMaterial);
	}

	/**
	 * The craft's parts that make its shadow: the biggest first, until the
	 * triangle budget is spent (a Veritech is 130k triangles, and from the sun
	 * its shadow is its wings, body and tails). Chosen again when the craft is
	 * replaced or a transformation shows other parts, and drawn as one merged
	 * stand-in while its pose holds (#2207).
	 */
	function craftCasters(): readonly AbstractMesh[] {
		const entry = craftMeshes(scene);
		if (!entry) return craftList;
		const live = entry.meshes.filter((m) => m.isEnabled() && m.getTotalVertices() > 0);
		if (entry.version !== craftVersion || live.length !== craftEnabled) {
			craftVersion = entry.version;
			craftEnabled = live.length;
			const sized = live.map((mesh) => {
				mesh.computeWorldMatrix(true);
				return { mesh, radius: mesh.getBoundingInfo().boundingSphere.radiusWorld };
			});
			sized.sort((a, b) => b.radius - a.radius);
			let spent = 0;
			craftList = [];
			for (const { mesh } of sized) {
				const tris = mesh.getTotalIndices() / 3;
				if (tris > CRAFT_PART_MAX || spent + tris > craftBudget) continue;
				spent += tris;
				craftList.push(mesh);
				castCraft(mesh);
			}
			craftStandIn?.dispose();
			craftStandIn = createCityCraftCaster(
				scene,
				entry.root,
				craftList,
				hullMaterial,
				(m) => m.isReady(false) && hullMaterial.isReady(m, false),
				() => {
					edits++;
				}
			);
		}
		const chosen = craftStandIn ? craftStandIn.meshes() : craftList;
		for (const m of chosen) castCraft(m);
		return chosen;
	}

	/**
	 * The enemies (#1131, foeCasters.ts): a skinned pod casts through the
	 * pilot's skinning shader, so its shadow walks with its legs; anything
	 * else through the props' instanced one, so an escort's instances each cast.
	 */
	const foeCasting = new Set<AbstractMesh>();
	const foeMaterial = (mesh: AbstractMesh): ShaderMaterial =>
		sourceOf(mesh).skeleton ? skinCaster : propCaster;
	function castFoe(mesh: AbstractMesh) {
		const source = sourceOf(mesh);
		if (foeCasting.has(source)) return;
		foeCasting.add(source);
		source.onDisposeObservable.addOnce(() => foeCasting.delete(source));
		for (const map of maps) map.setMaterialForRendering(source, foeMaterial(source));
	}
	const foeBox = new Float32Array(16);
	const inSquare = inSquareOf(foeBox);
	/** This frame's pilots in the pilot's own map (#2344): no cascade draws them. */
	let pilotMapped: ReadonlySet<AbstractMesh> = new Set();
	const inSquareUnmapped = (m: AbstractMesh) => !pilotMapped.has(m) && inSquare(m);
	const foeList: AbstractMesh[] = [];
	const worldList: AbstractMesh[] = [];

	/** One depth map, packed into bytes (shadowShader.ts), read a texel at a time. */
	const depthMap = (name: string, size: number): RenderTargetTexture => {
		const map = new RenderTargetTexture(name, size, scene, {
			generateMipMaps: false,
			type: Constants.TEXTURETYPE_UNSIGNED_BYTE,
			format: Constants.TEXTUREFORMAT_RGBA,
			samplingMode: Texture.NEAREST_SAMPLINGMODE,
			generateDepthBuffer: true,
			generateStencilBuffer: false
		});
		map.wrapU = map.wrapV = Texture.CLAMP_ADDRESSMODE;
		// 1.0 everywhere unpacks to a little over 1: nothing in the map is farther.
		map.clearColor = new Color4(1, 1, 1, 1);
		map.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONEVERYFRAME;
		map.ignoreCameraViewport = true;
		map.renderList = [];
		return map;
	};

	cascades.forEach((cascade, i) => {
		const map = depthMap(`City shadow ${i}`, cascade.size);
		const list: AbstractMesh[] = [];
		const drawn: Drawn[] = [];
		gathers.push(() => {
			list.length = 0;
			drawn.length = 0;
			for (const t of tiles) if (boxInSquare(raw[i]!, t.bounds)) list.push(t.mesh);
			for (const p of propMeshes) if (p.isEnabled() && !p.isDisposed()) list.push(p);
			const fixed = list.length;
			foeBox.set(raw[i]!);
			// The parked machine too while the pilot is out (#1512): the squares follow the pilot, so a
			// machine left down the street is in the wide square, not the tight one (#2207: culled per square).
			if (cascade.craft || playerFocus(scene)) {
				for (const m of craftCasters()) {
					m.computeWorldMatrix(true);
					if (inSquare(m)) list.push(m);
				}
			}
			// The enemies whose box reaches this cascade's square; the other players'
			// pilots the pilot's map draws (#2344) left out, or they cast twice.
			for (const m of gatherFoeCasters(scene, focus, foeBudget, foeList, inSquareUnmapped)) {
				castFoe(m);
				list.push(m);
			}
			// Everything else that stands and casts (#1650, shadowPolicy castShadow), through the foes' shaders.
			for (const m of gatherWorldCasters(scene, focus, worldBudget, worldList, inSquareUnmapped)) {
				castFoe(m);
				list.push(m);
			}
			list.forEach((mesh, k) =>
				drawn.push({ mesh, world: k < fixed ? null : mesh.computeWorldMatrix().m })
			);
			return drawn;
		});
		map.getCustomRenderList = () => list;
		map.onBeforeRenderObservable.add(() => {
			for (const m of casterMaterials) m.setMatrix('shadowM', matrices[i]!);
			// A caster whose shader is still compiling is left out of this pass: draw
			// it again next frame. Asked before the pass, since a shader compiling in
			// parallel can turn ready during it, after the pass skipped its caster.
			stale[i] = list.some((m) => m.isEnabled() && m.isVisible && !casterReady(m));
		});
		map.onAfterRenderObservable.add(() => {
			const stat = passes[i]!;
			stat.drawCalls = stat.triangles = stat.hull = stat.props = stat.craft = stat.foes = 0;
			for (const m of list) {
				if (!m.isEnabled()) continue;
				stat.drawCalls++;
				const n = (m as Mesh).thinInstanceCount || 1;
				const tris = (m.getTotalIndices() / 3) * n;
				stat.triangles += tris;
				if (tiles.some((t) => t.mesh === m)) stat.hull += tris;
				else if (propMeshes.includes(m as Mesh)) stat.props += tris;
				else if (foeCasting.has(sourceOf(m))) stat.foes += tris;
				else stat.craft += tris;
			}
		});
		maps.push(map);
	});

	// The pilot on foot (#935): a small map of the pilot alone, square on the
	// light round their middle. Its own, so a walking pilot redraws a few
	// thousand triangles into 256² texels, and the cascades not at all.
	const pilotFixed = cascades.length ? pilotMapFor(lowPower, !!look.sun) : null;
	const pilotMatrix = Matrix.Identity();
	const pilotRaw = new Float32Array(16);
	const pilotInfo = new Vector4(1, 1, 0, 0);
	const pilotState = new MapState();
	const pilotList: AbstractMesh[] = [];
	const pilotDrawn: Drawn[] = [];
	let pilotPose = 0;
	let pilotPasses = 0;
	let carPasses = 0;
	let pilotMap: RenderTargetTexture | null = null;
	// The driven car (#2766): a map of its own in the pilot's slot of the shaders,
	// free while the pilot sits in it, so it costs a fragment nothing more.
	const carSize = lowPower ? CAR_MAP.sizeLowPower : CAR_MAP.size;
	let carMap: RenderTargetTexture | null = null;
	/** Which of the two the shaders read in that slot. */
	let slot: RenderTargetTexture | null = null;
	const fineCasting = new Set<AbstractMesh>();
	const castFine = (mesh: AbstractMesh, material: ShaderMaterial) => {
		if (fineCasting.has(mesh)) return;
		fineCasting.add(mesh);
		mesh.onDisposeObservable.addOnce(() => fineCasting.delete(mesh));
		pilotMap?.setMaterialForRendering(mesh, material);
		carMap?.setMaterialForRendering(mesh, material);
	};
	const skinCaster = new ShaderMaterial(
		'City shadow pilot',
		scene,
		{ vertexSource: SKIN_CASTER_VERTEX, fragmentSource: CASTER_FRAGMENT },
		{ attributes: ['position'], uniforms: ['world', 'shadowM'] }
	);
	skinCaster.backFaceCulling = false;
	// Every foe's and pilot's shadow is cast in this one material (#3019).
	bindOwnBones(skinCaster);
	casterMaterials.push(skinCaster);
	// The pilot on foot is painted and has four bones a vertex, which no foe is: made behind the
	// card, not as the rider first leaves the Cyclone (#4469).
	const walker = cascades.length
		? warmShader(scene, skinCaster, { kinds: ['position', 'color'], bones: 1, influencers: 4 })
		: null;
	const fineMaterial = (mesh: AbstractMesh) => (mesh.skeleton ? skinCaster : hullMaterial);
	const fineMap = (name: string, size: number, passed: () => void): RenderTargetTexture => {
		const map = depthMap(name, size);
		map.getCustomRenderList = () => pilotList;
		map.onBeforeRenderObservable.add(() => {
			skinCaster.setMatrix('shadowM', pilotMatrix);
			hullMaterial.setMatrix('shadowM', pilotMatrix);
			// As the cascades: a caster still compiling is drawn again next frame.
			pilotStale = pilotList.some(
				(m) => m.isEnabled() && m.isVisible && !(m.isReady(false) && fineMaterial(m).isReady(m))
			);
		});
		map.onAfterRenderObservable.add(passed);
		return map;
	};
	if (pilotFixed) {
		pilotMap = slot = fineMap('City shadow pilot', pilotFixed.size, () => pilotPasses++);
		carMap = fineMap('City shadow car', carSize, () => carPasses++);
	}
	let pilotStale = true;

	// The far map (#2442): every building's hull over the whole place, for what
	// stands past the cascades. It never moves, so it is drawn once, and again
	// only when a building falls or the sun moves (`relight`).
	const farFit = () =>
		farMapFor(locale, look.key, lowPower, engine.version >= 2, engine.getCaps().maxTextureSize);
	const farSpec = farFit();
	const farInfo = new Vector4(1, 1, 0, 0);
	/** Squares the far map on the sun where it stands. */
	const aimFar = (spec: FarMap) => {
		farInfo.set(spec.size, (2 * spec.half) / spec.size, spec.bias / spec.range, 1);
		Matrix.FromArrayToRef(
			lightMatrix(new Float32Array(16), look.key, spec.center, spec),
			0,
			farMatrix
		);
	};
	const farMatrix = Matrix.Identity();
	let farMap: RenderTargetTexture | null = null;
	let farDrawn = -1;
	let farPasses = 0;
	if (farSpec) {
		aimFar(farSpec);
		const hulls = tiles.map((t) => t.mesh);
		farMap = depthMap('City shadow far', farSpec.size);
		farMap.getCustomRenderList = () => hulls;
		let whole = false;
		farMap.onBeforeRenderObservable.add(() => {
			hullMaterial.setMatrix('shadowM', farMatrix);
			// As the cascades: drawn again next frame if a hull's shader is still compiling.
			whole = hulls.every((m) => m.isReady(false) && hullMaterial.isReady(m, false));
		});
		farMap.onAfterRenderObservable.add(() => {
			farPasses++;
			farDrawn = whole ? hullEdits : -1;
		});
	}
	// A lost context takes the far map's texels, and nothing moving would ever redraw it.
	const restored = engine.onContextRestoredObservable.add(() => {
		farDrawn = -1;
	});

	/** A pilot's skinned meshes, into the fine map's list. */
	function drawPilot(meshes: readonly AbstractMesh[]) {
		for (const mesh of meshes) {
			if (mesh.isDisposed() || mesh.getTotalVertices() === 0) continue;
			castFine(mesh, skinCaster);
			pilotList.push(mesh);
			pilotDrawn.push({ mesh, world: mesh.computeWorldMatrix().m });
		}
	}

	/** Puts `map`, `size` texels across a square of `half` each way, in the pilot's slot of every shader. */
	function useFine(
		map: RenderTargetTexture,
		at: readonly [number, number, number],
		size: number,
		half: number,
		bias: number,
		snap: boolean
	) {
		pilotInfo.x = size;
		pilotInfo.y = (2 * half) / size;
		pilotInfo.z = bias / DEPTH_RANGE;
		lightMatrix(pilotRaw, look.key, at, { size, half }, snap);
		Matrix.FromArrayToRef(pilotRaw, 0, pilotMatrix);
		if (slot === map) return;
		if (slot) setAttached(false, slot);
		slot = map;
		pilotState.reset();
		for (const m of receivers) m.setTexture('shadowMap2', map);
	}

	/**
	 * This frame's fine map, its list and its matrix; false with nothing in it.
	 * The car the pilot drives (#2766), its square riding on it so the outline
	 * holds still; else the pilots: the local one, and the other players'
	 * standing near (#2344, pilotGroup.ts): left to the cascades, theirs was a
	 * smudge.
	 */
	function gatherFine(): boolean {
		pilotList.length = 0;
		pilotDrawn.length = 0;
		pilotMapped = new Set();
		if (!pilotFixed || !pilotMap || !carMap) return false;
		const onFoot = pilotCaster(scene);
		const its = carCaster(scene);
		// A Cyclone (#2910) keeps its map with its pilot on foot beside it.
		const car = !onFoot || (its?.bike && besideCar(its, onFoot)) ? its : null;
		if (car) {
			for (const mesh of car.meshes) {
				if (car.bike && !mesh.isEnabled()) continue;
				castFine(mesh, mesh.skeleton ? skinCaster : hullMaterial);
				mesh.material ??= hullMaterial;
				pilotList.push(mesh);
				const world = car.bike ? mesh.computeWorldMatrix() : mesh.getWorldMatrix();
				pilotDrawn.push({ mesh, world: world.m });
			}
			const others = [...remoteCasters(scene)];
			const square = carSquare(car, onFoot ? [{ pilot: onFoot }, ...others] : others);
			pilotPose = car.bike?.pose ?? 0;
			const mapped = new Set<AbstractMesh>(car.bike?.coarse);
			for (const p of square.pilots) {
				drawPilot(p.meshes);
				for (const m of p.meshes) mapped.add(m);
				pilotPose += p.pose;
			}
			pilotMapped = mapped;
			useFine(carMap, square.center, carSize, square.half, CAR_MAP.bias, false);
			return true;
		}
		const group = pilotGroup(pilotCaster(scene), remoteCasters(scene), focus);
		if (!group) return false;
		for (const pilot of group.members) drawPilot(pilot.meshes);
		if (!pilotList.length) return false;
		pilotMapped = group.meshes;
		pilotPose = group.pose;
		useFine(pilotMap, group.center, pilotFixed.size, group.half, pilotFixed.bias, true);
		return true;
	}

	/**
	 * Whether a caster drew: its material for this pass compiled, for the
	 * instances it draws.
	 */
	function casterReady(mesh: AbstractMesh): boolean {
		// The props draw with their own caster; the hulls and the craft with the hulls'.
		if (foeCasting.has(sourceOf(mesh))) {
			const source = sourceOf(mesh);
			const material = foeMaterial(source);
			const instanced = material === propCaster && (source as Mesh).hasInstances === true;
			return mesh.isReady(false) && material.isReady(source, instanced);
		}
		const prop = propMeshes.includes(mesh as Mesh);
		const material = prop ? propCaster : hullMaterial;
		return mesh.isReady(false) && material.isReady(mesh, prop);
	}

	// A cascade's square follows the player and the view, once a frame.
	const forward = new Vector3();
	const center: [number, number, number] = [0, 0, 0];
	const setAttached = (on: boolean, map: RenderTargetTexture) => {
		const at = scene.customRenderTargets.indexOf(map);
		if (on && at < 0) scene.customRenderTargets.push(map);
		if (!on && at >= 0) scene.customRenderTargets.splice(at, 1);
	};
	const detachAll = () => {
		for (const map of maps) setAttached(false, map);
		for (const state of states) state.reset();
		if (slot) setAttached(false, slot);
		if (farMap) setAttached(false, farMap);
		pilotState.reset();
		pilotInfo.w = 0;
	};
	const frame = scene.onBeforeRenderObservable.add(() => {
		const camera = scene.activeCamera;
		const live = tiles.length > 0 && tiles[0]!.mesh.isEnabled();
		drawing = !!camera && live;
		if (!camera || !live) {
			detachAll();
			return;
		}
		eye.copyFrom(camera.globalPosition);
		// A cutscene's subject, else the pilot out of the machine (#1512), else the craft.
		castFocus(scene, eye, focus);
		camera.getDirectionToRef(Vector3.Forward(), forward);
		forward.y = 0;
		if (forward.lengthSquared() < 1e-6) forward.set(1, 0, 0);
		forward.normalize();
		cascades.forEach((c, i) => {
			cascadeCenter(center, focus, forward, c);
			lightMatrix(raw[i]!, look.key, center, c);
			Matrix.FromArrayToRef(raw[i]!, 0, matrices[i]!);
		});
	});

	// A map is drawn only when what goes into it changed (#795): a pass skipped
	// leaves its texture as the last one drew it, the very same texels.
	// Babylon notifies once before the scene's targets and again before each
	// camera's: only the first decides, the one the maps are drawn after.
	let decided = -1;
	const before = scene.onBeforeRenderTargetsRenderObservable.add(() => {
		if (!drawing || decided === scene.getFrameId()) return;
		decided = scene.getFrameId();
		// The pilot's map (#935), or the driven car's (#2766): drawn when a pilot (or the car) in it moved or took another pose, else kept.
		// Gathered first: the cascades leave out the other players' pilots it draws (#2344).
		if (pilotMap) {
			const on = gatherFine();
			pilotInfo.w = on ? 1 : 0;
			if (!on) pilotState.reset();
			const changed = on && pilotState.changed(pilotRaw, pilotPose, pilotDrawn);
			if (slot) setAttached(on && (changed || pilotStale), slot);
		}
		if (farMap) setAttached(farDrawn !== hullEdits, farMap);
		maps.forEach((map, i) => {
			const drawn = gathers[i]!();
			const changed = states[i]!.changed(raw[i]!, edits, drawn);
			setAttached(changed || stale[i]!, map);
		});
	});

	const rig: ShadowRig = {
		mode,
		meshes,
		receive(material, kind) {
			material.setVector4('shadowTone', tone);
			material.setVector3('sunWarmth', sunWarmth);
			if (kind === 'city') {
				material.setTexture('contact', contact);
				material.setVector4('contactBox', contactBox);
				material.setFloat('contactAo', BAKED_AO_STRENGTH);
			}
			if (mode === 'full') {
				material.setTexture('shadowMap0', maps[0]!);
				material.setTexture('shadowMap1', maps[1] ?? maps[0]!);
				material.setMatrix('shadowM0', matrices[0]!);
				material.setMatrix('shadowM1', matrices[1] ?? matrices[0]!);
				material.setVector4('shadowInfo0', infos[0]!);
				material.setVector4('shadowInfo1', infos[1] ?? new Vector4(1, 1, 0, 0));
				material.setTexture('shadowMap2', slot ?? maps[0]!);
				material.setMatrix('shadowM2', pilotMatrix);
				material.setVector4('shadowInfo2', pilotInfo);
				if (farMap && farSpec) {
					material.setTexture('shadowMap3', farMap);
					material.setMatrix('shadowM3', farMatrix);
					material.setVector4('shadowInfo3', farInfo);
				}
			}
			receivers.push(material);
			// Another player's pilot comes and goes with them (#3016).
			material.onDisposeObservable.addOnce(() => {
				const at = receivers.indexOf(material);
				if (at >= 0) receivers.splice(at, 1);
			});
		},
		setPlacements(placements) {
			paintFeet(data, propFeet(placements), 1, PROP_REACH, grid);
			contact.update(data);
		},
		castReach: (kit) => (cascades.length ? castReachOf(kit, lowPower) : 0),
		cast(list) {
			edits++;
			for (const mesh of list) {
				mesh.material = propCaster;
				mesh.layerMask = HIDDEN_FROM_CAMERAS;
				// Its instances rewritten (kitView.ts): the maps it is in are drawn again.
				const updated = mesh.thinInstanceBufferUpdated.bind(mesh);
				mesh.thinInstanceBufferUpdated = (kind) => {
					edits++;
					updated(kind);
				};
				propMeshes.push(mesh);
			}
		},
		stats: () => ({
			cascades: cascades.length,
			passes,
			hullTriangles,
			pilot: { passes: pilotPasses, on: pilotInfo.w > 0.5 && slot === pilotMap },
			car: {
				passes: carPasses,
				on: pilotInfo.w > 0.5 && slot === carMap,
				texel: slot === carMap ? pilotInfo.y : 0
			},
			far: farSpec && { passes: farPasses, size: farSpec.size }
		}),
		relight(turned) {
			// Every receiver holds these very vectors, as it does the cascades' matrices.
			tone.set(...shadowTone(look.bands[1], look.sun));
			sunWarmth.set(...(look.sun?.lit ?? [1, 1, 1])).subtractInPlace(Vector3.OneReadOnly);
			// The cascades' and the pilot's follow the sun by themselves, a frame at a time.
			const spec = turned && farMap ? farFit() : null;
			if (!spec) return;
			aimFar(spec);
			farDrawn = -1;
		},
		openAir(x, y, z) {
			const closed = (dx: number, dz: number) => {
				const at = { x: x + dx, y, z: z + dz };
				return undergroundAt(spaces, at) !== null || indoorsAt({ buildings: homes }, at) ? 1 : 0;
			};
			const d = DOORWAY;
			return 1 - (closed(0, 0) + closed(d, 0) + closed(-d, 0) + closed(0, d) + closed(0, -d)) / 5;
		},
		fell(id) {
			fallen.add(id);
			refit();
			const touched = new Set<IndexEditor>();
			for (const r of hullRuns)
				if (r.id === id) {
					r.editor.write(r.start, r.count);
					touched.add(r.editor);
				}
			for (const e of touched) e.flush();
			edits++;
			if (touched.size) hullEdits++;
		},
		stand() {
			fallen.clear();
			refit();
			for (const r of hullRuns) {
				r.editor.restore();
				r.editor.flush();
			}
			edits++;
			hullEdits++;
		},
		dispose() {
			engine.onContextRestoredObservable.remove(restored);
			scene.onBeforeRenderObservable.remove(frame);
			scene.onBeforeRenderTargetsRenderObservable.remove(before);
			detachAll();
			for (const map of maps) map.dispose();
			pilotMap?.dispose();
			carMap?.dispose();
			farMap?.dispose();
			craftStandIn?.dispose();
			craftStandIn = null;
			for (const m of meshes) m.dispose();
			painted?.dispose();
			walker?.skeleton?.dispose();
			walker?.dispose();
			for (const m of casterMaterials) m.dispose();
			contact.dispose();
			releaseWorld();
			rigs.delete(scene);
		}
	};
	rigs.set(scene, rig);
	// The rig casts what views hand to castShadow; the sun leaves them alone while it runs (review of #1663).
	const releaseWorld = cityRigCasts(scene);
	// For the numbers in the PR and for looking at the passes by hand.
	(globalThis as { __robotechShadows?: unknown }).__robotechShadows = { scene, stats: rig.stats };
	return rig;
}
