// The breach in the SDF-1's right elbow (#195; on the chest until #391): a torn hole with the city inside,
// smoke and sparks at its lip. `?breach=off` brings back the dark plane it
// replaced. The trigger and the collision notch are core's
// (mission/breach.ts, collision/sdf1.ts) and the same for both looks.
//
// How the city shows through the hull: the hull is drawn first, as ever; then,
// last of the world's opaque meshes (setRenderingOrder below),
//
//   1. the hole   - the torn outline on the portal plane, depth-tested against
//                   everything already drawn, writes 1 to the stencil and no colour
//   2. the reset  - the same outline, where the stencil is 1, pushes depth to
//                   the far plane: the hull behind the hole stops counting
//   3. the city   - drawn only where the stencil is 1, depth-tested among itself
//   4. the lip    - the torn flange and the bent plates, ordinary lit metal
//
// With `?autopilot=on` (#200) two more ranks join:
//
//   3.5 the doors - two plates sliding shut behind the craft, drawn only where
//                   the stencil is 1, so they come out of the hole's own edges
//   5   the craft - the player's fighter, after the city, so it is seen flying
//                   in among the towers rather than cut off at the plane
//
// So the city is seen only through the hole, and anything in front of it (the
// fighter, the intruder) still covers it. Smoke and sparks are particles, drawn
// after the opaque pass. Plumes and motes come after that, untouched.
//
// The canopy's refraction pass redraws the scene's meshes into a target with
// no stencil; the stencilled meshes must stay out of it (`masked`, canopy.ts).
import { Constants } from '@babylonjs/core/Engines/constants';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { Material } from '@babylonjs/core/Materials/material';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { Color3, Vector3 } from '@babylonjs/core/Maths/math';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { RenderingGroup } from '@babylonjs/core/Rendering/renderingGroup';
import type { SubMesh } from '@babylonjs/core/Meshes/subMesh';
import type { Scene } from '@babylonjs/core/scene';
import { cityLayout, HOLD } from '../../core/breach/city';
import { breachBudget, effectsAwake, type BreachLook } from '../../core/breach/look';
import {
	breachFrame,
	flange,
	LIP_DEPTH,
	shards,
	tornOutline,
	type TearMesh
} from '../../core/breach/tear';
import { doorPlate, doorShift } from '../../core/breach/doors';
import { NEW_SDF1_LAYOUT, type Breach } from '../../core/mission/breach';
import { WORLD_GROUP } from '../groups';
import { createBreachEffects } from './effects';
import { CITY_LOOK } from '../city/looks';
import { paintBackdrop, paintCeiling, paintStreets, paintWindows } from './paint';
import { paintLater, placeholder, type PaintOptions } from './textures';

export interface BreachView {
	/** Meshes drawn through the stencil: a pass without one (the canopy's) must skip them. */
	readonly masked: readonly AbstractMesh[];
	/** Settles once the city's painted textures are up (or failed); scene.ts raises the capture's breach flag on it. */
	readonly ready: Promise<void>;
	/** How shut the doors are, 0 open to 1 sealed (#200). Does nothing without them. */
	doors(closed: number): void;
	/** Draws these meshes after the city, so they show inside the hole (#200). Does nothing for the plain plane. */
	drawOver(meshes: readonly AbstractMesh[]): void;
	/** Runs or stops the smoke and sparks: off while the breach is put away in the city (#215). */
	effects(on: boolean): void;
	/**
	 * Whether the hole exists (#390): until the first hit the elbow is plain
	 * hull, so everything of it is hidden, smoke and sparks too. Open from the
	 * start.
	 */
	open(on: boolean): void;
	/** The hole has just been torn: a heavy burst of smoke that settles into the lip's own. */
	burst(): void;
}

export interface BreachOptions {
	readonly lowPower: boolean;
	readonly reducedMotion: boolean;
	/** Hears of the lit meshes (the torn lip), to light and shadow them like the hull. */
	readonly onMeshes?: ((meshes: readonly AbstractMesh[]) => void) | undefined;
	/** How the city's textures get painted; tests stand in a canvas and a clock. */
	readonly paint?: PaintOptions;
	/** Builds the doors that close behind the craft (#200, `?autopilot=on`). */
	readonly doors?: boolean;
	/** Where the hole is: the breach of the SDF-1 shown (#589); the standard ship's if absent. */
	readonly portal?: Breach;
}

export function createBreach(scene: Scene, look: BreachLook, options: BreachOptions): BreachView {
	// Without a stencil buffer the city would draw unmasked, a box sticking out of
	// the ship's back and sides (#201 review): fall back to the old plane.
	const torn = look === 'torn' && hasStencil(scene);
	const portal = options.portal ?? NEW_SDF1_LAYOUT.breach;
	return torn ? createTorn(scene, options, portal) : createBox(scene, portal);
}

/**
 * Whether the drawing buffer really has a stencil. `isStencilEnable` only
 * echoes what the engine asked for (yes, by default), so the context's own
 * attributes decide; an engine with no context (NullEngine) falls back to it.
 */
function hasStencil(scene: Scene): boolean {
	const engine = scene.getEngine();
	const gl = (engine as unknown as { _gl?: WebGLRenderingContext | null })._gl;
	const attributes = gl?.getContextAttributes?.();
	return attributes ? attributes.stencil === true : engine.isStencilEnable;
}

/** Beat 7's dark plane on the hull, as it was before #195. */
function createBox(scene: Scene, breach: Breach): BreachView {
	const { center, normal, halfWidth, halfHeight } = breach;
	const portal = CreatePlane(
		'Breach',
		{ width: halfWidth * 2, height: halfHeight * 2, sideOrientation: Mesh.DOUBLESIDE },
		scene
	);
	portal.position.set(center.x, center.y, center.z);
	portal.renderingGroupId = WORLD_GROUP;
	// A plane faces -Z; turn it to face along the outward normal.
	portal.rotation.y = Math.atan2(-normal.x, -normal.z);
	const dark = new StandardMaterial('Breach dark', scene);
	dark.disableLighting = true;
	dark.diffuseColor = Color3.Black();
	dark.specularColor = Color3.Black();
	dark.emissiveColor = Color3.FromHexString('#020407');
	portal.material = dark;
	return {
		masked: [],
		ready: Promise.resolve(),
		doors() {},
		drawOver() {},
		effects() {},
		open: (on) => portal.setEnabled(on),
		burst() {}
	};
}

/** Draw order among the world's opaque meshes: everything else first, then these by rank. */
const ranks = new WeakMap<AbstractMesh, number>();
const ordered = new WeakSet<Scene>();
/** Where a mesh falls in that order: 0 for the rest of the world, then hole, reset, city, lip. */
export function breachRank(mesh: AbstractMesh): number {
	return ranks.get(mesh) ?? 0;
}
function rank(mesh: AbstractMesh, value: number) {
	ranks.set(mesh, value);
	const scene = mesh.getScene();
	if (ordered.has(scene)) return;
	ordered.add(scene);
	// Babylon's default for opaque meshes is PainterSortCompare (by material), kept
	// as the tie-break. Nothing else in the game sets an order for this group.
	scene.setRenderingOrder(
		WORLD_GROUP,
		(a: SubMesh, b: SubMesh) =>
			(ranks.get(a.getMesh()) ?? 0) - (ranks.get(b.getMesh()) ?? 0) ||
			RenderingGroup.PainterSortCompare(a, b)
	);
}

const PLAIN_VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
uniform mat4 world;
uniform mat4 viewProjection;
uniform float far;
void main() {
	gl_Position = viewProjection * world * vec4(position, 1.0);
	// The reset pass sits on the far plane; the hole pass keeps its own depth.
	if (far > 0.5) gl_Position.z = gl_Position.w * 0.99999;
}`;
const PLAIN_FRAGMENT = /* glsl */ `
precision highp float;
void main() { gl_FragColor = vec4(0.0); }`;

const CITY_VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec2 uv;
attribute vec4 color;
uniform mat4 world;
uniform mat4 viewProjection;
uniform vec3 origin;
uniform vec3 inward;
varying vec2 vUV;
varying vec3 vColor;
varying float vDepth;
void main() {
	vec4 p = world * vec4(position, 1.0);
	vUV = uv;
	vColor = color.rgb;
	vDepth = dot(p.xyz - origin, inward);
	gl_Position = viewProjection * p;
}`;
const CITY_FRAGMENT = /* glsl */ `
precision highp float;
uniform sampler2D map;
uniform vec3 haze;
uniform vec3 range;
varying vec2 vUV;
varying vec3 vColor;
varying float vDepth;
void main() {
	vec3 c = texture2D(map, vUV).rgb * vColor;
	float f = smoothstep(range.x, range.y, vDepth) * range.z;
	gl_FragColor = vec4(mix(c, haze, f), 1.0);
}`;

function stencilled(material: Material, op: 'write' | 'test') {
	const s = material.stencil;
	s.enabled = true;
	s.mask = 0xff;
	s.funcMask = 0xff;
	s.funcRef = 1;
	s.opStencilFail = Constants.KEEP;
	s.opDepthFail = Constants.KEEP;
	if (op === 'write') {
		s.func = Constants.ALWAYS;
		s.opStencilDepthPass = Constants.REPLACE;
	} else {
		s.func = Constants.EQUAL;
		s.opStencilDepthPass = Constants.KEEP;
	}
}

function plainMaterial(scene: Scene, name: string, far: boolean): ShaderMaterial {
	const material = new ShaderMaterial(
		name,
		scene,
		{ vertexSource: PLAIN_VERTEX, fragmentSource: PLAIN_FRAGMENT },
		{ attributes: ['position'], uniforms: ['world', 'viewProjection', 'far'] }
	);
	material.setFloat('far', far ? 1 : 0);
	material.backFaceCulling = false;
	material.disableColorWrite = true;
	if (far) {
		material.depthFunction = Constants.ALWAYS;
		stencilled(material, 'test');
	} else {
		material.disableDepthWrite = true;
		stencilled(material, 'write');
	}
	return material;
}

/** Haze colour of the hold's air: the city's own (#301). */
const HAZE = new Vector3(...CITY_LOOK.haze);

function cityMaterial(
	breach: Breach,
	scene: Scene,
	name: string,
	map: BaseTexture,
	haze: { near: number; far: number; amount: number }
): ShaderMaterial {
	const { center, normal } = breach;
	const material = new ShaderMaterial(
		name,
		scene,
		{ vertexSource: CITY_VERTEX, fragmentSource: CITY_FRAGMENT },
		{
			attributes: ['position', 'uv', 'color'],
			uniforms: ['world', 'viewProjection', 'origin', 'inward', 'haze', 'range'],
			samplers: ['map']
		}
	);
	material.setTexture('map', map);
	material.setVector3('origin', new Vector3(center.x, center.y, center.z));
	material.setVector3('inward', new Vector3(-normal.x, -normal.y, -normal.z));
	material.setVector3('haze', HAZE);
	material.setVector3('range', new Vector3(haze.near, haze.far, haze.amount));
	material.backFaceCulling = false;
	stencilled(material, 'test');
	return material;
}

/** Collects quads in the breach's frame into one mesh's arrays. */
class Builder {
	readonly positions: number[] = [];
	readonly uvs: number[] = [];
	readonly colors: number[] = [];
	readonly indices: number[] = [];
	private readonly at: ReturnType<typeof breachFrame>['at'];

	constructor(breach: Breach) {
		this.at = breachFrame(breach).at;
	}

	/** Corners (u, v, d) anticlockwise, with their texture coordinates. */
	quad(
		corners: readonly [number, number, number][],
		uvs: readonly [number, number][],
		shade: number
	) {
		const base = this.positions.length / 3;
		corners.forEach(([u, v, d], i) => {
			const p = this.at(u, v, d);
			this.positions.push(p.x, p.y, p.z);
			this.uvs.push(uvs[i]![0], uvs[i]![1]);
			this.colors.push(shade, shade, shade, 1);
		});
		this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
	}

	mesh(name: string, scene: Scene): Mesh {
		const mesh = new Mesh(name, scene);
		const data = new VertexData();
		data.positions = this.positions;
		data.uvs = this.uvs;
		data.colors = this.colors;
		data.indices = this.indices;
		data.applyToMesh(mesh);
		return mesh;
	}
}

/** One tower block: four walls of windows and a roof, from `low` to `high`. */
function block(
	b: Builder,
	u0: number,
	u1: number,
	d0: number,
	d1: number,
	low: number,
	high: number,
	offset: [number, number]
) {
	// A window cell is about 10 x 12 m; the tile holds 16 x 16 of them.
	const su = (m: number) => m / 160,
		sv = (m: number) => m / 192;
	const [ou, ov] = offset;
	const h = sv(high - low);
	const face = (a: [number, number], c: [number, number], span: number, shade: number) =>
		b.quad(
			[
				[a[0], low, a[1]],
				[c[0], low, c[1]],
				[c[0], high, c[1]],
				[a[0], high, a[1]]
			],
			[
				[ou, ov],
				[ou + su(span), ov],
				[ou + su(span), ov + h],
				[ou, ov + h]
			],
			shade
		);
	// The face towards the hole is the brightest: it is the one the player sees.
	face([u0, d0], [u1, d0], u1 - u0, 1);
	face([u1, d0], [u1, d1], d1 - d0, 0.72);
	face([u0, d1], [u0, d0], d1 - d0, 0.72);
	face([u1, d1], [u0, d1], u1 - u0, 0.5);
	// The roof samples the cladding at the tile's bottom-left corner (paint.ts).
	const roof: [number, number] = [0.002, 0.002];
	b.quad(
		[
			[u0, high, d0],
			[u1, high, d0],
			[u1, high, d1],
			[u0, high, d1]
		],
		[roof, roof, roof, roof],
		1.4
	);
}

function createTorn(
	scene: Scene,
	{ lowPower, reducedMotion, onMeshes, paint, doors = false }: BreachOptions,
	breach: Breach
): BreachView {
	const budget = breachBudget({ lowPower, reducedMotion });
	const outline = tornOutline();
	const frame = breachFrame(breach);
	const world = (m: Mesh) => {
		m.renderingGroupId = WORLD_GROUP;
		m.isPickable = false;
		return m;
	};

	// 1 and 2: the hole, a fan from the centre over the torn outline, at the
	// lip: on the hull face, just proud of it (#391).
	const hole = new Mesh('Breach', scene);
	const fan = new VertexData();
	const c = frame.at(0, 0, LIP_DEPTH);
	fan.positions = [c.x, c.y, c.z];
	for (const p of outline) {
		const w = frame.at(p.u, p.v, LIP_DEPTH);
		fan.positions.push(w.x, w.y, w.z);
	}
	fan.indices = [];
	for (let i = 0; i < outline.length; i++)
		fan.indices.push(0, 1 + i, 1 + ((i + 1) % outline.length));
	fan.applyToMesh(hole);
	hole.material = plainMaterial(scene, 'Breach hole', false);
	world(hole);
	rank(hole, 1);
	const reset = hole.clone('Breach depth reset');
	reset.material = plainMaterial(scene, 'Breach depth reset', true);
	world(reset);
	rank(reset, 2);

	// 3: the city. The hold first: floor, ceiling, walls, the far city.
	const { floor, ceiling, halfWidth, back } = HOLD;
	// The textures paint after boot (textures.ts); a dark placeholder until then.
	const blank = placeholder(scene);
	const hazy = { near: 300, far: back * 1.1, amount: CITY_LOOK.hazeRange[2] };

	const ground = new Builder(breach);
	const tile = 400;
	ground.quad(
		[
			[-halfWidth, floor, 0],
			[halfWidth, floor, 0],
			[halfWidth, floor, back],
			[-halfWidth, floor, back]
		],
		[
			[-halfWidth / tile, 0],
			[halfWidth / tile, 0],
			[halfWidth / tile, back / tile],
			[-halfWidth / tile, back / tile]
		],
		1
	);
	const roofing = new Builder(breach);
	const plate = 300;
	roofing.quad(
		[
			[-halfWidth, ceiling, 0],
			[halfWidth, ceiling, 0],
			[halfWidth, ceiling, back],
			[-halfWidth, ceiling, back]
		],
		[
			[-halfWidth / plate, 0],
			[halfWidth / plate, 0],
			[halfWidth / plate, back / plate],
			[-halfWidth / plate, back / plate]
		],
		0.9
	);
	for (const side of [-1, 1]) {
		roofing.quad(
			[
				[side * halfWidth, floor, 0],
				[side * halfWidth, floor, back],
				[side * halfWidth, ceiling, back],
				[side * halfWidth, ceiling, 0]
			],
			[
				[0, 0],
				[back / plate, 0],
				[back / plate, (ceiling - floor) / plate],
				[0, (ceiling - floor) / plate]
			],
			0.6
		);
	}
	const backdrop = new Builder(breach);
	backdrop.quad(
		[
			[-halfWidth, floor, back],
			[halfWidth, floor, back],
			[halfWidth, ceiling, back],
			[-halfWidth, ceiling, back]
		],
		[
			[0, 0],
			[1, 0],
			[1, 1],
			[0, 1]
		],
		1
	);
	// The towers: one mesh, one draw.
	const towers = new Builder(breach);
	cityLayout().forEach((t, i) => {
		const offset: [number, number] = [(i * 5) / 16, (i * 7) / 16];
		const u0 = t.u - t.width / 2,
			u1 = t.u + t.width / 2,
			d0 = t.d - t.depth / 2,
			d1 = t.d + t.depth / 2;
		const top = t.base + t.height;
		const shoulder = top - t.height * t.setback;
		block(towers, u0, u1, d0, d1, t.base, shoulder, offset);
		if (t.setback > 0) {
			const inset = 0.2;
			const iu = (u1 - u0) * inset,
				id = (d1 - d0) * inset;
			block(towers, u0 + iu, u1 - iu, d0 + id, d1 - id, shoulder, top, offset);
		}
	});

	const city = [
		ground.mesh('Breach floor', scene),
		roofing.mesh('Breach hold', scene),
		backdrop.mesh('Breach backdrop', scene),
		towers.mesh('Breach towers', scene)
	];
	const floorMaterial = cityMaterial(breach, scene, 'Breach floor', blank, hazy);
	const holdMaterial = cityMaterial(breach, scene, 'Breach hold', blank, hazy);
	// The far city carries its own haze.
	const farMaterial = cityMaterial(breach, scene, 'Breach backdrop', blank, { ...hazy, amount: 0 });
	const towerMaterial = cityMaterial(breach, scene, 'Breach towers', blank, hazy);
	city[0]!.material = floorMaterial;
	city[1]!.material = holdMaterial;
	city[2]!.material = farMaterial;
	city[3]!.material = towerMaterial;
	const onto = (material: ShaderMaterial) => (texture: BaseTexture) =>
		material.setTexture('map', texture);
	const painting = paintLater(
		scene,
		[
			{
				name: 'Breach windows',
				paint: paintWindows,
				width: 512,
				height: 512,
				wrap: true,
				use: onto(towerMaterial)
			},
			{
				name: 'Breach streets',
				paint: paintStreets,
				width: 512,
				height: 512,
				wrap: true,
				use: onto(floorMaterial)
			},
			{
				name: 'Breach plating',
				paint: paintCeiling,
				width: 256,
				height: 256,
				wrap: true,
				use: onto(holdMaterial)
			},
			{
				name: 'Breach city',
				paint: paintBackdrop,
				width: budget.backdrop.width,
				height: budget.backdrop.height,
				wrap: false,
				use: onto(farMaterial)
			}
		],
		paint
	);
	// One texture a frame after boot (textures.ts); if the camera starts close
	// (a debug pose), paint them all now rather than show the placeholder up
	// close. Close means the particles' range: the deck (1.9 km) is outside it.
	const nearing = scene.onBeforeRenderObservable.add(() => {
		const eye = scene.activeCamera?.globalPosition;
		if (!eye || !effectsAwake(eye, breach)) return;
		painting.hurry();
		scene.onBeforeRenderObservable.remove(nearing);
	});
	// Once they are all in there is nothing left to hurry.
	void painting.ready.then(() => scene.onBeforeRenderObservable.remove(nearing));
	for (const mesh of city) {
		world(mesh);
		rank(mesh, 3);
	}

	// 4: the torn lip, lit like the hull.
	const metal = new PBRMaterial('Breach torn hull', scene);
	metal.albedoColor = Color3.White();
	metal.metallic = 0.15;
	metal.roughness = 0.55;
	metal.backFaceCulling = false;
	metal.twoSidedLighting = true;
	const lip = [
		tearMesh('Breach flange', flange(outline)),
		tearMesh('Breach plates', shards(outline))
	];
	for (const mesh of lip) {
		mesh.material = metal;
		world(mesh);
		rank(mesh, 4);
	}
	onMeshes?.(lip);

	// 3.5: the doors (#200), only with the autopilot. Hull plating, a shade
	// darker than the paint round the hole, seen only through it.
	const plates: { mesh: Mesh; side: -1 | 1 }[] = [];
	if (doors) {
		const steel = new PBRMaterial('Breach doors', scene);
		steel.albedoColor = Color3.White();
		steel.metallic = 0.2;
		steel.roughness = 0.5;
		steel.backFaceCulling = false;
		steel.twoSidedLighting = true;
		stencilled(steel, 'test');
		const plating = { paint: [0.5, 0.51, 0.54], soot: [0.06, 0.055, 0.05] };
		for (const side of [-1, 1] as const) {
			const mesh = tearMesh(
				`Breach door ${side < 0 ? 'left' : 'right'}`,
				doorPlate(outline, side),
				plating
			);
			mesh.material = steel;
			world(mesh);
			rank(mesh, 3.5);
			// Lit and shaded, but casting nothing: drawn only through the hole,
			// their shadow would fall on the hull round it as a dark slab (#343).
			mesh.receiveShadows = true;
			plates.push({ mesh, side });
		}
	}
	const across = (() => {
		const o = frame.at(0, 0, 0);
		const u = frame.at(1, 0, 0);
		return new Vector3(u.x - o.x, u.y - o.y, u.z - o.z);
	})();
	let isOpen = true;
	let shut = 0;
	let fxOn = true;
	function shutTo(closed: number) {
		shut = closed;
		for (const { mesh, side } of plates) {
			const shift = doorShift(closed, side, outline);
			mesh.position.copyFrom(across).scaleInPlace(shift);
			// Wholly hidden behind the hull while open: no draw at all.
			mesh.setEnabled(isOpen && closed > 0);
		}
	}
	shutTo(0);

	const effects = createBreachEffects(scene, breach, outline, budget);

	function tearMesh(
		name: string,
		tear: TearMesh,
		{ paint, soot } = { paint: [0.6, 0.61, 0.64], soot: [0.05, 0.045, 0.04] }
	): Mesh {
		const positions: number[] = [];
		const colors: number[] = [];
		for (let i = 0; i < tear.positions.length; i += 3) {
			const p = frame.at(tear.positions[i]!, tear.positions[i + 1]!, tear.positions[i + 2]!);
			positions.push(p.x, p.y, p.z);
			// Hull paint where it is whole, scorched to near black at the lip.
			const burn = tear.shade[i / 3]!;
			for (let k = 0; k < 3; k++) colors.push(paint[k]! + (soot[k]! - paint[k]!) * burn);
			colors.push(1);
		}
		const mesh = new Mesh(name, scene);
		const data = new VertexData();
		data.positions = positions;
		data.indices = tear.indices;
		data.colors = colors;
		const normals: number[] = [];
		VertexData.ComputeNormals(positions, tear.indices, normals);
		data.normals = normals;
		data.applyToMesh(mesh);
		return mesh;
	}

	return {
		masked: [hole, reset, ...city, ...plates.map((p) => p.mesh)],
		ready: painting.ready,
		doors: shutTo,
		drawOver(meshes) {
			for (const mesh of meshes) rank(mesh, 5);
		},
		effects(on) {
			fxOn = on;
			effects.enable(on && isOpen);
		},
		open(on) {
			if (on === isOpen) return;
			isOpen = on;
			for (const mesh of [hole, reset, ...city, ...lip]) mesh.setEnabled(on);
			shutTo(shut);
			effects.enable(fxOn && on);
		},
		burst: () => effects.burst()
	};
}
