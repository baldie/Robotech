// SDF-1 hull detail (#144): a material plugin on the hull's PBR materials that
// adds seams, plate tone and crisp paint edges in the fragment shader. No
// textures, no extra draw calls, nothing in assets/source: the look is a
// handful of shader instructions, chosen by `?hull=` (looks.ts).
//
// Seams are projected along each surface's main world axis (the hull is
// built of boxes; a hard pick beats a triplanar blend, which would draw two
// sets of seams across a slope). Every seam is box-filtered against the
// pixel's footprint, and each layer fades to its average once its plates are
// a few pixels across, so nothing shimmers or moirés kilometres out.
//
// The seams are laid out in world space (vPositionW), not on the model: they
// assume the SDF-1 never moves or turns. If it ever does, project from the
// mesh's local position instead, or the plating will slide across the hull.
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { MaterialDefines } from '@babylonjs/core/Materials/materialDefines';
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import type { Material } from '@babylonjs/core/Materials/material';
import { ShaderLanguage } from '@babylonjs/core/Materials/shaderLanguage';
import {
	BASE_PAINT,
	PAINT,
	hullActive,
	paintsOf,
	toLinear,
	HULLS,
	type HullLook,
	type Paint,
	type SeamLayer
} from './looks';
import {
	CATAPULT,
	partOf,
	type DeckLook,
	type Part,
	type PartLook,
	type SurfaceLook
} from './surfaces';
import { PROMETHEUS_DECK } from '../../core/intro/launch';
import {
	MOTIF_FUNCTIONS,
	PANEL_FUNCTIONS,
	panelCode,
	panelsActive,
	panelsHaveTiles,
	type PanelSet
} from './panels';

/** The arm ships' decks, world y: the Daedalus's stands at the Prometheus's height. */
const DECK_TOP = PROMETHEUS_DECK.top;

const f = (n: number) => (Number.isInteger(n) ? n.toFixed(1) : String(n));
const vec3 = (c: readonly number[]) => `vec3(${c.map(f).join(', ')})`;

const FUNCTIONS = /* glsl */ `
float hullHash(vec2 c) { return fract(sin(dot(c, vec2(127.1, 311.7))) * 43758.5453); }
float hullNoise(vec2 p) {
	vec2 i = floor(p), u = fract(p);
	u = u * u * (3.0 - 2.0 * u);
	return mix(mix(hullHash(i), hullHash(i + vec2(1.0, 0.0)), u.x),
		mix(hullHash(i + vec2(0.0, 1.0)), hullHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
// Share of a pixel (footprint fw, centred d from a seam) that a band of
// half-width w around the seam covers: an exact box filter, so a seam far
// thinner than a pixel draws as a faint even line rather than a shimmer.
vec2 hullCover(vec2 d, vec2 w, vec2 fw) {
	return clamp((min(d + 0.5 * fw, w) - max(d - 0.5 * fw, -w)) / fw, 0.0, 1.0);
}
// One layer of plates; rows shifted by a random amount when stagger is 1.
// fwp is the pixel's footprint on p in metres, taken once outside any branch.
// x: seam darkness 0-1; yz: bevel tilt along the two plate axes; w: the
// layer's fade (1 near, 0 once plates are ~3 px).
vec4 hullSeams(vec2 p, vec2 fwp, vec2 size, float width, float stagger, out vec2 cell) {
	vec2 q = p / size;
	// A half-plate stagger reads as brickwork.
	q.x += stagger * hullHash(vec2(floor(q.y), size.x));
	cell = floor(q);
	// The unstaggered footprint: the stagger's jump at each row would spike a screen-space derivative.
	vec2 fw = max(fwp / size, vec2(1e-5));
	vec2 fr = fract(q);
	vec2 d = min(fr, 1.0 - fr);
	vec2 w = vec2(0.5 * width) / size;
	float fade = 1.0 - smoothstep(0.15, 0.35, max(fw.x, fw.y));
	vec2 line = mix(2.0 * w, hullCover(d, w, fw), fade);
	vec2 band = hullCover(d, 3.0 * w, fw) * smoothstep(0.5, 2.0, 3.0 * w / fw);
	vec2 toward = sign(fr - 0.5);
	return vec4(1.0 - (1.0 - line.x) * (1.0 - line.y), toward * band, fade);
}
#ifdef HULLSURFACE
// Cover of a round dot of radius r, d metres from its centre, against a
// footprint fw: filtered at the edge, and faded to avg, its mean cover over
// the pattern, once it is under about three pixels across.
float hullDot(float d, float r, float fw, float avg) {
	float near = 1.0 - smoothstep(0.25, 0.6, fw / r);
	return mix(avg, 1.0 - smoothstep(r - 0.5 * fw, r + 0.5 * fw, d), near);
}
// Rivet rows along both sides of every seam of an unstaggered plate grid.
float hullRivets(vec2 p, float fw, vec2 size, float spacing, float r, float inset, float avg) {
	vec2 l = fract(p / size) * size;
	vec2 e = min(l, size - l) - inset;
	vec2 a = (fract(p / spacing) - 0.5) * spacing;
	return hullDot(min(length(vec2(e.x, a.y)), length(vec2(a.x, e.y))), r, fw, avg);
}
// An outlined hatch inset in some cells of a grid. x: outline cover; y: inside.
vec2 hullHatch(vec2 p, float fw, vec2 size, float share, float inset, float width, vec2 avg) {
	vec2 q = p / size;
	float pick = step(hullHash(floor(q) + 17.0), share);
	vec2 l = fract(q) * size;
	vec2 m = min(l, size - l);
	float e = min(m.x, m.y) - inset;
	float line = pick * hullCover(vec2(abs(e)), vec2(0.5 * width), vec2(fw)).x;
	float inside = pick * smoothstep(-0.5 * fw, 0.5 * fw, e);
	return mix(avg, vec2(line, inside), 1.0 - smoothstep(0.15, 0.35, fw / min(size.x, size.y)));
}
#endif
`;

const vec2Of = (v: readonly number[]) => `vec2(${f(v[0]!)}, ${f(v[1]!)})`;
/** Darkens by a cover 0-1 at this depth, as seams combine. */
const darken = (cover: string, depth: number) =>
	`hullDark = 1.0 - (1.0 - hullDark) * (1.0 - ${cover} * ${f(depth)});`;

/**
 * How much deeper than the plated look (`?hull=b`) a hull look cuts its
 * seams: the weathered look (`c`) cuts them about 1.6 times as deep, and the
 * surfaces follow it, so `?hull=b` and `c` still differ with a surface on.
 */
export function seamWeight(look: HullLook): number {
	const plated = HULLS.b.sections?.depth ?? 1;
	return look.sections ? look.sections.depth / plated : 1;
}

/** A seam, rivet or hatch depth at a weight, kept short of black. */
const weigh = (depth: number, weight: number) => Math.min(0.85, depth * weight);

/** One layer of seams. `toneCell`: its cells carry the per-plate tone. */
function layerCode(layer: SeamLayer | null, toneCell = false, weight = 1): string {
	if (!layer) return '';
	return `
	{
		vec2 c;
		vec4 s = hullSeams(hp, hfw, ${vec2Of(layer.size)}, ${f(layer.width)}, ${layer.stagger === false ? '0.0' : '1.0'}, c);
		${darken('s.x', weigh(layer.depth, weight))}
		hullTilt += s.yz * ${f(layer.bevel)};
		${toneCell ? 'hullCell = c; hullCellFade = s.w;' : ''}
	}`;
}

/** Mean cover of a pattern of dots: count of them over area, times one dot's area. */
const dotCover = (count: number, area: number, radius: number) =>
	(count * Math.PI * radius * radius) / area;

/**
 * One part's plating: its seam layers, then rivets and hatches. The tone
 * varies per panel (`sections`) where there are panels, so it follows the
 * seams that read at a distance rather than tiling the plates.
 */
export function partCode(part: PartLook, weight = 1): string {
	const panels = !!part.sections;
	let code =
		layerCode(part.sections, panels, weight) +
		layerCode(part.plates, !panels, weight) +
		layerCode(part.fine, false, weight) +
		`
	hullTone = ${f(part.tone)};`;
	const r = part.rivets,
		plates = part.plates;
	if (r && plates) {
		const [x, y] = plates.size;
		const avg = dotCover((2 * (x + y)) / r.spacing, x * y, r.radius);
		code += `
	${darken(`hullRivets(hp, hfwm, ${vec2Of(plates.size)}, ${f(r.spacing)}, ${f(r.radius)}, ${f(r.inset)}, ${f(avg)})`, weigh(r.depth, weight))}`;
	}
	const h = part.access;
	if (h) {
		const [x, y] = h.size;
		const inner = (x - 2 * h.inset) * (y - 2 * h.inset);
		const line = (h.share * 2 * (x + y - 4 * h.inset) * h.width) / (x * y);
		code += `
	{
		vec2 h = hullHatch(hp, hfwm, ${vec2Of(h.size)}, ${f(h.share)}, ${f(h.inset)}, ${f(h.width)}, vec2(${f(line)}, ${f((h.share * inner) / (x * y))}));
		${darken('h.x', weigh(h.depth, weight))}
		surfaceAlbedo *= 1.0 - ${f(h.tone)} * h.y;
	}`;
	}
	return code;
}

/** The light grey of the hull paint, worn a little, for the launch lane's dashes. */
const LANE_PAINT = PAINT.grey.map((c) => toLinear(c) * 0.8);
/** Scuffed deck: the navy worn toward bare metal, sRGB (70, 76, 88). */
const BARE_DECK = [70, 76, 88].map(toLinear);

/** The flight deck. Runs where hp is the world xz: x along the deck, y (world z) across it. */
export function deckCode(deck: DeckLook, weight = 1): string {
	const slabs = deck.slabs;
	let code = `
	{
		vec2 c;
		vec4 s = hullSeams(hp, hfw, ${vec2Of(slabs.size)}, ${f(slabs.width)}, 0.0, c);
		${darken('s.x', weigh(slabs.depth, weight))}
		hullTilt += s.yz * ${f(slabs.bevel)};
		hullCell = c; hullCellFade = s.w;
	}
	hullTone = ${f(deck.tone)};
	hullSheen += ${f(deck.roughness)};`;
	if (deck.grain > 0) {
		const g = deck.grainSize;
		code += `
	{
		// Non-skid: two octaves of grain, gone to its mean once under a pixel or so.
		float g = 0.6 * hullNoise(hp / ${f(g)}) + 0.4 * hullNoise(hp / ${f(g * 0.37)} + 7.0) - 0.5;
		g *= 1.0 - smoothstep(0.3, 0.8, hfwm / ${f(g)});
		surfaceAlbedo *= 1.0 + ${f(2 * deck.grain)} * g;
		hullSheen += ${f(deck.grain)} * g;
	}`;
	}
	const t = deck.tieDowns;
	if (t) {
		const [x, y] = t.spacing;
		code += `
	{
		// Tie-down points, every other row shifted half a step.
		vec2 q = hp / ${vec2Of(t.spacing)};
		q.x += 0.5 * mod(floor(q.y), 2.0);
		float d = length((fract(q) - 0.5) * ${vec2Of(t.spacing)});
		${darken(`hullDot(d, ${f(t.radius)}, hfwm, ${f(dotCover(1, x * y, t.radius))})`, weigh(t.depth, weight))}
	}`;
	}
	const cat = deck.catapult;
	// The lane: on the Prometheus only, between the track's ends.
	const lane = cat
		? `step(${f(CATAPULT.x0)}, hp.x) * step(hp.x, ${f(CATAPULT.x1)}) * (1.0 - smoothstep(${f(CATAPULT.lane - 4)}, ${f(CATAPULT.lane + 4)}, abs(hp.y - ${f(CATAPULT.z)})))`
		: '0.0';
	if (deck.wear > 0) {
		code += `
	{
		// Scuffed patches: the navy worn toward bare deck, most down the launch lane.
		float w = 0.75 * hullNoise(hp / vec2(70.0, 25.0)) + 0.25 * hullNoise(hp / 23.0 + 3.1);
		w = smoothstep(0.5, 0.85, w + 0.35 * ${lane});
		surfaceAlbedo = max(surfaceAlbedo, mix(surfaceAlbedo, ${vec3(BARE_DECK)}, ${f(deck.wear)} * w));
	}`;
	}
	if (deck.skid > 0) {
		code += `
	{
		// Skid and blast streaks: long down the deck, narrow across it.
		float k = hullNoise(vec2(hp.x / 140.0, hp.y / 2.5));
		k = mix(0.5, k, 1.0 - smoothstep(0.3, 0.8, hfw.y / 2.5));
		k = smoothstep(0.6, 0.85, k) * smoothstep(0.35, 0.65, hullNoise(hp / vec2(260.0, 60.0) + 5.3));
		surfaceAlbedo *= 1.0 - ${f(deck.skid)} * k;
	}`;
	}
	if (cat) {
		code += `
	if (hp.x > ${f(CATAPULT.x0)} && hp.x < ${f(CATAPULT.x1)}) {
		float dz = abs(hp.y - ${f(CATAPULT.z)});
		// The track: a dark slot between two steel rails.
		float slot = hullCover(vec2(dz), vec2(0.3), hfw.yy).x;
		float rails = hullCover(vec2(abs(dz - 0.7)), vec2(0.12), hfw.yy).x;
		${darken('slot', 0.8)}
		surfaceAlbedo = mix(surfaceAlbedo, vec3(0.1), 0.8 * rails);
		hullSheen -= 0.25 * rails;
		// The lane's edges: dashed, 12 m on, 8 m off, in the hull's grey.
		float dash = hullCover(vec2(abs(fract(hp.x / 20.0) - 0.5)), vec2(0.3), vec2(hfw.x / 20.0)).x;
		float edge = hullCover(vec2(abs(dz - ${f(CATAPULT.lane)})), vec2(0.35), hfw.yy).x;
		surfaceAlbedo = mix(surfaceAlbedo, ${vec3(LANE_PAINT)}, 0.9 * dash * edge);
	}`;
	}
	return code;
}

/**
 * The plating the material's part gets. HULLPART is the define each material
 * sets from its name (surfaces.ts partOf); on either arm ship the up-facing faces at
 * deck level are deck, the rest sides.
 */
function surfaceCode(look: HullLook, surface: SurfaceLook, panels: PanelSet | null): string {
	const w = seamWeight(look);
	// The panelling of #207 where the set has one for the part, else #183's plating.
	const plating = (part: PartLook | null, panel: PanelSet['sides'] | undefined) =>
		panel ? panelCode(panel, w) : part ? partCode(part, w) : null;
	const sides = plating(surface.sides, panels?.sides) ?? plainCode(look);
	const tower = plating(surface.tower, panels?.tower) ?? sides;
	const booms = plating(surface.booms, panels?.booms) ?? sides;
	// Up-facing faces within 15 m of deck height: the deck, not the island's
	// roof above it nor any ledge of the hull below.
	const deck = `sy > 0.5 && vNormalW.y > 0.0 && vPositionW.y > ${f(DECK_TOP - 15)} && vPositionW.y < ${f(DECK_TOP + 15)}`;
	const onDeck = (d: DeckLook | null) => `
	if (${deck}) {
		${d ? deckCode(d, w) : sides}
	} else {
		${sides}
	}`;
	return `
#if HULLPART == 1
	${onDeck(surface.deck)}
#elif HULLPART == 4
	${onDeck(surface.flatDeck)}
#elif HULLPART == 2
	${tower}
#elif HULLPART == 3
	${booms}
#else
	${sides}
#endif`;
}

/** The uniform plating of #144: the hull look's own layers, tone on its plates. */
function plainCode(look: HullLook): string {
	return layerCode(look.sections) + layerCode(look.plates, true) + layerCode(look.fine);
}

/**
 * Where the roughness variation is spliced into Babylon's PBR fragment shader:
 * the line that reads roughness out of the reflectivity block. A regex, so a
 * Babylon upgrade that rewrites that line drops the variation silently;
 * index.test.ts checks it still matches.
 */
export const ROUGHNESS_POINT =
	'!float microSurface=reflectivityOut\\.microSurface;float roughness=reflectivityOut\\.roughness;';

/** The GLSL the plugin injects for one look, and its surfaces if any; exported for the tests. */
export function hullShader(
	look: HullLook,
	surface: SurfaceLook | null = null,
	panels: PanelSet | null = null
): {
	definitions: string;
	beforeLights: string;
	roughness: string;
} {
	const paint = (p: Paint) => vec3(PAINT[p].map(toLinear));
	const base = BASE_PAINT.map(paint).join(', ');
	const definitions = `
#ifdef HULLDETAIL
${surface ? '#define HULLSURFACE' : ''}
${FUNCTIONS}
${
	surface && panelsActive(panels)
		? `#ifdef HULLSURFACE
${PANEL_FUNCTIONS}
${panelsHaveTiles(panels) ? MOTIF_FUNCTIONS : ''}
#endif`
		: ''
}
#if HULLACCENT == 1
#define HULLPAINTS ${BASE_PAINT.length + 1}
const vec3 hullPaint[HULLPAINTS] = vec3[](${base}, ${paint('cyan')});
#elif HULLACCENT == 2
#define HULLPAINTS ${BASE_PAINT.length + 1}
const vec3 hullPaint[HULLPAINTS] = vec3[](${base}, ${paint('slate')});
#else
#define HULLPAINTS ${BASE_PAINT.length}
const vec3 hullPaint[HULLPAINTS] = vec3[](${base});
#endif
float hullSheen = 0.0;
#endif`;
	const beforeLights = `
#ifdef HULLDETAIL
{
#ifdef HULLPAINT
	// The paint masks, snapped back to crisp edges: the two nearest paints,
	// and a one-pixel step between them where the texture ramps.
	int i1 = 0, i2 = 1;
	float d1 = 1e9, d2 = 1e9;
	for (int i = 0; i < HULLPAINTS; i++) {
		vec3 e = surfaceAlbedo - hullPaint[i];
		float d = dot(e, e);
		if (d < d1) { d2 = d1; i2 = i1; d1 = d; i1 = i; } else if (d < d2) { d2 = d; i2 = i; }
	}
	vec3 pa = hullPaint[i1], pb = hullPaint[i2], ab = pb - pa;
	float t = clamp(dot(surfaceAlbedo - pa, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
	float tw = max(fwidth(t), 1e-3);
	vec3 snapped = mix(pa, pb, smoothstep(0.5 - tw, 0.5 + tw, t));
#ifdef ALBEDO
	// Up close a texel spans many pixels and the snapped edge shows the
	// bilinear staircase of a 1,024 px mask; there the seams carry the
	// detail, so the snap fades out as a texel grows from about 4 px across
	// (0.25 texels per pixel, full snap) to about 12 px (0.08, none).
	vec2 texels = fwidth(vAlbedoUV) * 1024.0;
	surfaceAlbedo = mix(surfaceAlbedo, snapped, smoothstep(0.08, 0.25, max(texels.x, texels.y)));
#else
	surfaceAlbedo = snapped;
#endif
#endif
	vec3 an = abs(vNormalW);
	float sx = step(an.y, an.x) * step(an.z, an.x);
	float sy = (1.0 - sx) * step(an.z, an.y);
	float sz = 1.0 - sx - sy;
	vec2 hp = sx * vPositionW.zy + sy * vPositionW.xz + sz * vPositionW.xy;
	vec3 hu = sx * vec3(0.0, 0.0, 1.0) + (1.0 - sx) * vec3(1.0, 0.0, 0.0);
	vec3 hv = sy * vec3(0.0, 0.0, 1.0) + (1.0 - sy) * vec3(0.0, 1.0, 0.0);
	float hullDark = 0.0;
	float hullTone = ${f(look.tone)};
	vec2 hullTilt = vec2(0.0);
	vec2 hullCell = vec2(0.0);
	float hullCellFade = 0.0;
	// The pixel's footprint on the plating, metres: taken here, outside every
	// branch below, as derivatives inside a branch are undefined.
	vec2 hfw = max(fwidth(hp), vec2(1e-4));
	float hfwm = max(hfw.x, hfw.y);
	${surface ? surfaceCode(look, surface, panelsActive(panels) ? panels : null) : plainCode(look)}
	float hullVary = (hullHash(hullCell + floor(hp / 4096.0)) - 0.5) * 2.0 * hullCellFade;
	float hullGrime = ${look.grime > 0 ? `${f(look.grime)} * smoothstep(0.35, 0.85, 0.65 * hullNoise(hp / 310.0) + 0.35 * hullNoise(hp / 77.0))` : '0.0'};
	surfaceAlbedo *= (1.0 - hullDark) * (1.0 + hullTone * hullVary) * (1.0 - hullGrime);
	hullSheen += ${f(look.sheen)} * hullVary + 0.5 * hullGrime;
	normalW = normalize(normalW + hu * hullTilt.x + hv * hullTilt.y);
}
#endif`;
	const roughness = `float microSurface=reflectivityOut.microSurface;float roughness=reflectivityOut.roughness;
#ifdef HULLDETAIL
roughness = clamp(roughness + hullSheen, 0.05, 1.0); microSurface = 1.0 - roughness;
#endif
`;
	return { definitions, beforeLights, roughness };
}

class HullDefines extends MaterialDefines {
	HULLDETAIL = false;
	HULLPAINT = false;
	/** 0 none, 1 cyan, 2 slate: the one accent a mask adds to navy, grey and red. */
	HULLACCENT = 0;
	/** The material's part (surfaces.ts partOf): 0 hull, 1 carrier, 2 tower, 3 boom, 4 assault ship. */
	HULLPART = 0;
}

const PART_DEFINE: Readonly<Record<Part, number>> = {
	hull: 0,
	carrier: 1,
	tower: 2,
	boom: 3,
	assault: 4
};

/**
 * The HULLPART define for a material: its part with a surface on, 0 without
 * one, so the uniform plating compiles one program per paint set rather than
 * one per part.
 */
export function hullPartDefine(material: string, surface: SurfaceLook | null): number {
	return surface ? PART_DEFINE[partOf(material)] : 0;
}

const ACCENTS: Partial<Record<Paint, number>> = { cyan: 1, slate: 2 };

type HullCode = ReturnType<typeof hullShader>;

class HullDetailPlugin extends MaterialPluginBase {
	/**
	 * The base constructor already asks for the custom code (the plugin manager
	 * collects injection points as the plugin registers), before any field of
	 * this class is set; so the code is handed over here, not as a field.
	 */
	static code: HullCode | null = null;
	private readonly paints: readonly Paint[] | null;
	private readonly part: number;

	constructor(material: Material, paints: readonly Paint[] | null, part: number) {
		super(material, 'HullDetail', 300, {
			HULLDETAIL: false,
			HULLPAINT: false,
			HULLACCENT: 0,
			HULLPART: 0
		});
		this.paints = paints;
		this.part = part;
		this._enable(true);
	}

	override isCompatible(language: ShaderLanguage): boolean {
		return language === ShaderLanguage.GLSL;
	}

	override prepareDefines(defines: HullDefines): void {
		defines.HULLDETAIL = true;
		defines.HULLPAINT = !!this.paints;
		const accent = this.paints?.[BASE_PAINT.length];
		defines.HULLACCENT = accent ? (ACCENTS[accent] ?? 0) : 0;
		defines.HULLPART = this.part;
	}

	override getClassName(): string {
		return 'HullDetailPlugin';
	}

	override getCustomCode(shaderType: string): { [point: string]: string } | null {
		const code = HullDetailPlugin.code;
		if (shaderType !== 'fragment' || !code) return null;
		return {
			CUSTOM_FRAGMENT_DEFINITIONS: code.definitions,
			CUSTOM_FRAGMENT_BEFORE_LIGHTS: code.beforeLights,
			[ROUGHNESS_POINT]: code.roughness
		};
	}
}

/**
 * Puts the look on every PBR material of the SDF-1's meshes, with the surface
 * variety by part (#183) when given one, and the panelling of #207 over its
 * sides, tower and booms when given a set; returns how many materials it
 * touched. 'off' touches none.
 */
export function applyHull(
	meshes: readonly AbstractMesh[],
	look: HullLook,
	surface: SurfaceLook | null = null,
	panels: PanelSet | null = null
): number {
	if (!hullActive(look)) return 0;
	const materials = new Set<PBRMaterial>();
	for (const mesh of meshes) {
		if (mesh.material instanceof PBRMaterial) materials.add(mesh.material);
	}
	// A material with an emissive factor but no emissive map glows evenly all
	// over. The slice keeps the maps of 1007, 1008 and 1016 (black but for the
	// cyan windows; tools/assets/config.ts), so they keep their factor and only
	// the windows glow. Before #144 the maps were dropped and the factor kept,
	// and the legs and bridge read as flat white blocks; this guards against
	// that ever coming back.
	for (const material of materials) {
		if (!material.emissiveTexture) material.emissiveColor.set(0, 0, 0);
	}
	// The shader uses GLSL ES 3 (array constructors); WebGL 1 keeps the plain hull.
	if ((meshes[0]?.getScene().getEngine().version ?? 0) < 2) return 0;
	HullDetailPlugin.code = hullShader(look, surface, panels);
	for (const material of materials) {
		new HullDetailPlugin(
			material,
			look.crispPaint ? paintsOf(material.name) : null,
			hullPartDefine(material.name, surface)
		);
	}
	// Compile every part's program now, at load, so the first sight of a
	// part in flight does not hitch on its shader.
	for (const material of materials) {
		const mesh = meshes.find((m) => m.material === material);
		if (mesh) void material.forceCompilationAsync(mesh).catch(() => undefined);
	}
	return materials.size;
}
