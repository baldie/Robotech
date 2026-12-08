// The battle's richer effects (#197): what an explosion leaves behind it
// (sparks, an ember ring, a wash of light on the hulls) and the missile
// salvos with their smoke. Each is one mesh, drawn in one call, with all the
// motion in its vertex shader off the battle's time uniform, like the tracers
// and flashes in index.ts. explosion.ts and salvos.ts hold the numbers and
// the curves these shaders mirror, under unit tests.
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import type { Vec3 } from '../vec3';
import { additive, Attribute, finish, indices16, quadIndices } from './buffers';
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
import { IMPACT_LIFE, SMOKE_LIFE, type SalvoSpec } from './salvos';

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
 * One missile's clock and arc (salvos.ts missileClock and arcPoint), shared by
 * the smoke and the heads. `since` is seconds since it left its rail.
 */
const MISSILE = (radius: number) => /* glsl */ `
float sinceLaunch() {
	return fract(time / clock.x + clock.y) * clock.x - clock.z;
}
vec3 arc(float u) {
	float a = (1.0 - u) * (1.0 - u), b = 2.0 * u * (1.0 - u), c = u * u;
	float swing = sin(6.2831853 * spin.x * u + spin.y) * 4.0 * u * (1.0 - u);
	return normalize(a * position + b * ctrl + c * target + curl * swing) * ${f(radius)};
}`;

const MISSILE_ATTRIBUTES = /* glsl */ `
attribute vec3 position;
attribute vec3 ctrl;
attribute vec3 target;
attribute vec3 curl;
attribute vec4 clock;
attribute vec4 spin;
uniform mat4 worldViewProjection;
uniform vec2 pixel;
uniform float time;`;

/** A missile head's radius in pixels at 800 px of render height. */
const HEAD_SIZE = 1.7;

/** Smoke ribbon segments per missile; a low-power device gets fewer. */
export const SMOKE_SEGMENTS = 16;
export const SMOKE_SEGMENTS_LOW = 8;

// spin: curl swings, curl phase, place along the trail (0 head, 1 tail), side.
const smokeVertex = (radius: number) => /* glsl */ `
precision highp float;
${MISSILE_ATTRIBUTES}
attribute float width;
varying float vSide;
varying float vFade;
varying float vAge;
${MISSILE(radius)}
void main() {
	float since = sinceLaunch();
	float flight = clock.w;
	if (since < 0.0 || since >= flight + ${f(SMOKE_LIFE)}) {
		${HIDE}
		vSide = 0.0; vFade = 0.0; vAge = 0.0;
		return;
	}
	float head = min(since / flight, 1.0);
	float tail = clamp((since - ${f(SMOKE_LIFE)}) / flight, 0.0, 1.0);
	float s = mix(head, tail, spin.z);
	float age = since - s * flight;
	vec4 a = worldViewProjection * vec4(arc(s), 1.0);
	// The ribbon's direction here, from a step either side along the arc.
	vec4 back = worldViewProjection * vec4(arc(max(s - 0.005, 0.0)), 1.0);
	vec4 b = worldViewProjection * vec4(arc(min(s + 0.005, 1.0)), 1.0);
	if (a.w <= 0.0 || b.w <= 0.0 || back.w <= 0.0) {
		${HIDE}
		vSide = 0.0; vFade = 0.0; vAge = 0.0;
		return;
	}
	vec2 d = (b.xy / b.w - back.xy / back.w) / pixel;
	vec2 normal = normalize(vec2(-d.y, d.x) + 1e-6);
	// The smoke spreads as it ages.
	a.xy += normal * spin.w * width * (1.0 + 1.6 * age / ${f(SMOKE_LIFE)}) * pixel * a.w;
	gl_Position = a;
	vSide = spin.w;
	vAge = age / ${f(SMOKE_LIFE)};
	vFade = age < 0.0 ? 0.0 : pow(max(1.0 - vAge, 0.0), 1.5);
}`;

// Fresh smoke is lit by the motor, warm white; it cools to a pale grey.
const smokeFragment = /* glsl */ `
precision highp float;
varying float vSide;
varying float vFade;
varying float vAge;
void main() {
	vec3 c = vAge < 0.08 ? vec3(1.0, 0.94, 0.8) : vAge < 0.45 ? vec3(0.9, 0.91, 0.93) : vec3(0.7, 0.73, 0.78);
	float edge = 1.0 - smoothstep(0.65, 1.0, abs(vSide));
	gl_FragColor = vec4(c, 0.62 * vFade * edge);
}`;

// spin: curl swings, curl phase, kind (0 head, 1 impact), impact radius.
const headVertex = (radius: number) => /* glsl */ `
precision highp float;
${MISSILE_ATTRIBUTES}
attribute vec2 corner;
attribute vec3 color;
varying vec2 vCorner;
varying float vAge;
varying float vKind;
varying vec3 vColor;
${MISSILE(radius)}
void main() {
	float since = sinceLaunch();
	float flight = clock.w;
	float age = (since - flight) / ${f(IMPACT_LIFE)};
	bool impact = spin.z > 0.5;
	bool shown = impact ? age >= 0.0 && age < 1.0 : since >= 0.0 && since < flight;
	vec4 clip = worldViewProjection * vec4(impact ? target : arc(since / flight), 1.0);
	if (!shown || clip.w <= 0.0) {
		${HIDE}
		vCorner = vec2(0.0); vAge = 1.0; vKind = 0.0; vColor = vec3(0.0);
		return;
	}
	float size = impact ? spin.w * (0.4 + 0.6 * sqrt(age)) : ${f(HEAD_SIZE)};
	clip.xy += corner * size * pixel * clip.w;
	gl_Position = clip;
	vCorner = corner;
	vAge = impact ? age : 0.0;
	vKind = spin.z;
	vColor = color;
}`;

// A head is a hot dot in its side's colour; an impact a small cel pop.
const headFragment = /* glsl */ `
precision highp float;
varying vec2 vCorner;
varying float vAge;
varying float vKind;
varying vec3 vColor;
void main() {
	float r = length(vCorner);
	if (r > 1.0) discard;
	vec3 c;
	if (vKind < 0.5) {
		c = r < 0.5 ? vec3(1.0) : vColor;
	} else {
		c = vec3(1.0, 0.42, 0.14);
		if (r < 0.72) c = vec3(1.0, 0.82, 0.34);
		if (r < 0.45 * (1.0 - vAge * 0.8)) c = vec3(1.0, 1.0, 0.96);
		c *= 1.0 - vAge;
	}
	gl_FragColor = vec4(c, 1.0);
}`;

interface MissileAttributes {
	position: Attribute;
	ctrl: Attribute;
	target: Attribute;
	curl: Attribute;
	clock: Attribute;
	spin: Attribute;
}

function missileAttributes(v: number): MissileAttributes {
	return {
		position: new Attribute(VertexBuffer.PositionKind, 3, v),
		ctrl: new Attribute('ctrl', 3, v),
		target: new Attribute('target', 3, v),
		curl: new Attribute('curl', 3, v),
		clock: new Attribute('clock', 4, v),
		spin: new Attribute('spin', 4, v)
	};
}

function eachMissile(
	salvos: readonly SalvoSpec[],
	fn: (salvo: SalvoSpec, missile: SalvoSpec['missiles'][number], index: number) => void
): void {
	let i = 0;
	for (const salvo of salvos) for (const missile of salvo.missiles) fn(salvo, missile, i++);
}

/** The salvos' smoke trails (alpha-blended) and their heads and impacts (additive). */
export function buildSalvos(
	scene: Scene,
	salvos: readonly SalvoSpec[],
	radius: number,
	{ lowPower }: { lowPower: boolean }
): Mesh[] {
	const count = salvos.reduce((n, s) => n + s.missiles.length, 0);
	if (count === 0) return [];
	return [
		buildSmoke(scene, salvos, count, radius, lowPower),
		buildHeads(scene, salvos, count, radius)
	];
}

function setMissile(
	m: MissileAttributes,
	i: number,
	salvo: SalvoSpec,
	missile: SalvoSpec['missiles'][number],
	radius: number
): void {
	m.position.set(i, ...scaled(salvo.from, radius));
	m.ctrl.set(i, ...scaled(missile.ctrl, radius));
	m.target.set(i, ...scaled(missile.to, radius));
	m.curl.set(i, ...scaled(missile.curl, radius));
	m.clock.set(i, salvo.period, salvo.phase, missile.delay, missile.flight);
}

function buildSmoke(
	scene: Scene,
	salvos: readonly SalvoSpec[],
	count: number,
	radius: number,
	lowPower: boolean
): Mesh {
	const segments = lowPower ? SMOKE_SEGMENTS_LOW : SMOKE_SEGMENTS;
	const perMissile = (segments + 1) * 2;
	const v = count * perMissile;
	const m = missileAttributes(v);
	const width = new Attribute('width', 1, v);
	const indices: number[] = [];
	eachMissile(salvos, (salvo, missile, index) => {
		const base = index * perMissile;
		for (let j = 0; j <= segments; j++) {
			for (let side = 0; side < 2; side++) {
				const i = base + j * 2 + side;
				setMissile(m, i, salvo, missile, radius);
				m.spin.set(i, missile.curlFreq, missile.curlPhase, j / segments, side ? 1 : -1);
				width.set(i, salvo.smokeWidth);
			}
			if (j < segments) {
				const a = base + j * 2;
				indices.push(a, a + 1, a + 3, a, a + 3, a + 2);
			}
		}
	});
	const attributes = [m.position, m.ctrl, m.target, m.curl, m.clock, m.spin, width];
	const mesh = new Mesh('battle smoke', scene);
	const material = new ShaderMaterial(
		'battle smoke',
		scene,
		{ vertexSource: smokeVertex(radius), fragmentSource: smokeFragment },
		{
			attributes: attributes.map((a) => a.kind),
			uniforms: ['worldViewProjection', 'pixel', 'time'],
			needAlphaBlending: true
		}
	);
	material.alphaMode = Constants.ALPHA_COMBINE;
	material.backFaceCulling = false;
	material.disableDepthWrite = true;
	mesh.material = material;
	// Smoke first among the battle's see-through meshes, so the fire lands on top of it.
	mesh.alphaIndex = 0;
	return finish(mesh, attributes, indices16(indices, v, 'battle smoke'));
}

function buildHeads(
	scene: Scene,
	salvos: readonly SalvoSpec[],
	count: number,
	radius: number
): Mesh {
	// Two quads a missile: its head in flight, then its impact.
	const v = count * 8;
	const m = missileAttributes(v);
	const corner = new Attribute('corner', 2, v),
		color = new Attribute(VertexBuffer.ColorKind, 3, v);
	const corners = [-1, -1, 1, -1, 1, 1, -1, 1];
	eachMissile(salvos, (salvo, missile, index) => {
		for (let kind = 0; kind < 2; kind++) {
			for (let q = 0; q < 4; q++) {
				const i = index * 8 + kind * 4 + q;
				setMissile(m, i, salvo, missile, radius);
				m.spin.set(i, missile.curlFreq, missile.curlPhase, kind, salvo.impactSize);
				corner.set(i, corners[q * 2]!, corners[q * 2 + 1]!);
				color.set(i, ...salvo.color);
			}
		}
	});
	const attributes = [m.position, m.ctrl, m.target, m.curl, m.clock, m.spin, corner, color];
	const mesh = new Mesh('battle missiles', scene);
	mesh.material = additive(
		scene,
		'battle missiles',
		headVertex(radius),
		headFragment,
		attributes.map((a) => a.kind)
	);
	return finish(mesh, attributes, quadIndices(count * 2, 'battle missiles'));
}

function scaled(d: Vec3, r: number): [number, number, number] {
	return [d[0] * r, d[1] * r, d[2] * r];
}
