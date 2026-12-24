import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { ShaderLanguage } from '@babylonjs/core/Materials/shaderLanguage';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import type { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer';
import deckUrl from './carrierDeck.webp';

// Both decks share ARMD map with the carrier sides. Project the new paint in
// baked model metres so the long runway lines stay straight across UV seams.
// The two deck planes face opposite sides of the ship (sealed sdf1b, #3009).
const projection = `
  bool portDeck = position.z > 0.0;
  vec3 bow = portDeck ? vec3(-260.07, -118.0, 220.16) : vec3(-256.39, -106.06, -340.73);
  vec3 delta = position - bow;
  deckCoord = vec3(delta.x / 332.05, delta.z / (portDeck ? -99.8 : 100.6), delta.y);
`;

const paint = `
  if (deckReady > 0.5 && abs(deckCoord.z) < 0.15 && all(greaterThanEqual(deckCoord.xy, vec2(-0.001))) &&
      all(lessThanEqual(deckCoord.xy, vec2(1.001)))) {
    // Keep the distinct red ship numbers from the original runway paint.
    vec3 base = toLinearSpace(texture2D(deckPaint, deckCoord.xy).rgb);
    #ifdef ALBEDO
      if (deckCoord.y < 0.55 && deckCoord.x < 0.3) {
        float ink = smoothstep(0.025, 0.12, albedoTexture.r - max(albedoTexture.g, albedoTexture.b));
        base = mix(base, vec3(0.65, 0.012, 0.016), ink);
      }
    #endif
    // Compensate for the hull tone boost on the much brighter new paint.
    surfaceAlbedo = 0.48 * vAlbedoColor.rgb * base;
    #ifdef DETAIL
      float plating = 2.0 * mix(0.5, detailColor.r, vDetailInfos.y);
      surfaceAlbedo *= plating * plating;
    #endif
  }
`;

export class CarrierDeckPaint extends MaterialPluginBase {
	private readonly map: Texture;

	constructor(material: PBRMaterial) {
		super(material, 'CarrierDeckPaint', 310);
		this.map = new Texture(
			deckUrl,
			material.getScene(),
			false,
			false,
			Texture.TRILINEAR_SAMPLINGMODE
		);
		this.map.wrapU = this.map.wrapV = Texture.CLAMP_ADDRESSMODE;
		this.map.anisotropicFilteringLevel = 16;
		this._enable(true);
	}

	override isCompatible(language: ShaderLanguage): boolean {
		return language === ShaderLanguage.GLSL;
	}

	override getSamplers(samplers: string[]): void {
		samplers.push('deckPaint');
	}

	override getUniforms() {
		return {
			ubo: [{ name: 'deckReady', size: 1, type: 'float' }],
			fragment: 'uniform float deckReady;'
		};
	}

	override bindForSubMesh(buffer: UniformBuffer): void {
		// Keep the original atlas visible while loading or if the request fails.
		buffer.updateFloat('deckReady', this.map.isReady() ? 1 : 0);
		buffer.setTexture('deckPaint', this.map);
	}

	override dispose(): void {
		this.map.dispose();
	}

	override getCustomCode(shaderType: string): Record<string, string> {
		return shaderType === 'vertex'
			? {
					CUSTOM_VERTEX_DEFINITIONS: 'varying vec3 deckCoord;',
					CUSTOM_VERTEX_MAIN_BEGIN: projection
				}
			: {
					CUSTOM_FRAGMENT_DEFINITIONS: 'varying vec3 deckCoord; uniform sampler2D deckPaint;',
					CUSTOM_FRAGMENT_UPDATE_ALPHA: paint
				};
	}
}
