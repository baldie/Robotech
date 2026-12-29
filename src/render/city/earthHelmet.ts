/**
 * The Earth rider's helmet in dark blue and white (#3685): the black upper dome
 * turns dark blue and the red side, back and chin panels turn white, keeping the
 * baked ink outlines, panel detail, ambient shading and cel bands intact while
 * leaving the dark-red undersuit and the rest of the armour untouched.
 *
 * Shared by every view of the Earth rider's helmet:
 * - On foot (`pilotView.ts`, `earth-pilot`): `EARTH_HELMET_GLSL` in `propShader.ts`
 *   (sRGB display space).
 * - On the Cyclone (`cycloneModel.ts`, `earth-rider`) and in Cyclone armour
 *   (`randModel.ts`, `rand-cyclone`): `EarthHelmetPlugin` on `PBRMaterial`
 *   (linear space, priority 290, ahead of `CycloneBurnPlugin` 300 and `CraftCelPlugin` 310).
 */
import type { Material } from '@babylonjs/core/Materials/material';
import { MaterialDefines } from '@babylonjs/core/Materials/materialDefines';
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { ShaderLanguage } from '@babylonjs/core/Materials/shaderLanguage';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Geometry } from '@babylonjs/core/Meshes/geometry';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import { CVR3_SHELL } from '../../core/livery/livery';

const NAME = 'EarthHelmet';

/** Per-vertex attribute tagging helmet regions: 0 untouched, 1 upper dome, 2 helmet panels. */
export const EARTH_HELMET_ATTR = 'earthHelmet';

/**
 * Target sRGB colours for the Earth rider helmet (#3685; taste: materials, guess not yet seen by David):
 * - `dome`: deep navy-cobalt so the upper dome stays unmistakably dark blue in both daylight and shade.
 * - `shell`: slightly cool anime white so the side and chin panels stay crisp white under Earth's warm sun.
 * - `ink`: the suit's baked outline tone (`tools/pilot/suitPaint.json` `#16181c`).
 */
export const EARTH_HELMET = {
	dome: [0.15, 0.25, 0.48],
	shell: [0.91, 0.93, 0.96],
	ink: [0.086, 0.094, 0.11]
} as const;

/**
 * Source paint constants from `tools/pilot/suitPaint.json` (`helmetShell` `#c8322b` and `ink` `#16181c`),
 * used to linearly unmix baked red shell paint from dark ink outlines without red halos.
 */
const SOURCE_RED_R = 0.784;
const SOURCE_RED_GB = 0.182;
const SOURCE_INK_R = 0.086;
const SOURCE_INK_GB = 0.102;
const UNMIX_DET = SOURCE_RED_R * SOURCE_INK_GB - SOURCE_INK_R * SOURCE_RED_GB;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const f = (v: number) => v.toFixed(6);
const vec3 = (rgb: readonly [number, number, number]) =>
	`vec3(${rgb.map((v) => v.toFixed(3)).join(', ')})`;

/**
 * Pure TypeScript mirror of `earthHelmet()` in `EARTH_HELMET_GLSL` (sRGB 0..1).
 * `part`:
 * - `0` untouched (body, undersuit, other armour)
 * - `1` pure upper-dome UV island (`earth-pilot` / `earth-rider`)
 * - `2` helmet shell UV island (`earth-pilot` / `earth-rider`: unmixes red->white,
 *   keeps black ink outlines, and turns cool flat visor pixels dark blue)
 * - `3` Cyclone armour head joint (`rand-cyclone`: unmixes red shell->white,
 *   keeps black ink outlines, and turns the dark visor dome cleanly dark blue)
 */
export function recolorEarthHelmet(
	[r, g, b]: readonly [number, number, number],
	part: number
): [number, number, number] {
	if (part < 0.5) return [r, g, b];
	if (part < 1.5) return [...EARTH_HELMET.dome];
	const gb = 0.5 * (g + b);
	const alpha = Math.max(0, (SOURCE_INK_GB * r - SOURCE_INK_R * gb) / UNMIX_DET);
	const beta = Math.max(0, (SOURCE_RED_R * gb - SOURCE_RED_GB * r) / UNMIX_DET);
	const wr = Math.min(1, alpha * EARTH_HELMET.shell[0] + beta * EARTH_HELMET.ink[0]);
	const wg = Math.min(1, alpha * EARTH_HELMET.shell[1] + beta * EARTH_HELMET.ink[1]);
	const wb = Math.min(1, alpha * EARTH_HELMET.shell[2] + beta * EARTH_HELMET.ink[2]);
	const mx = Math.max(r, g, b);
	if (part > 2.5) {
		// On rand-cyclone's head joint, visor pixels are near-neutral dark (r - g <= 0.025, max in 0.10..0.24),
		// while shell ink keeps r > g + 0.03 and deepest outline strokes stay under 0.095.
		const nonRed = clamp01((0.035 - (r - g)) / 0.02);
		const visor = nonRed * clamp01((0.26 - mx) / 0.06) * clamp01((mx - 0.09) / 0.025);
		return [
			wr + (EARTH_HELMET.dome[0] - wr) * visor,
			wg + (EARTH_HELMET.dome[1] - wg) * visor,
			wb + (EARTH_HELMET.dome[2] - wb) * visor
		];
	}
	const cool = clamp01((b - r - 0.008) / 0.016);
	const dark = clamp01((0.24 - mx) / 0.06);
	const dome = cool * dark;
	return [
		wr + (EARTH_HELMET.dome[0] - wr) * dome,
		wg + (EARTH_HELMET.dome[1] - wg) * dome,
		wb + (EARTH_HELMET.dome[2] - wb) * dome
	];
}

/** Shared GLSL helper (sRGB 0..1) used by both `propShader.ts` and `EarthHelmetPlugin`. */
export const EARTH_HELMET_GLSL = /* glsl */ `
vec3 earthHelmet(vec3 c, float part) {
	if (part < 0.5) return c;
	if (part < 1.5) return ${vec3(EARTH_HELMET.dome)};
	float gb = 0.5 * (c.g + c.b);
	float alpha = max(0.0, (${f(SOURCE_INK_GB)} * c.r - ${f(SOURCE_INK_R)} * gb) / ${f(UNMIX_DET)});
	float beta = max(0.0, (${f(SOURCE_RED_R)} * gb - ${f(SOURCE_RED_GB)} * c.r) / ${f(UNMIX_DET)});
	vec3 shell = min(vec3(1.0), alpha * ${vec3(EARTH_HELMET.shell)} + beta * ${vec3(EARTH_HELMET.ink)});
	float mx = max(c.r, max(c.g, c.b));
	if (part > 2.5) {
		float nonRed = clamp((0.035 - (c.r - c.g)) / 0.02, 0.0, 1.0);
		float visor = nonRed * clamp((0.26 - mx) / 0.06, 0.0, 1.0) * clamp((mx - 0.09) / 0.025, 0.0, 1.0);
		return mix(shell, ${vec3(EARTH_HELMET.dome)}, visor);
	}
	float cool = clamp((c.b - c.r - 0.008) / 0.016, 0.0, 1.0);
	float dark = clamp((0.24 - mx) / 0.06, 0.0, 1.0);
	return mix(shell, ${vec3(EARTH_HELMET.dome)}, cool * dark);
}
`;

/**
 * Classifies every vertex of the Earth CVR-3 suit (`earth-pilot` and `earth-rider`)
 * from its UV islands inside `CVR3_SHELL`:
 * - `0` outside the helmet square (suit, armour, visor-unrelated lids)
 * - `1` pure upper-dome UV islands (avoids any WebP gutter bleed on dome rims)
 * - `2` helmet shell islands (including the back plate that carries the upper-back dome wedge)
 */
export function earthHelmetParts(uvs: ArrayLike<number>, indices: ArrayLike<number>): Float32Array {
	const count = uvs.length / 2;
	const out = new Float32Array(count);
	const inHelmet = new Uint8Array(count);
	for (let v = 0; v < count; v++) {
		const u = uvs[v * 2]!;
		const vv = uvs[v * 2 + 1]!;
		if (u >= CVR3_SHELL.u0 && u <= CVR3_SHELL.u1 && vv >= CVR3_SHELL.v0 && vv <= CVR3_SHELL.v1)
			inHelmet[v] = 1;
	}
	const parent = Int32Array.from({ length: count }, (_, i) => i);
	const find = (i: number): number => {
		while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!;
		return i;
	};
	const union = (a: number, b: number) => {
		const ra = find(a);
		const rb = find(b);
		if (ra !== rb) parent[ra] = rb;
	};
	for (let t = 0; t < indices.length; t += 3) {
		const a = indices[t]!;
		const b = indices[t + 1]!;
		const c = indices[t + 2]!;
		if (inHelmet[a] && inHelmet[b] && inHelmet[c]) {
			union(a, b);
			union(b, c);
		}
	}
	const boxes = new Map<number, { u1: number; v0: number; v1: number }>();
	for (let v = 0; v < count; v++) {
		if (!inHelmet[v]) continue;
		const r = find(v);
		let box = boxes.get(r);
		if (!box) boxes.set(r, (box = { u1: 0, v0: 1, v1: 0 }));
		const u = uvs[v * 2]!;
		const vv = uvs[v * 2 + 1]!;
		if (u > box.u1) box.u1 = u;
		if (vv < box.v0) box.v0 = vv;
		if (vv > box.v1) box.v1 = vv;
	}
	for (let v = 0; v < count; v++) {
		if (!inHelmet[v]) continue;
		const box = boxes.get(find(v))!;
		// The four dome islands (left/right sides, top, front) span v < 0.80 to v > 0.99 within u < 0.32.
		out[v] = box.v1 > 0.99 && box.v0 < 0.8 && box.u1 < 0.32 ? 1 : 2;
	}
	return out;
}

/**
 * Classifies every vertex of an armoured rider mesh (`rand-cyclone`) by dominant bone:
 * `3` on the `head` joint, `0` everywhere else (keeping red leg/knee plates intact).
 */
export function headJointParts(
	joints: ArrayLike<number>,
	weights: ArrayLike<number>,
	headBoneIndex: number
): Float32Array {
	const count = joints.length / 4;
	const out = new Float32Array(count);
	for (let v = 0; v < count; v++) {
		let best = 0;
		for (let k = 1; k < 4; k++) if (weights[v * 4 + k]! > weights[v * 4 + best]!) best = k;
		if (joints[v * 4 + best] === headBoneIndex) out[v] = 3;
	}
	return out;
}

class EarthHelmetDefines extends MaterialDefines {
	EARTHHELMET = false;
}

/** PBRMaterial plugin applying `earthHelmet` in sRGB before burn (300) and cel bands (310). */
export class EarthHelmetPlugin extends MaterialPluginBase {
	constructor(material: Material) {
		super(material, NAME, 290, { EARTHHELMET: false });
		this._enable(true);
	}

	override isCompatible(language: ShaderLanguage): boolean {
		return language === ShaderLanguage.GLSL;
	}

	override prepareDefines(defines: EarthHelmetDefines, _: Scene, mesh: AbstractMesh): void {
		defines.EARTHHELMET = mesh.isVerticesDataPresent(EARTH_HELMET_ATTR);
	}

	override getClassName(): string {
		return 'EarthHelmetPlugin';
	}

	override getAttributes(attributes: string[], _: Scene, mesh: AbstractMesh): void {
		if (mesh.isVerticesDataPresent(EARTH_HELMET_ATTR)) attributes.push(EARTH_HELMET_ATTR);
	}

	override getCustomCode(shaderType: string): { [point: string]: string } | null {
		if (shaderType === 'vertex')
			return {
				CUSTOM_VERTEX_DEFINITIONS: /* glsl */ `
#ifdef EARTHHELMET
attribute float ${EARTH_HELMET_ATTR};
varying float vEarthHelmet;
#endif
`,
				CUSTOM_VERTEX_MAIN_END: /* glsl */ `
#ifdef EARTHHELMET
	vEarthHelmet = ${EARTH_HELMET_ATTR};
#endif
`
			};
		return {
			CUSTOM_FRAGMENT_DEFINITIONS: /* glsl */ `
#ifdef EARTHHELMET
varying float vEarthHelmet;
vec3 helmetToSrgb(vec3 lin) {
	vec3 c = max(lin, vec3(0.0));
	vec3 lo = c * 12.92;
	vec3 hi = 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055;
	return mix(lo, hi, step(vec3(0.0031308), c));
}
vec3 helmetToLinear(vec3 srgb) {
	vec3 c = clamp(srgb, 0.0, 1.0);
	vec3 lo = c / 12.92;
	vec3 hi = pow((c + 0.055) / 1.055, vec3(2.4));
	return mix(lo, hi, step(vec3(0.04045), c));
}
${EARTH_HELMET_GLSL}
#endif
`,
			CUSTOM_FRAGMENT_BEFORE_LIGHTS: /* glsl */ `
#ifdef EARTHHELMET
	if (vEarthHelmet > 0.5) {
		surfaceAlbedo = helmetToLinear(earthHelmet(helmetToSrgb(surfaceAlbedo), vEarthHelmet));
	}
#endif
`
		};
	}
}

/** Attaches `EarthHelmetPlugin` once per material. */
export function earthHelmetOf(material: Material): EarthHelmetPlugin {
	const has = material.pluginManager?.getPlugin(NAME) as EarthHelmetPlugin | null | undefined;
	return has ?? new EarthHelmetPlugin(material);
}

const tagged = new WeakSet<Geometry>();

/**
 * Tags helmet vertices and attaches `EarthHelmetPlugin` on PBR meshes of the Earth rider
 * (`mode: 'cvr3'`) or the transformed Cyclone armour (`mode: 'head'`). Safe across clones
 * sharing geometry or materials.
 */
export function dressEarthHelmet(meshes: readonly AbstractMesh[], mode: 'cvr3' | 'head'): void {
	for (const abstract of meshes) {
		const mesh = abstract as Mesh;
		if (!(mesh.material instanceof PBRMaterial)) continue;
		const geometry = mesh.geometry;
		if (geometry && !tagged.has(geometry)) {
			if (mode === 'cvr3') {
				const uvs = mesh.getVerticesData('uv');
				const indices = mesh.getIndices();
				if (uvs && indices) {
					mesh.setVerticesData(EARTH_HELMET_ATTR, earthHelmetParts(uvs, indices), false, 1);
					tagged.add(geometry);
				}
			} else {
				const head = mesh.skeleton?.bones.find(
					(b) => (b.getTransformNode()?.name ?? b.name) === 'head'
				);
				const joints = mesh.getVerticesData('matricesIndices');
				const weights = mesh.getVerticesData('matricesWeights');
				if (head && joints && weights) {
					mesh.setVerticesData(
						EARTH_HELMET_ATTR,
						headJointParts(joints, weights, head.getIndex()),
						false,
						1
					);
					tagged.add(geometry);
				}
			}
		}
		if (mesh.isVerticesDataPresent(EARTH_HELMET_ATTR)) earthHelmetOf(mesh.material);
	}
}
