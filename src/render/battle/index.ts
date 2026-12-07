// The distant battle behind the SDF-1 (thin-slice spec beat 2, issue #60).
// Three meshes on a camera-relative shell, like the sky: flat cruiser
// silhouettes, tracer and beam lines, explosion flashes. All the motion runs
// in the vertex shaders off one time uniform, so a frame costs three draw
// calls and no CPU work beyond binding it. Look chosen by `?battle=`.
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Vector2, Vector3 } from '@babylonjs/core/Maths/math';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import type { Scene } from '@babylonjs/core/scene';
import { FLEET_MODEL, modelRoot } from '../gameAssets';
import { BACKDROP_GROUP } from '../groups';
import { STAR_RADIUS } from '../sky';
import type { Vec3 } from '../vec3';
import {
	BATTLE_LIGHT,
	FLASH_HOLE_GROWTH,
	FLASH_HOLE_OFFSET,
	generateBattle,
	shipOutline,
	tangents,
	type BattleLook,
	type BattlePlan,
	type ShipSpec
} from './plan';
import { HULLS, type HullsLook } from './fleet';
import { buildFleet, LOD_NAMES, prepareTemplates } from './hulls';

// Inside the star sphere (STAR_RADIUS) and backdrop box so the silhouettes
// hide the stars behind them. Camera-relative, so it is never any nearer.
const SHIP_RADIUS = 4500;
/** Gap between ships' shells, beyond the lit band's lift plus plane curvature (~15 m). */
const RANK_STEP = 60;
/** Room kept between the deepest ship and the star shell. */
export const STAR_MARGIN = 50;
export const FIRE_RADIUS = 4400;
/** Lit band sits this much nearer than the hull so it wins the depth test. */
export const TONE_LIFT = 30;

// Cel two-tone hull: olive-slate shadow and a lit top band; far ones haze to the sky.
const HULL_SHADOW: Vec3 = [0.13, 0.17, 0.15];
const HULL_LIT: Vec3 = [0.36, 0.44, 0.36];
const HAZE: Vec3 = [0.06, 0.09, 0.13];

const shipVertex = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec3 color;
uniform mat4 worldViewProjection;
varying vec3 vColor;
void main() {
	gl_Position = worldViewProjection * vec4(position, 1.0);
	vColor = color;
}`;

const shipFragment = /* glsl */ `
precision highp float;
varying vec3 vColor;
void main() {
	gl_FragColor = vec4(vColor, 1.0);
}`;

// A line between two points on the shell, a fixed number of pixels wide.
const tracerVertex = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec3 laneEnd;
attribute vec2 corner;
attribute vec4 motion;
attribute vec4 gate;
attribute vec4 color;
uniform mat4 worldViewProjection;
uniform vec2 pixel;
uniform float time;
varying vec3 vColor;
varying vec2 vUv;
void main() {
	float on = step(fract(time / gate.x + gate.y), gate.z);
	float u = fract(time * motion.y + motion.x) * (1.0 + motion.z) / color.w;
	float head = clamp(u, 0.0, 1.0);
	float tail = clamp(u - motion.z, 0.0, 1.0);
	vec4 a = worldViewProjection * vec4(position, 1.0);
	vec4 b = worldViewProjection * vec4(laneEnd, 1.0);
	if (a.w <= 0.0 || b.w <= 0.0 || on * (head - tail) <= 0.0) {
		gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
		vColor = vec3(0.0);
		vUv = vec2(0.0);
		return;
	}
	vec4 clip = mix(a, b, mix(tail, head, corner.x));
	vec2 d = (b.xy / b.w - a.xy / a.w) / pixel;
	vec2 n = normalize(vec2(-d.y, d.x) + 1e-6);
	clip.xy += n * corner.y * motion.w * pixel * clip.w;
	gl_Position = clip;
	vColor = color.rgb * gate.w;
	vUv = corner;
}`;

// A line only a pixel or two across (#74), so no core-and-sheath split to
// resolve: white-hot down the middle into its colour at the edge, dimmer to the tail.
const tracerFragment = /* glsl */ `
precision highp float;
varying vec3 vColor;
varying vec2 vUv;
void main() {
	float s = abs(vUv.y);
	float edge = 1.0 - smoothstep(0.85, 1.0, s);
	vec3 c = mix(vColor, vec3(1.0, 0.98, 0.93), 0.6 * (1.0 - s));
	gl_FragColor = vec4(c * edge * mix(0.2, 1.0, vUv.x), 1.0);
}`;

const LIFE = 0.32;
// One explosion a cycle, each at a fresh hashed spot near the slot's centre.
const flashVertex = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec3 axisA;
attribute vec3 axisB;
attribute vec2 corner;
attribute vec4 burst;
uniform mat4 worldViewProjection;
uniform vec2 pixel;
uniform float time;
uniform vec3 light;
varying vec2 vCorner;
varying vec2 vLight;
varying float vAge;
float hash(float x) { return fract(sin(x) * 43758.5453); }
void main() {
	float cycle = time / burst.x + burst.y;
	float age = fract(cycle) / ${LIFE.toFixed(2)};
	float n = mod(floor(cycle), 997.0) + burst.w;
	float h1 = hash(n * 12.9898), h2 = hash(n * 78.233), h3 = hash(n * 37.719);
	vec3 p = position + axisA * (h1 * 2.0 - 1.0) + axisB * (h2 * 2.0 - 1.0);
	vec4 clip = worldViewProjection * vec4(p, 1.0);
	if (age >= 1.0 || clip.w <= 0.0) {
		gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
		vCorner = vec2(0.0);
		vLight = vec2(0.0, 1.0);
		vAge = 1.0;
		return;
	}
	// Which way the light lies on screen from here: the battle light carried
	// through the same projection, so the crescents turn as the camera rolls.
	vec4 lit = worldViewProjection * vec4(p + light * 200.0, 1.0);
	vLight = normalize((lit.xy / lit.w - clip.xy / clip.w) / pixel + vec2(0.0, 1e-6));
	float size = burst.z * (0.55 + 0.9 * h3) * (0.35 + 0.65 * sqrt(age));
	clip.xy += corner * size * pixel * clip.w;
	gl_Position = clip;
	vCorner = corner;
	vAge = age;
}`;

// Cel explosion: flat white core, yellow, orange rim. As it dies a hole eats in
// from the side away from the light, leaving a crescent that faces it (#74);
// flashKeeps in plan.ts is the same test, under unit tests. The bands drift
// toward the light with it, so the hot core stays in the crescent.
const flashFragment = /* glsl */ `
precision highp float;
varying vec2 vCorner;
varying vec2 vLight;
varying float vAge;
void main() {
	float r = length(vCorner);
	float hole = ${FLASH_HOLE_GROWTH.toFixed(3)} * pow(vAge, 1.5);
	if (r > 1.0 || length(vCorner + vLight * ${FLASH_HOLE_OFFSET.toFixed(3)}) < hole) discard;
	float b = length(vCorner - vLight * 0.55 * vAge);
	vec3 c = vec3(1.0, 0.42, 0.14);
	if (b < 0.74) c = vec3(1.0, 0.82, 0.34);
	if (b < 0.46 * (1.0 - vAge * 0.7)) c = vec3(1.0, 1.0, 0.96);
	float fade = 1.0 - vAge;
	gl_FragColor = vec4(c * fade * (0.5 + 0.7 * fade), 1.0);
}`;

/**
 * Every mesh here is addressed by 16-bit indices, so devices without 32-bit
 * index support (OES_element_index_uint) still draw it, like the sky.
 */
const MAX_VERTICES = 65536;

function indices16(indices: ArrayLike<number>, vertices: number, name: string): Uint16Array {
	if (vertices > MAX_VERTICES) {
		throw new Error(`${name}: ${vertices} vertices overflow 16-bit indices (max ${MAX_VERTICES})`);
	}
	return Uint16Array.from(indices);
}

/** One vertex attribute buffer, written quad by quad. */
class Attribute {
	readonly data: Float32Array;
	constructor(
		readonly kind: string,
		readonly stride: number,
		vertices: number
	) {
		this.data = new Float32Array(vertices * stride);
	}
	set(vertex: number, ...values: number[]): void {
		this.data.set(values, vertex * this.stride);
	}
}

function quadIndices(quads: number, name: string): Uint16Array {
	const indices: number[] = [];
	for (let i = 0; i < quads; i++) {
		indices.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
	}
	return indices16(indices, quads * 4, name);
}

function finish(mesh: Mesh, attributes: Attribute[], indices: Uint16Array): Mesh {
	for (const a of attributes) mesh.setVerticesData(a.kind, a.data, false, a.stride);
	mesh.setIndices(indices);
	mesh.infiniteDistance = true;
	mesh.alwaysSelectAsActiveMesh = true;
	mesh.renderingGroupId = BACKDROP_GROUP;
	mesh.isPickable = false;
	return mesh;
}

function additive(
	scene: Scene,
	name: string,
	vertex: string,
	fragment: string,
	attributes: string[]
) {
	const material = new ShaderMaterial(
		name,
		scene,
		{ vertexSource: vertex, fragmentSource: fragment },
		{
			attributes,
			uniforms: ['worldViewProjection', 'pixel', 'time', 'light'],
			needAlphaBlending: true
		}
	);
	material.alphaMode = Constants.ALPHA_ADD;
	material.backFaceCulling = false;
	material.disableDepthWrite = true;
	return material;
}

/**
 * Each ship gets its own shell, the farthest (rank 0, most hazed) deepest, so
 * where two silhouettes overlap the depth agrees with the haze (#68 review).
 * The shells squeeze together for a crowded look so the deepest stays inside
 * the stars, which it must hide.
 */
export function shipRadius(rank: number, count: number): number {
	const step =
		count > 1 ? Math.min(RANK_STEP, (STAR_RADIUS - STAR_MARGIN - SHIP_RADIUS) / (count - 1)) : 0;
	return SHIP_RADIUS + (count - 1 - rank) * step;
}

/**
 * The deepest shell a ship can sit on with its whole outline inside the stars
 * (#132 review). A silhouette is flat, so its ends lie farther than its shell
 * by a factor that depends only on its angular size and shape: a cruiser tens
 * of degrees long would otherwise reach past the star shell, and stars,
 * depth-tested against it, would speck through its prow and stern. Painting in
 * draw order means pulling a ship nearer never changes what covers what.
 */
function fitShell(ship: ShipSpec): number {
	const span = Math.tan((ship.size * Math.PI) / 180);
	let stretch = 1;
	for (const piece of shipOutline(ship.seed)) {
		for (const [x, y] of piece.points) {
			stretch = Math.max(stretch, Math.hypot(1, x * span, y * span));
		}
	}
	return (STAR_RADIUS - STAR_MARGIN) / stretch;
}

/** Shader time wraps every 10 minutes: one invisible seam, and small floats on mediump GPUs. */
export function wrapTime(seconds: number): number {
	return seconds % 600;
}

/** The flat silhouettes' mesh: the 3D hulls replace it when they load. */
const FLAT_SHIPS = 'battle ships';

function buildShips(scene: Scene, plan: BattlePlan): Mesh | null {
	const positions: number[] = [],
		colors: number[] = [],
		indices: number[] = [];
	for (const [rank, ship] of plan.ships.entries()) {
		const d = ship.direction;
		const shell = Math.min(shipRadius(rank, plan.ships.length), fitShell(ship));
		const [right, up] = tangents(d);
		const c = Math.cos(ship.roll),
			s = Math.sin(ship.roll);
		const length = shell * Math.tan((ship.size * Math.PI) / 180);
		const fade = ship.haze * 0.65;
		for (const piece of shipOutline(ship.seed)) {
			const radius = shell - piece.tone * TONE_LIFT;
			const tone = piece.tone ? HULL_LIT : HULL_SHADOW;
			const base = positions.length / 3;
			for (const [x, y] of piece.points) {
				const px = (x * c - y * s) * length,
					py = (x * s + y * c) * length;
				for (let k = 0; k < 3; k++) {
					positions.push(d[k]! * radius + right[k]! * px + up[k]! * py);
					colors.push(tone[k]! + (HAZE[k]! - tone[k]!) * fade);
				}
			}
			for (let i = 1; i + 1 < piece.points.length; i++) indices.push(base, base + i, base + i + 1);
		}
	}
	if (positions.length === 0) return null;
	const mesh = new Mesh(FLAT_SHIPS, scene);
	mesh.setVerticesData(VertexBuffer.PositionKind, positions, false, 3);
	mesh.setVerticesData(VertexBuffer.ColorKind, colors, false, 3);
	mesh.setIndices(indices16(indices, positions.length / 3, FLAT_SHIPS));
	const material = new ShaderMaterial(
		'battle hulls',
		scene,
		{ vertexSource: shipVertex, fragmentSource: shipFragment },
		{ attributes: ['position', 'color'], uniforms: ['worldViewProjection'] }
	);
	material.backFaceCulling = false;
	// Painted in order, farthest ship first and each lit band after its hull,
	// rather than depth-tested: a near cruiser tens of degrees long is a flat
	// plane whose ends lie deeper than the shells behind it (#126). It still
	// writes depth, so it hides the stars.
	material.depthFunction = Constants.ALWAYS;
	mesh.material = material;
	mesh.infiniteDistance = true;
	mesh.alwaysSelectAsActiveMesh = true;
	mesh.renderingGroupId = BACKDROP_GROUP;
	mesh.isPickable = false;
	return mesh;
}

function buildTracers(scene: Scene, plan: BattlePlan): Mesh | null {
	const n = plan.tracers.length;
	if (n === 0) return null;
	const v = n * 4;
	const position = new Attribute(VertexBuffer.PositionKind, 3, v),
		laneEnd = new Attribute('laneEnd', 3, v),
		corner = new Attribute('corner', 2, v),
		motion = new Attribute('motion', 4, v),
		gate = new Attribute('gate', 4, v),
		color = new Attribute(VertexBuffer.ColorKind, 4, v);
	const corners = [0, -1, 1, -1, 1, 1, 0, 1];
	plan.tracers.forEach((t, i) => {
		for (let q = 0; q < 4; q++) {
			const k = i * 4 + q;
			position.set(k, ...scaled(t.from, FIRE_RADIUS));
			laneEnd.set(k, ...scaled(t.to, FIRE_RADIUS));
			corner.set(k, corners[q * 2]!, corners[q * 2 + 1]!);
			motion.set(k, t.phase, t.speed, t.length, t.width);
			gate.set(k, t.gatePeriod, t.gatePhase, t.duty, t.intensity);
			color.set(k, ...t.color, t.sweep);
		}
	});
	const mesh = new Mesh('battle fire', scene);
	const attributes = [position, laneEnd, corner, motion, gate, color];
	mesh.material = additive(
		scene,
		'battle fire',
		tracerVertex,
		tracerFragment,
		attributes.map((a) => a.kind)
	);
	return finish(mesh, attributes, quadIndices(n, 'battle fire'));
}

function buildFlashes(scene: Scene, plan: BattlePlan): Mesh | null {
	const n = plan.flashes.length;
	if (n === 0) return null;
	const v = n * 4;
	const position = new Attribute(VertexBuffer.PositionKind, 3, v),
		axisA = new Attribute('axisA', 3, v),
		axisB = new Attribute('axisB', 3, v),
		corner = new Attribute('corner', 2, v),
		burst = new Attribute('burst', 4, v);
	const corners = [-1, -1, 1, -1, 1, 1, -1, 1];
	plan.flashes.forEach((f, i) => {
		for (let q = 0; q < 4; q++) {
			const k = i * 4 + q;
			position.set(k, ...scaled(f.centre, FIRE_RADIUS));
			axisA.set(k, ...scaled(f.axisA, FIRE_RADIUS));
			axisB.set(k, ...scaled(f.axisB, FIRE_RADIUS));
			corner.set(k, corners[q * 2]!, corners[q * 2 + 1]!);
			burst.set(k, f.period, f.phase, f.size, f.seed);
		}
	});
	const mesh = new Mesh('battle flashes', scene);
	const attributes = [position, axisA, axisB, corner, burst];
	const material = additive(
		scene,
		'battle flashes',
		flashVertex,
		flashFragment,
		attributes.map((a) => a.kind)
	);
	// Constant, so set once here, well before the first frame binds it.
	material.setVector3('light', new Vector3(...BATTLE_LIGHT));
	mesh.material = material;
	return finish(mesh, attributes, quadIndices(n, 'battle flashes'));
}

function scaled(d: Vec3, r: number): [number, number, number] {
	return [d[0] * r, d[1] * r, d[2] * r];
}

export interface BattleOptions {
	/** Flat silhouettes or the 3D flagship (`?hulls=`, fleet.ts); flat when omitted. */
	readonly hulls?: HullsLook;
	/** A low-power device (devices/phone.ts isLowPower) gets the light model only. */
	readonly lowPower?: boolean;
}

/**
 * Builds the backdrop battle for a look (`pickBattle`); `?battle=off` builds
 * nothing. The gunfire and explosions are built here at once; the hulls too
 * when they are flat. 3D hulls need the model, so loadBattle adds them.
 */
export function createBattle(scene: Scene, look: BattleLook, options: BattleOptions = {}): Mesh[] {
	const plan = generateBattle(look);
	const ships = options.hulls?.model ? null : buildShips(scene, plan);
	const animated = [buildTracers(scene, plan), buildFlashes(scene, plan)].filter(
		(m): m is Mesh => m !== null
	);
	const meshes = ships ? [ships, ...animated] : animated;
	if (animated.length === 0) return meshes;
	// Seconds since the battle was built, advanced by the engine's frame time so
	// a stalled tab resumes where it left off rather than jumping.
	let time = 0;
	const pixel = new Vector2();
	const materials = animated.map((mesh) => mesh.material as ShaderMaterial);
	// Set before the frame, not from onBind: a material uploads its values
	// before it notifies onBind, so those would land a frame late, and the very
	// first frame would draw zero-width tracers (#68 review).
	scene.onBeforeRenderObservable.add(() => {
		const engine = scene.getEngine();
		time += Math.min(engine.getDeltaTime(), 100) / 1000;
		const w = engine.getRenderWidth(),
			h = engine.getRenderHeight();
		// Widths are given at 800 px of height and scale with it, like the stars.
		const s = Math.max(1, h / 800);
		pixel.set((2 * s) / w, (2 * s) / h);
		for (const material of materials) {
			material.setVector2('pixel', pixel);
			material.setFloat('time', wrapTime(time));
		}
	});
	return meshes;
}

/** Depth the 3D hulls may draw into: behind the gunfire, in front of the stars (#132). */
export const HULL_NEAR = FIRE_RADIUS + 20;
export const HULL_FAR = STAR_RADIUS - STAR_MARGIN;

/** The battle as `loadBattle` starts it. */
export interface LoadingBattle {
	/** Settles once the battle has its final ships: true for the 3D hulls, false if the silhouettes stay. Never rejects. */
	readonly hulls: Promise<boolean>;
}

/**
 * The battle with its hulls (#155): createBattle with the flat silhouettes at
 * once, then, for a 3D look, the flagship model loaded and cloned once per
 * planned ship, swapped in for the silhouettes when it arrives. Boot never
 * waits for it (#155 review): a stalled request leaves the silhouettes up.
 */
export function loadBattle(
	scene: Scene,
	look: BattleLook,
	options: BattleOptions = {}
): LoadingBattle {
	const hulls = options.hulls ?? HULLS.flat;
	createBattle(scene, look, { ...options, hulls: HULLS.flat });
	const plan = generateBattle(look);
	if (!hulls.model || plan.ships.length === 0) return { hulls: Promise.resolve(false) };
	return { hulls: loadHulls(scene, plan, hulls, options.lowPower ?? false) };
}

/** On a low-power device: no full model to decode and no normal map to fetch. */
function lightOnly(data: unknown): void {
	const json = (data as { json?: GltfJson }).json;
	for (const node of json?.nodes ?? []) if (node.name === LOD_NAMES[0]) delete node.mesh;
	for (const material of json?.materials ?? []) delete material.normalTexture;
}

interface GltfJson {
	nodes?: { name?: string; mesh?: number }[];
	materials?: { normalTexture?: unknown }[];
}

async function loadHulls(
	scene: Scene,
	plan: BattlePlan,
	look: HullsLook,
	lowPower: boolean
): Promise<boolean> {
	// Into a container, so a load that fails part way leaves nothing in the scene.
	let container: AssetContainer | null = null;
	try {
		container = await LoadAssetContainerAsync(`${modelRoot(FLEET_MODEL)}scene.gltf`, scene, {
			pluginOptions: { gltf: lowPower ? { onParsed: lightOnly } : {} }
		});
		if (scene.isDisposed) {
			container.dispose();
			return false;
		}
		container.addAllToScene();
		const templates = prepareTemplates(container.meshes);
		if (!templates) {
			container.dispose();
			return false;
		}
		const ships = buildFleet(plan, templates, {
			look,
			lowPower,
			near: HULL_NEAR,
			far: HULL_FAR,
			hazeColor: HAZE,
			// Lighter than the silhouettes (0.65): a lit hull already falls off into shadow.
			hazeMax: 0.4
		});
		if (ships.length === 0) {
			container.dispose();
			return false;
		}
		scene.getMeshByName(FLAT_SHIPS)?.dispose(false, true);
		return true;
	} catch (error) {
		console.warn('battle: the flagship model did not load; keeping the silhouettes', error);
		container?.dispose();
		return false;
	}
}
