// The Cyclone burnt out (#2910): its own paint gone to soot, ash and bare rust,
// drifting into one another, for hard patches read as camouflage. A plugin on the
// bike's paint and not a second one, so nothing compiles as it blows; each bike
// has a paint of its own, so the spare does not burn with the first.
import type { Material } from '@babylonjs/core/Materials/material';
import { MaterialDefines } from '@babylonjs/core/Materials/materialDefines';
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import { ShaderLanguage } from '@babylonjs/core/Materials/shaderLanguage';
import type { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer';

const NAME = 'CycloneBurn';

/** Linear colours (taste: materials, a guess, Taste.md): most of it soot, ash over that, rust showing through. */
export const BURNT = {
	soot: [0.022, 0.02, 0.019],
	ash: [0.1, 0.093, 0.086],
	rust: [0.15, 0.055, 0.022],
	/** Patches a metre. */
	patch: 13,
	/** How much of the paint's own light and dark still shows. */
	paint: 0.07
} as const;

const vec = (c: readonly number[]) => `vec3(${c.map((v) => v.toFixed(3)).join(', ')})`;

class CycloneBurnDefines extends MaterialDefines {
	CYCLONEBURN = false;
}

export class CycloneBurnPlugin extends MaterialPluginBase {
	/** 0 its own paint, 1 burnt out. */
	burnt = 0;

	constructor(material: Material) {
		// Before the cel bands (310), which light whatever paint this leaves.
		super(material, NAME, 300, { CYCLONEBURN: false });
		this._enable(true);
	}

	override isCompatible(language: ShaderLanguage): boolean {
		return language === ShaderLanguage.GLSL;
	}

	override prepareDefines(defines: CycloneBurnDefines): void {
		defines.CYCLONEBURN = true;
	}

	override getClassName(): string {
		return 'CycloneBurnPlugin';
	}

	override getUniforms() {
		return {
			ubo: [{ name: 'cycloneBurnt', size: 1, type: 'float' }],
			fragment: '#ifdef CYCLONEBURN\nuniform float cycloneBurnt;\n#endif'
		};
	}

	override bindForSubMesh(uniformBuffer: UniformBuffer): void {
		uniformBuffer.updateFloat('cycloneBurnt', this.burnt);
	}

	override getCustomCode(shaderType: string): { [point: string]: string } | null {
		if (shaderType !== 'fragment') return null;
		return {
			CUSTOM_FRAGMENT_DEFINITIONS: /* glsl */ `
#ifdef CYCLONEBURN
float burnHash(vec3 p) {
	p = fract(p * 0.3183 + vec3(0.11, 0.17, 0.13));
	p *= 17.0;
	return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float burnNoise(vec3 p) {
	vec3 i = floor(p);
	vec3 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(
		mix(mix(burnHash(i), burnHash(i + vec3(1.0, 0.0, 0.0)), f.x),
			mix(burnHash(i + vec3(0.0, 1.0, 0.0)), burnHash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
		mix(mix(burnHash(i + vec3(0.0, 0.0, 1.0)), burnHash(i + vec3(1.0, 0.0, 1.0)), f.x),
			mix(burnHash(i + vec3(0.0, 1.0, 1.0)), burnHash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
		f.z);
}
#endif
`,
			CUSTOM_FRAGMENT_BEFORE_LIGHTS: /* glsl */ `
#ifdef CYCLONEBURN
	if (cycloneBurnt > 0.0) {
		vec3 burnAt = vPositionW * ${BURNT.patch.toFixed(1)};
		float burnA = burnNoise(burnAt) * 0.65 + burnNoise(burnAt * 2.7) * 0.35;
		float burnR = burnNoise(burnAt * 0.8 + 19.0) * 0.6 + burnNoise(burnAt * 3.3 + 7.0) * 0.4;
		vec3 burnPaint = mix(${vec(BURNT.soot)}, ${vec(BURNT.ash)}, smoothstep(0.35, 0.8, burnA));
		burnPaint = mix(burnPaint, ${vec(BURNT.rust)}, smoothstep(0.62, 0.76, burnR));
		burnPaint += dot(surfaceAlbedo, vec3(0.3, 0.59, 0.11)) * ${BURNT.paint.toFixed(3)};
		surfaceAlbedo = mix(surfaceAlbedo, burnPaint, cycloneBurnt);
	}
#endif
`
		};
	}
}
