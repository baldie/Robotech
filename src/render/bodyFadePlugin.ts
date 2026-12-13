/**
 * The screen door in the followed craft's materials (#1090, render/bodyFade).
 * Its own chunk, loaded when the craft is fitted: kept out of the first
 * screen's bundle, where the materials' modules it pulls in moved the
 * visual check's deck shot (#1111).
 */
import type { Material } from '@babylonjs/core/Materials/material';
import { MaterialDefines } from '@babylonjs/core/Materials/materialDefines';
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import { ShaderLanguage } from '@babylonjs/core/Materials/shaderLanguage';
import type { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer';

/** The 4x4 Bayer screen door, as render/city/propShader's dissolve. */
const FRAGMENT_BEGIN = /* glsl */ `
#ifdef BODYFADE
	if (bodyFade < 1.0) {
		vec2 bfC = mod(floor(gl_FragCoord.xy), 4.0);
		vec2 bfLo = mod(bfC, 2.0);
		vec2 bfHi = floor(bfC * 0.5);
		float bfT = (8.0 * abs(bfLo.x - bfLo.y) + 4.0 * bfLo.y + 2.0 * abs(bfHi.x - bfHi.y) + bfHi.x + 0.5) / 16.0;
		if (bodyFade <= bfT) discard;
	}
#endif
`;

class BodyFadeDefines extends MaterialDefines {
	BODYFADE = false;
}

export class BodyFadePlugin extends MaterialPluginBase {
	/** 1 whole .. 0 gone. */
	fade = 1;

	constructor(material: Material) {
		super(material, 'BodyFade', 320, { BODYFADE: false });
		this._enable(true);
	}

	override isCompatible(language: ShaderLanguage): boolean {
		return language === ShaderLanguage.GLSL;
	}

	override prepareDefines(defines: BodyFadeDefines): void {
		defines.BODYFADE = true;
	}

	override getClassName(): string {
		return 'BodyFadePlugin';
	}

	override getUniforms() {
		return {
			ubo: [{ name: 'bodyFade', size: 1, type: 'float' }],
			fragment: '#ifdef BODYFADE\nuniform float bodyFade;\n#endif'
		};
	}

	override bindForSubMesh(uniformBuffer: UniformBuffer): void {
		uniformBuffer.updateFloat('bodyFade', this.fade);
	}

	override getCustomCode(shaderType: string): { [point: string]: string } | null {
		return shaderType === 'fragment' ? { CUSTOM_FRAGMENT_MAIN_BEGIN: FRAGMENT_BEGIN } : null;
	}
}
