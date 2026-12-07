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
	type HullLook,
	type Paint,
	type SeamLayer
} from './looks';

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
// One layer of staggered plates. x: seam darkness 0-1; yz: bevel tilt along
// the two plate axes; w: the layer's fade (1 near, 0 once plates are ~3 px).
vec4 hullSeams(vec2 p, vec2 size, float width, out vec2 cell) {
	vec2 q = p / size;
	// Rows shift by a random amount: a half-plate stagger reads as brickwork.
	q.x += hullHash(vec2(floor(q.y), size.x));
	cell = floor(q);
	// The unstaggered footprint: the stagger's jump at each row would spike fwidth.
	vec2 fw = max(fwidth(p / size), vec2(1e-5));
	vec2 fr = fract(q);
	vec2 d = min(fr, 1.0 - fr);
	vec2 w = vec2(0.5 * width) / size;
	float fade = 1.0 - smoothstep(0.15, 0.35, max(fw.x, fw.y));
	vec2 line = mix(2.0 * w, hullCover(d, w, fw), fade);
	vec2 band = hullCover(d, 3.0 * w, fw) * smoothstep(0.5, 2.0, 3.0 * w / fw);
	vec2 toward = sign(fr - 0.5);
	return vec4(1.0 - (1.0 - line.x) * (1.0 - line.y), toward * band, fade);
}
`;

function layerCode(name: string, layer: SeamLayer | null): string {
	if (!layer) return '';
	return `
	{
		vec2 c;
		vec4 s = hullSeams(hp, vec2(${f(layer.size[0])}, ${f(layer.size[1])}), ${f(layer.width)}, c);
		hullDark = 1.0 - (1.0 - hullDark) * (1.0 - s.x * ${f(layer.depth)});
		hullTilt += s.yz * ${f(layer.bevel)};
		${name === 'plates' ? 'hullCell = c; hullCellFade = s.w;' : ''}
	}`;
}

/**
 * Where the roughness variation is spliced into Babylon's PBR fragment shader:
 * the line that reads roughness out of the reflectivity block. A regex, so a
 * Babylon upgrade that rewrites that line drops the variation silently;
 * index.test.ts checks it still matches.
 */
export const ROUGHNESS_POINT =
	'!float microSurface=reflectivityOut\\.microSurface;float roughness=reflectivityOut\\.roughness;';

/** The GLSL the plugin injects for one look; exported for the tests. */
export function hullShader(look: HullLook): {
	definitions: string;
	beforeLights: string;
	roughness: string;
} {
	const paint = (p: Paint) => vec3(PAINT[p].map(toLinear));
	const base = BASE_PAINT.map(paint).join(', ');
	const definitions = `
#ifdef HULLDETAIL
${FUNCTIONS}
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
	vec2 hullTilt = vec2(0.0);
	vec2 hullCell = vec2(0.0);
	float hullCellFade = 0.0;
	${layerCode('sections', look.sections)}
	${layerCode('plates', look.plates)}
	${layerCode('fine', look.fine)}
	float hullVary = (hullHash(hullCell + floor(hp / 4096.0)) - 0.5) * 2.0 * hullCellFade;
	float hullGrime = ${look.grime > 0 ? `${f(look.grime)} * smoothstep(0.35, 0.85, 0.65 * hullNoise(hp / 310.0) + 0.35 * hullNoise(hp / 77.0))` : '0.0'};
	surfaceAlbedo *= (1.0 - hullDark) * (1.0 + ${f(look.tone)} * hullVary) * (1.0 - hullGrime);
	hullSheen = ${f(look.sheen)} * hullVary + 0.5 * hullGrime;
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

	constructor(material: Material, paints: readonly Paint[] | null) {
		super(material, 'HullDetail', 300, { HULLDETAIL: false, HULLPAINT: false, HULLACCENT: 0 });
		this.paints = paints;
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
 * Puts the look on every PBR material of the SDF-1's meshes; returns how many
 * materials it touched. 'off' touches none.
 */
export function applyHull(meshes: readonly AbstractMesh[], look: HullLook): number {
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
	HullDetailPlugin.code = hullShader(look);
	for (const material of materials) {
		new HullDetailPlugin(material, look.crispPaint ? paintsOf(material.name) : null);
	}
	return materials.size;
}
