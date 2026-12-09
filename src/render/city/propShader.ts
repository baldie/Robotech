// The prop kits' cel shader (#318): the city's look (shader.ts) on David's
// downloaded models. The same key light in the same few bands, the same haze,
// and ink: on every crease and open edge the pipeline's barycentric coordinate
// marks (ink.ts), a line a fixed number of pixels wide, fading out with
// distance like the city's. Lit parts (a red light, a screen; vertex alpha 0)
// skip the bands.
//
// Thin-instanced: one draw call per item and texture, every instance its own
// matrix. An instance past `reach` metres from the eye shrinks to nothing
// over the last 15% of it, so a far one never pops off. A far stand-in
// (`near` > 0) grows in over the last 15% of the near item's reach instead.

export const PROP_VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec3 normal;
attribute vec2 uv;
attribute vec4 color;
attribute vec3 bary;
#include<instancesDeclaration>
uniform mat4 viewProjection;
uniform vec3 eye;
uniform float reach;
uniform float near;
varying vec3 vPos;
varying vec3 vNormal;
varying vec2 vUV;
varying vec4 vColor;
varying vec3 vBary;
void main() {
#include<instancesVertex>
	vec3 origin = finalWorld[3].xyz;
	float d = length(origin - eye);
	float fade = 1.0 - smoothstep(reach * 0.85, reach, d);
	if (near > 0.0) fade *= smoothstep(near * 0.85, near, d);
	vec4 p = finalWorld * vec4(position * fade, 1.0);
	vPos = p.xyz;
	vNormal = normalize(mat3(finalWorld) * normal);
	vUV = uv;
	vColor = color;
	vBary = bary;
	gl_Position = viewProjection * p;
}`;

export const PROP_FRAGMENT = /* glsl */ `
#extension GL_OES_standard_derivatives : enable
precision highp float;
varying vec3 vPos;
varying vec3 vNormal;
varying vec2 vUV;
varying vec4 vColor;
varying vec3 vBary;
uniform sampler2D map;
uniform vec3 eye;
uniform vec3 key;
uniform vec3 haze;
uniform vec3 hazeRange;
uniform vec3 ink;
uniform vec3 bands;
void main() {
	vec3 n = normalize(vNormal);
	// Turned toward the eye, for the packs' single-sided planes. Not by
	// gl_FrontFacing: Babylon's winding is the mirror of the kits', so that lit
	// every roof and bonnet in the darkest band (#330).
	if (dot(n, eye - vPos) < 0.0) n = -n;
	vec3 albedo = texture2D(map, vUV).rgb * vColor.rgb;
	vec3 color = albedo;
	if (vColor.a > 0.5) {
		float d = dot(n, key) * 0.5 + 0.5;
		float k = floor(d * bands.x + 0.15) / bands.x;
		color *= mix(bands.y, bands.z, clamp(k, 0.0, 1.0));
	}
	vec3 e = vBary / max(fwidth(vBary), vec3(1e-5));
	float edge = 1.0 - smoothstep(ink.y * 0.5, ink.y, min(min(e.x, e.y), e.z));
	float far = length(vPos - eye);
	edge *= ink.x * (1.0 - smoothstep(ink.z * 0.4, ink.z, far));
	color = mix(color, color * 0.32, edge);
	float h = smoothstep(hazeRange.x, hazeRange.y, far) * hazeRange.z;
	gl_FragColor = vec4(mix(color, haze, h), 1.0);
}`;
