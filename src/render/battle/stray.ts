// A stray Zentraedi salvo (#262): ten missiles that missed their target cross
// the player's patch of space on curling smoke trails, once a run. The paths
// are core/stray/salvo.ts, in the craft's frame as it fired; here the two
// meshes are placed on that frame and every missile runs in the vertex shader
// off one clock, mirroring `strayPoint`.
//
// Two draw calls (smoke, alpha-blended; heads, additive) for the five seconds
// it is in the air, none the rest of the run. Nothing is allocated per frame:
// a firing rewrites the preallocated buffers once.
//
// Unlike the backdrop battle's salvos (effects.ts), which sit on a shell
// around the camera, this one is in the world: depth-tested against the hull
// and the fighter, its smoke as wide in metres as a real trail, so it grows as
// the player flies into it.
import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import type { Quat, Vec3 } from '../../core/math';
import {
	STRAY_COUNT,
	STRAY_SMOKE_LIFE,
	strayLength,
	type StrayMissile
} from '../../core/stray/salvo';
import { WORLD_GROUP } from '../groups';
import { ZENTRAEDI_HEAD } from './salvos';

/** Smoke ribbon segments per missile; a low-power device gets fewer. */
export const STRAY_SEGMENTS = 32;
export const STRAY_SEGMENTS_LOW = 14;
/** Smoke half-width in metres as it leaves the motor; it spreads to three times that. */
const SMOKE_WIDTH = 1.4;
/** A head's radius: metres up close, never under these pixels (at 800 px of height) far off. */
const HEAD_METRES = 1.6;
const HEAD_PIXELS = 2.4;

const f = (x: number) => x.toFixed(4);

const HIDE = /* glsl */ `gl_Position = vec4(2.0, 2.0, 2.0, 1.0);`;

// clock: delay, flight, then the smoke's place (0 head, 1 tail) and side, or a head's corner.
const ATTRIBUTES = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec3 ctrl;
attribute vec3 target;
attribute vec3 axisA;
attribute vec3 axisB;
attribute vec4 curl;
attribute vec4 clock;
uniform mat4 world;
uniform mat4 viewProjection;
uniform float time;
uniform vec2 pixel;
// core/stray/salvo.ts strayPoint, in the world.
vec3 path(float u) {
	float a = (1.0 - u) * (1.0 - u), b = 2.0 * u * (1.0 - u), c = u * u;
	float swing = 4.0 * u * (1.0 - u) * curl.x;
	float angle = 6.2831853 * curl.y * u + curl.z;
	vec3 p = a * position + b * ctrl + c * target + (cos(angle) * axisA + sin(angle) * axisB) * swing;
	return (world * vec4(p, 1.0)).xyz;
}`;

const smokeVertex = /* glsl */ `
${ATTRIBUTES}
uniform vec3 eye;
varying float vSide;
varying float vFade;
varying float vAge;
void main() {
	float since = time - clock.x;
	float flight = clock.y;
	vSide = 0.0; vFade = 0.0; vAge = 0.0;
	if (since < 0.0 || since >= flight + ${f(STRAY_SMOKE_LIFE)}) {
		${HIDE}
		return;
	}
	float head = min(since / flight, 1.0);
	float tail = clamp((since - ${f(STRAY_SMOKE_LIFE)}) / flight, 0.0, 1.0);
	float s = mix(head, tail, clock.z);
	float age = since - s * flight;
	vec3 p = path(s);
	vec3 along = path(min(s + 0.004, 1.0)) - path(max(s - 0.004, 0.0));
	// Square to the trail and to the eye: the ribbon always faces the camera.
	vec3 side = cross(along, eye - p);
	float n = length(side);
	if (n < 1e-6) {
		${HIDE}
		return;
	}
	vAge = age / ${f(STRAY_SMOKE_LIFE)};
	p += side / n * clock.w * ${f(SMOKE_WIDTH)} * (1.0 + 2.0 * vAge);
	gl_Position = viewProjection * vec4(p, 1.0);
	vSide = clock.w;
	vFade = pow(max(1.0 - vAge, 0.0), 1.5);
}`;

// As the battle's smoke (effects.ts): lit warm by the motor, cooling to a pale grey.
const smokeFragment = /* glsl */ `
precision highp float;
varying float vSide;
varying float vFade;
varying float vAge;
void main() {
	vec3 c = vAge < 0.06 ? vec3(1.0, 0.94, 0.8) : vAge < 0.4 ? vec3(0.9, 0.91, 0.93) : vec3(0.68, 0.71, 0.77);
	float edge = 1.0 - smoothstep(0.55, 1.0, abs(vSide));
	gl_FragColor = vec4(c, 0.7 * vFade * edge);
}`;

const headVertex = /* glsl */ `
${ATTRIBUTES}
uniform float focal;
varying vec2 vCorner;
varying float vFade;
void main() {
	float u = (time - clock.x) / clock.y;
	vCorner = clock.zw;
	vFade = 0.0;
	vec4 at = viewProjection * vec4(path(clamp(u, 0.0, 1.0)), 1.0);
	if (u < 0.0 || u >= 1.0 || at.w <= 0.0) {
		${HIDE}
		return;
	}
	// The motor lights on the rail and burns out at the end of its run.
	vFade = smoothstep(0.0, 0.03, u) * (1.0 - smoothstep(0.88, 1.0, u));
	float size = max(${f(HEAD_PIXELS)}, ${f(HEAD_METRES)} * focal / (pixel.y * at.w));
	at.xy += clock.zw * size * pixel * at.w;
	gl_Position = at;
}`;

// Zentraedi pink round a white-hot core, in flat cel steps like the battle's heads.
const headFragment = /* glsl */ `
precision highp float;
uniform vec3 color;
varying vec2 vCorner;
varying float vFade;
void main() {
	float r = length(vCorner);
	if (r > 1.0) discard;
	vec3 c = r < 0.45 ? vec3(1.0) : r < 0.75 ? color : color * 0.45;
	gl_FragColor = vec4(c * vFade, 1.0);
}`;

export interface StraySalvo {
	/** Launches `missiles` from the craft's frame at `position` and `orientation`. */
	fire(missiles: readonly StrayMissile[], position: Vec3, orientation: Quat): void;
	/** Advances the salvo's clock (the game's frame time: it holds while the menu is open). */
	frame(dtMs: number): void;
	/** Clears the sky of it: a restart. */
	reset(): void;
}

interface Buffers {
	readonly from: Float32Array;
	readonly ctrl: Float32Array;
	readonly target: Float32Array;
	readonly axisA: Float32Array;
	readonly axisB: Float32Array;
	readonly curl: Float32Array;
	readonly clock: Float32Array;
}

const KINDS = ['position', 'ctrl', 'target', 'axisA', 'axisB', 'curl', 'clock'] as const;
const STRIDES = [3, 3, 3, 3, 3, 4, 4];

function buffers(vertices: number): Buffers {
	return {
		from: new Float32Array(vertices * 3),
		ctrl: new Float32Array(vertices * 3),
		target: new Float32Array(vertices * 3),
		axisA: new Float32Array(vertices * 3),
		axisB: new Float32Array(vertices * 3),
		curl: new Float32Array(vertices * 4),
		clock: new Float32Array(vertices * 4)
	};
}

const list = (b: Buffers) => [b.from, b.ctrl, b.target, b.axisA, b.axisB, b.curl, b.clock];

/** Writes missile `m` (or, when null, one that never launches) into vertex `v`. */
function write(b: Buffers, v: number, m: StrayMissile | null, place: number, side: number): void {
	const put3 = (a: Float32Array, p: Vec3) => {
		a[v * 3] = p.x;
		a[v * 3 + 1] = p.y;
		a[v * 3 + 2] = p.z;
	};
	const zero = { x: 0, y: 0, z: 0 };
	put3(b.from, m?.from ?? zero);
	put3(b.ctrl, m?.ctrl ?? zero);
	put3(b.target, m?.to ?? zero);
	put3(b.axisA, m?.axisA ?? zero);
	put3(b.axisB, m?.axisB ?? zero);
	b.curl.set([m?.curlRadius ?? 0, m?.curlTurns ?? 0, m?.curlPhase ?? 0, 0], v * 4);
	// A missile that is not in this salvo (a low-power one) waits forever.
	b.clock.set([m ? m.delay : 1e6, m?.flight ?? 1, place, side], v * 4);
}

function material(
	scene: Scene,
	name: string,
	vertex: string,
	fragment: string,
	uniforms: string[],
	alphaMode: number
): ShaderMaterial {
	const m = new ShaderMaterial(
		name,
		scene,
		{ vertexSource: vertex, fragmentSource: fragment },
		{
			attributes: [...KINDS],
			uniforms: ['world', 'viewProjection', 'time', 'pixel', ...uniforms],
			needAlphaBlending: true
		}
	);
	m.alphaMode = alphaMode;
	m.backFaceCulling = false;
	m.disableDepthWrite = true;
	return m;
}

function mesh(
	scene: Scene,
	name: string,
	b: Buffers,
	indices: Uint16Array,
	m: ShaderMaterial
): Mesh {
	const out = new Mesh(name, scene);
	list(b).forEach((data, i) => out.setVerticesData(KINDS[i]!, data, true, STRIDES[i]));
	out.setIndices(indices);
	out.material = m;
	out.rotationQuaternion = new Quaternion();
	out.alwaysSelectAsActiveMesh = true;
	out.renderingGroupId = WORLD_GROUP;
	out.isPickable = false;
	out.setEnabled(false);
	return out;
}

export function createStraySalvo(scene: Scene, { lowPower }: { lowPower: boolean }): StraySalvo {
	const segments = lowPower ? STRAY_SEGMENTS_LOW : STRAY_SEGMENTS;
	const perTrail = (segments + 1) * 2;
	const smokeBuffers = buffers(STRAY_COUNT * perTrail);
	const headBuffers = buffers(STRAY_COUNT * 4);
	const smokeIndices = new Uint16Array(STRAY_COUNT * segments * 6);
	const headIndices = new Uint16Array(STRAY_COUNT * 6);
	for (let i = 0, k = 0; i < STRAY_COUNT; i++) {
		for (let j = 0; j < segments; j++, k += 6) {
			const a = i * perTrail + j * 2;
			smokeIndices.set([a, a + 1, a + 3, a, a + 3, a + 2], k);
		}
		const q = i * 4;
		headIndices.set([q, q + 1, q + 2, q, q + 2, q + 3], i * 6);
	}
	const smokeMaterial = material(
		scene,
		'stray smoke',
		smokeVertex,
		smokeFragment,
		['eye'],
		Constants.ALPHA_COMBINE
	);
	const headMaterial = material(
		scene,
		'stray missiles',
		headVertex,
		headFragment,
		['focal', 'color'],
		Constants.ALPHA_ADD
	);
	headMaterial.setColor3('color', new Color3(...ZENTRAEDI_HEAD));
	const smoke = mesh(scene, 'stray smoke', smokeBuffers, smokeIndices, smokeMaterial);
	const heads = mesh(scene, 'stray missiles', headBuffers, headIndices, headMaterial);
	// The smoke first, so the heads land on top of it.
	smoke.alphaIndex = 0;
	heads.alphaIndex = 1;

	let time = 0;
	let length = 0;
	let live = false;
	const eye = new Vector3();
	const show = (on: boolean) => {
		live = on;
		smoke.setEnabled(on);
		heads.setEnabled(on);
	};
	const bind = (m: ShaderMaterial) =>
		m.onBindObservable.add(() => {
			const effect = m.getEffect();
			if (!effect) return;
			const engine = scene.getEngine();
			const w = engine.getRenderWidth(),
				h = engine.getRenderHeight();
			const scale = Math.max(1, h / 800);
			effect.setFloat2('pixel', (2 * scale) / w, (2 * scale) / h);
			effect.setFloat('time', time);
			if (m === smokeMaterial) {
				const camera = scene.activeCamera;
				if (camera) eye.copyFrom(camera.globalPosition);
				effect.setVector3('eye', eye);
			} else {
				effect.setFloat('focal', scene.getProjectionMatrix().m[5]!);
			}
		});
	bind(smokeMaterial);
	bind(headMaterial);

	return {
		fire(missiles, position, orientation) {
			const corners = [-1, -1, 1, -1, 1, 1, -1, 1];
			for (let i = 0; i < STRAY_COUNT; i++) {
				const m = missiles[i] ?? null;
				for (let j = 0; j <= segments; j++) {
					write(smokeBuffers, i * perTrail + j * 2, m, j / segments, -1);
					write(smokeBuffers, i * perTrail + j * 2 + 1, m, j / segments, 1);
				}
				for (let q = 0; q < 4; q++)
					write(headBuffers, i * 4 + q, m, corners[q * 2]!, corners[q * 2 + 1]!);
			}
			for (const [target, b] of [
				[smoke, smokeBuffers],
				[heads, headBuffers]
			] as const) {
				list(b).forEach((data, i) => target.updateVerticesData(KINDS[i]!, data));
				target.position.set(position.x, position.y, position.z);
				target.rotationQuaternion!.set(orientation.x, orientation.y, orientation.z, orientation.w);
			}
			time = 0;
			length = strayLength(missiles);
			show(missiles.length > 0);
		},
		frame(dtMs) {
			if (!live) return;
			time += Math.min(dtMs, 100) / 1000;
			if (time >= length) show(false);
		},
		reset() {
			show(false);
		}
	};
}
