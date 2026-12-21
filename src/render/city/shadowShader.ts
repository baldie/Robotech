// The GLSL of the city's shadows and contact shading (#334). Spliced into the
// city's and the props' cel shaders (shader.ts, propShader.ts) only when the
// Options toggle is on; with it off those shaders are the very strings they
// were before. Three parts: what a receiver declares and asks (CONTACT_DECL,
// SHADOW_DECL, shade), what the casters write into the map (CASTER_*,
// INSTANCE_CASTER_VERTEX), and the packing the two share. Light space is one matrix a cascade (shadowRig.ts): x and y are
// where a point lands in the map, 0-1; z is how far it is from the light, 0-1.

/** Depth in 0-1 into RGBA8 and back: 24 bits, so a 900 m range keeps millimetres. */
const PACK = /* glsl */ `
vec4 packDepth(float d) {
	vec4 e = fract(d * vec4(1.0, 255.0, 65025.0, 16581375.0));
	e -= e.yzww * vec4(1.0 / 255.0, 1.0 / 255.0, 1.0 / 255.0, 0.0);
	return e;
}`;

const UNPACK = /* glsl */ `
float unpackDepth(vec4 c) {
	return dot(c, vec4(1.0, 1.0 / 255.0, 1.0 / 65025.0, 1.0 / 16581375.0));
}`;

/** What the shadowed shaders add (shadowShader.ts). */
export const SHADOW_UNIFORMS: readonly string[] = [
	'shadowM0',
	'shadowM1',
	'shadowInfo0',
	'shadowInfo1',
	'shadowM2',
	'shadowInfo2',
	'shadowTone',
	'shadowCel',
	'contactBox',
	'contactAo'
];

/** What the city's shaders do: nothing, the contact bands alone (WebGL 1), or the bands and cast shadows. */
export type ShadeMode = 'off' | 'contact' | 'full';

/** The street's contact field and what reads it. */
export const CONTACT_DECL = /* glsl */ `
uniform sampler2D contact;
// x0, z0, 1 / width, 1 / depth of the field's metres.
uniform vec4 contactBox;
// The ground's darkening by what stands on it: 1 clear, less at a foot.
float groundContact(vec3 pos) {
	vec2 f = texture2D(contact, (pos.xz - contactBox.xy) * contactBox.zw).rg;
	return (1.0 - 0.34 * (1.0 - smoothstep(0.0, 0.62, f.r))) * (1.0 - 0.3 * (1.0 - smoothstep(0.0, 0.7, f.g)));
}
// City shading, baked (#2303, ambient.ts): how much a fully hidden street darkens, 0 for off.
uniform float contactAo;
// The street's share of open sky, from the field's blue channel: walls read it
// just off their face, fading up the wall; roofs and raised decks take none.
float bakedAo(vec3 pos, vec3 n) {
	bool side = abs(n.y) < 0.5;
	if (!side && (n.y < 0.5 || pos.y > 1.0)) return 1.0;
	vec2 at = side ? pos.xz + normalize(n.xz + vec2(1e-6)) * 2.5 : pos.xz;
	float open = texture2D(contact, (at - contactBox.xy) * contactBox.zw).b;
	float fade = side ? 1.0 - smoothstep(0.0, 16.0, pos.y) : 1.0;
	return 1.0 - contactAo * (1.0 - open) * fade;
}`;

/** The samplers a fully shadowed shader reads: the two cascades and the pilot's map (#935). */
export const SHADOW_SAMPLERS: readonly string[] = ['shadowMap0', 'shadowMap1', 'shadowMap2'];

/**
 * The two cascades' maps, the pilot's (#935: the pilot alone, in a few metres
 * round them, so the cascades never redraw for a walking pilot), and the test
 * against them. Needs the shader's `key`.
 */
export const SHADOW_DECL = /* glsl */ `
uniform sampler2D shadowMap0;
uniform sampler2D shadowMap1;
uniform sampler2D shadowMap2;
uniform mat4 shadowM0;
uniform mat4 shadowM1;
uniform mat4 shadowM2;
// Per map: x texels across, y metres a texel, z depth bias (0-1), w 1 if in use.
uniform vec4 shadowInfo0;
uniform vec4 shadowInfo1;
uniform vec4 shadowInfo2;
// rgb: the colour a shadow multiplies in, a: the most light a shadowed face keeps.
uniform vec4 shadowTone;
// 1 for Cel shadows (#2247): one hard compare at the nearest texel, else #334's four.
uniform float shadowCel;
${UNPACK}
// 1 where the point is lit. Four hard comparisons, blended by the texel
// fraction and cut at one half: the edge is a clean line, not a stair and
// not a soft gradient.
float litIn(sampler2D map, vec3 q, vec4 info) {
	float size = info.x;
	vec2 p = q.xy * size - 0.5;
	vec2 i = floor(p);
	vec2 f = p - i;
	vec2 t = (i + 0.5) / size;
	float e = 1.0 / size;
	float z = q.z - info.z;
	if (shadowCel > 0.5) return step(z, unpackDepth(texture2D(map, (floor(q.xy * size) + 0.5) / size)));
	float a = step(z, unpackDepth(texture2D(map, t)));
	float b = step(z, unpackDepth(texture2D(map, t + vec2(e, 0.0))));
	float c = step(z, unpackDepth(texture2D(map, t + vec2(0.0, e))));
	float d = step(z, unpackDepth(texture2D(map, t + vec2(e, e))));
	return step(0.5, mix(mix(a, b, f.x), mix(c, d, f.x), f.y));
}
// 0 lit, 1 in shadow by the city: the cascades.
float cascadeShadow(vec3 pos, vec3 n, float lean) {
	if (shadowInfo0.w > 0.5) {
		vec3 q = (shadowM0 * vec4(pos + n * (shadowInfo0.y * 1.6 * lean + 0.04), 1.0)).xyz;
		vec2 m = abs(q.xy - 0.5);
		if (max(m.x, m.y) < 0.46) return 1.0 - litIn(shadowMap0, q, shadowInfo0);
	}
	if (shadowInfo1.w > 0.5) {
		vec3 q = (shadowM1 * vec4(pos + n * (shadowInfo1.y * 1.6 * lean + 0.04), 1.0)).xyz;
		vec2 m = abs(q.xy - 0.5);
		float edge = max(m.x, m.y);
		if (edge < 0.49) return (1.0 - litIn(shadowMap1, q, shadowInfo1)) * (1.0 - smoothstep(0.36, 0.49, edge));
	}
	return 0.0;
}
// 0 lit, 1 in shadow. A face turned from the light is shadowed by its normal,
// so the maps are only asked about the faces the sun reaches. The pilot's map
// covers the pilot whole: outside its square nothing of theirs casts.
float cityShadow(vec3 pos, vec3 n) {
	float ndl = dot(n, key);
	if (ndl < 0.08) return 1.0;
	float lean = 1.0 - ndl;
	float s = cascadeShadow(pos, n, lean);
	if (shadowInfo2.w > 0.5 && s < 1.0) {
		vec3 q = (shadowM2 * vec4(pos + n * (shadowInfo2.y * 1.6 * lean + 0.01), 1.0)).xyz;
		vec2 m = abs(q.xy - 0.5);
		if (max(m.x, m.y) < 0.49) s = max(s, 1.0 - litIn(shadowMap2, q, shadowInfo2));
	}
	return s;
}
`;

/**
 * What a shadowed face's light becomes: the band it was in, or the shadow's,
 * whichever is darker. `exempt` is a GLSL condition for faces that take none
 * (the hold's ceiling is the sky: it lights the city, it is not lit by it).
 */
export const shade = (exempt: string): string => /* glsl */ `
	float sh = ${exempt} ? 0.0 : cityShadow(vPos, n);
	lit = mix(lit, min(lit, shadowTone.a), sh);
	color *= mix(vec3(1.0), shadowTone.rgb, sh);`;

/** The packed depth of the fragment's light-space z, written as its colour. */
const WRITE = /* glsl */ `
varying float vZ;
${PACK}
void main() {
	gl_FragColor = packDepth(clamp(vZ, 0.0, 0.99999));
}`;

/** The hulls and the player's parts: world matrix in, the cascade's matrix out. */
export const CASTER_VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
uniform mat4 world;
uniform mat4 shadowM;
varying float vZ;
void main() {
	vec3 q = (shadowM * (world * vec4(position, 1.0))).xyz;
	vZ = q.z;
	gl_Position = vec4(q.xy * 2.0 - 1.0, q.z * 2.0 - 1.0, 1.0);
}`;

export const CASTER_FRAGMENT = /* glsl */ `
precision highp float;
${WRITE}`;

/**
 * The pilot on foot casting (#935): the hull's vertex shader with the skin, so
 * the shadow takes the run cycle's pose. Babylon's bones includes move each corner.
 */
export const SKIN_CASTER_VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
#include<bonesDeclaration>
uniform mat4 world;
uniform mat4 shadowM;
varying float vZ;
void main() {
	mat4 finalWorld = world;
#include<bonesVertex>
	vec3 q = (shadowM * (finalWorld * vec4(position, 1.0))).xyz;
	vZ = q.z;
	gl_Position = vec4(q.xy * 2.0 - 1.0, q.z * 2.0 - 1.0, 1.0);
}`;

/** A prop's stand-in for casting, over its thin instances: the hull's vertex shader, instanced. */
export const INSTANCE_CASTER_VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
#include<instancesDeclaration>
uniform mat4 shadowM;
varying float vZ;
void main() {
#include<instancesVertex>
	vec3 q = (shadowM * (finalWorld * vec4(position, 1.0))).xyz;
	vZ = q.z;
	gl_Position = vec4(q.xy * 2.0 - 1.0, q.z * 2.0 - 1.0, 1.0);
}`;
