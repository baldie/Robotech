/**
 * Pale blue-green paint for the Cyclone and its armour (#3408), matching the
 * Earth rider's lower body (`#bcdce4` in `tools/pilot/suitPaint.json`, #3401):
 * - On `cyclone.glb`: only the teal panels in the `Fairing` UV quadrant turn
 *   pale blue-green, preserving subtle panel wear and leaving tyres, dark
 *   panels, bare metal and lamps untouched (ridden, parked, old armour form,
 *   and burnt-out wrecks).
 * - On `rand-cyclone`: armour plates (`BLUE`, `SKY`) turn the same pale
 *   blue-green, forearms/engines/pipes (`LAVENDER`) turn neutral light grey,
 *   sloped chest plates (`ICE`) and thighs (`WHITE`) turn near-white, the tan
 *   block behind the head (`TAN`) turns dark grey, and blue-black darks
 *   (`RUBBER`, `GUNMETAL`, `SUIT`) neutralize, while red kneecaps, yellow
 *   lamps/marks, the steel blade, the dark-brown gun panel and the `head` joint
 *   (handled by `EarthHelmetPlugin`, #3685) stay intact.
 *
 * Implemented as a `PBRMaterial` plugin at priority 280, ahead of
 * `EarthHelmetPlugin` (290), `CycloneBurnPlugin` (300) and `CraftCelPlugin`
 * (310), so burnt-out wrecks still burn over the paint and cel shading bands it
 * identically to the rider.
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

const NAME = 'CyclonePaint';

/**
 * Per-vertex mode attribute:
 * - `0` untouched (non-Fairing quadrants on the bike; `head` joint on the armour)
 * - `1` Cyclone `Fairing` quadrant (`u < 0.5 && v < 0.5`)
 * - `2` armour `chest` (`BLUE`, `ICE`, `YELLOW`, darks)
 * - `3` armour `upper_leg_L/R` (`WHITE` thighs, `BLUE` side guards, darks)
 * - `4` armour main plates (`hips`, `spine`, `neck`, `upper_arm_*`, `kneecap_*`, `lower_leg_*`, `foot_*`)
 * - `5` armour `lower_arm_L`, `hand_L`, `hand_R` (`LAVENDER`, `BLUE`, `PANEL`, darks)
 * - `6` armour `lower_arm_R` (`LAVENDER`, `STEEL` blade untouched, darks)
 * - `7` armour `pack` and `pipe_*` (`LAVENDER`, `TAN` block behind head, border `BLUE`, darks)
 */
export const CYCLONE_PAINT_ATTR = 'cyclonePaint';

/** Target sRGB colours (0..1) for the Cyclone and pale armour (#3408; matched to #3401 `lowerBody`). */
export const CYCLONE_PAINT = {
	/** Pale blue-green matching `tools/pilot/suitPaint.json` `lowerBody` (`#bcdce4`). */
	plate: [188 / 255, 220 / 255, 228 / 255],
	/** Neutral light grey for forearms, engines and pipes (`#b6bec0`). */
	lightGrey: [182 / 255, 190 / 255, 192 / 255],
	/** Near-white for sloped chest plates (`#deeeeb`). */
	ice: [222 / 255, 238 / 255, 235 / 255],
	/** Near-white for thighs (`#eef1eb`). */
	white: [238 / 255, 241 / 255, 235 / 255],
	/** Dark grey for the block behind the head (`#3e4146`). */
	behindHead: [62 / 255, 65 / 255, 70 / 255],
	/** Neutral seam ink matching the Earth rider (`#16181c`). */
	ink: [22 / 255, 24 / 255, 28 / 255]
} as const;

/** Source sRGB paints from `tools/assets/blender/rand_cyclone.py`, used to preserve AO and ridge wear. */
const SRC = {
	blue: [110 / 255, 124 / 255, 184 / 255],
	sky: [174 / 255, 197 / 255, 241 / 255],
	lavender: [187 / 255, 195 / 255, 228 / 255],
	ice: [179 / 255, 202 / 255, 222 / 255],
	white: [234 / 255, 238 / 255, 252 / 255],
	tan: [215 / 255, 192 / 255, 169 / 255]
} as const;

/** Median sRGB luma of the teal panels in `cyclone.glb`'s `Fairing` quadrant. */
const FAIRING_TEAL_LUMA = 0.357;

type Rgb = readonly [number, number, number];

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smoothstep = (e0: number, e1: number, x: number) => {
	const t = clamp01((x - e0) / (e1 - e0));
	return t * t * (3 - 2 * t);
};
const mix3 = (a: Rgb, b: Rgb, t: number): [number, number, number] => [
	a[0] + (b[0] - a[0]) * t,
	a[1] + (b[1] - a[1]) * t,
	a[2] + (b[2] - a[2]) * t
];
const vec3 = (rgb: Rgb) => `vec3(${rgb.map((v) => v.toFixed(4)).join(', ')})`;

function remapFrom(c: Rgb, src: Rgb, dst: Rgb): [number, number, number] {
	const srcDot = src[0] * src[0] + src[1] * src[1] + src[2] * src[2];
	const lit = (c[0] * src[0] + c[1] * src[1] + c[2] * src[2]) / srcDot;
	const mx = Math.max(c[0], c[1], c[2]);
	const ink = smoothstep(0.18, 0.1, mx);
	const out: [number, number, number] = [
		Math.min(1, dst[0] * lit),
		Math.min(1, dst[1] * lit),
		Math.min(1, dst[2] * lit)
	];
	const k = mx / 0.11;
	return mix3(
		out,
		[CYCLONE_PAINT.ink[0] * k, CYCLONE_PAINT.ink[1] * k, CYCLONE_PAINT.ink[2] * k],
		ink
	);
}

function neutralizeDark(c: Rgb): [number, number, number] {
	const luma = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
	return mix3(c, [luma * 0.96, luma * 0.99, luma * 1.05], 0.85);
}

/**
 * Pure TypeScript mirror of `cyclonePaintColor()` in `CYCLONE_PAINT_GLSL` (sRGB 0..1).
 * `mode` is the per-vertex tag produced by `cycloneFairingParts` or `randArmourParts`.
 */
export function recolorCyclonePaint(c: Rgb, mode: number): [number, number, number] {
	if (mode < 0.5) return [c[0], c[1], c[2]];
	const [r, g, b] = c;
	const mx = Math.max(r, g, b);

	// Mode 1: Cyclone Fairing quadrant — teal panels to pale blue-green.
	if (mode < 1.5) {
		const denom = Math.max(mx, 0.001);
		const satB = (b - r) / denom;
		const satG = (g - r) / denom;
		const teal =
			smoothstep(0.22, 0.38, satB) *
			smoothstep(0.12, 0.26, satG) *
			smoothstep(-0.08, 0.02, b - g) *
			smoothstep(0.1, 0.18, b - r) *
			smoothstep(0.22, 0.3, mx);
		if (teal <= 0.001) return [r, g, b];
		const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
		const shade = Math.min(1.12, Math.max(0.55, 0.38 + 0.62 * (luma / FAIRING_TEAL_LUMA)));
		return mix3(
			c,
			[
				CYCLONE_PAINT.plate[0] * shade,
				CYCLONE_PAINT.plate[1] * shade,
				CYCLONE_PAINT.plate[2] * shade
			],
			teal
		);
	}

	const bSafe = Math.max(b, 0.001);
	const rb = r / bSafe;
	const gb = g / bSafe;
	const dark = neutralizeDark(c);

	// Mode 7: back pack (`LAVENDER` engines/pipes, `TAN` block behind head, border `BLUE`, darks).
	if (mode > 6.5) {
		const isTan = smoothstep(0.02, 0.06, r - b) * smoothstep(0.22, 0.35, mx);
		if (isTan > 0.01) {
			return mix3(dark, remapFrom(c, SRC.tan, CYCLONE_PAINT.behindHead), isTan);
		}
		const isLight = smoothstep(0.35, 0.48, mx);
		const isBlue = smoothstep(0.75, 0.65, rb) * smoothstep(0.3, 0.42, b);
		const col = mix3(
			remapFrom(c, SRC.lavender, CYCLONE_PAINT.lightGrey),
			remapFrom(c, SRC.blue, CYCLONE_PAINT.plate),
			isBlue
		);
		return mix3(dark, col, Math.max(isLight, isBlue));
	}

	// Mode 6: right forearm (`LAVENDER` forearm, `STEEL` blade untouched, darks).
	if (mode > 5.5) {
		const isSteel = smoothstep(0.9, 0.94, gb) * smoothstep(0.5, 0.65, mx);
		const isLight = smoothstep(0.35, 0.48, mx);
		const col = mix3(dark, remapFrom(c, SRC.lavender, CYCLONE_PAINT.lightGrey), isLight);
		return mix3(col, c, isSteel);
	}

	// Mode 5: left forearm and hands (`LAVENDER`, `BLUE` cuff plate, dark-brown gun `PANEL` untouched, darks).
	if (mode > 4.5) {
		const isPanel = smoothstep(0.03, 0.08, r - g) * smoothstep(0.04, 0.1, r - b);
		const isLight = smoothstep(0.35, 0.48, mx);
		const isBlue = smoothstep(0.74, 0.64, rb) * smoothstep(0.3, 0.42, b);
		const col = mix3(
			remapFrom(c, SRC.lavender, CYCLONE_PAINT.lightGrey),
			remapFrom(c, SRC.blue, CYCLONE_PAINT.plate),
			isBlue
		);
		return mix3(mix3(dark, col, Math.max(isLight, isBlue)), c, isPanel);
	}

	// Keep red kneecaps and yellow lamps/shoulder marks untouched on modes 2, 3, 4.
	const isRed = smoothstep(0.06, 0.14, r - g) * smoothstep(0.07, 0.15, r - b);
	const isYellow = smoothstep(0.08, 0.16, r - b) * smoothstep(0.08, 0.16, g - b);
	const keepWarm = Math.max(isRed, isYellow);

	// Mode 4: main armour plates (`BLUE`, `SKY` upper arms, `RED`, `YELLOW`, darks).
	if (mode > 3.5) {
		const isSky = smoothstep(0.73, 0.79, gb) * smoothstep(0.45, 0.58, b);
		const isBlue = smoothstep(0.26, 0.38, b) * smoothstep(0.08, 0.16, b - r);
		const plate = mix3(
			remapFrom(c, SRC.blue, CYCLONE_PAINT.plate),
			remapFrom(c, SRC.sky, CYCLONE_PAINT.plate),
			isSky
		);
		return mix3(mix3(dark, plate, Math.max(isBlue, isSky)), c, keepWarm);
	}

	// Mode 3: thighs (`WHITE` thighs, `BLUE` side guards, darks).
	if (mode > 2.5) {
		const isWhite = smoothstep(0.76, 0.86, rb) * smoothstep(0.45, 0.58, mx);
		const isBlue = smoothstep(0.26, 0.38, b) * smoothstep(0.08, 0.16, b - r) * (1 - isWhite);
		const col = mix3(dark, remapFrom(c, SRC.blue, CYCLONE_PAINT.plate), isBlue);
		return mix3(mix3(col, remapFrom(c, SRC.white, CYCLONE_PAINT.white), isWhite), c, keepWarm);
	}

	// Mode 2: chest (`BLUE`, `ICE` sloped chest plates, `YELLOW`, darks).
	const isIce = smoothstep(0.81, 0.88, gb) * smoothstep(0.42, 0.55, mx);
	const isBlue = smoothstep(0.26, 0.38, b) * smoothstep(0.08, 0.16, b - r) * (1 - isIce);
	const col = mix3(dark, remapFrom(c, SRC.blue, CYCLONE_PAINT.plate), isBlue);
	return mix3(mix3(col, remapFrom(c, SRC.ice, CYCLONE_PAINT.ice), isIce), c, keepWarm);
}

/** Shared GLSL helper (sRGB 0..1) mirroring `recolorCyclonePaint`. */
export const CYCLONE_PAINT_GLSL = /* glsl */ `
vec3 cycloneRemap(vec3 c, vec3 src, vec3 dst) {
	float lit = dot(c, src) / dot(src, src);
	float mx = max(c.r, max(c.g, c.b));
	float ink = smoothstep(0.18, 0.10, mx);
	vec3 outC = min(vec3(1.0), dst * lit);
	return mix(outC, ${vec3(CYCLONE_PAINT.ink)} * (mx / 0.11), ink);
}

vec3 cycloneNeutralDark(vec3 c) {
	float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
	return mix(c, vec3(luma * 0.96, luma * 0.99, luma * 1.05), 0.85);
}

vec3 cyclonePaintColor(vec3 c, float mode) {
	if (mode < 0.5) return c;
	float mx = max(c.r, max(c.g, c.b));

	if (mode < 1.5) {
		float denom = max(mx, 0.001);
		float satB = (c.b - c.r) / denom;
		float satG = (c.g - c.r) / denom;
		float teal =
			smoothstep(0.22, 0.38, satB) *
			smoothstep(0.12, 0.26, satG) *
			smoothstep(-0.08, 0.02, c.b - c.g) *
			smoothstep(0.10, 0.18, c.b - c.r) *
			smoothstep(0.22, 0.30, mx);
		if (teal <= 0.001) return c;
		float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
		float shade = clamp(0.38 + 0.62 * (luma / ${FAIRING_TEAL_LUMA.toFixed(3)}), 0.55, 1.12);
		return mix(c, ${vec3(CYCLONE_PAINT.plate)} * shade, teal);
	}

	float bSafe = max(c.b, 0.001);
	float rb = c.r / bSafe;
	float gb = c.g / bSafe;
	vec3 dark = cycloneNeutralDark(c);

	if (mode > 6.5) {
		float isTan = smoothstep(0.02, 0.06, c.r - c.b) * smoothstep(0.22, 0.35, mx);
		if (isTan > 0.01) {
			return mix(dark, cycloneRemap(c, ${vec3(SRC.tan)}, ${vec3(CYCLONE_PAINT.behindHead)}), isTan);
		}
		float isLight = smoothstep(0.35, 0.48, mx);
		float isBlue = smoothstep(0.75, 0.65, rb) * smoothstep(0.30, 0.42, c.b);
		vec3 col = mix(
			cycloneRemap(c, ${vec3(SRC.lavender)}, ${vec3(CYCLONE_PAINT.lightGrey)}),
			cycloneRemap(c, ${vec3(SRC.blue)}, ${vec3(CYCLONE_PAINT.plate)}),
			isBlue
		);
		return mix(dark, col, max(isLight, isBlue));
	}

	if (mode > 5.5) {
		float isSteel = smoothstep(0.90, 0.94, gb) * smoothstep(0.50, 0.65, mx);
		float isLight = smoothstep(0.35, 0.48, mx);
		vec3 col = mix(dark, cycloneRemap(c, ${vec3(SRC.lavender)}, ${vec3(CYCLONE_PAINT.lightGrey)}), isLight);
		return mix(col, c, isSteel);
	}

	if (mode > 4.5) {
		float isPanel = smoothstep(0.03, 0.08, c.r - c.g) * smoothstep(0.04, 0.10, c.r - c.b);
		float isLight = smoothstep(0.35, 0.48, mx);
		float isBlue = smoothstep(0.74, 0.64, rb) * smoothstep(0.30, 0.42, c.b);
		vec3 col = mix(
			cycloneRemap(c, ${vec3(SRC.lavender)}, ${vec3(CYCLONE_PAINT.lightGrey)}),
			cycloneRemap(c, ${vec3(SRC.blue)}, ${vec3(CYCLONE_PAINT.plate)}),
			isBlue
		);
		return mix(mix(dark, col, max(isLight, isBlue)), c, isPanel);
	}

	float isRed = smoothstep(0.06, 0.14, c.r - c.g) * smoothstep(0.07, 0.15, c.r - c.b);
	float isYellow = smoothstep(0.08, 0.16, c.r - c.b) * smoothstep(0.08, 0.16, c.g - c.b);
	float keepWarm = max(isRed, isYellow);

	if (mode > 3.5) {
		float isSky = smoothstep(0.73, 0.79, gb) * smoothstep(0.45, 0.58, c.b);
		float isBlue = smoothstep(0.26, 0.38, c.b) * smoothstep(0.08, 0.16, c.b - c.r);
		vec3 plate = mix(
			cycloneRemap(c, ${vec3(SRC.blue)}, ${vec3(CYCLONE_PAINT.plate)}),
			cycloneRemap(c, ${vec3(SRC.sky)}, ${vec3(CYCLONE_PAINT.plate)}),
			isSky
		);
		return mix(mix(dark, plate, max(isBlue, isSky)), c, keepWarm);
	}

	if (mode > 2.5) {
		float isWhite = smoothstep(0.76, 0.86, rb) * smoothstep(0.45, 0.58, mx);
		float isBlue = smoothstep(0.26, 0.38, c.b) * smoothstep(0.08, 0.16, c.b - c.r) * (1.0 - isWhite);
		vec3 col = mix(dark, cycloneRemap(c, ${vec3(SRC.blue)}, ${vec3(CYCLONE_PAINT.plate)}), isBlue);
		return mix(mix(col, cycloneRemap(c, ${vec3(SRC.white)}, ${vec3(CYCLONE_PAINT.white)}), isWhite), c, keepWarm);
	}

	float isIce = smoothstep(0.81, 0.88, gb) * smoothstep(0.42, 0.55, mx);
	float isBlue = smoothstep(0.26, 0.38, c.b) * smoothstep(0.08, 0.16, c.b - c.r) * (1.0 - isIce);
	vec3 col = mix(dark, cycloneRemap(c, ${vec3(SRC.blue)}, ${vec3(CYCLONE_PAINT.plate)}), isBlue);
	return mix(mix(col, cycloneRemap(c, ${vec3(SRC.ice)}, ${vec3(CYCLONE_PAINT.ice)}), isIce), c, keepWarm);
}
`;

/** Tags Cyclone vertices inside the `Fairing` atlas quadrant (`u < 0.5 && v < 0.5`) as `1`, all others `0`. */
export function cycloneFairingParts(uvs: ArrayLike<number>): Float32Array {
	const count = uvs.length / 2;
	const out = new Float32Array(count);
	for (let v = 0; v < count; v++) {
		const u = uvs[v * 2]!;
		const vv = uvs[v * 2 + 1]!;
		if (u < 0.5 && vv < 0.5) out[v] = 1;
	}
	return out;
}

/** Maps a `rand-cyclone` joint name to its paint mode (`0` for `head`, `2`..`7` for body joints). */
export function randJointMode(jointName: string): number {
	if (jointName === 'head') return 0;
	if (jointName === 'chest') return 2;
	if (jointName === 'upper_leg_L' || jointName === 'upper_leg_R') return 3;
	if (jointName === 'lower_arm_L' || jointName === 'hand_L' || jointName === 'hand_R') return 5;
	if (jointName === 'lower_arm_R') return 6;
	if (jointName === 'pack' || jointName.startsWith('pipe_')) return 7;
	return 4;
}

/** Tags every vertex of `rand-cyclone` by its dominant bone's paint mode. */
export function randArmourParts(
	joints: ArrayLike<number>,
	weights: ArrayLike<number>,
	boneModes: ReadonlyMap<number, number>
): Float32Array {
	const count = joints.length / 4;
	const out = new Float32Array(count);
	for (let v = 0; v < count; v++) {
		let best = 0;
		for (let k = 1; k < 4; k++) if (weights[v * 4 + k]! > weights[v * 4 + best]!) best = k;
		out[v] = boneModes.get(joints[v * 4 + best]!) ?? 0;
	}
	return out;
}

class CyclonePaintDefines extends MaterialDefines {
	CYCLONEPAINT = false;
}

/** PBRMaterial plugin applying `cyclonePaintColor` in sRGB ahead of helmet (290), burn (300) and cel (310). */
export class CyclonePaintPlugin extends MaterialPluginBase {
	constructor(material: Material) {
		super(material, NAME, 280, { CYCLONEPAINT: false });
		this._enable(true);
	}

	override isCompatible(language: ShaderLanguage): boolean {
		return language === ShaderLanguage.GLSL;
	}

	override prepareDefines(defines: CyclonePaintDefines, _: Scene, mesh: AbstractMesh): void {
		defines.CYCLONEPAINT = mesh.isVerticesDataPresent(CYCLONE_PAINT_ATTR);
	}

	override getClassName(): string {
		return 'CyclonePaintPlugin';
	}

	override getAttributes(attributes: string[], _: Scene, mesh: AbstractMesh): void {
		if (mesh.isVerticesDataPresent(CYCLONE_PAINT_ATTR)) attributes.push(CYCLONE_PAINT_ATTR);
	}

	override getCustomCode(shaderType: string): { [point: string]: string } | null {
		if (shaderType === 'vertex')
			return {
				CUSTOM_VERTEX_DEFINITIONS: /* glsl */ `
#ifdef CYCLONEPAINT
attribute float ${CYCLONE_PAINT_ATTR};
varying float vCyclonePaint;
#endif
`,
				CUSTOM_VERTEX_MAIN_END: /* glsl */ `
#ifdef CYCLONEPAINT
	vCyclonePaint = ${CYCLONE_PAINT_ATTR};
#endif
`
			};
		return {
			CUSTOM_FRAGMENT_DEFINITIONS: /* glsl */ `
#ifdef CYCLONEPAINT
varying float vCyclonePaint;
vec3 cycloneToSrgb(vec3 lin) {
	vec3 c = max(lin, vec3(0.0));
	vec3 lo = c * 12.92;
	vec3 hi = 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055;
	return mix(lo, hi, step(vec3(0.0031308), c));
}
vec3 cycloneToLinear(vec3 srgb) {
	vec3 c = clamp(srgb, 0.0, 1.0);
	vec3 lo = c / 12.92;
	vec3 hi = pow((c + 0.055) / 1.055, vec3(2.4));
	return mix(lo, hi, step(vec3(0.04045), c));
}
${CYCLONE_PAINT_GLSL}
#endif
`,
			CUSTOM_FRAGMENT_BEFORE_LIGHTS: /* glsl */ `
#ifdef CYCLONEPAINT
	if (vCyclonePaint > 0.5) {
		surfaceAlbedo = cycloneToLinear(cyclonePaintColor(cycloneToSrgb(surfaceAlbedo), vCyclonePaint));
	}
#endif
`
		};
	}
}

/** Attaches `CyclonePaintPlugin` once per material. */
export function cyclonePaintOf(material: Material): CyclonePaintPlugin {
	const has = material.pluginManager?.getPlugin(NAME) as CyclonePaintPlugin | null | undefined;
	return has ?? new CyclonePaintPlugin(material);
}

const tagged = new WeakSet<Geometry>();

/**
 * Tags vertices and attaches `CyclonePaintPlugin` on PBR meshes of the Cyclone
 * (`mode: 'cyclone'`) or its armour (`mode: 'rand'`). Safe across clones sharing
 * geometry or materials.
 */
export function dressCyclonePaint(meshes: readonly AbstractMesh[], mode: 'cyclone' | 'rand'): void {
	for (const abstract of meshes) {
		const mesh = abstract as Mesh;
		if (!(mesh.material instanceof PBRMaterial)) continue;
		const geometry = mesh.geometry;
		if (geometry && !tagged.has(geometry)) {
			if (mode === 'cyclone') {
				const uvs = mesh.getVerticesData('uv');
				if (uvs) {
					mesh.setVerticesData(CYCLONE_PAINT_ATTR, cycloneFairingParts(uvs), false, 1);
					tagged.add(geometry);
				}
			} else {
				const joints = mesh.getVerticesData('matricesIndices');
				const weights = mesh.getVerticesData('matricesWeights');
				const bones = mesh.skeleton?.bones;
				if (bones && joints && weights) {
					const modes = new Map<number, number>();
					for (const b of bones)
						modes.set(b.getIndex(), randJointMode(b.getTransformNode()?.name ?? b.name));
					mesh.setVerticesData(
						CYCLONE_PAINT_ATTR,
						randArmourParts(joints, weights, modes),
						false,
						1
					);
					tagged.add(geometry);
				}
			}
		}
		if (mesh.isVerticesDataPresent(CYCLONE_PAINT_ATTR)) cyclonePaintOf(mesh.material);
	}
}
