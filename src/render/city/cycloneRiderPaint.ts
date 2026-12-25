// The Cyclone's rider in the Earth pilot's colours (#2910): the maker's blues
// turned as tools/pilot/cvr3.ts turns them for the pilot on foot (#2911), the
// helmet's shell red and the knees the armour's green, so getting on changes
// nobody's paint, and it is nobody in particular. Done as the rider is drawn, so
// the file both are made from stays the maker's own.
import type { Material } from '@babylonjs/core/Materials/material';
import { MaterialDefines } from '@babylonjs/core/Materials/materialDefines';
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import { ShaderLanguage } from '@babylonjs/core/Materials/shaderLanguage';

const NAME = 'CycloneRiderPaint';

class CycloneRiderPaintDefines extends MaterialDefines {
	CYCLONERIDER = false;
}

export class CycloneRiderPaintPlugin extends MaterialPluginBase {
	constructor(material: Material) {
		// Before the cel bands (310), which light whatever paint this leaves.
		super(material, NAME, 300, { CYCLONERIDER: false });
		this._enable(true);
	}

	override isCompatible(language: ShaderLanguage): boolean {
		return language === ShaderLanguage.GLSL;
	}

	override prepareDefines(defines: CycloneRiderPaintDefines): void {
		defines.CYCLONERIDER = true;
	}

	override getClassName(): string {
		return 'CycloneRiderPaintPlugin';
	}

	override getCustomCode(shaderType: string): { [point: string]: string } | null {
		if (shaderType !== 'fragment') return null;
		return {
			CUSTOM_FRAGMENT_DEFINITIONS: /* glsl */ `
#ifdef CYCLONERIDER
// Hue in turns.
vec3 riderHsl(float h, float s, float l) {
	vec3 k = clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
	return l + s * (k - 0.5) * (1.0 - abs(2.0 * l - 1.0));
}
// tools/pilot/cvr3.ts repaint, in display values: c as sampled at uv on the rider's sheet.
vec3 riderPaint(vec3 c, vec2 uv) {
	bool helmet = uv.x < 0.5 && uv.y < 0.5;
	bool legs = uv.x >= 0.25 && uv.x < 0.5 && uv.y >= 0.5 && uv.y < 0.75;
	float mx = max(c.r, max(c.g, c.b));
	float mn = min(c.r, min(c.g, c.b));
	float d = mx - mn;
	if (!(helmet || legs) || d <= 0.08) return c;
	float h = mx == c.r ? mod((c.g - c.b) / d + 6.0, 6.0) : mx == c.g ? (c.b - c.r) / d + 2.0 : (c.r - c.g) / d + 4.0;
	h /= 6.0;
	if (h <= 170.0 / 360.0 || h >= 265.0 / 360.0) return c;
	float l = (mx + mn) * 0.5;
	float s = d / max(1.0 - abs(2.0 * l - 1.0), 0.001);
	if (legs) return riderHsl(96.0 / 360.0, 0.2, min(0.62, l * 1.05));
	return mix(riderHsl(h, s * 0.4, l), riderHsl(2.0 / 360.0, max(s, 0.68), l * 0.92), smoothstep(0.12, 0.3, d));
}
#endif
`,
			CUSTOM_FRAGMENT_BEFORE_LIGHTS: /* glsl */ `
#if defined(CYCLONERIDER) && defined(ALBEDO)
	surfaceAlbedo = pow(riderPaint(pow(max(surfaceAlbedo, vec3(0.0)), vec3(1.0 / 2.2)), vAlbedoUV), vec3(2.2));
#endif
`
		};
	}
}
