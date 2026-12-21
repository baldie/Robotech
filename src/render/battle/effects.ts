// The battle's richer effects (#197): what an explosion leaves behind it
// (sparks, an ember ring, a wash of light on the hulls) and the laser volleys
// (#2236, in place of the missile salvos). Each is one mesh, drawn in one call,
// with all the motion in its vertex shader off the battle's time uniform, like
// the tracers and flashes in index.ts. explosion.ts and lasers.ts hold the
// numbers these shaders mirror, under unit tests.
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import type { Vec3 } from '../vec3';
import { additive, Attribute, finish, quadIndices } from './buffers';
import {
	FLASH_LIFE,
	HALO_LIFE,
	HALO_PEAK,
	HALO_RADIUS,
	RING_END,
	RING_GROWTH,
	RING_PEAK,
	RING_START,
	SPARK_LENGTH,
	SPARK_LIFE,
	SPARK_REACH,
	SPARKS
} from './explosion';
import type { FlashSpec } from './plan';
import { LASER_LIFE, type VolleySpec } from './lasers';

const f = (x: number) => x.toFixed(4);

export const HASH = /* glsl */ `float hash(float x) { return fract(sin(x) * 43758.5453); }`;

/**
 * Where and when a flash slot's explosion is this cycle: its age in core
 * lives, its hashed spot `p`, and three hashes. The flash and its debris both
 * run it, so the sparks fly from the flash they belong to.
 */
export const FLASH_PLACE = /* glsl */ `
	float cycle = time / burst.x + burst.y;
	float age = fract(cycle) / ${FLASH_LIFE.toFixed(2)};
	float n = mod(floor(cycle), 997.0) + burst.w;
	float h1 = hash(n * 12.9898), h2 = hash(n * 78.233), h3 = hash(n * 37.719);
	vec3 p = position + axisA * (h1 * 2.0 - 1.0) + axisB * (h2 * 2.0 - 1.0);
`;

/** Debris quads per explosion: the sparks, the ring, the halo. */
export const DEBRIS_QUADS = SPARKS + 2;
const RING = SPARKS,
	HALO = SPARKS + 1;
/** A spark streak's half-width in pixels at 800 px of render height. */
const SPARK_HALF_WIDTH = 0.9;

const HIDE = /* glsl */ `gl_Position = vec4(2.0, 2.0, 2.0, 1.0);`;

const debrisVertex = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec3 axisA;
attribute vec3 axisB;
attribute vec2 corner;
attribute vec4 burst;
attribute vec2 part;
uniform mat4 worldViewProjection;
uniform vec2 pixel;
uniform float time;
varying vec2 vCorner;
varying float vFade;
varying float vKind;
varying float vInner;
varying float vHeat;
${HASH}
void main() {
${FLASH_PLACE}
	vec4 clip = worldViewProjection * vec4(p, 1.0);
	vCorner = corner;
	vKind = part.x;
	vInner = 0.0;
	vHeat = 0.0;
	vFade = 0.0;
	// The flash's full radius in pixels (its size at age 1 in index.ts).
	float size = burst.z * (0.55 + 0.9 * h3);
	vec2 offset;
	if (part.x < 0.5) {
		// A spark: a streak flung out at a hashed angle, decelerating.
		float a = age / ${f(SPARK_LIFE)};
		float k = part.y;
		float spin = hash(n * 91.7 + k * 13.1), pace = hash(n * 17.3 + k * 5.9);
		float angle = 6.2831853 * (k + 0.8 * spin) / ${f(SPARKS)};
		vec2 dir = vec2(cos(angle), sin(angle));
		float ease = 1.0 - (1.0 - a) * (1.0 - a);
		float reach = (0.35 + ${f(SPARK_REACH - 0.35)} * ease) * (0.7 + 0.5 * pace);
		float len = ${f(SPARK_LENGTH)} * (1.0 - a);
		float along = reach - len * (1.0 - (corner.x * 0.5 + 0.5));
		offset = dir * along * size + vec2(-dir.y, dir.x) * corner.y * ${f(SPARK_HALF_WIDTH)};
		vFade = 1.0 - a;
		vHeat = a;
		if (a >= 1.0) vFade = 0.0;
	} else if (part.x < 1.5) {
		// The ember ring: a band widening out of the dying core.
		float a = (age - ${f(RING_START)}) / ${f(RING_END - RING_START)};
		float radius = 0.85 + ${f(RING_GROWTH)} * sqrt(max(a, 0.0));
		float width = 0.06 + 0.16 * (1.0 - a);
		offset = corner * (radius + width) * size;
		vInner = (radius - width) / (radius + width);
		vFade = a < 0.0 || a >= 1.0 ? 0.0 : ${f(RING_PEAK)} * pow(1.0 - a, 1.5);
	} else {
		// The halo: a brief wash of the blast's light over what is around it.
		float a = age / ${f(HALO_LIFE)};
		offset = corner * ${f(HALO_RADIUS)} * size;
		vFade = a >= 1.0 ? 0.0 : ${f(HALO_PEAK)} * (1.0 - a);
	}
	if (vFade <= 0.0 || clip.w <= 0.0) {
		${HIDE}
		return;
	}
	clip.xy += offset * pixel * clip.w;
	gl_Position = clip;
}`;

// Cel colours in flat steps, as the flash: sparks cool from white-gold to red,
// the ring is an ember orange, the halo two flat bands of warm light.
const debrisFragment = /* glsl */ `
precision highp float;
varying vec2 vCorner;
varying float vFade;
varying float vKind;
varying float vInner;
varying float vHeat;
void main() {
	vec3 c;
	if (vKind < 0.5) {
		c = vHeat < 0.3 ? vec3(1.0, 0.95, 0.7) : vHeat < 0.65 ? vec3(1.0, 0.62, 0.2) : vec3(0.9, 0.3, 0.12);
		float edge = 1.0 - smoothstep(0.6, 1.0, abs(vCorner.y));
		c *= edge * mix(0.25, 1.0, vCorner.x * 0.5 + 0.5);
	} else if (vKind < 1.5) {
		float r = length(vCorner);
		if (r > 1.0 || r < vInner) discard;
		c = vec3(1.0, 0.45, 0.16);
	} else {
		float r = length(vCorner);
		if (r > 1.0) discard;
		c = vec3(1.0, 0.72, 0.42) * (r < 0.5 ? 1.0 : 0.5);
	}
	gl_FragColor = vec4(c * vFade, 1.0);
}`;

/** The debris of each flash slot's explosions: sparks, ember ring and halo. */
export function buildDebris(
	scene: Scene,
	flashes: readonly FlashSpec[],
	radius: number
): Mesh | null {
	const n = flashes.length * DEBRIS_QUADS;
	if (n === 0) return null;
	const v = n * 4;
	const position = new Attribute(VertexBuffer.PositionKind, 3, v),
		axisA = new Attribute('axisA', 3, v),
		axisB = new Attribute('axisB', 3, v),
		corner = new Attribute('corner', 2, v),
		burst = new Attribute('burst', 4, v),
		part = new Attribute('part', 2, v);
	const corners = [-1, -1, 1, -1, 1, 1, -1, 1];
	let quad = 0;
	for (const flash of flashes) {
		for (let k = 0; k < DEBRIS_QUADS; k++, quad++) {
			const kind = k === RING ? 1 : k === HALO ? 2 : 0;
			for (let q = 0; q < 4; q++) {
				const i = quad * 4 + q;
				position.set(i, ...scaled(flash.centre, radius));
				axisA.set(i, ...scaled(flash.axisA, radius));
				axisB.set(i, ...scaled(flash.axisB, radius));
				corner.set(i, corners[q * 2]!, corners[q * 2 + 1]!);
				burst.set(i, flash.period, flash.phase, flash.size, flash.seed);
				part.set(i, kind, k);
			}
		}
	}
	const mesh = new Mesh('battle debris', scene);
	const attributes = [position, axisA, axisB, corner, burst, part];
	mesh.material = additive(
		scene,
		'battle debris',
		debrisVertex,
		debrisFragment,
		attributes.map((a) => a.kind)
	);
	return finish(mesh, attributes, quadIndices(n, 'battle debris'));
}

/**
 * A laser beam (lasers.ts laserVertex): a straight line from its gun to its
 * target, a fixed few pixels wide. Each end of the quad sits on its own end of
 * the beam at every moment, so the beam is at full length from its first
 * visible frame and neither grows nor shrinks. Its brightness depends only on
 * its age, never on the place along it, so it fades evenly end to end.
 * corner: x the end (0 gun, 1 target), y the side (-1, 1).
 * clock: the volley's period and phase, the beam's delay, its half-width.
 */
const laserVertex = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec3 laneEnd;
attribute vec2 corner;
attribute vec4 clock;
attribute vec3 color;
uniform mat4 worldViewProjection;
uniform vec2 pixel;
uniform float time;
varying vec3 vColor;
varying float vSide;
varying float vFade;
void main() {
	float since = fract(time / clock.x + clock.y) * clock.x - clock.z;
	float fade = since < 0.0 || since >= ${f(LASER_LIFE)} ? 0.0 : 1.0 - since / ${f(LASER_LIFE)};
	vec4 a = worldViewProjection * vec4(position, 1.0);
	vec4 b = worldViewProjection * vec4(laneEnd, 1.0);
	if (fade <= 0.0 || a.w <= 0.0 || b.w <= 0.0) {
		${HIDE}
		vColor = vec3(0.0); vSide = 0.0; vFade = 0.0;
		return;
	}
	vec4 clip = corner.x < 0.5 ? a : b;
	vec2 d = (b.xy / b.w - a.xy / a.w) / pixel;
	vec2 n = normalize(vec2(-d.y, d.x) + 1e-6);
	clip.xy += n * corner.y * clock.w * pixel * clip.w;
	gl_Position = clip;
	vColor = color;
	vSide = corner.y;
	vFade = fade;
}`;

// White-hot down the middle into its side's colour at the edge, like the
// tracers (#74), but the same all along its length: nothing marks a head or tail.
const laserFragment = /* glsl */ `
precision highp float;
varying vec3 vColor;
varying float vSide;
varying float vFade;
void main() {
	float s = abs(vSide);
	float edge = 1.0 - smoothstep(0.85, 1.0, s);
	vec3 c = mix(vColor, vec3(1.0, 0.98, 0.93), 0.6 * (1.0 - s));
	gl_FragColor = vec4(c * edge * vFade, 1.0);
}`;

/** The volleys' laser beams, one additive mesh, one quad a beam. */
export function buildLasers(
	scene: Scene,
	volleys: readonly VolleySpec[],
	radius: number
): Mesh | null {
	const n = volleys.reduce((sum, v) => sum + v.shots.length, 0);
	if (n === 0) return null;
	const v = n * 4;
	const position = new Attribute(VertexBuffer.PositionKind, 3, v),
		laneEnd = new Attribute('laneEnd', 3, v),
		corner = new Attribute('corner', 2, v),
		clock = new Attribute('clock', 4, v),
		color = new Attribute(VertexBuffer.ColorKind, 3, v);
	const corners = [0, -1, 1, -1, 1, 1, 0, 1];
	let quad = 0;
	for (const volley of volleys) {
		for (const shot of volley.shots) {
			for (let q = 0; q < 4; q++) {
				const i = quad * 4 + q;
				position.set(i, ...scaled(volley.from, radius));
				laneEnd.set(i, ...scaled(shot.to, radius));
				corner.set(i, corners[q * 2]!, corners[q * 2 + 1]!);
				clock.set(i, volley.period, volley.phase, shot.delay, volley.width);
				color.set(i, ...volley.color);
			}
			quad++;
		}
	}
	const mesh = new Mesh('battle lasers', scene);
	const attributes = [position, laneEnd, corner, clock, color];
	mesh.material = additive(
		scene,
		'battle lasers',
		laserVertex,
		laserFragment,
		attributes.map((a) => a.kind)
	);
	return finish(mesh, attributes, quadIndices(n, 'battle lasers'));
}

function scaled(d: Vec3, r: number): [number, number, number] {
	return [d[0] * r, d[1] * r, d[2] * r];
}
