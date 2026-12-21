// Ceiling light shafts (#2248, Options > Experimental "Ceiling light shafts",
// `?shafts=on`): long pale shafts slanting down from the hold's ceiling lights
// through the city's air, with a height fog that sits thicker at the street
// and the ceiling lights glowing through the haze (CityLook.atmosphere,
// shader.ts ATMOS_DECL). David's ask, one look: "light cutting through hazy
// air", inside "an impossibly large, enclosed artificial sky".
//
// Faked, not volumetric: a quad a shaft, turned about its own slanted axis to
// face the eye in the vertex shader, soft across and fading toward the
// street, screen-blended so it lifts dark faces more than pale ones and
// never pushes an unlit wall past bloom's threshold (#1248). One mesh, one
// draw call, no pass, no depth write; the city hides what stands in front.
// The shafts fall along the ceiling's daylight (CityLook.key), the way the
// cel bands and the cast shadows already lie, so the light reads as one sun.
//
// A shaft follows its bay's lights: when a hit on the hull outside (#743)
// blinks them out, its shaft goes with them, by the same rule (shader.ts
// SHIP_DIP on the bay's own light seed, at the shaft's top).
//
// Phones (devices/phone.ts isLowPower) get the height fog and the glow, no
// shafts: their fill is what a big blended quad costs, and bloom is off there
// already (#196), so the shafts' overdraw buys least on them.
//
// Taste (colour-lighting): a guess, not yet seen by David.
import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Vector3, Vector4 } from '@babylonjs/core/Maths/math';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import type { CeilingBay, HoldDress } from '../../core/city/holdDress';
import { CITY } from '../../core/city/layout';
import type { ShipHit } from '../../core/city/shipHits';
import { WORLD_GROUP } from '../groups';
import { noShadow } from '../shadowPolicy';
import { lightSeed } from './holdDress';
import type { Atmosphere, CityLook } from './looks';
import { SHIP_DIP } from './shader';

// `?shafts=on` (render/city/biome: the shafts, and CityLook.atmosphere for the city's shaders): `view`.
export function pickLightShafts(search: string): boolean {
	const raw = new URLSearchParams(search).get('shafts')?.trim().toLowerCase();
	return raw === 'on' || raw === '1' || raw === 'true';
}

/** The hold's air with the switch on: a light street fog, the lights through the haze. */
export const SHAFT_AIR: Atmosphere = { fog: 0.2, fogHeight: 70, lampGlow: 1 };

export const SHAFTS = {
	/** Shafts a lit bay throws, by its light: strips and panels light more of it than round fixtures. */
	perBay: { strips: 2, rounds: 2, panels: 3 } as const,
	/** Half a shaft's width at the ceiling (m), by its light, and how much wider it is at its foot. */
	half: { strips: 9, rounds: 7, panels: 13 } as const,
	spread: 0.7,
	/** Kept off the bay's girders and ribs (m). */
	inset: 22,
	/** Where it has faded out: this high over the street (m). */
	foot: 25,
	/** How much it lifts what is behind it, at its brightest (screen blend, 0-1). */
	strength: 0.16,
	/** Metres from the eye: nothing inside `near.x`, all of it past `near.y`, so flying through one is no wash. */
	near: [20, 90] as const,
	/** Its share of the haze it keeps, so it thins into the distance like everything else. */
	hazeKeep: 0.35
} as const;

/** One shaft: its top on the ceiling, its half width there, and its bay's light seed (SHIP_DIP). */
export interface Shaft {
	readonly x: number;
	readonly z: number;
	readonly half: number;
	readonly seed: number;
}

/** Deterministic in the bay's own seed: no draw from the layout's stream (rule 4). */
const frac = (v: number) => v - Math.floor(v);
const jitter = (seed: number, k: number) => frac(Math.sin(seed * 9301.7 + k * 49.297) * 43758.5453);

/** Every shaft the dressed ceiling throws: none from a dark bay. */
export function shaftsOf(dress: Pick<HoldDress, 'bays'>): Shaft[] {
	const out: Shaft[] = [];
	for (const b of dress.bays) {
		if (b.light === 'dark') continue;
		const n = SHAFTS.perBay[b.light];
		const seed = lightSeed(b.light, b.seed);
		for (let k = 0; k < n; k++) out.push(shaftIn(b, k, n, seed));
	}
	return out;
}

function shaftIn(b: CeilingBay, k: number, n: number, seed: number): Shaft {
	const light = b.light as Exclude<CeilingBay['light'], 'dark'>;
	const x0 = b.x0 + SHAFTS.inset,
		x1 = b.x1 - SHAFTS.inset;
	const z0 = b.z0 + SHAFTS.inset,
		z1 = b.z1 - SHAFTS.inset;
	// Spread down the bay's long side (z), each in its own stretch, nudged within it.
	const along = (k + 0.2 + 0.6 * jitter(b.seed, k)) / n;
	return {
		x: x0 + (x1 - x0) * (0.2 + 0.6 * jitter(b.seed, k + 7)),
		z: z0 + (z1 - z0) * along,
		half: SHAFTS.half[light] * (0.8 + 0.4 * jitter(b.seed, k + 13)),
		seed
	};
}

/** Unit, down along the shafts: away from the ceiling's daylight (CityLook.key). */
export function shaftDirection(key: readonly [number, number, number]): [number, number, number] {
	const l = Math.hypot(key[0], key[1], key[2]) || 1;
	return [-key[0] / l, -key[1] / l, -key[2] / l];
}

/** A shaft's length (m): from the ceiling down to `SHAFTS.foot` over the street, along `dir`. */
export function shaftLength(dir: readonly [number, number, number]): number {
	return (CITY.ceiling - SHAFTS.foot) / Math.max(-dir[1], 0.2);
}

const VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
// xz the shaft's top on the ceiling, z its half width, w its bay's light seed.
attribute vec4 shaft;
uniform mat4 viewProjection;
uniform vec3 eye;
uniform vec3 dir;
// x length (m), y how much wider at its foot, z the ceiling's height.
uniform vec3 size;
varying vec2 vUv;
varying vec3 vPos;
varying float vSeed;
varying float vFar;
varying float vSide;
void main() {
	vec3 top = vec3(shaft.x, size.z, shaft.y);
	vec3 axis = top + dir * size.x * position.y;
	vec3 toEye = eye - axis;
	vec3 side = cross(dir, toEye);
	float l = length(side);
	side = l > 1e-3 ? side / l : vec3(1.0, 0.0, 0.0);
	vec3 w = axis + side * position.x * shaft.z * (1.0 + size.y * position.y);
	vUv = position.xy;
	vPos = top;
	vSeed = shaft.w;
	vFar = length(w - eye);
	// Seen end on, a shaft is a thin smear: fade it as the eye lines up with it.
	vSide = l / max(length(toEye), 1e-3);
	gl_Position = viewProjection * vec4(w, 1.0);
}`;

const FRAGMENT = /* glsl */ `
precision highp float;
varying vec2 vUv;
varying vec3 vPos;
varying float vSeed;
varying float vFar;
varying float vSide;
uniform vec3 hazeRange;
uniform vec4 shipHit;
uniform vec3 colour;
// x strength, y near start, z near full, w the haze's share it keeps.
uniform vec4 look;
float hash(vec2 c) { return fract(sin(dot(c, vec2(127.1, 311.7))) * 43758.5453); }
${SHIP_DIP}
void main() {
	// Across: soft, a round beam's thickness. Along: bright at the ceiling, gone by its foot.
	float across = 1.0 - vUv.x * vUv.x;
	across *= across;
	float down = smoothstep(0.0, 0.04, vUv.y) * (1.0 - smoothstep(0.3, 1.0, vUv.y));
	float near = smoothstep(look.y, look.z, vFar);
	float h = smoothstep(hazeRange.x, hazeRange.y, vFar) * hazeRange.z;
	float a = look.x * across * down * near * smoothstep(0.15, 0.6, vSide) * (1.0 - h * (1.0 - look.w));
	a *= shipDip(vSeed);
	if (a < 0.002) discard;
	gl_FragColor = vec4(colour * a, 1.0);
}`;

export interface LightShaftsView {
	readonly mesh: Mesh;
	/** How many shafts it draws (two triangles each). */
	readonly count: number;
	/** A hit on the hull outside (#743): the shafts blink with their bays' lights. Null puts them back. */
	shipHit(hit: ShipHit | null): void;
	dispose(): void;
}

export function createLightShaftsView(
	scene: Scene,
	dress: Pick<HoldDress, 'bays'>,
	look: CityLook
): LightShaftsView {
	const shafts = shaftsOf(dress);
	const positions: number[] = [];
	const shaftData: number[] = [];
	const indices: number[] = [];
	shafts.forEach((s, i) => {
		positions.push(-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0);
		for (let v = 0; v < 4; v++) shaftData.push(s.x, s.z, s.half, s.seed);
		const o = i * 4;
		indices.push(o, o + 1, o + 2, o, o + 2, o + 3);
	});
	const mesh = new Mesh('City light shafts', scene);
	const data = new VertexData();
	data.positions = positions;
	data.indices = indices;
	data.applyToMesh(mesh, false);
	mesh.setVerticesData('shaft', shaftData, false, 4);

	const mat = new ShaderMaterial(
		'City light shafts',
		scene,
		{ vertexSource: VERTEX, fragmentSource: FRAGMENT },
		{
			attributes: ['position', 'shaft'],
			uniforms: ['viewProjection', 'eye', 'dir', 'size', 'hazeRange', 'shipHit', 'colour', 'look'],
			needAlphaBlending: true
		}
	);
	// Screen: dst + src·(1 − dst). It lifts a dark face more than a pale one,
	// and a face under bloom's threshold stays under it (#1248).
	mat.alphaMode = Constants.ALPHA_SCREENMODE;
	mat.backFaceCulling = false;
	mat.disableDepthWrite = true;
	const dir = shaftDirection(look.key);
	mat.setVector3('dir', new Vector3(...dir));
	mat.setVector3('size', new Vector3(shaftLength(dir), SHAFTS.spread, CITY.ceiling));
	mat.setVector3('hazeRange', new Vector3(...look.hazeRange));
	// The ceiling light's own colour (shader.ts HOLD_CEILING).
	mat.setVector3('colour', new Vector3(1, 0.98, 0.9));
	mat.setVector4(
		'look',
		new Vector4(SHAFTS.strength, SHAFTS.near[0], SHAFTS.near[1], SHAFTS.hazeKeep)
	);
	const hit = new Vector4(0, 0, 0, 0);
	mat.setVector4('shipHit', hit);
	const eye = new Vector3();
	const follow = scene.onBeforeRenderObservable.add(() => {
		const camera = scene.activeCamera;
		if (!camera) return;
		eye.copyFrom(camera.globalPosition);
		mat.setVector3('eye', eye);
	});
	mesh.material = mat;
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	// Its vertices move in the shader: its bounds mean nothing to the culler.
	mesh.alwaysSelectAsActiveMesh = true;
	mesh.doNotSyncBoundingInfo = true;
	mesh.freezeWorldMatrix();
	// Light in the air: nothing to cast (#1650).
	noShadow([mesh], 'vfx');
	mesh.setEnabled(shafts.length > 0);

	return {
		mesh,
		count: shafts.length,
		shipHit(h) {
			hit.set(h?.x ?? 0, h?.z ?? 0, h?.s ?? 0, h?.seed ?? 0);
			mat.setVector4('shipHit', hit);
		},
		dispose() {
			scene.onBeforeRenderObservable.remove(follow);
			mesh.dispose();
			mat.dispose();
		}
	};
}
