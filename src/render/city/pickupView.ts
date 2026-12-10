// Protoculture pickups (#361, #576): David's Gemini doll in the city's cel
// look, thin-instanced with a slow turn and soft bob. The original crystal
// stays visible until the kit loads, or if it fails. The glint and collection
// burst keep their original shaders. No bloom, no sprites.
//
// Three draw calls with the single-part doll, glints and bursts. At most three
// pickups (the current building's or nearby rubble's) are handed in.
import { Vector2, Vector3 } from '@babylonjs/core/Maths/math';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import type { Scene } from '@babylonjs/core/scene';
import '@babylonjs/core/Shaders/ShadersInclude/instancesDeclaration';
import '@babylonjs/core/Shaders/ShadersInclude/instancesVertex';
import { PICKUP_KINDS, type Pickup } from '../../core/city/protoculture';
import { WORLD_GROUP } from '../groups';
import { rgb } from './geometry';
import type { CityLook } from './looks';
import { InstanceSet, instanceMatrix, loadKit } from './kitView';
import type { Placement } from '../../core/city/dressing';

/** The look, in one place (taste: colour-lighting, a guess not yet seen by David). Metres and ms. */
export const PICKUP_LOOK = {
	/** Facets alternate these two: a pale aqua and a paler. */
	facets: [rgb('#aeeedd'), rgb('#e3fff4')],
	/** The glint's rim and core, and the pick-up burst's. */
	glintRim: [0.68, 0.96, 0.88],
	glintCore: [1, 1, 0.96],
	burstRim: [1, 0.82, 0.9],
	burstCore: [1, 1, 1],
	/** The crystal's bottom tip over the floor (m): it hovers about knee high. */
	hover: 0.55,
	/** A glint's radius (m), and where it sits on the crystal (right, up of its middle). */
	glintRadius: 0.27,
	glintAt: [0.1, 0.12],
	/** The burst: its widest radius (m) and how long it lasts (ms). */
	burstRadius: 0.75,
	burstMs: 320
} as const;

/** The most a building holds, and the bursts that can overlap. */
const SLOTS = 3;
/** The most drawn at once: a building's own, or what lies on rubble near (#531). */
export const PICKUP_SLOTS = SLOTS;
const BURSTS = 4;

const HEIGHT = PICKUP_KINDS.crystal.height;
/** The crystal: a hexagonal bipyramid, tip to tip HEIGHT, widest a third of the way up. */
const WIDTH = 0.15;
const WAIST = 0.36 * HEIGHT;

function crystal() {
	const ring: [number, number][] = [];
	for (let i = 0; i < 6; i++)
		ring.push([Math.cos((i * Math.PI) / 3) * WIDTH, Math.sin((i * Math.PI) / 3) * WIDTH]);
	const bottom: [number, number, number] = [0, 0, 0];
	const top: [number, number, number] = [0, HEIGHT, 0];
	const positions: number[] = [];
	const normals: number[] = [];
	const colors: number[] = [];
	const bary: number[] = [];
	const tri = (a: number[], b: number[], c: number[], shade: number) => {
		const ux = b[0]! - a[0]!,
			uy = b[1]! - a[1]!,
			uz = b[2]! - a[2]!;
		const vx = c[0]! - a[0]!,
			vy = c[1]! - a[1]!,
			vz = c[2]! - a[2]!;
		let nx = uy * vz - uz * vy,
			ny = uz * vx - ux * vz,
			nz = ux * vy - uy * vx;
		const l = Math.hypot(nx, ny, nz) || 1;
		nx /= l;
		ny /= l;
		nz /= l;
		const col = PICKUP_LOOK.facets[shade % 2]!;
		[a, b, c].forEach((p, i) => {
			positions.push(p[0]!, p[1]!, p[2]!);
			normals.push(nx, ny, nz);
			colors.push(col[0], col[1], col[2], 1);
			bary.push(i === 0 ? 1 : 0, i === 1 ? 1 : 0, i === 2 ? 1 : 0);
		});
	};
	for (let i = 0; i < 6; i++) {
		const p = ring[i]!,
			q = ring[(i + 1) % 6]!;
		const a = [p[0], WAIST, p[1]],
			b = [q[0], WAIST, q[1]];
		// Outward-facing, counter-clockwise seen from outside, as the other meshes here.
		tri(a, top, b, i);
		tri(a, b, bottom, i + 1);
	}
	return { positions, normals, colors, bary };
}

/** A four-pointed sparkle, in (x, y, rim 0 | core 1): long points and short between, fanned from the middle. */
function star() {
	const positions: number[] = [];
	const radii = [1, 0.26, 0.7, 0.26, 1, 0.26, 0.7, 0.26];
	for (const [layer, scale] of [
		[0, 1],
		[1, 0.5]
	] as const)
		for (let i = 0; i < 8; i++) {
			const a0 = (i / 8) * Math.PI * 2,
				a1 = ((i + 1) / 8) * Math.PI * 2;
			const r0 = radii[i]! * scale,
				r1 = radii[(i + 1) % 8]! * scale;
			positions.push(
				0,
				0,
				layer,
				Math.cos(a0) * r0,
				Math.sin(a0) * r0,
				layer,
				Math.cos(a1) * r1,
				Math.sin(a1) * r1,
				layer
			);
		}
	return positions;
}

const CRYSTAL_VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec3 normal;
attribute vec4 color;
attribute vec3 bary;
#include<instancesDeclaration>
uniform mat4 viewProjection;
uniform float time;
varying vec3 vPos;
varying vec3 vNormal;
varying vec3 vColor;
varying vec3 vBary;
void main() {
#include<instancesVertex>
	vec3 o = finalWorld[3].xyz;
	float ph = fract(sin(dot(o.xz, vec2(12.9898, 78.233))) * 43758.5453) * 6.2831;
	// A slow turn (about seven seconds a round), a soft bob.
	float a = time * 0.9 + ph;
	float c = cos(a);
	float s = sin(a);
	vec3 p = vec3(c * position.x + s * position.z, position.y, -s * position.x + c * position.z);
	vNormal = vec3(c * normal.x + s * normal.z, normal.y, -s * normal.x + c * normal.z);
	vec4 w = finalWorld * vec4(p, 1.0);
	w.y += sin(time * 1.7 + ph) * 0.05;
	vPos = w.xyz;
	vColor = color.rgb;
	vBary = bary;
	gl_Position = viewProjection * w;
}`;

const CRYSTAL_FRAGMENT = /* glsl */ `
#extension GL_OES_standard_derivatives : enable
precision highp float;
varying vec3 vPos;
varying vec3 vNormal;
varying vec3 vColor;
varying vec3 vBary;
uniform vec3 eye;
uniform vec3 key;
uniform vec3 haze;
uniform vec3 hazeRange;
uniform vec3 ink;
uniform vec3 bands;
void main() {
	vec3 n = normalize(vNormal);
	float d = dot(n, key) * 0.5 + 0.5;
	float k = floor(d * bands.x + 0.15) / bands.x;
	// Never dark: a glowing thing, its shade side one band down from white.
	vec3 color = vColor * mix(0.78, 1.0, clamp(k, 0.0, 1.0));
	vec3 e = vBary / max(fwidth(vBary), vec3(1e-5));
	float edge = 1.0 - smoothstep(ink.y * 0.5, ink.y, min(min(e.x, e.y), e.z));
	float far = length(vPos - eye);
	edge *= 0.55 * ink.x * (1.0 - smoothstep(ink.z * 0.4, ink.z, far));
	color = mix(color, vec3(0.2, 0.42, 0.42), edge);
	float h = smoothstep(hazeRange.x, hazeRange.y, far) * hazeRange.z;
	gl_FragColor = vec4(mix(color, haze, h), 1.0);
}`;

const STAR_VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
#include<instancesDeclaration>
uniform mat4 viewProjection;
uniform vec3 right;
uniform vec3 up;
uniform vec3 eye;
uniform float time;
// 1 for a glint beside a crystal (twinkles, sits on its shoulder), 0 for a burst.
uniform float glint;
uniform vec2 shoulder;
varying float vCore;
void main() {
#include<instancesVertex>
	vec3 o = finalWorld[3].xyz;
	float size = length(finalWorld[0].xyz);
	float ph = fract(sin(dot(o.xz, vec2(12.9898, 78.233))) * 43758.5453) * 6.2831;
	float k = 1.0;
	if (glint > 0.5) {
		// Mostly a pin-prick, a bright flare now and then.
		k = 0.4 + 0.6 * pow(max(0.0, sin(time * 2.1 + ph * 3.0)), 3.0);
		o += right * shoulder.x + up * shoulder.y;
		o.y += sin(time * 1.7 + ph) * 0.05;
	}
	vec3 toEye = normalize(eye - o);
	// The core a hair nearer the eye than the rim, so it is not z-fought.
	vec3 p = o + (right * position.x + up * position.y) * size * k + toEye * (0.01 + position.z * 0.02);
	vCore = position.z;
	gl_Position = viewProjection * vec4(p, 1.0);
}`;

const STAR_FRAGMENT = /* glsl */ `
precision highp float;
varying float vCore;
uniform vec3 rim;
uniform vec3 core;
void main() {
	gl_FragColor = vec4(vCore > 0.5 ? core : rim, 1.0);
}`;

function crystalMaterial(scene: Scene, look: CityLook): ShaderMaterial {
	const m = new ShaderMaterial(
		'Protoculture',
		scene,
		{ vertexSource: CRYSTAL_VERTEX, fragmentSource: CRYSTAL_FRAGMENT },
		{
			attributes: ['position', 'normal', 'color', 'bary'],
			uniforms: [
				'world',
				'viewProjection',
				'eye',
				'time',
				'key',
				'haze',
				'hazeRange',
				'ink',
				'bands'
			]
		}
	);
	m.setVector3('key', new Vector3(...look.key).normalize());
	m.setVector3('haze', new Vector3(...look.haze));
	m.setVector3('hazeRange', new Vector3(...look.hazeRange));
	m.setVector3('ink', new Vector3(look.ink, look.inkWidth, look.inkFade));
	m.setVector3('bands', new Vector3(...look.bands));
	m.backFaceCulling = false;
	return m;
}

function starMaterial(
	scene: Scene,
	name: string,
	glint: boolean,
	rim: readonly number[],
	core: readonly number[]
): ShaderMaterial {
	const m = new ShaderMaterial(
		name,
		scene,
		{ vertexSource: STAR_VERTEX, fragmentSource: STAR_FRAGMENT },
		{
			attributes: ['position'],
			uniforms: [
				'world',
				'viewProjection',
				'right',
				'up',
				'eye',
				'time',
				'glint',
				'shoulder',
				'rim',
				'core'
			]
		}
	);
	m.setFloat('glint', glint ? 1 : 0);
	m.setVector2('shoulder', new Vector2(PICKUP_LOOK.glintAt[0], PICKUP_LOOK.glintAt[1]));
	m.setVector3('rim', new Vector3(rim[0], rim[1], rim[2]));
	m.setVector3('core', new Vector3(core[0], core[1], core[2]));
	m.backFaceCulling = false;
	return m;
}

interface Instanced {
	readonly mesh: Mesh;
	readonly buffer: Float32Array;
	/** Draws the first `count` slots, as the buffer holds them now. */
	set(count: number): void;
}

/** A mesh of loose triangles (sequential indices) thin-instanced `slots` times. */
function instanced(
	scene: Scene,
	name: string,
	material: ShaderMaterial,
	geometry: {
		positions: number[];
		normals?: number[];
		colors?: number[];
		bary?: number[];
	},
	slots: number
): Instanced {
	const mesh = new Mesh(name, scene);
	const data = new VertexData();
	data.positions = geometry.positions;
	if (geometry.normals) data.normals = geometry.normals;
	if (geometry.colors) data.colors = geometry.colors;
	data.indices = Array.from({ length: geometry.positions.length / 3 }, (_, i) => i);
	data.applyToMesh(mesh, false);
	if (geometry.bary) mesh.setVerticesData('bary', geometry.bary, false, 3);
	mesh.material = material;
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	mesh.alwaysSelectAsActiveMesh = true;
	const buffer = new Float32Array(slots * 16);
	mesh.thinInstanceSetBuffer('matrix', buffer, 16, false);
	mesh.thinInstanceCount = 0;
	mesh.setEnabled(false);
	return {
		mesh,
		buffer,
		set(count) {
			mesh.thinInstanceCount = count;
			mesh.setEnabled(count > 0);
			mesh.thinInstanceBufferUpdated('matrix');
		}
	};
}

export interface PickupView {
	/** This frame: the pickups to draw (one building's, the uncollected), the time step and the camera. */
	frame(pickups: readonly Pickup[], dtMs: number, eye: Vector3, right: Vector3, up: Vector3): void;
	/** A cel burst at a spot on the floor (where a pickup was). */
	burst(x: number, y: number, z: number): void;
	/** Draw calls and triangles this frame, for the budget. */
	stats(): { drawCalls: number; triangles: number };
	dispose(): void;
}

export function createPickupView(scene: Scene, look: CityLook): PickupView {
	const body = crystal();
	const sparkle = star();
	const crystalMat = crystalMaterial(scene, look);
	const glintMat = starMaterial(
		scene,
		'Protoculture glint',
		true,
		PICKUP_LOOK.glintRim,
		PICKUP_LOOK.glintCore
	);
	const burstMat = starMaterial(
		scene,
		'Protoculture burst',
		false,
		PICKUP_LOOK.burstRim,
		PICKUP_LOOK.burstCore
	);
	const crystals = instanced(scene, 'Protoculture', crystalMat, body, SLOTS);
	const glints = instanced(scene, 'Protoculture glints', glintMat, { positions: sparkle }, SLOTS);
	const bursts = instanced(scene, 'Protoculture bursts', burstMat, { positions: sparkle }, BURSTS);
	const mats = [crystalMat, glintMat, burstMat];
	const live: { x: number; y: number; z: number; age: number }[] = [];
	let shown = '';
	let time = 0;
	let dolls: InstanceSet | null = null;
	let disposed = false;
	void loadKit(scene, 'doll')
		.then((items) => {
			if (disposed || !items.has('doll/doll')) return;
			dolls = new InstanceSet(
				scene,
				items,
				[{ item: 'doll/doll', x: 0, y: 0, z: 0, yaw: 0, scale: 1, prop: -1 }],
				{ name: 'Protoculture', look, parent: null, reach: () => 1000 }
			);
			dolls.setPoser((p, buffer, slot) => {
				// Match the crystal's slow turn and five-centimetre bob.
				const seed = Math.sin(p.x * 12.9898 + p.z * 78.233) * 43758.5453;
				const phase = (seed - Math.floor(seed)) * 6.2831;
				instanceMatrix(
					buffer,
					slot,
					p.x,
					p.y + Math.sin(time * 1.7 + phase) * 0.05,
					p.z,
					time * 0.9 + phase,
					1
				);
				return true;
			});
			// Force the fallback and placements to refresh even if IDs stay unchanged.
			shown = '\0';
		})
		.catch((e: unknown) => console.warn('Protoculture: doll model did not load', e));

	const draw = (b: Instanced, count: number) => {
		b.set(count);
	};
	return {
		frame(pickups, dtMs, eye, right, up) {
			if (disposed) return;
			time += dtMs / 1000;
			const key = pickups.map((p) => p.id).join();
			if (key !== shown) {
				shown = key;
				pickups.forEach((p, i) => {
					const y = p.y + PICKUP_LOOK.hover;
					instanceMatrix(crystals.buffer, i, p.x, y, p.z, 0, 1);
					instanceMatrix(glints.buffer, i, p.x, y + HEIGHT * 0.5, p.z, 0, PICKUP_LOOK.glintRadius);
				});
				draw(crystals, dolls ? 0 : pickups.length);
				draw(glints, pickups.length);
				dolls?.replace(
					pickups.map((p): Placement => ({
						item: 'doll/doll',
						x: p.x,
						y: p.y + PICKUP_LOOK.hover,
						z: p.z,
						yaw: 0,
						scale: 1,
						prop: -1
					}))
				);
			}
			dolls?.setEye(eye);
			dolls?.updateFixed(eye);
			for (let i = live.length - 1; i >= 0; i--) {
				live[i]!.age += dtMs;
				if (live[i]!.age >= PICKUP_LOOK.burstMs) live.splice(i, 1);
			}
			if (live.length || bursts.mesh.thinInstanceCount > 0) {
				live.forEach((f, i) => {
					const u = f.age / PICKUP_LOOK.burstMs;
					// Out fast, then gone: a cel flash, not a fade.
					const r = PICKUP_LOOK.burstRadius * Math.sin(Math.PI * Math.sqrt(u));
					instanceMatrix(bursts.buffer, i, f.x, f.y, f.z, 0, Math.max(r, 0.001));
				});
				draw(bursts, live.length);
			}
			if (!pickups.length && !live.length) return;
			for (const m of mats) {
				m.setVector3('eye', eye);
				m.setFloat('time', time);
			}
			for (const m of [glintMat, burstMat]) {
				m.setVector3('right', right);
				m.setVector3('up', up);
			}
		},
		burst(x, y, z) {
			if (live.length >= BURSTS) live.shift();
			live.push({ x, y: y + PICKUP_LOOK.hover + HEIGHT * 0.5, z, age: 0 });
		},
		stats() {
			let drawCalls = 0,
				triangles = 0;
			for (const [b, per] of [
				[crystals, body.positions.length / 9],
				[glints, sparkle.length / 9],
				[bursts, sparkle.length / 9]
			] as const)
				if (b.mesh.isEnabled()) {
					drawCalls++;
					triangles += per * b.mesh.thinInstanceCount;
				}
			const kit = dolls?.stats();
			return {
				drawCalls: drawCalls + (kit?.drawCalls ?? 0),
				triangles: triangles + (kit?.triangles ?? 0)
			};
		},
		dispose() {
			disposed = true;
			dolls?.dispose();
			for (const b of [crystals, glints, bursts]) b.mesh.dispose();
			for (const m of mats) m.dispose();
		}
	};
}
