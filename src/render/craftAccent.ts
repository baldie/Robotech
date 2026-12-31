/**
 * Replaces the Veritech's yellow painted accents with a multiplayer pilot's
 * selected seat colour (#3649), on both the local player's craft (scene.ts) and
 * every other seat's craft (render/mp/remoteCraft.ts), flying or parked, across
 * Fighter, Guardian and Battloid forms.
 *
 * A PBR material plugin running right before lighting (and before CraftCelPlugin,
 * #2839): in linear space, every yellow accent on the VF-1 — whether a separate
 * flat material on the full model (`Pilot_COLOR.005`, `Pilot_COLOR.006`,
 * `Yellow.001`) or baked into `COLOR_0` vertex colours on the lite model
 * (`battloid-lite`, `guardian-lite`) — has high red/green and near-zero blue.
 * Replacing `surfaceAlbedo` there preserves the rest of the paint scheme (white
 * hull, black trim, red lights/markings, green visor, tan ordnance), all decals
 * and textures, cel shading, and screen-door fades, while keeping single-player
 * shaders and yellow accents completely untouched.
 *
 * The Veritechs in Rick Hunter's white and red (#4281) are painted on one sheet, so
 * their red is found pixel by pixel, and only on the paint named `RED_TRIM_PAINT`:
 * their lamps, nozzles and glass are other materials and never change.
 */
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import type { Material } from '@babylonjs/core/Materials/material';
import { MaterialDefines } from '@babylonjs/core/Materials/materialDefines';
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { ShaderLanguage } from '@babylonjs/core/Materials/shaderLanguage';
import type { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';

const NAME = 'CraftAccent';
const HEX = /^#[0-9a-f]{6}$/i;

/**
 * Linear-RGB bounds matching the VF-1's yellow painted accents (`Pilot_COLOR.006`
 * 0.839/0.745/0.010, `Pilot_COLOR.005` 0.672/0.604/0.010, `Yellow.001`
 * 0.800/0.625/0.011) and excluding every non-yellow paint (nearest warm tone
 * `Skin.002` has b = 0.570; reds have g <= 0.008; green visor has r = 0.018).
 */
export const YELLOW_ACCENT = {
	minR: 0.5,
	minG: 0.4,
	maxB: 0.15,
	/** Brightest channel of `Pilot_COLOR.006`, so `Pilot_COLOR.005` keeps its ~80% shade. */
	peak: 0.839
} as const;

/**
 * The hull paint whose red trim takes the pilot's colour, by its material's name in the
 * file (tools/assets/blender/vf1j.py). Nothing else on that sheet is red.
 */
export const RED_TRIM_PAINT = 'Vf1jPaint';

/** That sheet's white and red, linear: `red` its red channel, `rest` its green and blue. */
export const RED_TRIM = {
	white: 0.807,
	red: 0.578,
	rest: 0.018,
	/** How red a pixel must be before any of it is taken for trim, and where all its red counts. */
	from: 0.04,
	full: 0.12
} as const;

/**
 * What a pixel of that sheet becomes in `accent` (all linear RGB). The sheet's edges are
 * a blend of trim and white, and its weathering darkens both, so this finds how much of
 * the pixel is trim and how dark it is, and mixes it again with the new colour: no pink
 * edge is left round a blue stripe. `FRAGMENT` is the same sum in the shader.
 */
export function redTrimIn(
	pixel: readonly [number, number, number],
	accent: readonly [number, number, number]
): [number, number, number] {
	const { white, red, rest, from, full } = RED_TRIM;
	const [r, g, b] = pixel;
	const redness = Math.max(0, r - Math.max(g, b)) / Math.max(r, 1e-4);
	if (redness <= from) return [r, g, b];
	const ramp = Math.min(1, (redness - from) / (full - from));
	const share =
		Math.min(1, (redness * white) / (red - rest + (white - red) * redness)) *
		ramp *
		ramp *
		(3 - 2 * ramp);
	const shade = r / (white + (red - white) * share);
	const mix = (to: number) => shade * (white + (to - white) * share);
	return [mix(accent[0]), mix(accent[1]), mix(accent[2])];
}

/** Whether a linear RGB paint colour is one of the Veritech's yellow painted accents. */
export function isYellowAccent(color: {
	readonly r: number;
	readonly g: number;
	readonly b: number;
}): boolean {
	return (
		color.r > YELLOW_ACCENT.minR && color.g > YELLOW_ACCENT.minG && color.b < YELLOW_ACCENT.maxB
	);
}

/** Converts a `#rrggbb` seat colour (sRGB) to linear RGB for PBR shading, or null if invalid. */
export function accentLinearRgb(hex: string): readonly [number, number, number] | null {
	const trimmed = hex.trim();
	if (!HEX.test(trimmed)) return null;
	const linear = Color3.FromHexString(trimmed).toLinearSpace();
	return [linear.r, linear.g, linear.b];
}

const f = (v: number) => v.toFixed(3);

const FRAGMENT = /* glsl */ `
#ifdef CRAFTACCENTRED
	if (craftAccent.a > 0.5) {
		float craftRedness = max(0.0, surfaceAlbedo.r - max(surfaceAlbedo.g, surfaceAlbedo.b)) / max(surfaceAlbedo.r, 0.0001);
		if (craftRedness > ${f(RED_TRIM.from)}) {
			float craftShare = min(1.0, craftRedness * ${f(RED_TRIM.white)} / (${f(RED_TRIM.red - RED_TRIM.rest)} + ${f(RED_TRIM.white - RED_TRIM.red)} * craftRedness)) * smoothstep(${f(RED_TRIM.from)}, ${f(RED_TRIM.full)}, craftRedness);
			float craftShade = surfaceAlbedo.r / mix(${f(RED_TRIM.white)}, ${f(RED_TRIM.red)}, craftShare);
			surfaceAlbedo = craftShade * mix(vec3(${f(RED_TRIM.white)}), craftAccent.rgb, craftShare);
		}
	}
#elif defined(CRAFTACCENT)
	if (craftAccent.a > 0.5 && surfaceAlbedo.r > ${f(YELLOW_ACCENT.minR)} && surfaceAlbedo.g > ${f(YELLOW_ACCENT.minG)} && surfaceAlbedo.b < ${f(YELLOW_ACCENT.maxB)}) {
		float craftAccentShade = clamp(max(surfaceAlbedo.r, surfaceAlbedo.g) / ${f(YELLOW_ACCENT.peak)}, 0.0, 1.0);
		surfaceAlbedo = craftAccent.rgb * craftAccentShade;
	}
#endif
`;

class CraftAccentDefines extends MaterialDefines {
	CRAFTACCENT = false;
	CRAFTACCENTRED = false;
}

class CraftAccentPlugin extends MaterialPluginBase {
	private hex: string | null = null;
	private r = 0;
	private g = 0;
	private b = 0;
	private active = 0;

	/** `redTrim`: it is the white and red sheet's red that changes, not a yellow. */
	constructor(
		material: Material,
		colour: string | null,
		readonly redTrim: boolean
	) {
		super(material, NAME, 305, { CRAFTACCENT: false, CRAFTACCENTRED: false });
		this.setColour(colour);
		this._enable(true);
	}

	get colour(): string | null {
		return this.hex;
	}

	setColour(colour: string | null): void {
		const rgb = colour ? accentLinearRgb(colour) : null;
		if (!rgb) {
			this.hex = null;
			this.active = 0;
			return;
		}
		this.hex = colour!.trim().toLowerCase();
		this.r = rgb[0];
		this.g = rgb[1];
		this.b = rgb[2];
		this.active = 1;
	}

	override isCompatible(language: ShaderLanguage): boolean {
		return language === ShaderLanguage.GLSL;
	}

	override prepareDefines(defines: CraftAccentDefines): void {
		defines.CRAFTACCENT = true;
		defines.CRAFTACCENTRED = this.redTrim;
	}

	override getClassName(): string {
		return 'CraftAccentPlugin';
	}

	override getUniforms() {
		return {
			ubo: [{ name: 'craftAccent', size: 4, type: 'vec4' }],
			fragment: `#ifdef CRAFTACCENT
uniform vec4 craftAccent;
#endif`
		};
	}

	override bindForSubMesh(uniformBuffer: UniformBuffer): void {
		uniformBuffer.updateFloat4('craftAccent', this.r, this.g, this.b, this.active);
	}

	override getCustomCode(shaderType: string): { [point: string]: string } | null {
		return shaderType === 'fragment' ? { CUSTOM_FRAGMENT_BEFORE_LIGHTS: FRAGMENT } : null;
	}
}

function pluginOf(material: Material | null | undefined): CraftAccentPlugin | null {
	return (material?.pluginManager?.getPlugin(NAME) as CraftAccentPlugin | null) ?? null;
}

/** The active accent hex (`#rrggbb`) on `material`, or null when using its original paint. */
export function craftAccentOf(material: Material | null | undefined): string | null {
	return pluginOf(material)?.colour ?? null;
}

/** By its name or a copy's: another player's craft wears its own clone, `Vf1jPaint #2f6fe0` (./mp/remoteCraft dressedCopy). */
const isRedTrimPaint = (paint: Material) => paint.name.split(' ')[0] === RED_TRIM_PAINT;

function takesCraftAccent(mesh: AbstractMesh, paint: PBRMaterial): boolean {
	if (paint.needAlphaBlending() || paint.subSurface.isRefractionEnabled) return false;
	if (isRedTrimPaint(paint)) return true;
	if (paint.albedoTexture) return false;
	return isYellowAccent(paint.albedoColor) || mesh.isVerticesDataPresent(VertexBuffer.ColorKind);
}

/**
 * Recolours the Veritech's yellow painted accents, or the white and red one's red trim,
 * to `colour` (`#rrggbb`), or restores the original paint when `colour` is null. Leaves textured markings,
 * glass, and non-yellow flat paints untouched.
 */
export function accentCraft(meshes: readonly AbstractMesh[], colour: string | null): void {
	const valid = colour && accentLinearRgb(colour) ? colour : null;
	const seen = new Set<Material>();
	for (const mesh of meshes) {
		const paint = mesh.material;
		if (!(paint instanceof PBRMaterial) || seen.has(paint)) continue;
		const existing = pluginOf(paint);
		if (existing) {
			seen.add(paint);
			existing.setColour(valid);
			continue;
		}
		if (!valid || !takesCraftAccent(mesh, paint)) continue;
		seen.add(paint);
		new CraftAccentPlugin(paint, valid, isRedTrimPaint(paint));
	}
}
