// The prop kits' cel shader (#318): the city's look (shader.ts) on David's
// downloaded models. The same key light in the same few bands, the same haze,
// and ink: on every crease and open edge the pipeline's barycentric coordinate
// marks (ink.ts), a line a fixed number of pixels wide, fading out with
// distance like the city's. Lit parts (a red light, a screen; vertex alpha 0)
// skip the bands. Slot tint (#1043): a vertex's `paint` weight says how much
// of the instance's own tint, a per-instance attribute, replaces its colour: a
// car's body vertices (core/city/carPaint, #358), or any kit's vertices whose
// baked slot its kit tints (core/city/slots).
// A tree takes a per-instance char (#480): 0 as it grows, 1 burnt black; a
// street lamp takes -1 in it once its power is cut (#1055): its lit parts go dull.
// Between -0.5 and 0 it is how much of the instance draws (#3049): 0.35 of a
// stalled teammate's car, or of what they hold, for -0.35.
// A car's lamps (paint -1, core/city/carPaint paintTags) blink amber while
// its hazards are lit (#807), the tint's fourth channel: unbanded, as a lit part.
// See-through glass (#1081, GLASS): shaded as any part, then drawn at
// GLASS_ALPHA over what is behind it (render/city/kitView propMaterial).
// A wrecked car (#1335, core/city/breakables wreckOf) takes its wreck in the
// char channel: its body charcoal, its wheels (paint -2) gone and its glass
// broken into shards (CAR_WRECK) past `brokenAt`. Its lamps keep their light,
// so the hazards still blink.
//
// Thin-instanced: one draw call per item and texture, every instance its own
// matrix. An instance past `reach` metres from the eye dissolves over the last
// 15% of it, so a far one never pops off. A far stand-in (`near` > 0)
// dissolves in over the last 15% of the near item's reach instead. Both keep
// full size and stay opaque: the fragment shader discards through a 4x4 Bayer
// screen door, the stand-in on the complementary threshold, so near + far cover
// every pixel through the band (#353). Shrinking looked like props breathing.

import { shade, SHADOW_DECL, type ShadeMode } from './shadowShader';
import { DAYLIGHT_APPLY, DAYLIGHT_DECL } from './daylightView';
import { COVER_AT, COVER_DECL, COVER_HAZE } from './cover';
import { HAZARDS } from '../../core/city/hazards';
import { CAR_WRECK } from '../../core/city/breakables';
import { SIGNALS } from '../../core/city/signals';
import { LIVERY_GLSL } from './pilotLivery';
import { EARTH_HELMET_GLSL } from './earthHelmet';
import { GLINT_GLSL, GLINT_RGB, INK_GLSL } from './sheen';
import { LAMP_WARM, WARM_THROUGH } from './cityLights';

/** `mode` (#334, the Options toggle) adds the foot's contact shading, and 'full' the cast shadows; 'off' is the shader as it was. */
export const propVertex = (mode: ShadeMode): string => /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec3 normal;
attribute vec2 uv;
attribute vec4 color;
attribute vec3 bary;
#ifdef SLOT_TINT
attribute float paint;
attribute vec4 tint;
#endif
#ifdef CAR_ROOF
attribute float roof;
varying float vRoof;
#endif
#ifdef CHAR
attribute float burnt;
#endif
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
varying vec2 vFade;${mode !== 'off' ? '\nvarying float vBase;' : ''}
#ifdef EARTH_HELMET
varying float vEarthHelmet;
#endif
#ifdef SLOT_TINT
varying vec4 vPaint;
varying float vHazard;
#endif
#ifdef CHAR
varying float vChar;
varying vec3 vLocal;
varying vec3 vLocalN;
#endif
void main() {
#include<instancesVertex>
	vec3 origin = finalWorld[3].xyz;
	float d = length(origin - eye);
	// x: how much of the far end is left; y: how far the near end has handed over.
	vFade = vec2(1.0 - smoothstep(reach * 0.85, reach, d), near > 0.0 ? smoothstep(near * 0.85, near, d) : 1.0);
	vec4 p = finalWorld * vec4(position, 1.0);
	vPos = p.xyz;
	vNormal = normalize(mat3(finalWorld) * normal);
	vUV = uv;
	vColor = color;
	vBary = bary;${mode !== 'off' ? '\n\tvBase = (p.y - origin.y) / length(finalWorld[1].xyz);' : ''}
#ifdef SLOT_TINT
	vPaint = vec4(tint.rgb, paint);
	vHazard = tint.a;
#endif
#ifdef CAR_ROOF
	vRoof = roof;
#endif
#ifdef CHAR
	vChar = burnt;
	// A stalled teammate's car: this much of it, by the same screen door.
	if (burnt < 0.0 && burnt > -0.5) vFade.x = min(vFade.x, -burnt);
	vLocal = position;
	vLocalN = normal;
#endif
	gl_Position = viewProjection * p;
}`;

export const PROP_VERTEX = propVertex('off');

/**
 * The brightest a lit (banded) surface may come out, per channel (#348). The
 * bloom takes any pixel past its threshold (bloom/looks.ts, 0.92 displayed) as
 * a light, so a pure-white texel (the office wall panels' skirting, 255) on a
 * face turned to the key reached 1.0 and glowed. Parts that are lights (vertex
 * alpha 0) skip the bands, so they are not capped and still bloom.
 */
export const PROP_LIT_CAP = 0.88;

/**
 * How much of a car's light-blue glass covers its cabin (#1081): enough to
 * read as glass, little enough that the seats and wheel read through it.
 * Taste call (materials): a guess.
 */
export const GLASS_ALPHA = 0.45;
/** ...and of one left for years (#2893), through the dust on it. A guess too. */
export const DUSTY_GLASS = 0.72;

/**
 * A burnt tree's char (#480; first the burnt-out car's, #479). Taste call
 * (materials): a guess.
 */
export const CHAR_BODY = [0.1, 0.092, 0.095] as const;

/**
 * A street lamp out (#1055): the instance's char channel at -1 (render/city
 * kitView `Charrer`), its lit parts drawn as any surface, at this share of
 * their colour: a dead bulb, grey glass. Taste call (colour-lighting): a guess.
 */
export const LAMP_OUT = 0.45;

/**
 * The Mega Kit signal's lenses (#2406), by their baked vertex colour: the red
 * one is a lit part (vertex alpha 0), the amber and green ones painted. Read
 * off `megaprops/signal`; the old kit's signal has only its lit lens.
 */
export const SIGNAL_LENSES = {
	amber: [0.41, 0.36, 0.24],
	green: [0.23, 0.35, 0.31]
} as const;

/** A colour as a GLSL vec3 literal. */
const vec3 = (rgb: readonly number[]) => `vec3(${rgb.map((v) => v.toFixed(3)).join(', ')})`;

export const propFragment = (mode: ShadeMode): string => /* glsl */ `
#extension GL_OES_standard_derivatives : enable
precision highp float;
varying vec3 vPos;
varying vec3 vNormal;
varying vec2 vUV;
varying vec4 vColor;
varying vec3 vBary;
varying vec2 vFade;${mode !== 'off' ? '\nvarying float vBase;' : ''}
#ifdef EARTH_HELMET
varying float vEarthHelmet;
#endif
#ifdef SLOT_TINT
varying vec4 vPaint;
varying float vHazard;
#endif
#ifdef CAR_ROOF
varying float vRoof;
#endif
#ifdef CHAR
varying float vChar;
varying vec3 vLocal;
varying vec3 vLocalN;
#endif
uniform sampler2D map;
uniform vec3 eye;
uniform vec3 key;
uniform vec3 haze;
uniform vec3 hazeRange;
uniform vec3 ink;
uniform vec3 bands;${mode === 'full' ? SHADOW_DECL : ''}${COVER_DECL}${LIVERY_GLSL}
#ifdef EARTH_HELMET
${EARTH_HELMET_GLSL}
#endif
${DAYLIGHT_DECL}
${INK_GLSL}
${GLINT_GLSL}
// 4x4 Bayer index 0-15, without array indexing (GLSL ES 1.00).
float bayer(vec2 c) {
	vec2 lo = mod(c, 2.0);
	vec2 hi = floor(c * 0.5);
	return 8.0 * abs(lo.x - lo.y) + 4.0 * lo.y + 2.0 * abs(hi.x - hi.y) + hi.x;
}
#ifdef RUST
// A car left for years (#2893): smooth noise in the car's own metres, 0 to 1.
float rustHash(vec3 c) { return fract(sin(dot(c, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float rustNoise(vec3 p) {
	vec3 c = floor(p);
	vec3 f = p - c;
	f = f * f * (3.0 - 2.0 * f);
	vec2 o = vec2(0.0, 1.0);
	return mix(
		mix(mix(rustHash(c), rustHash(c + o.yxx), f.x), mix(rustHash(c + o.xyx), rustHash(c + o.yyx), f.x), f.y),
		mix(mix(rustHash(c + o.xxy), rustHash(c + o.yxy), f.x), mix(rustHash(c + o.xyy), rustHash(c + o.yyy), f.x), f.y),
		f.z
	);
}
#endif
#if defined(CHAR) && defined(GLASS)
float shardHash(vec2 c) {
	return fract(sin(dot(c, vec2(127.1, 311.7))) * 43758.5453);
}
// A broken pane (#1335): shards in a jittered grid across the pane's own plane,
// CAR_WRECK.glassLeft of them kept. x: whether this one is kept; y: how near a crack.
vec2 shards(vec3 p, vec3 n) {
	vec3 a = abs(n);
	vec2 q = (a.x > a.y && a.x > a.z ? p.zy : a.y > a.z ? p.xz : p.xy) / ${CAR_WRECK.shardM.toFixed(3)};
	vec2 cell = floor(q);
	vec2 f = fract(q);
	float d1 = 8.0;
	float d2 = 8.0;
	vec2 id = cell;
	for (int j = -1; j <= 1; j++)
		for (int i = -1; i <= 1; i++) {
			vec2 o = vec2(float(i), float(j));
			vec2 c = cell + o;
			vec2 r = o + vec2(shardHash(c), shardHash(c + 17.0)) - f;
			float d = dot(r, r);
			if (d < d1) {
				d2 = d1;
				d1 = d;
				id = c;
			} else if (d < d2) d2 = d;
		}
	return vec2(step(shardHash(id + 41.0), ${CAR_WRECK.glassLeft.toFixed(2)}), 1.0 - smoothstep(0.0, 0.08, sqrt(d2) - sqrt(d1)));
}
#endif
void main() {
	// Screen-door dissolve: t in (0,1) from a 4x4 Bayer matrix. The near item
	// keeps a pixel where its fade is over t, the stand-in where its share is
	// at least 1 - t: complementary, so no gap and no double.
	vec2 c = mod(floor(gl_FragCoord.xy), 4.0);
	float t = (bayer(c) + 0.5) / 16.0;
	if (vFade.x <= t || vFade.y < 1.0 - t) discard;
	vec3 n = normalize(vNormal);
	// Turned toward the eye, for the packs' single-sided planes. Not by
	// gl_FrontFacing: Babylon's winding is the mirror of the kits', so that lit
	// every roof and bonnet in the darkest band (#330).
	if (dot(n, eye - vPos) < 0.0) n = -n;
#ifdef GLINTS
	// The ceiling's lights in a car's glass and roof (#2249, sheen.ts): outside any branch, for its derivatives.
	float glint = ceilingGlint(vPos, n);
#endif
	vec3 albedo = texture2D(map, vUV).rgb;
#ifdef EARTH_HELMET
	// The Earth rider's helmet (#3685): dark blue upper dome and white side/chin panels.
	albedo = earthHelmet(albedo, vEarthHelmet);
#endif
#ifdef LIVERY
	// The pilot's helmet stripe in the player's colour (#1578, pilotLivery): never on for red.
	albedo = livery(albedo, vUV);
#endif
	albedo *= vColor.rgb;
	float banded = vColor.a;
#ifdef SLOT_TINT
	// A car's body paint (#358): the tint replaces the pack's swatch; glass, tyres and lights are paint 0 or less.
	// Any other kit's tinted slots the same way (#1043). Paint that keeps its colour (2, BARE_TAG) takes none.
	float paint = vPaint.a > 1.5 ? 0.0 : max(vPaint.a, 0.0);
	albedo = mix(albedo, vPaint.rgb, paint);
	// Its hazards (#807): a lamp (paint -1) lit amber, drawn as a light, unbanded.
	if (vPaint.a < -0.5 && vPaint.a > -1.5 && vHazard > 0.5) {
		albedo = vec3(${HAZARDS.amber.map((v) => v.toFixed(3)).join(', ')});
		banded = 0.0;
	}
#endif
#ifdef RUST
	// Left for years (#2893): a tint channel below zero. Its paint is dull and eaten with rust from
	// the sills up, its lamps dead, and dust lies on it and on its glass.
	float leftCar = step(vHazard, -0.5);
	if (leftCar > 0.5) {
		vec3 spot = vLocal;
		float eaten = 0.65 * rustNoise(spot * 3.1) + 0.35 * rustNoise(spot * 11.0);
		float grey = dot(albedo, vec3(0.3, 0.59, 0.11));
		albedo = mix(albedo, vec3(grey) * vec3(1.0, 0.96, 0.9), 0.6) * 0.8 + 0.08;
#ifndef GLASS
		float bare = 0.35 + 0.65 * smoothstep(0.5, 0.64, eaten + 0.14 * (1.0 - smoothstep(0.2, 1.1, vLocal.y)));
		vec3 rust = mix(vec3(0.34, 0.25, 0.2), vec3(0.47, 0.34, 0.25), smoothstep(0.3, 0.75, rustNoise(spot * 19.0)));
		albedo = mix(albedo, rust, bare * step(0.5, abs(vPaint.a)) * step(-0.5, vPaint.a));
#endif
		albedo = mix(albedo, vec3(0.72, 0.64, 0.5), 0.5 * smoothstep(0.35, 0.95, vLocalN.y) * smoothstep(0.25, 0.6, eaten));
		if (banded < 0.5) {
			albedo *= ${LAMP_OUT.toFixed(2)};
			banded = 1.0;
		}
	}
#endif
#ifdef CHAR
	float broken = step(${CAR_WRECK.brokenAt.toFixed(2)}, vChar);
#ifdef SLOT_TINT
	// A wrecked car's wheels (#1335, paint -2): gone.
	if (vPaint.a < -1.5 && broken > 0.5) discard;
#endif
#ifdef GLASS
	// A wrecked car's glass (#1335): the same light blue, broken into shards, cracks inked.
	if (broken > 0.5) {
		vec2 shard = shards(vLocal, vLocalN);
		if (shard.x < 0.5) discard;
		albedo *= 1.0 - 0.6 * shard.y;
	}
#else
	// A burnt tree (#480): charred, a little of the bark's own shading left in it.
	// A wrecked car's body (#1335) the same; its lit parts (lamps) keep their light.
	if (banded > 0.5)
		albedo = mix(albedo, vec3(${CHAR_BODY.map((v) => v.toFixed(3)).join(', ')}) + albedo * 0.08, max(vChar, 0.0));
#endif
	// A street lamp out (#1055, a char of -1): its lit parts dull and banded, a dead bulb.
	if (vChar < -0.5 && vChar > -1.5 && banded < 0.5) {
		albedo *= ${LAMP_OUT.toFixed(2)};
		banded = 1.0;
	}
	// A traffic signal still running (#2406, core/city/signals SIGNAL_CHAR, below -1): the lens
	// its aspect names lit, drawn as a light; the others as they are, the red one dull. The
	// lenses are told by the kit's vertex colour (SIGNAL_LENSES): red the lit part, amber and
	// green painted. Dark, it is -1: a dead lamp, as above.
	if (vChar < -1.5) {
		float aspect = vChar > -2.5 ? 0.0 : vChar > -3.5 ? 1.0 : 2.0;
		float lens = banded < 0.5 ? 0.0
			: distance(vColor.rgb, ${vec3(SIGNAL_LENSES.amber)}) < 0.04 ? 1.0
			: distance(vColor.rgb, ${vec3(SIGNAL_LENSES.green)}) < 0.04 ? 2.0 : -1.0;
		if (lens > -0.5 && abs(lens - aspect) < 0.5) {
			albedo = aspect < 0.5 ? ${vec3(SIGNALS.red)} : aspect < 1.5 ? ${vec3(SIGNALS.amber)} : ${vec3(SIGNALS.green)};
			banded = 0.0;
		} else if (lens > -0.5 && lens < 0.5) {
			albedo *= ${LAMP_OUT.toFixed(2)};
			banded = 1.0;
		}
	}
#endif
	// City lights (#2443, cityLights.ts): a street lamp's lit head, warm; one that is out is banded by now.
#ifdef WARM_LAMP
	if (banded < 0.5) albedo = ${vec3(LAMP_WARM)};
#endif
	vec3 color = albedo;
	// Under a roof (#1085, cover.ts): the roof's own light, never the sun's.
${COVER_AT}
	if (banded > 0.5) {
		albedo = min(albedo, vec3(${PROP_LIT_CAP.toFixed(2)}));
		color = albedo;
		float d = dot(n, key) * 0.5 + 0.5;
		float k = floor(d * bands.x + 0.15) / bands.x;
		float lit = mix(bands.y, bands.z, clamp(k, 0.0, 1.0));${mode === 'full' ? shade('cov > 0.5') : ''}
#ifdef COVER
		if (cov > 0.5) lit = coverLit(n);
#endif
		color *= lit;${
			mode !== 'off'
				? `
		// Contact: a dark band at the prop's foot.
		color *= 1.0 - 0.32 * (1.0 - smoothstep(0.0, 0.5, vBase));`
				: ''
		}
	}${DAYLIGHT_APPLY}
#ifdef GLINTS
	// Glass, and a car's paint only on the roof above its cabin (#2415, #2478: not the bonnet, boot, door edges or a car's own glass), catch them; a charred or wrecked one never.
	float shine = 0.0;
#if defined(GLASS) && !defined(CAR_ROOF)
	shine = 1.0;
#endif
#if defined(SLOT_TINT) && defined(CAR_ROOF)
	shine = max(shine, 0.8 * step(0.5, vPaint.a) * step(0.9, vRoof) * smoothstep(0.7, 0.9, n.y));
#endif
#ifdef CHAR
	shine *= 1.0 - step(0.05, abs(vChar));
#endif
#ifdef RUST
	shine *= 1.0 - leftCar;
#endif
	color = mix(color, ${GLINT_RGB}, shine * glint);
#endif
	float far = length(vPos - eye);
	if (ink.x > 0.0) {
		vec3 e = vBary / max(fwidth(vBary), vec3(1e-5));
		// Thinner and cooler with distance under City outlines (#2249, sheen.ts INK_GLSL); today's ink without.
		float w = inkPx(far);
		float edge = 1.0 - smoothstep(w * 0.5, w, min(min(e.x, e.y), e.z));
		edge *= ink.x * (1.0 - smoothstep(ink.z * 0.4, ink.z, far));
		color = mix(color, inked(color, far), edge);
	}
	float h = smoothstep(hazeRange.x, hazeRange.y, far) * hazeRange.z;
#ifdef WARM_LAMP
	if (banded < 0.5) h *= 1.0 - ${WARM_THROUGH.toFixed(2)};
#endif
${COVER_HAZE}
#ifdef GLASS
	float cover = ${GLASS_ALPHA.toFixed(2)};
#ifdef RUST
	// Years of dust on the glass.
	cover = mix(cover, ${DUSTY_GLASS.toFixed(2)}, leftCar);
#endif
	gl_FragColor = vec4(mix(color, hz, h), cover);
#else
	gl_FragColor = vec4(mix(color, hz, h), 1.0);
#endif
}`;

export const PROP_FRAGMENT = propFragment('off');
