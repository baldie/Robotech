// Breaking glass (#363), drawn: the broken panes, the falling shards and the
// glitter they leave on the pavement. core/city/glassSim decides what breaks
// and when, on the step, and core/city/glass where the glass goes; this draws
// it in the city's pastel, inked look (#242).
//
// Why an overlay and not a mask in the city's shader: a broken pane is a quad
// laid 3 cm proud of its pane, drawn by a shader of its own, and the city's
// cel shader is not touched. So the toggle off is the city exactly as it was;
// no tile needs a per-building texture, or a rebuild, when a pane goes; and
// the glass left standing in the frame is the city's own painted glass, seen
// through wherever the overlay draws nothing. The overlay draws only the hole
// (the dark of the room behind), the hole's jagged inked edge with a bright
// rim of broken glass, and the cracks running out into what is left.
//
// Three draw calls at most, and none until something breaks: one mesh holds
// every broken pane, one every falling shard, one every flake of glitter.
// Their buffers are made once, at their caps, and rewritten in place: a pane
// or a flake is written once, where it lands in the buffer; the shards, all
// of them, each frame they fall. Nothing is allocated per break or per frame.
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { Vector3, type Vector4 } from '@babylonjs/core/Maths/math';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import type { Heard } from '../../core/audio/glass';
import {
	Debris,
	flakeCorners,
	BreakQueue,
	GLASS,
	VARIANTS,
	type Break,
	type Pane
} from '../../core/city/glass';
import type { GlassStep } from '../../core/city/glassSim';
import { attachmentsOf } from '../../core/city/attachments';
import type { CityLayout } from '../../core/city/layout';
import type { FloorIndex } from '../../core/collision/floor';
import type { Vec3 } from '../../core/math';
import { WORLD_GROUP } from '../groups';
import { SEED_STEPS, steadySeed } from './geometry';
import { clearedGlassOf } from './clearedGlass';
import type { CityLook } from './looks';
import { coplanar } from '../coplanar';
import { FAR, SHARD_POINTS, SHARDS } from '../../core/city/shards';
import { SEE_INWARD } from '../../core/city/seeMask';

/** Metres either side of a crack's line, before the pixel's own blur. */
const CRACK_HALF_WIDTH = 0.008;

/** The look, one place. Taste call (materials, David's category): every value a guess. */
export const GLASS_LOOK = {
	/** The room seen through a hole: a deep, cool dark, lighter toward the floor. */
	inside: [0.16, 0.17, 0.26],
	insideFloor: [0.27, 0.27, 0.36],
	/** The bright rim of broken glass round a hole, and the cracks: near white, a little blue. */
	rim: [0.86, 0.95, 1],
	crack: [0.93, 0.97, 1],
	/** What both keep of that where the windows were broken long ago (#2892). */
	dusty: 0.74,
	/** Metres of rim. */
	rimWidth: 0.07,
	/** The ink round a hole. */
	ink: [0.1, 0.1, 0.17],
	/** A falling shard: the shopfronts' pale sea-glass, inked, flashing white as it turns into the light. */
	shard: [0.66, 0.84, 0.88],
	/** The glitter: paler, nearly white, twinkling as the eye moves. */
	glitter: [0.8, 0.9, 0.94],
	/** How near the light's mirror a face must turn to flash (cosine). */
	glint: 0.9,
	sparkle: 0.975,
	/** How far proud of its pane the overlay lies, metres. */
	lift: 0.03
} as const;

/**
 * How far a broken pane's overlay is slid toward the eye along its sight line,
 * metres: a little up close, more with range (depth gets coarser), never more
 * than the cap. It cannot move on screen, only in depth (OVERLAY_VERTEX).
 */
export const OVERLAY_PULL = { base: 0.1, perMetre: 0.004, max: 2 } as const;

/** The look (`pane`'s third number) of a window with no glass left in it (#3389): past the broken ones'. */
export const CLEARED_LOOK = VARIANTS;

/** No building's inside is drawn: every broken pane is seen from the street only. */
export const NO_INSIDE = -1;

/**
 * Which face of a broken pane the eye sees (#438), the CPU's copy of
 * OVERLAY_VERTEX's test, for the tests: the street's, from in front of its
 * wall; the room's, from behind it, but only in the building whose inside is
 * drawn (`insideOf`, on foot or the interior view); else none. Behind its
 * wall the eye is in the building or past it, and the wall itself is culled
 * from there (its cel shader draws one side), so a pane that drew would float
 * in the street with no building round it, as David saw from Guardian.
 */
export function paneFace(
	eye: { readonly x: number; readonly z: number },
	pane: Pick<Pane, 'x' | 'z' | 'out'>,
	building: number,
	insideOf: number
): 'street' | 'room' | null {
	const facing = (eye.x - pane.x) * pane.out[0] + (eye.z - pane.z) * pane.out[1];
	if (facing > 0) return 'street';
	return building === insideOf && insideOf !== NO_INSIDE ? 'room' : null;
}

/**
 * Whether a broken pane's hole shows the room behind it, from the street
 * (#651), the CPU's copy of the shader's isOpen, for the tests: yes exactly
 * where the wall's own glass does, a lot marked on the city's plan of insides
 * drawn (every building inside, #629; `seen`, read `SEE_INWARD` in from the
 * wall as the city's shader reads it to leave that glass clear). Then the
 * hole draws nothing: no glass, the room. Anywhere else the wall's glass is
 * painted, opaque, whatever is drawn behind it (an inside entered is seen
 * from in it, where the hole is open already: paneFace), so the hole is
 * painted too, a painted room's dark: cleared, it would show the painted
 * glass behind it, a hole that was never broken.
 */
export function holeOpen(
	pane: Pick<Pane, 'x' | 'z' | 'out'>,
	seen?: (x: number, z: number) => boolean
): boolean {
	if (!seen) return false;
	const back = SEE_INWARD + GLASS_LOOK.lift;
	// The overlay lies `lift` proud of the wall: back to the wall, then in.
	return seen(
		pane.x + pane.out[0] * GLASS_LOOK.lift - pane.out[0] * back,
		pane.z + pane.out[1] * GLASS_LOOK.lift - pane.out[1] * back
	);
}

/** The building a pane is in: its id starts with the building's index (core/city/glass Panes). */
export function buildingOfPane(pane: Pick<Pane, 'id'>): number {
	const n = Number.parseInt(pane.id, 10);
	return Number.isFinite(n) ? n : NO_INSIDE - 1;
}

const glslFloat = (n: number) => (Number.isInteger(n) ? n.toFixed(1) : String(n));

const OVERLAY_VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec2 uv;
attribute vec4 pane;
attribute vec3 side;
uniform mat4 viewProjection;
uniform vec3 eye;
uniform float insideOf;
varying vec3 vPos;
varying vec2 vUV;
varying vec4 vPane;
varying float vRoom;
varying vec2 vInward;
void main(void) {
	vPos = position;
	vUV = uv;
	vPane = pane;
	// Where the city's shader reads the plan of insides drawn for the wall's
	// own glass (#651, holeOpen): the hole is open where that glass is clear.
	vInward = position.xz - side.xy * ${glslFloat(SEE_INWARD + GLASS_LOOK.lift)};
	// Which face the eye sees (#438, paneFace): side is the pane's out of its
	// wall on the ground, and its building. From behind the wall only the room's
	// face of the building whose inside is drawn; else nothing, as its wall.
	vRoom = step(dot(eye.xz - position.xz, side.xy), 0.0);
	if (vRoom > 0.5 && abs(side.z - insideOf) > 0.5) {
		// Past the far plane at every corner: the whole quad is clipped.
		gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
		return;
	}
	// Slid toward the eye along its own sight line: it lands on the same pixel,
	// but always in front of its wall in depth, whatever the wall's own few
	// centimetres and the depth buffer's grain at range. A fixed lift alone
	// flickered against the painted glass at a distance (David, 2026-12-09).
	vec3 toEye = eye - position;
	float d = length(toEye);
	vec3 p = position + toEye * (min(${glslFloat(OVERLAY_PULL.max)}, ${glslFloat(OVERLAY_PULL.base)} + d * ${glslFloat(OVERLAY_PULL.perMetre)}) / max(d, 1e-3));
	gl_Position = viewProjection * vec4(p, 1.0);
}`;

/**
 * Whether a broken pane's hole is open (#651), in GLSL: with every building
 * inside on (#629), its lot marked on the city's plan of insides drawn
 * (`SEE`, the same texture by which the city's shader leaves the wall's
 * glass clear); never without it. Mirrors holeOpen.
 */
const OPEN_DECL = /* glsl */ `
varying vec2 vInward;
#ifdef SEE
uniform sampler2D seeMask;
uniform vec4 seeRect;
#endif
float isOpen() {
#ifdef SEE
	return step(0.5, texture2D(seeMask, (vInward - seeRect.xy) * seeRect.zw).r);
#else
	return 0.0;
#endif
}`;

/**
 * A broken pane as #363 drew it, kept behind `?panes=round` (#565's kill
 * switch). vUV is metres from its lower left, vPane its size, its look
 * (0..3) and seed. The hole is a star round where it was struck: in every
 * direction it reaches some share of the way to the frame, deep between the
 * teeth and shallow at their tips, so jagged glass hangs from every side.
 * 0: blown out, teeth all round. 1: a star punched through the middle, most
 * of the pane left and cracked. 2: struck low, a few long daggers hanging.
 * 3: blown out, but one corner's sheet still standing, cracked off.
 */
const ROUND_FRAGMENT = /* glsl */ `
#extension GL_OES_standard_derivatives : enable
precision highp float;
varying vec3 vPos;
varying vec2 vUV;
varying vec4 vPane;
varying float vRoom;${OPEN_DECL}
uniform vec3 eye;
uniform vec3 haze;
uniform vec3 hazeRange;
uniform vec3 ink;
uniform vec3 inside;
uniform vec3 insideFloor;
uniform vec3 rimColor;
uniform vec3 crackColor;
uniform vec3 inkColor;
uniform float rimWidth;
const float TAU = 6.2831853;
float h1(float n) { return fract(sin(n * 127.1 + 311.7) * 43758.5453); }
// From c along the unit dir to the pane's frame.
float toFrame(vec2 c, vec2 dir, vec2 size) {
	float tx = dir.x > 1e-4 ? (size.x - c.x) / dir.x : (dir.x < -1e-4 ? -c.x / dir.x : 1e5);
	float ty = dir.y > 1e-4 ? (size.y - c.y) / dir.y : (dir.y < -1e-4 ? -c.y / dir.y : 1e5);
	return min(tx, ty);
}
void main(void) {
	vec2 size = vPane.xy;
	float look = floor(vPane.z + 0.5);
	// Back on its whole step first (geometry.ts steadySeed): interpolated, the
	// seed is off by a hair that moves with the camera, and every h1 below
	// would turn it into a different hole at every pixel (#486).
	float seed = floor(vPane.w * ${glslFloat(SEED_STEPS)} + 0.5) * (97.0 / ${glslFloat(SEED_STEPS)});
	vec2 c = size * vec2(0.3 + 0.4 * h1(seed + 1.0), 0.35 + 0.3 * h1(seed + 2.0));
	float teeth = 7.0 + floor(h1(seed + 3.0) * 5.0);
	float valley = 0.9;
	float tip = 0.3;
	if (look > 0.5 && look < 1.5) {
		valley = 0.6;
		tip = 0.2;
	} else if (look > 1.5 && look < 2.5) {
		teeth = 5.0 + floor(h1(seed + 3.0) * 3.0);
		valley = 0.97;
		tip = 0.1;
		c.y = size.y * 0.28;
	}
	vec2 d = vUV - c;
	float r = length(d);
	vec2 dir = d / max(r, 1e-4);
	float edge = toFrame(c, dir, size);
	float t = (atan(d.y, d.x) / TAU + 0.5) * teeth + h1(seed + 4.0);
	float i = floor(t);
	float f = fract(t);
	float depth = h1(mod(i, teeth) + seed * 1.7);
	float tooth = pow(1.0 - abs(f * 2.0 - 1.0), 1.6);
	float k = mix(valley, mix(valley, tip, depth), tooth);
	// Metres into the hole: positive inside it, negative in the glass left.
	float hole = k * edge - r;
	if (look > 2.5) {
		vec2 corner = vec2(step(0.5, h1(seed + 5.0)), step(0.5, h1(seed + 6.0))) * size;
		vec2 q = abs(vUV - corner) / size;
		float sheet = (0.6 + 0.15 * h1(seed + 7.0)) - (q.x + q.y);
		hole = min(hole, -sheet * min(size.x, size.y));
	}
	// No glass left in it (#3389): all of it hole, to the frame.
	if (look > ${glslFloat(CLEARED_LOOK - 0.5)}) hole = 1e5;
	// Metres a pixel spans here: smooth across the pane, where the hole's own derivative jumps at every tooth.
	vec2 fw = fwidth(vUV);
	float px = max(max(fw.x, fw.y), 1e-4);
	// Rim and cracks only while they can be a pixel wide without speckling.
	float near = 1.0 - smoothstep(0.05, 0.12, px);
	float dist = length(vPos - eye);
	float reach = ink.x * (1.0 - smoothstep(ink.z * 0.4, ink.z, dist));
	vec3 color;
	if (hole > 0.0) {
		// From the room the hole is open: the street shows through it, as through the room's own glass.
		// From the street too, where the wall's glass is clear for the rooms behind it (#651): no glass, the room.
		if (vRoom > 0.5 || isOpen() > 0.5) discard;
		// Else the wall's glass round it is painted, and so is the room through it.
		color = mix(insideFloor, inside, smoothstep(0.0, 1.0, vUV.y / size.y));
	} else {
		// The glass left: its broken rim and its cracks; elsewhere the city's own glass shows.
		float rim = (1.0 - smoothstep(rimWidth, rimWidth + px, -hole)) * near;
		// Cracks run out from the deeper teeth's tips toward the frame.
		float arc = abs(f - 0.5) / teeth * TAU * r;
		float crack = (1.0 - smoothstep(0.5 * px, 1.5 * px, arc - 0.012)) * step(0.45, depth) * step(r, edge) * near;
		if (look > 0.5 && look < 1.5) {
			// The punched star rings its hole with a crack, too.
			float ring = abs(r - (valley + 0.22) * edge);
			crack = max(crack, (1.0 - smoothstep(0.5 * px, 1.5 * px, ring - 0.01)) * near);
		}
		if (rim < 0.5 && crack < 0.5 && -hole > ink.y * px) discard;
		color = rim > 0.5 ? rimColor : crackColor;
	}
	// Ink along the hole's edge, a pixel or two wide at any range.
	float line = 1.0 - smoothstep(ink.y * 0.5, ink.y, abs(hole) / px);
	color = mix(color, inkColor, line * reach);
	float h = smoothstep(hazeRange.x, hazeRange.y, dist) * hazeRange.z;
	gl_FragColor = vec4(mix(color, haze, h), 1.0);
}`;

const gf = glslFloat;
/** The chance a shard is gone, by look and ring (core/city/shards SHARDS.gone), as GLSL. */
const goneChance = SHARDS.gone
	.map(
		(rings, look) =>
			`if (look < ${gf(look + 0.5)}) return ring < 0.5 ? ${gf(rings[1]!)} : (ring < 1.5 ? ${gf(rings[2]!)} : ${gf(rings[3]!)});`
	)
	.join('\n\t');

/**
 * A broken pane, cracked into shards (#565): core/city/shards, per pixel. vUV
 * is metres from its lower left, vPane its size, its look (0..3) and seed.
 * The pane's crack web is rebuilt from those (the same hashes, the same
 * numbers as shardWeb), the pixel finds its shard (the nearest point), and
 * then how far it is to the nearest crack and to the hole's edge (the line
 * halfway to each other point). The shading is #363's: the room through the
 * hole, a bright rim of broken glass round it, white cracks, the ink edge.
 */
const CRACKED_FRAGMENT = /* glsl */ `
#extension GL_OES_standard_derivatives : enable
precision highp float;
varying vec3 vPos;
varying vec2 vUV;
varying vec4 vPane;
varying float vRoom;${OPEN_DECL}
uniform vec3 eye;
uniform vec3 haze;
uniform vec3 hazeRange;
uniform vec3 ink;
uniform vec3 inside;
uniform vec3 insideFloor;
uniform vec3 rimColor;
uniform vec3 crackColor;
uniform vec3 inkColor;
uniform float rimWidth;
const float TAU = 6.2831853;
const int POINTS = ${SHARD_POINTS};
const float PER = ${gf(SHARDS.sectors[1])};
float h1(float n) { return fract(sin(n * 127.1 + 311.7) * 43758.5453); }
float toFrame(vec2 c, vec2 dir, vec2 size) {
	float tx = dir.x > 1e-4 ? (size.x - c.x) / dir.x : (dir.x < -1e-4 ? -c.x / dir.x : 1e5);
	float ty = dir.y > 1e-4 ? (size.y - c.y) / dir.y : (dir.y < -1e-4 ? -c.y / dir.y : 1e5);
	return min(tx, ty);
}
float goneChance(float look, float ring) {
	${goneChance}
	return 0.0;
}
void main(void) {
	vec2 size = vPane.xy;
	float look = floor(vPane.z + 0.5);
	// Back on its whole step first (geometry.ts steadySeed, #486): the same web at every pixel.
	float seed = floor(vPane.w * ${gf(SEED_STEPS)} + 0.5) * (97.0 / ${gf(SEED_STEPS)});
	// The web (shards.ts shardWeb): the strike, and rings of points round it.
	vec2 c = size * vec2(0.3 + 0.4 * h1(seed + 1.0), 0.35 + 0.3 * h1(seed + 2.0));
	if (look > 1.5 && look < 2.5) c.y = size.y * 0.28;
	float sectors = ${gf(SHARDS.sectors[0])} + floor(h1(seed + 3.0) * ${gf(SHARDS.sectors[1] - SHARDS.sectors[0] + 1)});
	float spin = h1(seed + 4.0) * TAU;
	vec2 corner = vec2(step(0.5, h1(seed + 5.0)), step(0.5, h1(seed + 6.0))) * size;
	float sheet = ${gf(SHARDS.sheet[0])} + ${gf(SHARDS.sheet[1])} * h1(seed + 7.0);
	vec2 pts[POINTS];
	float gone[POINTS];
	pts[0] = c;
	gone[0] = 1.0;
	for (int k = 1; k < POINTS; k++) {
		float kf = float(k);
		float ring = floor((kf - 1.0) / PER);
		float s = kf - 1.0 - ring * PER;
		if (s >= sectors) {
			pts[k] = vec2(${gf(FAR)});
			gone[k] = 0.0;
			continue;
		}
		float a = spin + (s + 0.5 * mod(ring, 2.0) + ${gf(SHARDS.turn)} * (h1(seed + 11.0 + kf * 1.37) - 0.5)) / sectors * TAU;
		vec2 dir = vec2(cos(a), sin(a));
		float share = ring < 0.5 ? ${gf(SHARDS.rings[0])} : (ring < 1.5 ? ${gf(SHARDS.rings[1])} : ${gf(SHARDS.rings[2])});
		vec2 p = c + dir * toFrame(c, dir, size) * min(${gf(SHARDS.inside)}, share * (${gf(1 - SHARDS.spread / 2)} + ${gf(SHARDS.spread)} * h1(seed + 23.0 + kf * 2.11)));
		float chance = goneChance(look, ring);
		if (look > 1.5 && look < 2.5 && ring > ${gf(SHARDS.rings.length - 1.5)} && dir.y > ${gf(SHARDS.dagger.rise)}) chance = ${gf(SHARDS.dagger.gone)};
		if (look > 2.5) {
			vec2 q = abs(p - corner) / size;
			if (q.x + q.y < sheet) chance = 0.0;
		}
		pts[k] = p;
		gone[k] = h1(seed + 37.0 + kf * 3.73) < chance ? 1.0 : 0.0;
	}
	// The pixel's shard: the nearest point.
	vec2 a = c;
	float ga = 1.0;
	float best = 1e12;
	for (int k = 0; k < POINTS; k++) {
		vec2 e = vUV - pts[k];
		float d = dot(e, e);
		if (d < best) {
			best = d;
			a = pts[k];
			ga = gone[k];
		}
	}
	// Metres to the nearest crack, and to the hole's edge.
	float edge = 1e5;
	float crackAt = 1e5;
	for (int k = 0; k < POINTS; k++) {
		vec2 n = pts[k] - a;
		float l = length(n);
		if (l < 1e-6) continue;
		float d = dot((a + pts[k]) * 0.5 - vUV, n) / l;
		crackAt = min(crackAt, d);
		if (abs(gone[k] - ga) > 0.5) edge = min(edge, d);
	}
	// Metres into the hole: positive inside it, negative in the glass left.
	float hole = ga > 0.5 ? edge : -edge;
	// No glass left in it (#3389): all of it hole, to the frame.
	if (look > ${glslFloat(CLEARED_LOOK - 0.5)}) hole = 1e5;
	vec2 fw = fwidth(vUV);
	float px = max(max(fw.x, fw.y), 1e-4);
	// Rim and cracks only while they can be a pixel wide without speckling.
	float near = 1.0 - smoothstep(0.05, 0.12, px);
	float dist = length(vPos - eye);
	float reach = ink.x * (1.0 - smoothstep(ink.z * 0.4, ink.z, dist));
	vec3 color;
	if (hole > 0.0) {
		// From the room the hole is open: the street shows through it, as through the room's own glass.
		// From the street too, where the wall's glass is clear for the rooms behind it (#651): no glass, the room.
		if (vRoom > 0.5 || isOpen() > 0.5) discard;
		// Else the wall's glass round it is painted, and so is the room through it.
		color = mix(insideFloor, inside, smoothstep(0.0, 1.0, vUV.y / size.y));
	} else {
		// The glass left: its broken rim and its cracks; elsewhere the city's own glass shows.
		float rim = (1.0 - smoothstep(rimWidth, rimWidth + px, -hole)) * near;
		float crack = (1.0 - smoothstep(0.5 * px, 1.5 * px, crackAt - ${gf(CRACK_HALF_WIDTH)})) * near;
		if (rim < 0.5 && crack < 0.5 && -hole > ink.y * px) discard;
		color = rim > 0.5 ? rimColor : crackColor;
	}
	// Ink along the hole's edge, a pixel or two wide at any range.
	float line = 1.0 - smoothstep(ink.y * 0.5, ink.y, abs(hole) / px);
	color = mix(color, inkColor, line * reach);
	float h = smoothstep(hazeRange.x, hazeRange.y, dist) * hazeRange.z;
	gl_FragColor = vec4(mix(color, haze, h), 1.0);
}`;

const FLAKE_VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec3 normal;
attribute vec2 uv;
uniform mat4 viewProjection;
varying vec3 vPos;
varying vec3 vNormal;
varying vec2 vUV;
void main(void) {
	vPos = position;
	vNormal = normal;
	vUV = uv;
	gl_Position = viewProjection * vec4(position, 1.0);
}`;

/** A falling shard: banded like the city, inked round, flashing white as it turns into the light. */
const SHARD_FRAGMENT = /* glsl */ `
#extension GL_OES_standard_derivatives : enable
precision highp float;
varying vec3 vPos;
varying vec3 vNormal;
varying vec2 vUV;
uniform vec3 eye;
uniform vec3 key;
uniform vec3 haze;
uniform vec3 hazeRange;
uniform vec3 tint;
uniform float glint;
void main(void) {
	vec3 n = normalize(vNormal);
	vec3 v = normalize(eye - vPos);
	if (dot(n, v) < 0.0) n = -n;
	float band = floor((dot(n, key) * 0.5 + 0.5) * 3.0 + 0.15) / 3.0;
	vec3 color = tint * mix(0.72, 1.06, band);
	color = mix(color, vec3(1.0), step(glint, dot(reflect(-v, n), key)));
	vec3 b = vec3(vUV, 1.0 - vUV.x - vUV.y);
	float e = min(min(b.x, b.y), b.z);
	float w = max(fwidth(e), 1e-4);
	color = mix(color, color * 0.3, (1.0 - smoothstep(0.8 * w, 1.8 * w, e)) * 0.9);
	float dist = length(vPos - eye);
	float h = smoothstep(hazeRange.x, hazeRange.y, dist) * hazeRange.z;
	gl_FragColor = vec4(mix(color, haze, h), 1.0);
}`;

/** A flake on the pavement: pale, and now and then, as the eye moves, a hard white twinkle. */
const GLITTER_FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vPos;
varying vec3 vNormal;
varying vec2 vUV;
uniform vec3 eye;
uniform vec3 key;
uniform vec3 haze;
uniform vec3 hazeRange;
uniform vec3 tint;
uniform float sparkle;
void main(void) {
	vec3 n = normalize(vNormal);
	vec3 v = normalize(eye - vPos);
	float mirror = dot(reflect(-v, n), key);
	// Each its own phase, turning over as the eye moves: the carpet twinkles.
	float turn = fract(vUV.x + dot(eye, vec3(0.031, 0.047, 0.037)));
	float flash = max(step(sparkle, mirror), step(0.9, turn) * step(0.2, mirror + 0.6));
	vec3 color = mix(tint * 0.86, vec3(1.0), flash);
	float dist = length(vPos - eye);
	float h = smoothstep(hazeRange.x, hazeRange.y, dist) * hazeRange.z;
	gl_FragColor = vec4(mix(color, haze, h), 1.0);
}`;

export interface GlassKit {
	readonly meshes: readonly Mesh[];
	/**
	 * Every fixed step (#813): `dtMs` of it shown (0 while MIA's freeze holds
	 * the screen), what the step said broke, and the run's clock (ms), by which
	 * each pane bursts in its turn.
	 */
	step(dtMs: number, said: GlassStep | undefined, clock: number): void;
	/**
	 * Every frame, and where the ear is: draws what broke since the last
	 * frame and drops the glass by the steps' clock; returns those breaks as
	 * heard, for the sound. `inside` is the building whose inside is drawn
	 * (on foot, the interior view), or NO_INSIDE: only there is a broken pane
	 * drawn from behind its wall (#438).
	 */
	frame(eye: Vec3, inside?: number): Heard[];
	/** The building whose inside the panes are drawn for now (#438), for a headless check. */
	readonly inside: number;
	/** A new run: every pane whole, no glass in the air or on the ground. */
	reset(): void;
	/** A building fallen (#454): its broken panes go with it. */
	fell(building: number): void;
	/** Whether broken glass lies on the ground within `reach` m of `at` (#416: a footstep's crunch). */
	underfoot(at: Vec3, reach: number): boolean;
	/** What it draws now: panes broken, shards falling, flakes down, triangles, draw calls. */
	stats(): {
		panes: number;
		shards: number;
		glitter: number;
		triangles: number;
		drawCalls: number;
	};
}

function material(
	scene: Scene,
	name: string,
	fragment: string,
	attributes: string[],
	uniforms: string[],
	{ samplers = [], defines = [] }: { samplers?: string[]; defines?: string[] } = {}
): ShaderMaterial {
	const m = new ShaderMaterial(
		name,
		scene,
		{
			vertexSource: attributes.includes('pane') ? OVERLAY_VERTEX : FLAKE_VERTEX,
			fragmentSource: fragment
		},
		{
			attributes,
			uniforms: ['viewProjection', 'eye', 'haze', 'hazeRange', ...uniforms],
			samplers,
			defines
		}
	);
	m.backFaceCulling = false;
	return m;
}

/** A mesh of `n` triangles or quads' worth of updatable buffers, drawing none yet. */
function poolMesh(
	scene: Scene,
	name: string,
	vertices: number,
	indices: Uint16Array,
	kinds: readonly [string, number][]
): { mesh: Mesh; data: Record<string, Float32Array> } {
	const mesh = new Mesh(name, scene);
	const data: Record<string, Float32Array> = {};
	for (const [kind, size] of kinds) {
		data[kind] = new Float32Array(vertices * size);
		mesh.setVerticesData(kind, data[kind], true, size);
	}
	mesh.setIndices(indices, vertices);
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	// Spread over the city: never culled whole, and drawn only while it holds something.
	mesh.alwaysSelectAsActiveMesh = true;
	mesh.doNotSyncBoundingInfo = true;
	mesh.isVisible = false;
	return { mesh, data };
}

/** Draw only the first `n` of a pool's items. */
function drawFirst(mesh: Mesh, n: number, perItemVertices: number, perItemIndices: number) {
	const sub = mesh.subMeshes[0];
	if (!sub) return;
	sub.verticesStart = 0;
	sub.verticesCount = Math.max(n * perItemVertices, 1);
	sub.indexStart = 0;
	sub.indexCount = n * perItemIndices;
	mesh.isVisible = n > 0;
}

/** Uploads floats [from, to) of one kind's data, items' worth at a time. */
function upload(mesh: Mesh, kind: string, data: Float32Array, from: number, to: number) {
	if (to <= from) return;
	mesh.getVertexBuffer(kind)?.updateDirectly(data.subarray(from, to), from);
}

export function createGlassKit(
	scene: Scene,
	layout: CityLayout,
	look: CityLook,
	{
		lowPower,
		cede = 0,
		panes: paneLook = 'shards',
		see = null,
		floor = null,
		gone = []
	}: {
		lowPower: boolean;
		/** What the shards land on (#1039, core/collision floorIndex): the old street and kerb when null. */
		floor?: FloorIndex | null;
		cede?: number;
		/** The panes a run finds broken already (#2892, core/earth/brokenPanes): drawn so, with no burst. */
		gone?: readonly Pane[];
		panes?: 'shards' | 'round';
		/**
		 * Every building inside (#629, #651): the city's plan of the lots whose
		 * rooms are drawn, and its rect (CityView.seen). A broken pane there is
		 * open, the room behind it, as the wall's glass round it is clear.
		 */
		see?: { readonly texture: BaseTexture; readonly rect: Vector4 } | null;
	}
): GlassKit {
	// The city's one attachment record (#1762), shared with its air conditioners: a new kit, every host standing.
	const attachments = attachmentsOf(layout);
	attachments.reset();
	/** Broken in the run, and not yet burst here: the ripple running out. */
	const waiting = new BreakQueue();
	/** The windows somebody went through (#3389): said and not drawn yet, and all of them, for the insides. */
	let passed: readonly Pane[] = [];
	const cleared = clearedGlassOf(layout);
	cleared.reset();
	const debris = new Debris({ lowPower });
	debris.floor = floor;
	const maxPanes = (lowPower ? GLASS.maxBroken.lowPower : GLASS.maxBroken.desktop) - cede;
	const key = new Vector3(...look.key).normalize();

	// The broken panes: four corners each, written once.
	// Under 65,536 corners at either cap: 16-bit indices, which every phone draws.
	const quads = new Uint16Array(maxPanes * 6);
	for (let i = 0; i < maxPanes; i++)
		quads.set(
			[0, 1, 2, 0, 2, 3].map((k) => i * 4 + k),
			i * 6
		);
	const panes = poolMesh(scene, 'City broken glass', maxPanes * 4, quads, [
		[VertexBuffer.PositionKind, 3],
		[VertexBuffer.UVKind, 2],
		['pane', 4],
		['side', 3]
	]);
	const paneMaterial = material(
		scene,
		'City broken glass',
		paneLook === 'round' ? ROUND_FRAGMENT : CRACKED_FRAGMENT,
		['position', 'uv', 'pane', 'side'],
		[
			'insideOf',
			'ink',
			'inside',
			'insideFloor',
			'rimColor',
			'crackColor',
			'inkColor',
			'rimWidth',
			...(see ? ['seeRect'] : [])
		],
		see ? { samplers: ['seeMask'], defines: ['#define SEE'] } : {}
	);
	if (see) {
		paneMaterial.setTexture('seeMask', see.texture);
		paneMaterial.setVector4('seeRect', see.rect);
	}
	paneMaterial.setVector3('ink', new Vector3(look.ink, look.inkWidth, look.inkFade));
	paneMaterial.setVector3('inside', new Vector3(...GLASS_LOOK.inside));
	paneMaterial.setVector3('insideFloor', new Vector3(...GLASS_LOOK.insideFloor));
	// Broken for years (#2892), a pane is dusty: it never blooms in a dark room.
	const old = gone.length ? GLASS_LOOK.dusty : 1;
	paneMaterial.setVector3('rimColor', new Vector3(...GLASS_LOOK.rim).scale(old));
	paneMaterial.setVector3('crackColor', new Vector3(...GLASS_LOOK.crack).scale(old));
	paneMaterial.setVector3('inkColor', new Vector3(...GLASS_LOOK.ink));
	paneMaterial.setFloat('rimWidth', GLASS_LOOK.rimWidth);
	let insideOf = NO_INSIDE;
	paneMaterial.setFloat('insideOf', insideOf);
	// Pulled toward the eye in depth as well as lifted: never fights its wall.
	coplanar(paneMaterial, 'glassPane');
	panes.mesh.material = paneMaterial;
	let paneCount = 0;
	/** Each written pane's id, by its place in the buffers. */
	const slots: string[] = [];

	const tris = (n: number) => {
		const out = new Uint16Array(n * 3);
		for (let i = 0; i < n * 3; i++) out[i] = i;
		return out;
	};
	const corners = (n: number) => {
		const uv = new Float32Array(n * 6);
		for (let i = 0; i < n; i++) uv.set([1, 0, 0, 1, 0, 0], i * 6);
		return uv;
	};
	const flakeKinds: [string, number][] = [
		[VertexBuffer.PositionKind, 3],
		[VertexBuffer.NormalKind, 3],
		[VertexBuffer.UVKind, 2]
	];
	const maxShards = debris.shards.capacity;
	const shards = poolMesh(scene, 'City falling glass', maxShards * 3, tris(maxShards), flakeKinds);
	shards.data[VertexBuffer.UVKind]!.set(corners(maxShards));
	shards.mesh.updateVerticesData(VertexBuffer.UVKind, shards.data[VertexBuffer.UVKind]!);
	const shardMaterial = material(
		scene,
		'City falling glass',
		SHARD_FRAGMENT,
		['position', 'normal', 'uv'],
		['key', 'tint', 'glint']
	);
	shardMaterial.setVector3('key', key);
	shardMaterial.setVector3('tint', new Vector3(...GLASS_LOOK.shard));
	shardMaterial.setFloat('glint', GLASS_LOOK.glint);
	shards.mesh.material = shardMaterial;

	const maxFlakes = debris.glitter.capacity;
	const flakes = poolMesh(scene, 'City glass glitter', maxFlakes * 3, tris(maxFlakes), flakeKinds);
	const flakeMaterial = material(
		scene,
		'City glass glitter',
		GLITTER_FRAGMENT,
		['position', 'normal', 'uv'],
		['key', 'tint', 'sparkle']
	);
	flakeMaterial.setVector3('key', key);
	flakeMaterial.setVector3('tint', new Vector3(...GLASS_LOOK.glitter));
	flakeMaterial.setFloat('sparkle', GLASS_LOOK.sparkle);
	// Lies on the pavement: pulled forward in depth, like the lane paint.
	coplanar(flakeMaterial, 'glassFlake');
	flakes.mesh.material = flakeMaterial;

	const materials = [paneMaterial, shardMaterial, flakeMaterial];
	for (const m of materials) {
		m.setVector3('haze', new Vector3(...look.haze));
		m.setVector3('hazeRange', new Vector3(...look.hazeRange));
	}

	let now = 0;
	/** The steps' clock when last drawn, and what broke since: a frame draws those. */
	let drawn = 0;
	let due: readonly Break[] = [];
	/** How many of `due` are written already: a building's fall writes them first, to take them down with it. */
	let written = 0;
	// The eye the shaders face, slide toward and haze from is the camera that
	// draws them, not the chase seat the game hands `frame`: on foot or in the
	// interior view another camera draws (#438: a pane behind its wall must know it).
	scene.onBeforeCameraRenderObservable.add((camera) => {
		for (const m of materials) m.setVector3('eye', camera.globalPosition);
	});

	function writePane(slot: number, pane: Pane, look = pane.variant) {
		slots[slot] = pane.id;
		const pos = panes.data[VertexBuffer.PositionKind]!;
		const uv = panes.data[VertexBuffer.UVKind]!;
		const info = panes.data['pane']!;
		const side = panes.data['side']!;
		const building = buildingOfPane(pane);
		const [ax, az] = pane.along;
		const [ox, oz] = pane.out;
		const hw = pane.width / 2,
			hh = pane.height / 2;
		const cx = pane.x + ox * GLASS_LOOK.lift,
			cz = pane.z + oz * GLASS_LOOK.lift;
		const at = [
			[-hw, -hh],
			[hw, -hh],
			[hw, hh],
			[-hw, hh]
		] as const;
		at.forEach(([u, v], k) => {
			const i = slot * 4 + k;
			pos.set([cx + ax * u, pane.y + v, cz + az * u], i * 3);
			uv.set([u + hw, v + hh], i * 2);
			info.set([pane.width, pane.height, look, steadySeed(pane.seed)], i * 4);
			side.set([ox, oz, building], i * 3);
		});
	}

	function broke(breaks: readonly Break[]) {
		const from = paneCount;
		for (const b of breaks) {
			if (paneCount >= maxPanes) break;
			// Gone through before its burst was drawn: empty already.
			if (cleared.of(buildingOfPane(b.pane)).some((p) => p.id === b.pane.id)) continue;
			writePane(paneCount++, b.pane);
			debris.burst(b);
		}
		drawFrom(from);
	}

	/** What was left in a window comes down (#3389): its place in the buffer an empty frame, its glass thrown. */
	function clear(pane: Pane) {
		cleared.add(pane);
		let slot = slots.slice(0, paneCount).indexOf(pane.id);
		if (slot < 0 && paneCount < maxPanes) slot = paneCount++;
		if (slot >= 0) {
			writePane(slot, pane, CLEARED_LOOK);
			drawFrom(slot);
		}
		debris.burst(crash(pane));
	}
	const crash = (pane: Pane): Break => ({ pane, at: 0, force: GLASS.force.ram, distance: 0 });

	/** A run's first sight of the glass: what was gone before it. */
	function standGone() {
		paneCount = 0;
		for (const p of gone) if (paneCount < maxPanes) writePane(paneCount++, p);
		drawFrom(0);
	}

	/** The panes written from `from` on, up to the GPU. */
	function drawFrom(from: number) {
		if (paneCount === from) return;
		upload(
			panes.mesh,
			VertexBuffer.PositionKind,
			panes.data[VertexBuffer.PositionKind]!,
			from * 12,
			paneCount * 12
		);
		upload(
			panes.mesh,
			VertexBuffer.UVKind,
			panes.data[VertexBuffer.UVKind]!,
			from * 8,
			paneCount * 8
		);
		upload(panes.mesh, 'pane', panes.data['pane']!, from * 16, paneCount * 16);
		upload(panes.mesh, 'side', panes.data['side']!, from * 12, paneCount * 12);
		drawFirst(panes.mesh, paneCount, 4, 6);
	}

	/** Every live shard into the first slots of the buffer, turned as it is now. */
	function writeShards(): number {
		const s = debris.shards;
		const pos = shards.data[VertexBuffer.PositionKind]!;
		const nor = shards.data[VertexBuffer.NormalKind]!;
		let n = 0;
		for (let i = 0; i < s.capacity; i++) {
			if (!s.alive[i]) continue;
			// Its turn about its axis now (Rodrigues), applied to the shard's own two axes.
			const angle = s.turn0[i]! + (s.spin[i]! * s.age[i]!) / 1000;
			const kx = s.ax[i]!,
				ky = s.ay[i]!,
				kz = s.az[i]!;
			const c = Math.cos(angle),
				sn = Math.sin(angle);
			const rot = (x: number, y: number, z: number): [number, number, number] => {
				const d = kx * x + ky * y + kz * z;
				return [
					x * c + (ky * z - kz * y) * sn + kx * d * (1 - c),
					y * c + (kz * x - kx * z) * sn + ky * d * (1 - c),
					z * c + (kx * y - ky * x) * sn + kz * d * (1 - c)
				];
			};
			const ex = rot(1, 0, 0),
				ey = rot(0, 1, 0),
				nz = rot(0, 0, 1);
			// Shrinks away over its last 0.4 s, if it is still falling then.
			const left = s.lifeMs - s.age[i]!;
			const size = s.size[i]! * Math.min(1, left / 400);
			const shape = s.shape[i]!;
			// A jagged sliver: three points at uneven turns and reaches.
			const pts = [
				[0, 1],
				[2.0 + 0.7 * shape, 0.55 + 0.35 * ((shape * 7.3) % 1)],
				[4.0 + 0.6 * ((shape * 3.1) % 1), 0.6 + 0.4 * ((shape * 5.7) % 1)]
			] as const;
			for (let k = 0; k < 3; k++) {
				const [a, reach] = pts[k]!;
				const u = Math.cos(a) * reach * size,
					v = Math.sin(a) * reach * size;
				const o = (n * 3 + k) * 3;
				pos[o] = s.px[i]! + ex[0] * u + ey[0] * v;
				pos[o + 1] = s.py[i]! + ex[1] * u + ey[1] * v;
				pos[o + 2] = s.pz[i]! + ex[2] * u + ey[2] * v;
				nor[o] = nz[0];
				nor[o + 1] = nz[1];
				nor[o + 2] = nz[2];
			}
			n++;
		}
		upload(shards.mesh, VertexBuffer.PositionKind, pos, 0, n * 9);
		upload(shards.mesh, VertexBuffer.NormalKind, nor, 0, n * 9);
		drawFirst(shards.mesh, n, 3, 3);
		return n;
	}

	/** The flakes that landed since last frame, written where the ring put them. */
	function writeGlitter() {
		const g = debris.glitter;
		const slots = g.take();
		if (!slots.length) return;
		const pos = flakes.data[VertexBuffer.PositionKind]!;
		const nor = flakes.data[VertexBuffer.NormalKind]!;
		const uv = flakes.data[VertexBuffer.UVKind]!;
		let lo = Infinity,
			hi = -Infinity;
		for (const i of slots) {
			const seed = g.seed[i]!;
			const yaw = seed * Math.PI * 2;
			// Laid on the floor where it landed (#1039): flat on a tread, tilted to a ramp.
			const c = flakeCorners(seed, g.size[i]!);
			const y0 = g.cy[i * 3]!,
				y1 = g.cy[i * 3 + 1]!,
				y2 = g.cy[i * 3 + 2]!;
			// The floor's normal, from its corners: up on the flat.
			const ex = c[1]![0] - c[0]![0],
				ey = y1 - y0,
				ez = c[1]![1] - c[0]![1];
			const fx = c[2]![0] - c[0]![0],
				fy = y2 - y0,
				fz = c[2]![1] - c[0]![1];
			let nx = ey * fz - ez * fy,
				ny = ez * fx - ex * fz,
				nz = ex * fy - ey * fx;
			const nl = Math.hypot(nx, ny, nz) || 1;
			const sign = ny < 0 ? -1 : 1;
			nx = (sign * nx) / nl;
			ny = (sign * ny) / nl;
			nz = (sign * nz) / nl;
			// Tilted a little off its floor, each its own way, so each catches the light at its own angle.
			const tx = nx + Math.cos(yaw * 3.7) * 0.35,
				tz = nz + Math.sin(yaw * 5.3) * 0.35;
			const l = Math.hypot(tx, ny, tz);
			const ys = [y0, y1, y2];
			for (let k = 0; k < 3; k++) {
				const o = (i * 3 + k) * 3;
				pos[o] = g.x[i]! + c[k]![0];
				pos[o + 1] = ys[k]!;
				pos[o + 2] = g.z[i]! + c[k]![1];
				nor[o] = tx / l;
				nor[o + 1] = ny / l;
				nor[o + 2] = tz / l;
				uv[(i * 3 + k) * 2] = seed;
				uv[(i * 3 + k) * 2 + 1] = 0;
			}
			lo = Math.min(lo, i);
			hi = Math.max(hi, i);
		}
		// One span covering what changed: the ring writes in order, so it is short but for a wrap.
		upload(flakes.mesh, VertexBuffer.PositionKind, pos, lo * 9, (hi + 1) * 9);
		upload(flakes.mesh, VertexBuffer.NormalKind, nor, lo * 9, (hi + 1) * 9);
		upload(flakes.mesh, VertexBuffer.UVKind, uv, lo * 6, (hi + 1) * 6);
		drawFirst(flakes.mesh, g.count, 3, 3);
	}

	const heardOf = (b: Break, eye: Vec3): Heard => ({
		distance: Math.hypot(b.pane.x - eye.x, b.pane.y - eye.y, b.pane.z - eye.z),
		shop: b.pane.shop,
		// Its id opens on its building (core/city/glass Pane), for the muffle (#719).
		building: Number.parseInt(b.pane.id, 10)
	});

	standGone();
	return {
		meshes: [panes.mesh, shards.mesh, flakes.mesh],
		get inside() {
			return insideOf;
		},
		step(dtMs, said, clock) {
			if (said) waiting.add(said.broke);
			if (said?.cleared) passed = [...passed, ...said.cleared];
			if (dtMs <= 0) return;
			now += dtMs;
			const breaks = waiting.due(clock);
			if (breaks.length) due = due.length ? [...due, ...breaks] : breaks;
		},
		frame(eye, inside = NO_INSIDE) {
			const dtMs = now - drawn;
			drawn = now;
			if (inside !== insideOf) paneMaterial.setFloat('insideOf', (insideOf = inside));
			const breaks = due;
			if (breaks.length > written) broke(written ? breaks.slice(written) : breaks);
			due = [];
			written = 0;
			const through = passed;
			passed = [];
			for (const p of through) clear(p);
			debris.step(dtMs);
			writeGlitter();
			if (debris.shards.count > 0 || shards.mesh.isVisible) writeShards();
			if (!breaks.length && !through.length) return NONE;
			return [...breaks, ...through.map(crash)].map((b) => heardOf(b, eye));
		},
		fell(building) {
			attachments.fell(building);
			waiting.fell(building);
			passed = passed.filter((p) => buildingOfPane(p) !== building);
			// What broke since the last frame is up first, so its panes here go too.
			if (due.length > written) broke(due.slice(written));
			written = due.length;
			// Its panes out of the buffer: the rest close up behind them, in their order.
			const kinds: [string, number][] = [
				[VertexBuffer.PositionKind, 12],
				[VertexBuffer.UVKind, 8],
				['pane', 16],
				['side', 12]
			];
			const side = panes.data['side']!;
			let to = 0;
			let first = -1;
			for (let from = 0; from < paneCount; from++) {
				if (side[from * 12 + 2] === building) {
					if (first < 0) first = from;
					continue;
				}
				if (to !== from)
					for (const [kind, n] of kinds) {
						const d = panes.data[kind]!;
						d.copyWithin(to * n, from * n, from * n + n);
					}
				slots[to] = slots[from]!;
				to++;
			}
			if (first < 0) return;
			paneCount = to;
			for (const [kind, n] of kinds)
				upload(panes.mesh, kind, panes.data[kind]!, first * n, paneCount * n);
			drawFirst(panes.mesh, paneCount, 4, 6);
		},
		reset() {
			attachments.reset();
			waiting.clear();
			passed = [];
			cleared.reset();
			debris.clear();
			due = [];
			written = 0;
			drawn = now;
			paneCount = 0;
			drawFirst(panes.mesh, 0, 4, 6);
			standGone();
			drawFirst(shards.mesh, 0, 3, 3);
			drawFirst(flakes.mesh, 0, 3, 3);
		},
		underfoot(at, reach) {
			return debris.glitter.near(at, reach);
		},
		stats() {
			const shardCount = shards.mesh.isVisible ? debris.shards.count : 0;
			const glitter = debris.glitter.count;
			return {
				panes: paneCount,
				shards: shardCount,
				glitter,
				triangles: paneCount * 2 + shardCount + glitter,
				drawCalls: [panes.mesh, shards.mesh, flakes.mesh].filter((m) => m.isVisible).length
			};
		}
	};
}

const NONE: Heard[] = [];
