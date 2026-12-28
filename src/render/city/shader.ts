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

import { DAYLIGHT_APPLY, DAYLIGHT_DECL } from './daylightView';
import {
	frameExpression,
	GLASS_END_GLSL,
	UNDER_SLANT_GLSL,
	paneBands,
	glassExpression,
	glassGate,
	lobbyExpression,
	lobbyFrameExpression,
	lobbyGate,
	shopExpression,
	shopFrameExpression,
	shopGate
} from '../../core/city/facade';
import { SHIP_HITS } from '../../core/city/shipHits';
import { ASPHALT_BROAD, ASPHALT_FINE, ASPHALT_WEAR } from './asphalt';
import { rgb, ROAD_HEX, SEED_STEPS } from './geometry';
import { ROAD, WORD_LENGTH } from '../../core/city/roadMarks';
import { STOP_WORD, STROKE_HALF } from './stopWord';
import { CONTACT_DECL, shade, SHADOW_DECL, type ShadeMode } from './shadowShader';
import { COVER_AT, COVER_DECL, COVER_HAZE } from './cover';
import { GLINT_GLSL, GLINT_RGB, INK_GLSL } from './sheen';
import { WARM_GLSL, WARM_HAZE, WARM_WINDOWS } from './cityLights';
import { OLD_ROAD_DECL, OLD_ROAD_READ, OLD_ROAD_SHADE } from './oldRoad';
import { CREEPER_READ, CREEPER_SHADE, LAND_SHADE, STORM_EDGE_DECL, STORM_FOOT } from './land';
import { ROUGH_DECL, ROUGH_READ, ROUGH_SHADE } from './roughness';

/** GLSL float literal. */
const f = (n: number) => (Number.isInteger(n) ? `${n}.0` : `${n}`);

/**
 * The plated hold wall (#359): our own panel language, drawn from the wall's
 * metres with no texture. Tall raised frames with chamfered corners and
 * bevels, recessed seams, bolt rows, and per panel one of four fields (plain,
 * ribbed spine, vent slots, a small hatch); panel sizes and the field picked
 * both vary by seed, so nothing repeats at fighter height. Every detail fades
 * to flat once it nears a pixel, the way pulse() does, and the inked lines keep
 * the city's pixel width, fading with its ink distance. It tilts the normal on
 * its bevels so the city's own three bands do the shading.
 */
const PLATED_WALL = /* glsl */ `
		// Position along the wall and up it, from the eye-relative varying: a 2 km quad's
		// world position, interpolated, wobbles by more than a bolt. A pixel's size is
		// worked out from the distance and the view, not from derivatives, for the same reason.
		bool alongX = abs(n.x) > 0.5;
		vec3 at = vRel + eye;
		float s = alongX ? at.z : at.x;
		float wallUp = at.y;
		float away = max(length(vRel), 1.0);
		vec3 seen = vRel / away;
		// Along the run, the way u grows: the stored normal (outward) crossed with up.
		vec3 sAxis = normalize(cross(n, vec3(0.0, 1.0, 0.0)));
		vec2 mpp = pixel * away / sqrt(max(vec2(1.0 - dot(seen, sAxis) * dot(seen, sAxis), 1.0 - seen.y * seen.y), 0.02));
		float px = max(mpp.x, mpp.y);
		float wallSeed = faceSeed * 53.0 + (alongX ? 7.0 : 0.0);
		// Columns: a 48 m run cut at 16, 24 or 32 m. Rows: a 96 m run cut at 32, 48 or 64 m.
		float sup = floor(s / 48.0);
		float split = 16.0 + 8.0 * floor(hash(vec2(sup, wallSeed)) * 2.999);
		float sl = s - sup * 48.0;
		float colUp = step(split, sl);
		vec2 cx = mix(vec2(0.0, split), vec2(split, 48.0), colUp);
		float rup = floor(wallUp / 96.0);
		float rsplit = 32.0 + 16.0 * floor(hash(vec2(rup + 31.0, wallSeed)) * 2.999);
		float rl = wallUp - rup * 96.0;
		float rowUp = step(rsplit, rl);
		vec2 cy = mix(vec2(0.0, rsplit), vec2(rsplit, 96.0), rowUp);
		vec2 hf = vec2(cx.y - cx.x, cy.y - cy.x) * 0.5;
		vec2 p = vec2(sl - (cx.x + cx.y) * 0.5, rl - (cy.x + cy.y) * 0.5);
		vec2 cell = vec2(sup * 2.0 + colUp, rup * 2.0 + rowUp);
		float ch = hash(cell + wallSeed);
		float ch2 = hash(cell * 1.7 + wallSeed + 11.0);
		// d: 0 on the frame's outer edge, negative inside, with chamfered corners.
		vec2 a = abs(p) - (hf - 0.5);
		float d = max(max(a.x, a.y), (abs(p.x) + abs(p.y) - (hf.x + hf.y - 1.0 - 3.0)) * 0.7071);
		// d's gradient is an axis, or the chamfer's diagonal: its pixel width follows.
		bool slant = (abs(p.x) + abs(p.y) - (hf.x + hf.y - 4.0)) * 0.7071 > max(a.x, a.y);
		float aa = max(dot(slant ? vec2(0.7071) : (a.x > a.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0)), mpp), 1e-3);
		float fine = 1.0 - smoothstep(0.12, 0.4, px);
		float mid = 1.0 - smoothstep(0.3, 0.9, px);
		vec3 plateAverage = albedo * 0.965;
		// Panel to panel: a little lighter or darker, so the run is not one grey.
		albedo *= 0.92 + 0.14 * ch2;
		// The recessed seam, and the corner cuts, are the outside of the frame.
		albedo *= 1.0 - 0.38 * clamp(d / aa + 0.5, 0.0, 1.0);
		// Frame: a 0.6 m bevelOut bevel, a flat top, a 0.6 m bevelIn bevel; the field sunk inside.
		float inFrame = clamp(-d / aa + 0.5, 0.0, 1.0);
		float field = clamp((-d - 2.8) / aa + 0.5, 0.0, 1.0);
		albedo *= 1.0 - 0.06 * field;
		vec2 out2 = abs(p.x) * hf.y > abs(p.y) * hf.x ? vec2(sign(p.x), 0.0) : vec2(0.0, sign(p.y));
		float bevelOut = inFrame * (1.0 - clamp((-d - 0.6) / aa + 0.5, 0.0, 1.0)) * mid;
		float bevelIn = clamp((-d - 2.2) / aa + 0.5, 0.0, 1.0) * (1.0 - field) * mid;
		// Once a panel is a few pixels across, in either direction (a wall seen along its length), settle to its average.
		float lod = smoothstep(3.0, 10.0, min(hf.x * 2.0 / mpp.x, hf.y * 2.0 / mpp.y));
		n = normalize(n + lod * (bevelOut - bevelIn) * (sAxis * out2.x + vec3(0.0, out2.y, 0.0)) * 1.1);
		// Bolts along the frame's flat, every 4 m, clamped round the corners.
		vec2 fr = hf - 1.4;
		vec2 b = vec2(clamp(floor(p.x / 4.0 + 0.5) * 4.0, -fr.x + 1.0, fr.x - 1.0), clamp(floor(p.y / 4.0 + 0.5) * 4.0, -fr.y + 1.0, fr.y - 1.0));
		float bolt = min(
			min(length(p - vec2(b.x, fr.y)), length(p - vec2(b.x, -fr.y))),
			min(length(p - vec2(fr.x, b.y)), length(p - vec2(-fr.x, b.y)))
		);
		albedo *= 1.0 - 0.35 * fine * (1.0 - smoothstep(0.17, 0.17 + max(px, 0.05), bolt));
		vec2 hc = vec2((ch2 - 0.5) * (hf.x - 7.0), -hf.y * 0.25 + (hash(cell + 5.0) - 0.5) * hf.y * 0.5);
		vec2 hq = abs(p - hc) - vec2(2.2, 1.7);
		float hd = max(hq.x, hq.y);
		float hha = max(hq.x > hq.y ? mpp.x : mpp.y, 1e-3);
		// The field: plain, a ribbed spine, vent slots, or a small hatch.
		float inField = field * mid;
		if (ch >= 0.25 && ch < 0.5) {
			float spine = (1.0 - smoothstep(1.4, 1.4 + px, abs(p.x))) * (1.0 - smoothstep(hf.y - 4.0, hf.y - 4.0 + px, abs(p.y)));
			float rib = bar(p.y, 1.3, 0.35, mpp.y);
			albedo *= 1.0 + inField * spine * (0.07 - 0.3 * rib);
			plateInk = max(plateInk, inField * fine * (1.0 - smoothstep(ink.y * 0.5, ink.y, (abs(abs(p.x) - 1.4) / max(mpp.x, 1e-4)))) * step(abs(p.y), hf.y - 4.0));
		} else if (ch >= 0.5 && ch < 0.75) {
			float room = (1.0 - smoothstep(min(hf.x - 4.0, 4.5) - px, min(hf.x - 4.0, 4.5), abs(p.x))) * step(hf.y - 14.0, p.y) * (1.0 - smoothstep(hf.y - 5.0 - px, hf.y - 5.0, p.y));
			float slot = bar(p.y, 1.2, 0.5, mpp.y);
			albedo *= 1.0 - inField * room * (0.1 + 0.5 * slot);
		} else if (ch >= 0.75) {
			float inside = clamp(-hd / hha + 0.5, 0.0, 1.0);
			albedo *= 1.0 - 0.18 * inField * inside;
			float handle = 1.0 - smoothstep(0.3, 0.3 + max(px, 0.05), length(p - hc - vec2(1.2, 0.0)));
			albedo *= 1.0 - 0.4 * fine * inField * handle;
			plateInk = max(plateInk, inField * mid * (1.0 - smoothstep(ink.y * 0.5, ink.y, abs(hd) / hha)));
		}
		// Ink: the frame's outer edge, and the field's edge while it is wide enough to read.
		float edgeInk = 1.0 - smoothstep(ink.y * 0.5, ink.y, abs(d) / aa);
		float sunk = 1.0 - smoothstep(ink.y * 0.5, ink.y, abs(d + 2.8) / aa);
		plateInk = max(plateInk, max(edgeInk * (1.0 - smoothstep(0.7, 1.6, px)), sunk * mid * 0.8)) * lod;
		albedo = mix(plateAverage, albedo, lod);
`;

/**
 * A bay of the hold's ceiling (#670): plates and seams, and the light its
 * face's seed picks (core/city/holdDress BAY_LIGHTS, render/city/holdDress
 * lightSeed): a dark stretch, rows of long strips, round fixtures in a grid,
 * or big panels. The rows' spacing and offset follow the seed too, so no two
 * bays read the same. Box-filtered like the rest: each settles to its average.
 */
const HOLD_CEILING = /* glsl */ `
		float kind = floor(faceSeed * 4.0);
		float variant = fract(faceSeed * 4.0);
		vec2 q = vPos.xz + variant * vec2(37.0, 23.0);
		vec2 qw = vec2(fwidth(vPos.x), fwidth(vPos.z));
		float seams = max(pulse(q.x, 0.0, 0.6, 20.0, qw.x), pulse(q.y, 0.0, 0.6, 20.0, qw.y));
		albedo *= 1.0 - 0.25 * seams;
		float lamp = 0.0;
		if (kind < 0.5) {
			// A dark stretch: unlit plates, a shade under the rest, in bigger service panels.
			float big = max(pulse(q.x, 0.0, 1.4, 40.0, qw.x), pulse(q.y, 0.0, 1.4, 40.0, qw.y));
			albedo *= 0.88 * (1.0 - 0.18 * big);
		} else if (kind < 1.5) {
			// Strip rows: long thin lights in rows, along the hold or across it.
			bool alongX = variant < 0.6;
			float along = alongX ? q.x : q.y;
			float across = alongX ? q.y : q.x;
			float period = 14.0 + floor(fract(variant * 7.3) * 3.0) * 6.0;
			lamp = pulse(across, 0.0, 2.2, period, alongX ? qw.y : qw.x) * pulse(along, 0.0, 34.0, 40.0, alongX ? qw.x : qw.y);
		} else if (kind < 2.5) {
			// Round fixtures in a grid, each in a darker collar.
			float cell = 18.0 + floor(variant * 3.0) * 5.0;
			float r = 2.4 + 1.8 * fract(variant * 5.1);
			vec2 c = (fract(q / cell) - 0.5) * cell;
			float dist = length(c);
			float px = max(max(qw.x, qw.y), 1e-3);
			float settle = smoothstep(0.15, 0.6, px / r);
			float disc = clamp((r - dist) / px + 0.5, 0.0, 1.0);
			float collar = clamp((r + 1.2 - dist) / px + 0.5, 0.0, 1.0) - disc;
			float area = 3.14159 * r * r / (cell * cell);
			albedo *= 1.0 - 0.35 * collar * (1.0 - settle);
			lamp = mix(disc, area, settle);
		} else {
			// Big panels, a few to a bay.
			lamp = pulse(q.x, 6.0, 46.0, 58.0 + floor(variant * 3.0) * 8.0, qw.x) * pulse(q.y, 5.0, 23.0, 34.0, qw.y);
		}
		lamp *= shipDip(faceSeed);
		albedo = mix(albedo, vec3(1.0, 0.98, 0.9), lamp);
		emissive = lamp > 0.5;
		glow = lamp;
`;

const RIPPLE = SHIP_HITS.ripple;
/**
 * A hit on the hull outside (#743, core/city/shipHits): the ceiling's lights
 * blink in a ripple out from where it hit. `shipHit` is xy the hit on plan, z
 * seconds since, w its seed (0: none, as an unset uniform reads). 0 a light
 * blinked out, 1 as it was: core/city/shipHits blinkOut, the same rule.
 */
export const SHIP_DIP = /* glsl */ `
float shipDip(float seed) {
	if (shipHit.w <= 0.0) return 1.0;
	float pick = hash(vec2(seed * 97.0 + 1.7, shipHit.w * 113.0));
	float dist = length(vPos.xz - shipHit.xy);
	if (pick >= ${f(RIPPLE.share)} || dist > ${f(RIPPLE.radius)}) return 1.0;
	float t = shipHit.z - dist / ${f(RIPPLE.speed)};
	float out1 = step(0.0, t) * (1.0 - step(${f(RIPPLE.offS)}, t));
	float out2 = step(${f(RIPPLE.offS + RIPPLE.onS)}, t) * (1.0 - step(${f(RIPPLE.offS + RIPPLE.onS + RIPPLE.againS)}, t));
	return 1.0 - max(out1, out2);
}`;

/**
 * The hold's air (#2248, Ceiling light shafts in Options > Experimental): a
 * height fog under the distance haze, and the ceiling lights' glow. `atmos`
 * is x the fog's most at the street, y the height (m) it halves over and a
 * bit, z how far a ceiling light cuts through the haze (0 today, 1 all the
 * way). All zero, the city is drawn as before: no shader variant, no pass.
 * The fog reads the eye's distance too, so nothing near the eye mists over.
 */
export const ATMOS_DECL = /* glsl */ `
uniform vec4 atmos;
// A lit ceiling panel's burn (#2446): at bloom's threshold (bloom/looks.ts), not pure white, so fixtures do not smear into one band and the panels between stay readable.
const vec3 LAMP_BURN = vec3(0.92, 0.91, 0.86);
float atmosHaze(float h, float y, float far) {
	if (atmos.x <= 0.0) return h;
	float fog = atmos.x * exp(-max(y, 0.0) / max(atmos.y, 1.0)) * smoothstep(hazeRange.x * 0.4, hazeRange.x * 5.0, far);
	return 1.0 - (1.0 - h) * (1.0 - fog);
}`;

/** Hazard stripes (#670): a hatch's frame in black and yellow, its middle dark steel. */
const HAZARD = /* glsl */ `
		float edge = min(min(uv.x, vFace.x - uv.x), min(uv.y, vFace.y - uv.y));
		float border = 1.0 - step(1.1, edge);
		float stripe = bar((uv.x + uv.y) / 1.7, 1.0, 0.5, max(fw.x, fw.y) / 1.7);
		vec3 hazard = mix(vec3(0.95, 0.74, 0.12), vec3(0.09, 0.09, 0.09), stripe);
		albedo = mix(vec3(0.36, 0.4, 0.42), hazard, border);
`;

/** The frame's width round a pane, and its ink line's, in metres (#419). */
const FRAME = 0.4;
const FRAME_INK = 0.12;
/** Pattern by pattern (1-6), the frame ring: none on the curtain wall, a skin of glass. */
const framed = (pattern: number, facade: Parameters<typeof frameExpression>[0], by: number) =>
	`pattern > ${pattern - 0.5} && pattern < ${pattern + 0.5} ? ${frameExpression(facade, by)} : `;
const frameOf = (by: number) =>
	`(${framed(1, 'ribbon', by)}${framed(2, 'grid', by)}${framed(3, 'fins', by)}${framed(5, 'panel', by)}${framed(6, 'banded', by)}${framed(31, 'house', by)}${framed(32, 'housewide', by)}0.0)`;

/**
 * The #419 facades, after the reference stills: every pane in a thick surround a
 * shade under its wall, inked at its outer edge; the glass tinted toward its
 * wall's own hue (lavender glass in a lilac block, teal in a mint one); and the
 * solid wall cut into big inked panels, two storeys by 8 m. All box-filtered by
 * pulse(), so it settles to a flat tone with distance.
 */
const FACADE_TRIM = /* glsl */ `
			float gate = ${glassGate()};
			float outer = ${frameOf(FRAME)} * gate;
			float rim = clamp(outer - glass, 0.0, 1.0);
			float line = clamp(outer - ${frameOf(FRAME - FRAME_INK)} * gate, 0.0, 1.0);
			albedo = mix(albedo, albedo * 0.86, rim);
			plateInk = max(plateInk, line * 0.85);
			glassColor = mix(glassColor, vColor * vec3(0.5, 0.56, 0.7), 0.42);
			if (pattern < 3.5 || pattern > 5.5) {
				float seams = max(pulse(uv.x, 0.0, 0.12, 8.0, fw.x), pulse(y, 0.0, 0.12, 8.0, fy));
				plateInk = max(plateInk, 0.5 * seams * (1.0 - outer));
			}
`;

/** Pattern by pattern (0-6), a double-height lobby's tall panes (#633): a plain facade takes the grid's bays. */
type Glazed = Parameters<typeof lobbyExpression>[0];
const LOBBY_PATTERNS: readonly (readonly [number, Glazed])[] = [
	[1, 'ribbon'],
	[2, 'grid'],
	[3, 'fins'],
	[4, 'curtain'],
	[5, 'panel'],
	[6, 'banded']
];
const byPattern = (of: (facade: Glazed) => string) =>
	`(${LOBBY_PATTERNS.map(([n, facade]) => `pattern > ${n - 0.5} && pattern < ${n + 0.5} ? ${of(facade)} : `).join('')}${of('plain')})`;
/** Its frames: none on the curtain wall, as on its storeys above. */
const lobbyFrameOf = (by: number) =>
	`(pattern > 3.5 && pattern < 4.5 ? 0.0 : ${byPattern((facade) => lobbyFrameExpression(facade, by))})`;

/**
 * A double-height lobby's two storeys (#633, core/city/tallLobby): tall panes
 * in the facade's own bays, framed and inked like its windows above.
 */
const LOBBY_GLASS = /* glsl */ `
		if (pattern > 3.5 && pattern < 4.5) glassColor = curtainTint;
		glass = ${byPattern(lobbyExpression)};
		// A few panes catch the light differently: one tint the height of each.
		vec2 cell = vec2(floor(uv.x / 3.2), 0.0);
		glassColor *= 0.88 + 0.24 * hash(cell + faceSeed * 91.0);
		float outer = ${lobbyFrameOf(FRAME)};
		float rim = clamp(outer - glass, 0.0, 1.0);
		float line = clamp(outer - ${lobbyFrameOf(FRAME - FRAME_INK)}, 0.0, 1.0);
		albedo = mix(albedo, albedo * 0.86, rim);
		plateInk = max(plateInk, line * 0.85);
		glassColor = mix(glassColor, vColor * vec3(0.5, 0.56, 0.7), 0.42);
`;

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
// The eye, so the plated hold wall (#359) can take its position relative to it.
uniform vec3 eye;
varying vec3 vPos;
varying vec3 vRel;
varying vec3 vNormal;
varying vec3 vColor;
varying vec2 vUV;
varying vec2 vExtra;
varying vec4 vFace;
void main() {
	vec3 at = position;
	if (mod(floor(face.w / 4.0 + 0.01), 2.0) > 0.5) at.x += tram;
	vec4 p = world * vec4(at, 1.0);
	vPos = p.xyz;
	// Interpolated small, so a pixel's error stays a fraction of its own size at any distance.
	vRel = p.xyz - eye;
	vNormal = normalize(mat3(world) * normal);
	vColor = color.rgb;
	vUV = uv;
	vExtra = uv2;
	vFace = face;
	gl_Position = viewProjection * p;
}`;

const glslVec3 = (hex: string) => `vec3(${rgb(hex).map(f).join(', ')})`;

/** The stop word's strokes (stopWord.ts) as GLSL: the distance in metres from p to the nearest. */
const STOP_WORD_GLSL = STOP_WORD.map((strokes, k) => {
	const { width: w, length: l, gap } = ROAD.word;
	// v metres toward the stop line: the first character's top is the word's far end.
	const base = WORD_LENGTH - k * (l + gap) - l;
	return strokes
		.map(
			([u0, v0, u1, v1]) =>
				`\t\td = min(d, seg(q, vec2(${f(u0 * w)}, ${f(base + v0 * l)}), vec2(${f(u1 * w)}, ${f(base + v1 * l)})));`
		)
		.join('\n');
}).join('\n');

/**
 * The road's own surfaces (#1046, core/city/roadMarks), on the lane paint:
 * patterns 25-30. Where a mark leaves the road showing (the zebra's gaps, a
 * manhole's corners, round the stop word) it draws the road's own asphalt,
 * as pattern 9 does, so the quad is the road with paint on it.
 */
const ROAD_SURFACES = /* glsl */ `
		vec3 road = ${glslVec3(ROAD_HEX)} * (1.0 + 0.16 * (grain - 0.5) + 0.5 * (wear - 0.5) + 0.5 * (broad - 0.5));
		vec3 iron = vec3(0.36, 0.37, 0.39);
		if (pattern < 25.5) {
			// A zebra crossing: bars 0.5 m on, 0.5 m off across it (the kits' proportions).
			float stripe = pulse(uv.x, 0.0, 0.5, 1.0, fw.x);
			albedo = mix(road, vColor, stripe);
		} else if (pattern < 26.5) {
			// A shopping street's kerb strip, v out from the kerb: the gutter and its grates, the green walk, a white line.
			float gutter = 1.0 - pulse(uv.y, 0.5, 2.2, 1000.0, fw.y);
			float line = pulse(uv.y, 2.0, 2.2, 1000.0, fw.y);
			float grate = pulse(uv.x, 0.0, 0.8, 10.0, fw.x) * pulse(uv.y, 0.07, 0.43, 1000.0, fw.y);
			float slots = pulse(uv.x, 0.0, 0.06, 0.12, fw.x);
			vec3 walk = mix(vColor, vec3(${f(0.957)}, ${f(0.957)}, ${f(0.933)}), line);
			vec3 kerb = mix(vec3(0.78, 0.77, 0.73), iron * (1.0 - 0.5 * slots), grate);
			albedo = mix(walk, kerb, gutter);
		} else if (pattern < 27.5) {
			// A drain grate at the kerb: an iron frame, dark slots across it.
			vec2 e = min(uv, vFace.xy - uv);
			float frame = 1.0 - clamp((min(e.x, e.y) - 0.06) / max(max(fw.x, fw.y), 1e-4) + 0.5, 0.0, 1.0);
			float slots = pulse(uv.x, 0.0, 0.07, 0.14, fw.x);
			albedo = mix(vColor * (1.0 - 0.6 * slots), vColor, frame);
		} else if (pattern < 28.5) {
			// A manhole cover: a round iron lid, its rim and a cross-hatch, on the asphalt.
			vec2 d = uv - vFace.xy * 0.5;
			float r = length(d);
			float px = max(max(fw.x, fw.y), 1e-4);
			float lid = clamp((0.315 - r) / px + 0.5, 0.0, 1.0);
			float rim = clamp((r - 0.27) / px + 0.5, 0.0, 1.0);
			float hatch = max(bar(d.x + d.y, 0.09, 0.03, px), bar(d.x - d.y, 0.09, 0.03, px));
			vec3 top = vColor * (1.0 - 0.22 * hatch) * (1.0 - 0.25 * rim);
			albedo = mix(road, top, lid);
		} else if (pattern < 29.5) {
			// A shopping street's small square pavers: seams every half metre and a tint each, fading to flat with range.
			float px = fwidth(vPos.x) + fwidth(vPos.z);
			float seams = max(pulse(vPos.x, 0.0, 0.035, 0.5, fwidth(vPos.x)), pulse(vPos.z, 0.0, 0.035, 0.5, fwidth(vPos.z)));
			float tint = hash(floor(vPos.xz / 0.5)) - 0.5;
			albedo *= (1.0 - 0.14 * seams) * (1.0 + 0.08 * tint * (1.0 - smoothstep(0.08, 0.3, px)));
		} else {
			// The stop word (stopWord.ts): round-capped strokes, u to the reader's right, v toward the stop line.
			vec2 q = uv;
			float d = 1e3;
${STOP_WORD_GLSL}
			// Antialiased across the stroke as the pixel lies on it, so a word seen low along the road stays crisp.
			float px = max(fwidth(d), 1e-4);
			float r = ${f(STROKE_HALF * ROAD.word.width)};
			float ink = clamp((r - d) / px + 0.5, 0.0, 1.0);
			// Once a stroke is under a pixel across, its share of the word's ground: no shimmer far off.
			ink = mix(ink, 0.22 * step(d, 1.0), smoothstep(1.0, 2.0, px / r));
			albedo = mix(road, vColor, ink);
		}`;

/** Where no map says what the sun reaches (the rooms, #2890): its warmth on the faces turned to it, half its shade's cool on the rest. */
const LOW_SUN = /* glsl */ `
#ifdef LOW_SUN
		color *= mix(sunShade, sunTone, 0.5 + 0.5 * clamp(k, 0.0, 1.0));
#endif`;

/** The shopfronts' pale sea-glass, shared with the panes seen from the street (#650, interiorView). */
export const SHOP_GLASS = [0.42, 0.62, 0.66] as const;

/**
 * The cel fragment shader. `mode` (#334, the Options toggle) adds contact
 * shading, and with 'full' the cast shadows; 'off' is the shader as it was.
 */
export const cityFragment = (mode: ShadeMode): string => /* glsl */ `
#extension GL_OES_standard_derivatives : enable
precision highp float;
varying vec3 vPos;
varying vec3 vRel;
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
// How many metres a pixel spans per metre of distance (the plated hold walls, #359).
uniform float pixel;
uniform vec3 glassTint;
uniform vec3 curtainTint;
// Seconds, wrapped: what a hurt building's sputtering ceiling lights (#626) flicker on.
uniform float clock;
// A hit on the hull outside (#743): xy where on plan, z seconds since, w its seed (0: none).
uniform vec4 shipHit;
${ATMOS_DECL}
// The road's asphalt (#331, asphalt.ts): red the fine grain, green the wear, blue the broad drift.
uniform sampler2D asphalt;${OLD_ROAD_DECL}${mode === 'off' ? '' : CONTACT_DECL}${mode === 'full' ? SHADOW_DECL : ''}${COVER_DECL}${STORM_EDGE_DECL}
#ifdef SEE
// Every building inside (#629): the plan of the lots whose insides are drawn
// (core/city/seeMask), its corner (x, z) and 1 / its size in metres. A window
// over a drawn lot is left clear, for the rooms behind it: the inside's own
// pane, just behind, is its glass then, translucent (#650, interiorView).
uniform sampler2D seeMask;
uniform vec4 seeRect;
#endif
${
	mode === 'full'
		? ''
		: `
#ifdef LOW_SUN
uniform vec3 sunTone;
uniform vec3 sunShade;
#endif`
}
#ifdef HOLE
// Open street doors (#222, #410), cut out of the facade near the pilot, up to
// HOLES of them: xyz a door's centre, w its hf width (0, an unused slot);
// then the unit along it (x, z), its hf height and hf depth.
uniform vec4 holes[HOLES];
uniform vec4 holeAxes[HOLES];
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
// A centred bar of the given width in every period, antialiased over a pixel (fw), and its average once a period nears a pixel.
float bar(float v, float period, float width, float fw) {
	float dc = abs(fract(v / period) - 0.5) * period;
	float cover = clamp((width * 0.5 - dc) / max(fw, 1e-4) + 0.5, 0.0, 1.0);
	return mix(cover, width / period, smoothstep(0.2, 0.5, fw / period));
}
float hash(vec2 c) { return fract(sin(dot(c, vec2(127.1, 311.7))) * 43758.5453); }
// Distance from p to the segment a-b (the stop word's strokes, #1046).
float seg(vec2 p, vec2 a, vec2 b) {
	vec2 ab = b - a;
	float t = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
	return length(p - a - ab * t);
}
${GLASS_END_GLSL}
${UNDER_SLANT_GLSL}
${SHIP_DIP}
${INK_GLSL}
${GLINT_GLSL}
${WARM_GLSL}
${ROUGH_DECL}${DAYLIGHT_DECL}

void main() {
#ifdef HOLE
	for (int i = 0; i < HOLES; i++) {
		vec4 h = holes[i];
		vec4 ax = holeAxes[i];
		vec3 hd = vPos - h.xyz;
		if (abs(dot(hd.xz, ax.xy)) < h.w && abs(hd.y) < ax.z && abs(dot(hd.xz, vec2(-ax.y, ax.x))) < ax.w) discard;
	}
#endif
	vec3 n = normalize(vNormal);
#ifdef GLINTS
	// The ceiling's lights in the glass (#2249, sheen.ts): taken here, outside any branch, for its derivatives.
	float glint = ceilingGlint(vPos, n);
#endif
	float pattern = floor(vFace.z + 0.5);
	float flags = floor(vFace.w + 0.5);
	bool shops = mod(flags, 2.0) > 0.5;
	bool noInk = mod(floor(flags / 2.0 + 0.01), 2.0) > 0.5;
	bool tallLobby = mod(floor(flags / 8.0 + 0.01), 2.0) > 0.5;
	vec2 uv = vUV;
	// Back on its whole step (geometry.ts steadySeed): the interpolated seed is
	// off by a hair that moves with the camera, and every hash below would
	// turn that hair into a different panel or tint at every pixel (#486).
	float faceSeed = floor(vExtra.y * ${SEED_STEPS.toFixed(1)} + 0.5) / ${SEED_STEPS.toFixed(1)};
	vec2 fw = fwidth(uv);
	float y = vExtra.x + uv.y;
	float fy = fw.y;
	// A wedge's gable carries its top corner by corner (#2246, geometry.ts wedge):
	// how far that top rises a metre along u, and where it stands at u 0. Taken
	// here, outside any branch, so the derivatives hold; 0 on every flat-topped face.
	vec2 dTop = vec2(dFdx(vFace.y), dFdy(vFace.y));
	vec2 dU = vec2(dFdx(uv.x), dFdy(uv.x));
	float slope = dot(dTop, dU) / max(dot(dU, dU), 1e-12);
	if (abs(slope) < 1e-3) slope = 0.0;
	float faceTop = vExtra.x + vFace.y - slope * uv.x;
	vec4 paneU = vec4(0.0, 0.0, 1.0, 1.0);
	vec3 paneY = vec3(0.0, 1.0, 1.0);
	vec3 albedo = vColor;
	float glass = 0.0;
	vec3 glassColor = glassTint;
	bool wall = abs(n.y) < 0.5;
	bool emissive = false;
	// How much of this pixel is a ceiling light (#2248's selective bloom): 0 anywhere else.
	float glow = 0.0;
	// Ink the plated hold wall (#359) draws inside its face, 0-1.
	float plateInk = 0.0;
	// Sampled for every face, outside any branch, so the mip level's derivatives hold.
	float grain = texture2D(asphalt, vPos.xz / ${f(ASPHALT_FINE)}).r;
	float wear = texture2D(asphalt, vPos.xz / ${f(ASPHALT_WEAR)} + vec2(0.37, 0.61)).g;
	float broad = texture2D(asphalt, vPos.xz / ${f(ASPHALT_BROAD)} + vec2(0.71, 0.13)).b;
${ROUGH_READ}
${OLD_ROAD_READ}
${CREEPER_READ}

	// A double-height lobby's two storeys (#633): its own tall panes, not the facade's windows.
	bool lobbyGlass = wall && tallLobby && !shops && ${lobbyGate()};
	if (lobbyGlass) {
		${LOBBY_GLASS}
	} else if (wall && ((pattern >= 1.0 && pattern <= 6.0) || pattern > 30.5)) {
		if (pattern < 1.5) {
			// Ribbon windows: a dark band along every storey.
			glass = ${glassExpression('ribbon')};
			${paneBands('ribbon')}
		} else if (pattern < 2.5) {
			// Punched windows, few and large.
			glass = ${glassExpression('grid')};
			${paneBands('grid')}
		} else if (pattern < 3.5) {
			// Vertical fins: tall glass strips between solid piers.
			glass = ${glassExpression('fins')};
			${paneBands('fins')}
		} else if (pattern < 4.5) {
			glass = ${glassExpression('curtain')};
			${paneBands('curtain')}
			glassColor = curtainTint;
		} else if (pattern < 5.5) {
			// Big flat panels, mostly wall, one wide window to each.
			float seams = max(pulse(uv.x, 0.0, 0.18, 8.0, fw.x), pulse(y, 0.0, 0.18, 8.0, fy));
			albedo *= 1.0 - 0.22 * seams;
			glass = ${glassExpression('panel')};
			${paneBands('panel')}
		} else if (pattern > 31.5) {
			// A house's windows (#2892), one wide one to a room.
			glass = ${glassExpression('housewide')};
			${paneBands('housewide')}
		} else if (pattern > 30.5) {
			// A house's windows (#2892).
			glass = ${glassExpression('house')};
			${paneBands('house')}
		} else {
			// Ribbon windows over a coloured band: the stills' striped blocks.
			glass = ${glassExpression('banded')};
			${paneBands('banded')}
			float band = pulse(y, 3.25, 4.0, 4.0, fy);
			albedo = mix(albedo, vec3(0.32, 0.43, 0.76), 0.8 * band);
		}
		// Nothing above the roof line's last hf storey, nothing on the street floor.
		glass *= ${glassGate()};
		// A few panes catch the light differently, per building.
		vec2 cell = floor(vec2(uv.x / 3.2, y / 4.0));
		glassColor *= 0.88 + 0.24 * hash(cell + faceSeed * 91.0);
		${FACADE_TRIM}
	}
	if (wall && shops && ${shopGate()}) {
		// Shopfronts: wide panes, a coloured fascia above them.
		float pane = ${shopExpression()};
		glass = max(glass, pane);
		glassColor = vec3(${SHOP_GLASS.map(f).join(', ')});
		float fascia = pulse(y, 3.5, 4.3, 100.0, fy);
		albedo = mix(albedo, albedo * vec3(0.62, 0.55, 0.6), fascia);
		// #419: each shopfront in a warm wooden surround, as at the stills' corner shop.
		float shopOuter = ${shopFrameExpression(FRAME)};
		float shopRim = clamp(shopOuter - pane, 0.0, 1.0);
		albedo = mix(albedo, vec3(0.55, 0.37, 0.27), shopRim);
		plateInk = max(plateInk, clamp(shopOuter - ${shopFrameExpression(FRAME - FRAME_INK)}, 0.0, 1.0) * 0.85);
	}
#ifdef SEE
	if (wall && glass > 0.5) {
		vec2 inward = vPos.xz - normalize(n.xz + vec2(1e-6)) * SEE_INWARD;
		if (texture2D(seeMask, (inward - seeRect.xy) * seeRect.zw).r > 0.5) discard;
	}
#endif
	if (pattern > 17.5 && pattern < 18.5) {
		glass = 1.0;
	}
	if (glass > 0.0) {
		// Cel glass: a slanting band of glint across each facade, like the stills.
		float s = fract((uv.x + y * 0.7) / 23.0 + faceSeed);
		float glint = pulse(s * 23.0, 2.0, 3.4, 23.0, max(fw.x, fy)) + 0.6 * pulse(s * 23.0, 4.2, 4.9, 23.0, max(fw.x, fy));
		vec3 g = mix(glassColor, vec3(0.92, 0.97, 1.0), 0.55 * glint);
		albedo = mix(albedo, g, glass);
	}
${CREEPER_SHADE}
	if (pattern > 8.5 && pattern < 9.5) {
		// Plain asphalt (#331): the flat grey, a few percent of grain, wear and broad drift.
		albedo *= 1.0 + 0.16 * (grain - 0.5) + 0.5 * (wear - 0.5) + 0.5 * (broad - 0.5);
${LAND_SHADE}
${OLD_ROAD_SHADE}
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
		lamp *= shipDip(floor(vPos.x / 80.0) + floor(vPos.z / 30.0) * 0.37);
		albedo = mix(albedo, vec3(1.0, 0.98, 0.9), lamp);
		emissive = lamp > 0.5;
		glow = lamp;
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
	} else if (pattern > 20.5 && pattern < 21.5) {
		// A sputtering light (#626): lit, but now and then a burst of quick
		// blinks, its phase (the face's width) keeping it out of step with the rest.
		float phase = vFace.x;
		float t = clock + phase * 23.0;
		float burst = step(0.7, hash(vec2(floor(t / 1.3), phase * 97.0)));
		float blink = step(0.45, hash(vec2(floor(t * 14.0), phase * 53.0 + 1.0)));
		emissive = burst * blink < 0.5;
		if (!emissive) albedo = vec3(0.42, 0.42, 0.4);
	} else if (pattern > 21.5 && pattern < 22.5) {
		// A light gone out (#626): a dead grey panel, shaded like the ceiling round it.
		albedo = vec3(0.36, 0.36, 0.35);
	} else if (pattern > 22.5 && pattern < 23.5) {
		${HOLD_CEILING}
	} else if (pattern > 23.5 && pattern < 24.5) {
		${HAZARD}
	} else if (pattern > 24.5 && pattern < 30.5) {
${ROAD_SURFACES}
	} else if (pattern > 18.5 && pattern < 19.5) {
		// Foliage: two greens, a darker underside.
		albedo *= 0.9 + 0.15 * step(0.2, n.y);
	} else if (pattern > 19.5 && pattern < 20.5) {
		${PLATED_WALL}
	}

	vec3 color = albedo;
	// Under a roof (#1085, cover.ts): the roof's own light, never the sun's.
${COVER_AT}
	if (!emissive) {
		float d = dot(n, key) * 0.5 + 0.5;
		float k = floor(d * bands.x + 0.15) / bands.x;
		float lit = mix(bands.y, bands.z, clamp(k, 0.0, 1.0));
${
	mode !== 'off'
		? `${mode === 'full' ? shade('(cov > 0.5 || (pattern > 12.5 && pattern < 13.5) || (pattern > 22.5 && pattern < 23.5))') : ''}
#ifdef COVER
		if (cov > 0.5) lit = coverLit(n);
#endif
		color *= lit;
		// Contact: a dark band where the street meets a foot, and up a wall's first storey.
		float touch = 1.0;
		if (cov > 0.5) {
		} else if (n.y > 0.5) {
			if (vPos.y < 1.0) touch = groundContact(vPos);
		} else if (abs(n.y) < 0.5) {
			touch = 1.0 - 0.3 * (1.0 - smoothstep(0.2, 3.4, vPos.y));
		}
		// City shading, baked (#2303): one uniform branch, nothing read while it is off.
		if (contactAo > 0.0 && cov < 0.5) touch *= bakedAo(vPos, n);
		color *= touch;`
		: `
#ifdef COVER
		if (cov > 0.5) lit = coverLit(n);
#endif
		color *= lit;`
}${mode === 'full' ? '' : LOW_SUN}
	}
${ROUGH_SHADE}${DAYLIGHT_APPLY}
#ifdef GLINTS
	// Glass catches the ceiling's lights in hard steps (#2249), after the bands so a lit step stays lit.
	color = mix(color, ${GLINT_RGB}, glass * glint);
#endif
	// City lights (#2443, cityLights.ts): the lit windows, unshaded.
${WARM_WINDOWS}

	// Ink: a dark line round every face, so many pixels wide wherever it is.
	if (!noInk && ink.x > 0.0 && vFace.x > 0.0 && vFace.y > 0.0) {
		vec2 e = min(uv, vFace.xy - uv) / max(fw, vec2(1e-4));
		float dist = length(vPos - eye);
		// Thinner and cooler with distance under City outlines (#2249, sheen.ts INK_GLSL); today's ink without.
		float w = inkPx(dist);
		float edge = 1.0 - smoothstep(w * 0.5, w, min(e.x, e.y));
		edge *= ink.x * (1.0 - smoothstep(ink.z * 0.4, ink.z, dist));
		color = mix(color, inked(color, dist), edge);
	}
	if (plateInk * ink.x > 0.0) {
		float dist = length(vPos - eye);
		float reach = 1.0 - smoothstep(ink.z * 0.4, ink.z, dist);
		color = mix(color, inked(color, dist), plateInk * ink.x * reach);
	}

	float far = length(vPos - eye);
	float h = smoothstep(hazeRange.x, hazeRange.y, far) * hazeRange.z;
	h = atmosHaze(h, vPos.y, far);
	// Selective bloom (#2248): a ceiling light cuts through the haze and burns white.
	h *= 1.0 - atmos.z * glow;
	color = mix(color, LAMP_BURN, atmos.z * glow);
${WARM_HAZE}
${COVER_HAZE}
	color = mix(color, hz, h);
${STORM_FOOT}
	gl_FragColor = vec4(color, 1.0);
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

/**
 * The trams' windows (#1016): a pale tint, seen through from either side,
 * with a soft diagonal sheen every few metres so the pane reads as glass.
 */
export const TRAIN_GLASS_FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vPos;
varying vec2 vUV;
uniform vec3 tint;
uniform float alpha;
void main() {
	float s = fract((vUV.x + vUV.y * 0.7 + 0.9) / 3.2);
	float sheen = smoothstep(0.0, 0.05, s) * (1.0 - smoothstep(0.08, 0.16, s));
	gl_FragColor = vec4(mix(tint, vec3(1.0), 0.25 + 0.5 * sheen), alpha + 0.18 * sheen);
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
${ATMOS_DECL}
void main() {
	float a = texture2D(atlas, vUV).a;
	if (a < 0.35) discard;
	float far = length(vPos - eye);
	float h = atmosHaze(smoothstep(hazeRange.x, hazeRange.y, far) * hazeRange.z, vPos.y, far);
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
