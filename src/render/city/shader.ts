// The city's cel shader (#216): flat colours in a few hard light bands, ink
// on every face's edges, and windows, shopfronts, paving and plating drawn
// from each face's own metres (geometry.ts), so a whole tile of buildings is
// one draw call with no textures. Periodic patterns are box-filtered against
// the pixel's footprint and settle to their average as they shrink, the way
// the hull's seams do (render/hull), so a far facade never shimmers. The
// windows' numbers come from core/city/facade.ts, the table the building
// interiors (#217) cut their windows from: change them there.
//
// Unlit by the scene's lights on purpose: the interior is lit as though by
// day (David, 2026-12-07) from the ceiling, one fixed key, and the bands are
// the look, not a light rig.

import { glassExpression, glassGate, shopExpression, shopGate } from '../../core/city/facade';
import { ASPHALT_BROAD, ASPHALT_FINE, ASPHALT_WEAR } from './asphalt';
import { CONTACT_DECL, shade, SHADOW_DECL, type ShadeMode } from './shadowShader';

/** GLSL float literal. */
const f = (n: number) => (Number.isInteger(n) ? `${n}.0` : `${n}`);

export const CITY_VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec3 normal;
attribute vec4 color;
attribute vec2 uv;
attribute vec2 uv2;
attribute vec4 face;
uniform mat4 world;
uniform mat4 viewProjection;
// How far along x the tram's train is from where it was built (#297): faces flagged 4 ride it.
uniform float tram;
varying vec3 vPos;
varying vec3 vNormal;
varying vec3 vColor;
varying vec2 vUV;
varying vec2 vExtra;
varying vec4 vFace;
void main() {
	vec3 at = position;
	if (face.w > 3.5) at.x += tram;
	vec4 p = world * vec4(at, 1.0);
	vPos = p.xyz;
	vNormal = normalize(mat3(world) * normal);
	vColor = color.rgb;
	vUV = uv;
	vExtra = uv2;
	vFace = face;
	gl_Position = viewProjection * p;
}`;

/**
 * The cel fragment shader. `mode` (#334, the Options toggle) adds contact
 * shading, and with 'full' the cast shadows; 'off' is the shader as it was.
 */
export const cityFragment = (mode: ShadeMode): string => /* glsl */ `
#extension GL_OES_standard_derivatives : enable
precision highp float;
varying vec3 vPos;
varying vec3 vNormal;
varying vec3 vColor;
varying vec2 vUV;
varying vec2 vExtra;
varying vec4 vFace;
uniform vec3 eye;
uniform vec3 key;
uniform vec3 haze;
// x near, y far (metres), z how much haze at the far end.
uniform vec3 hazeRange;
// x ink amount 0-1, y ink width in pixels, z ink fade distance (metres).
uniform vec3 ink;
// x number of light bands, y darkest band, z brightest band.
uniform vec3 bands;
uniform vec3 glassTint;
uniform vec3 curtainTint;
// The road's asphalt (#331, asphalt.ts): red the fine grain, green the wear, blue the broad drift.
uniform sampler2D asphalt;${mode === 'off' ? '' : CONTACT_DECL}${mode === 'full' ? SHADOW_DECL : ''}
#ifdef HOLE
// An open street door (#222), cut out of the facade while the pilot is at it:
// xyz its centre, w its half width; then the unit along it (x, z), its half
// height and half depth.
uniform vec4 hole;
uniform vec4 holeAxes;
#endif

// Share of [a, b) within each period covered by a pixel of footprint fw at x:
// the exact box filter of a periodic pulse, fading to its average once a
// period is under a pixel or so.
float pulse(float x, float a, float b, float period, float fw) {
	float c = (b - a) / period;
	fw = max(fw, 1e-4);
	if (fw >= period) return c;
	float x0 = x - 0.5 * fw, x1 = x + 0.5 * fw;
	float f1 = floor(x1 / period) * (b - a) + clamp(mod(x1, period) - a, 0.0, b - a);
	float f0 = floor(x0 / period) * (b - a) + clamp(mod(x0, period) - a, 0.0, b - a);
	return mix((f1 - f0) / fw, c, smoothstep(0.3, 1.0, fw / period));
}
float hash(vec2 c) { return fract(sin(dot(c, vec2(127.1, 311.7))) * 43758.5453); }

void main() {
#ifdef HOLE
	vec3 hd = vPos - hole.xyz;
	if (abs(dot(hd.xz, holeAxes.xy)) < hole.w && abs(hd.y) < holeAxes.z && abs(dot(hd.xz, vec2(-holeAxes.y, holeAxes.x))) < holeAxes.w) discard;
#endif
	vec3 n = normalize(vNormal);
	float pattern = floor(vFace.z + 0.5);
	float flags = floor(vFace.w + 0.5);
	bool shops = mod(flags, 2.0) > 0.5;
	bool noInk = mod(floor(flags / 2.0 + 0.01), 2.0) > 0.5;
	vec2 uv = vUV;
	vec2 fw = fwidth(uv);
	float y = vExtra.x + uv.y;
	float fy = fw.y;
	vec3 albedo = vColor;
	float glass = 0.0;
	vec3 glassColor = glassTint;
	bool wall = abs(n.y) < 0.5;
	bool emissive = false;
	// Sampled for every face, outside any branch, so the mip level's derivatives hold.
	float grain = texture2D(asphalt, vPos.xz / ${f(ASPHALT_FINE)}).r;
	float wear = texture2D(asphalt, vPos.xz / ${f(ASPHALT_WEAR)} + vec2(0.37, 0.61)).g;
	float broad = texture2D(asphalt, vPos.xz / ${f(ASPHALT_BROAD)} + vec2(0.71, 0.13)).b;

	if (wall && pattern >= 1.0 && pattern <= 6.0) {
		if (pattern < 1.5) {
			// Ribbon windows: a dark band along every storey.
			glass = ${glassExpression('ribbon')};
		} else if (pattern < 2.5) {
			// Punched windows, few and large.
			glass = ${glassExpression('grid')};
		} else if (pattern < 3.5) {
			// Vertical fins: tall glass strips between solid piers.
			glass = ${glassExpression('fins')};
		} else if (pattern < 4.5) {
			glass = ${glassExpression('curtain')};
			glassColor = curtainTint;
		} else if (pattern < 5.5) {
			// Big flat panels, mostly wall, one wide window to each.
			float seams = max(pulse(uv.x, 0.0, 0.18, 8.0, fw.x), pulse(y, 0.0, 0.18, 8.0, fy));
			albedo *= 1.0 - 0.22 * seams;
			glass = ${glassExpression('panel')};
		} else {
			// Ribbon windows over a coloured band: the stills' striped blocks.
			glass = ${glassExpression('banded')};
			float band = pulse(y, 3.25, 4.0, 4.0, fy);
			albedo = mix(albedo, vec3(0.32, 0.43, 0.76), 0.8 * band);
		}
		// Nothing above the roof line's last half storey, nothing on the street floor.
		glass *= ${glassGate()};
		// A few panes catch the light differently, per building.
		vec2 cell = floor(vec2(uv.x / 3.2, y / 4.0));
		glassColor *= 0.88 + 0.24 * hash(cell + vExtra.y * 91.0);
	}
	if (wall && shops && ${shopGate()}) {
		// Shopfronts: wide panes, a coloured fascia above them.
		float pane = ${shopExpression()};
		glass = max(glass, pane);
		glassColor = vec3(0.42, 0.62, 0.66);
		float fascia = pulse(y, 3.5, 4.3, 100.0, fy);
		albedo = mix(albedo, albedo * vec3(0.62, 0.55, 0.6), fascia);
	}
	if (pattern > 17.5 && pattern < 18.5) {
		glass = 1.0;
	}
	if (glass > 0.0) {
		// Cel glass: a slanting band of glint across each facade, like the stills.
		float s = fract((uv.x + y * 0.7) / 23.0 + vExtra.y);
		float glint = pulse(s * 23.0, 2.0, 3.4, 23.0, max(fw.x, fy)) + 0.6 * pulse(s * 23.0, 4.2, 4.9, 23.0, max(fw.x, fy));
		vec3 g = mix(glassColor, vec3(0.92, 0.97, 1.0), 0.55 * glint);
		albedo = mix(albedo, g, glass);
	}
	if (pattern > 8.5 && pattern < 9.5) {
		// Plain asphalt (#331): the flat grey, a few percent of grain, wear and broad drift.
		albedo *= 1.0 + 0.16 * (grain - 0.5) + 0.5 * (wear - 0.5) + 0.5 * (broad - 0.5);
	} else if (pattern > 9.5 && pattern < 10.5) {
		float lines = max(pulse(vPos.x, 0.0, 0.08, 2.0, fwidth(vPos.x)), pulse(vPos.z, 0.0, 0.08, 2.0, fwidth(vPos.z)));
		albedo *= 1.0 - 0.12 * lines;
	} else if (pattern > 10.5 && pattern < 11.5) {
		albedo *= 0.94 + 0.08 * hash(floor(vPos.xz / 1.7));
	} else if (pattern > 11.5 && pattern < 12.5) {
		// The hold's plating: big panels, seams, a ledge every so often.
		float seams = max(pulse(uv.x, 0.0, 0.5, 40.0, fw.x), pulse(uv.y, 0.0, 0.5, 24.0, fw.y));
		float panel = hash(floor(vec2(uv.x / 40.0, uv.y / 24.0)));
		albedo *= (0.93 + 0.08 * panel) * (1.0 - 0.28 * seams);
	} else if (pattern > 12.5 && pattern < 13.5) {
		// The ceiling: plates with rows of daylight panels.
		float lamp = pulse(vPos.x, 10.0, 46.0, 80.0, fwidth(vPos.x)) * pulse(vPos.z, 6.0, 18.0, 30.0, fwidth(vPos.z));
		float seams = max(pulse(vPos.x, 0.0, 0.6, 20.0, fwidth(vPos.x)), pulse(vPos.z, 0.0, 0.6, 20.0, fwidth(vPos.z)));
		albedo *= 1.0 - 0.25 * seams;
		albedo = mix(albedo, vec3(1.0, 0.98, 0.9), lamp);
		emissive = lamp > 0.5;
	} else if (pattern > 13.5 && pattern < 14.5) {
		float tiles = max(pulse(vPos.x, 0.0, 0.1, 3.0, fwidth(vPos.x)), pulse(vPos.z, 0.0, 0.1, 3.0, fwidth(vPos.z)));
		albedo *= 1.0 - 0.1 * tiles;
	} else if (pattern > 14.5 && pattern < 15.5) {
		// A landing pad: a yellow ring on the roof.
		float r = length(uv - vFace.xy * 0.5);
		float ring = 1.0 - smoothstep(0.0, max(fw.x, 0.05) * 1.5, abs(r - min(vFace.x, vFace.y) * 0.32) - 0.5);
		albedo = mix(albedo, vec3(0.95, 0.78, 0.25), ring);
	} else if (pattern > 15.5 && pattern < 16.5) {
		albedo *= 1.0 - 0.25 * pulse(uv.y, 0.0, 0.12, 0.35, fw.y);
	} else if (pattern > 16.5 && pattern < 17.5) {
		emissive = true;
	} else if (pattern > 18.5) {
		// Foliage: two greens, a darker underside.
		albedo *= 0.9 + 0.15 * step(0.2, n.y);
	}

	vec3 color = albedo;
	if (!emissive) {
		float d = dot(n, key) * 0.5 + 0.5;
		float k = floor(d * bands.x + 0.15) / bands.x;
${
	mode !== 'off'
		? `		float lit = mix(bands.y, bands.z, clamp(k, 0.0, 1.0));${mode === 'full' ? shade('pattern > 12.5 && pattern < 13.5') : ''}
		color *= lit;
		// Contact: a dark band where the street meets a foot, and up a wall's first storey.
		float touch = 1.0;
		if (n.y > 0.5) {
			if (vPos.y < 1.0) touch = groundContact(vPos);
		} else if (abs(n.y) < 0.5) {
			touch = 1.0 - 0.3 * (1.0 - smoothstep(0.2, 3.4, vPos.y));
		}
		color *= touch;`
		: '		color *= mix(bands.y, bands.z, clamp(k, 0.0, 1.0));'
}
	}

	// Ink: a dark line round every face, so many pixels wide wherever it is.
	if (!noInk && vFace.x > 0.0 && vFace.y > 0.0) {
		vec2 e = min(uv, vFace.xy - uv) / max(fw, vec2(1e-4));
		float edge = 1.0 - smoothstep(ink.y * 0.5, ink.y, min(e.x, e.y));
		float dist = length(vPos - eye);
		edge *= ink.x * (1.0 - smoothstep(ink.z * 0.4, ink.z, dist));
		color = mix(color, color * 0.32, edge);
	}

	float far = length(vPos - eye);
	float h = smoothstep(hazeRange.x, hazeRange.y, far) * hazeRange.z;
	gl_FragColor = vec4(mix(color, haze, h), 1.0);
}`;

export const CITY_FRAGMENT = cityFragment('off');

/** The window wall's glass: a faint tint with cel glints, over the battle beyond. */
export const GLASS_FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vPos;
varying vec2 vUV;
uniform vec3 tint;
uniform float alpha;
void main() {
	float s = fract((vUV.x + vUV.y * 0.8) / 140.0);
	float glint = step(0.08, s) * step(s, 0.12) + 0.6 * step(0.16, s) * step(s, 0.175);
	gl_FragColor = vec4(mix(tint, vec3(1.0), glint), alpha + 0.16 * glint);
}`;

/** The shop signs' letters: the atlas's alpha in the sign's ink, unlit, hazed. */
export const SIGN_FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vPos;
varying vec2 vUV;
varying vec3 vColor;
uniform sampler2D atlas;
uniform vec3 eye;
uniform vec3 haze;
uniform vec3 hazeRange;
void main() {
	float a = texture2D(atlas, vUV).a;
	if (a < 0.35) discard;
	float far = length(vPos - eye);
	float h = smoothstep(hazeRange.x, hazeRange.y, far) * hazeRange.z;
	gl_FragColor = vec4(mix(vColor, haze, h), 1.0);
}`;

export const SIMPLE_VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec2 uv;
attribute vec4 color;
uniform mat4 world;
uniform mat4 viewProjection;
varying vec3 vPos;
varying vec2 vUV;
varying vec3 vColor;
void main() {
	vec4 p = world * vec4(position, 1.0);
	vPos = p.xyz;
	vUV = uv;
	vColor = color.rgb;
	gl_Position = viewProjection * p;
}`;
