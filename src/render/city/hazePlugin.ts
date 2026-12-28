// The city's haze (#335) on a StandardMaterial (#1134): the arrival's unlit
// walls, doors, raid holes and plates fade with distance exactly as the
// city's own shaders do (haze.ts), instead of standing crisp on top of the
// hazed picture. Mixed in last, after Babylon's image processing, so the far
// end reaches the same pale colour the city's walls do. A PBR paint takes it
// too (the Invid Scout, #3119): its shader calls the finished colour another name.
import type { Material } from '@babylonjs/core/Materials/material';
import { MaterialDefines } from '@babylonjs/core/Materials/materialDefines';
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import { ShaderLanguage } from '@babylonjs/core/Materials/shaderLanguage';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import type { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer';
import { cityLookOf, HAZE_UNIFORMS } from './haze';
import { STORM_MELT, type V4 } from '../sky/stormEdge';
import type { CityLook } from './looks';

const NAME = 'CityHaze';

/** What it hazes to; `rise` is the storm's `stormRise` (sky/stormEdge), none in town. */
export interface HazeAir extends Pick<CityLook, 'haze' | 'hazeRange'> {
	readonly rise?: V4;
}

const IN_TOWN: V4 = [0, 0, 0, 0];

class CityHazeDefines extends MaterialDefines {
	CITYHAZE = false;
	STORMEDGE = false;
}

export class CityHazePlugin extends MaterialPluginBase {
	/** Its place ends in the sandstorm (#3445): far out there, it is lost in the horizon. */
	private readonly edge: boolean;

	constructor(
		material: Material,
		/** What it hazes to: its scene's look, or the sandstorm's (#2899, sky/storm). */
		public look: HazeAir = cityLookOf(material.getScene())
	) {
		super(material, NAME, 330, { CITYHAZE: false, STORMEDGE: false });
		this.edge = !!cityLookOf(material.getScene()).edge;
		this._enable(true);
	}

	override isCompatible(language: ShaderLanguage): boolean {
		return language === ShaderLanguage.GLSL;
	}

	override prepareDefines(defines: CityHazeDefines): void {
		defines.CITYHAZE = true;
		defines.STORMEDGE = this.edge;
	}

	override getClassName(): string {
		return 'CityHazePlugin';
	}

	override getUniforms() {
		return {
			ubo: [
				{ name: 'cityHaze', size: 3, type: 'vec3' },
				{ name: 'cityHazeRange', size: 3, type: 'vec3' },
				{ name: 'stormRise', size: 4, type: 'vec4' }
			],
			fragment:
				'#ifdef CITYHAZE\nuniform vec3 cityHaze;\nuniform vec3 cityHazeRange;\nuniform vec4 stormRise;\n#endif'
		};
	}

	override bindForSubMesh(uniformBuffer: UniformBuffer): void {
		const [r, g, b] = this.look.haze;
		const [near, far, most] = this.look.hazeRange;
		uniformBuffer.updateFloat3('cityHaze', r, g, b);
		uniformBuffer.updateFloat3('cityHazeRange', near, far, most);
		const [x, z, up, off] = this.look.rise ?? IN_TOWN;
		uniformBuffer.updateFloat4('stormRise', x, z, up, off);
	}

	override getCustomCode(shaderType: string): { [point: string]: string } | null {
		if (shaderType !== 'fragment') return null;
		const color = this._material.getClassName().startsWith('PBR') ? 'finalColor' : 'color';
		return {
			CUSTOM_FRAGMENT_DEFINITIONS: `#ifdef STORMEDGE\n${STORM_MELT}\n#endif`,
			// haze.ts's cityHaze, on the standard material's names.
			CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR: /* glsl */ `
#ifdef CITYHAZE
	${color}.rgb = mix(${color}.rgb, cityHaze, smoothstep(cityHazeRange.x, cityHazeRange.y, length(vPositionW - vEyePosition.xyz)) * cityHazeRange.z);
#ifdef STORMEDGE
	${color}.rgb = stormMelt(${color}.rgb, cityHaze, vPositionW, vEyePosition.xyz, stormRise);
#endif
#endif
`
		};
	}
}

/** `material`'s own haze plugin, if it has one. */
export const hazePluginOf = (material: Material): CityHazePlugin | null =>
	(material.pluginManager?.getPlugin(NAME) as CityHazePlugin | null | undefined) ?? null;

/** Hazes `material` with the city: once, however often it is asked. */
export function cityHaze<M extends Material>(material: M): M {
	if (!material.pluginManager?.getPlugin(NAME)) new CityHazePlugin(material);
	return material;
}

/**
 * Whether `material` takes the city's haze: through the plugin, or a shader
 * that declares haze.ts's uniforms (the city's own shaders all do).
 */
export function isCityHazed(material: Material): boolean {
	if (material.pluginManager?.getPlugin(NAME)) return true;
	if (!(material instanceof ShaderMaterial)) return false;
	const uniforms = material.options.uniforms;
	return HAZE_UNIFORMS.every((u) => uniforms.includes(u));
}
