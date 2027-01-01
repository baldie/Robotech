/**
 * The black and purple Royal Command Battloid's paint (#4359): Sera's own sheet, recoloured
 * as it is drawn. So the third one adds no picture to the download, and none to what the
 * graphics card holds.
 *
 * A plugin on the shell's PBR paint that runs before the light falls on it, and so before
 * the cel bands (../craftCel): her navy goes near-black, her pink purple, each as light or
 * dark as it is there, so its wear, its seams and its shade stay. What is neither (steel,
 * the insides of its joints) is as she has it. `blackIn` is the same sum for the tests.
 *
 * David: "maybe black and purple". Every shade is the builder's guess (taste:materials).
 */
import type { Material } from '@babylonjs/core/Materials/material';
import { MaterialDefines } from '@babylonjs/core/Materials/materialDefines';
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import { ShaderLanguage } from '@babylonjs/core/Materials/shaderLanguage';

const NAME = 'RoyalBlack';

type Rgb = readonly [number, number, number];

/** All of it linear light, 0 to 1. */
export const ROYAL_BLACK = {
	/** How far her pink's red stands over its next channel, as a share: where it begins to count, and where all of it does. */
	pink: [0.1, 0.34],
	/** ...and her navy's blue over its green. */
	navy: [0.15, 0.5],
	/** Her pink is this red at its plainest, and there the purple is this. */
	red: 0.8,
	purple: [0.44, 0.11, 0.66],
	/** Her navy is this many times as light with its blue gone, and never darker than this: black, but not so black its shape is lost at dusk. */
	keeps: 1.05,
	floor: 0.028,
	tint: [0.94, 0.94, 1.16]
} as const;

const ramp = (from: number, to: number, v: number) => {
	const k = Math.min(1, Math.max(0, (v - from) / (to - from)));
	return k * k * (3 - 2 * k);
};

/** What a colour of her sheet becomes. `FRAGMENT` is the same sum in the shader. */
export function blackIn([r, g, b]: Rgb): [number, number, number] {
	const { pink, navy, red, purple, keeps, floor, tint } = ROYAL_BLACK;
	const pinks = ramp(...pink, (r - Math.max(g, b)) / Math.max(r, 1e-4));
	const navies = ramp(...navy, (b - g) / Math.max(b, 1e-4));
	const dark = floor + keeps * (0.2126 * r + 0.7152 * g + 0.0722 * b);
	return [0, 1, 2].map((k) => {
		const was = [r, g, b][k]!;
		const body = was + (dark * tint[k]! - was) * navies;
		return body + ((purple[k]! * r) / red - body) * pinks;
	}) as [number, number, number];
}

const f = (v: number) => v.toFixed(4);
const vec = (v: Rgb) => `vec3(${v.map(f).join(', ')})`;
const FRAGMENT = /* glsl */ `
#ifdef ROYALBLACK
	{
		vec3 hers = surfaceAlbedo;
		float pinks = smoothstep(${ROYAL_BLACK.pink.map(f).join(', ')}, (hers.r - max(hers.g, hers.b)) / max(hers.r, 0.0001));
		float navies = smoothstep(${ROYAL_BLACK.navy.map(f).join(', ')}, (hers.b - hers.g) / max(hers.b, 0.0001));
		float dark = ${f(ROYAL_BLACK.floor)} + ${f(ROYAL_BLACK.keeps)} * dot(hers, vec3(0.2126, 0.7152, 0.0722));
		surfaceAlbedo = mix(mix(hers, dark * ${vec(ROYAL_BLACK.tint)}, navies), ${vec(ROYAL_BLACK.purple)} * hers.r / ${f(ROYAL_BLACK.red)}, pinks);
	}
#endif
`;

class RoyalBlackDefines extends MaterialDefines {
	ROYALBLACK = false;
}

class RoyalBlackPlugin extends MaterialPluginBase {
	constructor(material: Material) {
		super(material, NAME, 305, { ROYALBLACK: false });
		this._enable(true);
	}

	override isCompatible(language: ShaderLanguage): boolean {
		return language === ShaderLanguage.GLSL;
	}

	override prepareDefines(defines: RoyalBlackDefines): void {
		defines.ROYALBLACK = true;
	}

	override getClassName(): string {
		return 'RoyalBlackPlugin';
	}

	override getCustomCode(shaderType: string): { [point: string]: string } | null {
		return shaderType === 'fragment' ? { CUSTOM_FRAGMENT_BEFORE_LIGHTS: FRAGMENT } : null;
	}
}

/** Whether a paint is hers made black. */
export const isRoyalBlack = (material: Material | null | undefined): boolean =>
	!!material?.pluginManager?.getPlugin(NAME);

/** Makes `paint`, one with her sheet on it, black and purple: once, however often it is asked. */
export function royalBlack(paint: Material): void {
	if (!isRoyalBlack(paint)) new RoyalBlackPlugin(paint);
}
