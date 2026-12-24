/**
 * Every Veritech in the same cel bands (#2839): yours (render/scene.ts `fit`)
 * and each other player's (render/mp/remoteCraft.ts `made`), in every form.
 *
 * A plugin on the craft's own PBR paints, not a new material: its colours and
 * markings, the transform, the landing gear, the merged snapshot, the
 * close-camera fade and a dropped seat's see-through all go on as they were.
 * Only the light on the paint changes: the smooth falloff, the reflections and
 * the sheen give way to flat steps of the sun with a hard edge, its cast
 * shadow in the darkest, over one flat ambient.
 *
 * The light is read from the scene's own lights once a frame and is the same
 * for every craft. Babylon's per-mesh light lists are not asked: the city's
 * daylight names the meshes standing when the city was built, so a player who
 * joined after it was lit without it, darker than you beside them.
 *
 * The canopy's glass keeps its own look: it is see-through, with no paint to band.
 */
import type { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import type { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { Light } from '@babylonjs/core/Lights/light';
import type {
	IShadowGenerator,
	ShadowGenerator
} from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import type { Material } from '@babylonjs/core/Materials/material';
import { MaterialDefines } from '@babylonjs/core/Materials/materialDefines';
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { ShaderLanguage } from '@babylonjs/core/Materials/shaderLanguage';
import type { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer';
import type { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Scene } from '@babylonjs/core/scene';

const NAME = 'CraftCel';

/**
 * The bands (taste: colour-lighting, a guess not yet seen by David, Taste.md).
 * `half` and `full` are how squarely a face must meet the sun to leave the
 * shadow band and to reach the bright one; `mid` is the middle band's share of
 * the sun; `rim` is how squarely it must meet the rim light to catch it;
 * `cool` tints the shade blue, as the city's shadows are (#2247), no darker for it.
 */
export const CRAFT_CEL = {
	half: 0.08,
	full: 0.5,
	mid: 0.5,
	rim: 0.45,
	cool: [0.84, 0.92, 1.16]
} as const;

/** The light the bands are made of, as a frame has it. */
export interface CraftLight {
	/** Toward the sun, a unit vector, and its colour times its strength. */
	readonly toKey: Vector3;
	readonly key: Vector3;
	/** Toward the rim light and its colour times its strength; black for none. */
	readonly toRim: Vector3;
	readonly rim: Vector3;
	/** Every sky lamp's light, halfway between its top and its ground. */
	readonly ambient: Vector3;
	/** How far the sun's cast shadow must fall to count as shade, 0..1. */
	readonly shade: number;
}

// `view`: it only draws the craft; `?craftcel=off` is the smooth paint as it was before #2839.
export function pickCraftCel(search: string): boolean {
	return new URLSearchParams(search).get('craftcel') !== 'off';
}

const smooth = new WeakSet<Scene>();

/** Whether this scene's Veritechs are in cel bands: on unless said otherwise, before any is dressed. */
export function setCraftCel(scene: Scene, on: boolean): void {
	if (on) smooth.delete(scene);
	else smooth.add(scene);
}

const lights = new WeakMap<Scene, { frame: number; light: CraftLight | null }>();

function addLight(to: Vector3, colour: Color3, strength: number): void {
	to.addInPlaceFromFloats(colour.r * strength, colour.g * strength, colour.b * strength);
}

function readLight(scene: Scene): CraftLight | null {
	let sun: DirectionalLight | null = null;
	let back: DirectionalLight | null = null;
	const ambient = Vector3.Zero();
	for (const light of scene.lights) {
		if (!light.isEnabled()) continue;
		const kind = light.getTypeID();
		if (kind === Light.LIGHTTYPEID_DIRECTIONALLIGHT) {
			const it = light as DirectionalLight;
			// The brightest is the sun, the next its rim.
			if (!sun || it.intensity > sun.intensity) [sun, back] = [it, sun];
			else if (!back || it.intensity > back.intensity) back = it;
		} else if (kind === Light.LIGHTTYPEID_HEMISPHERICLIGHT) {
			const sky = light as HemisphericLight;
			addLight(ambient, sky.diffuse, sky.intensity / 2);
			addLight(ambient, sky.groundColor, sky.intensity / 2);
		}
	}
	if (!sun) return null;
	const key = Vector3.Zero();
	const rim = Vector3.Zero();
	addLight(key, sun.diffuse, sun.intensity);
	if (back) addLight(rim, back.diffuse, back.intensity);
	const cast = sun.getShadowGenerator() as (IShadowGenerator & Partial<ShadowGenerator>) | null;
	const dark = cast?.getDarkness?.() ?? 0;
	return {
		toKey: sun.direction.normalizeToNew().negateInPlace(),
		key,
		toRim: back ? back.direction.normalizeToNew().negateInPlace() : Vector3.Zero(),
		rim,
		ambient,
		shade: (1 + dark) / 2
	};
}

/** This frame's light for every Veritech in `scene`; null with no sun to band (`?light=off`). */
export function craftLight(scene: Scene): CraftLight | null {
	const frame = scene.getRenderId();
	const known = lights.get(scene);
	if (known?.frame === frame) return known.light;
	const light = readLight(scene);
	lights.set(scene, { frame, light });
	return light;
}

const f = (v: number) => v.toFixed(3);

/** Each edge is a hair soft, so it does not crawl as the craft turns. */
const FRAGMENT = /* glsl */ `
#if defined(CRAFTCEL) && !defined(UNLIT)
	if (celKey.w > 0.0) {
		// Only the sun casts: every other light counted a whole 1 into the average.
		float celSun = 1.0 - (1.0 - aggShadow) * numLights;
		float celFace = dot(normalW, celToKey) * smoothstep(celKey.w - 0.08, celKey.w + 0.08, celSun);
		float celBand = ${f(CRAFT_CEL.mid)} * smoothstep(${f(CRAFT_CEL.half - 0.012)}, ${f(CRAFT_CEL.half + 0.012)}, celFace)
			+ ${f(1 - CRAFT_CEL.mid)} * smoothstep(${f(CRAFT_CEL.full - 0.012)}, ${f(CRAFT_CEL.full + 0.012)}, celFace);
		float celEdge = smoothstep(${f(CRAFT_CEL.rim - 0.012)}, ${f(CRAFT_CEL.rim + 0.012)}, dot(normalW, celToRim)) * (1.0 - celBand);
		// The paint before a metal's share is taken off it: a metal part has bands too.
		vec3 celShade = celAmbient * mix(vec3(${CRAFT_CEL.cool.map(f).join(', ')}), vec3(1.0), celBand);
		finalDiffuse = baseColor * (celShade + celKey.rgb * celBand + celRim * celEdge) * RECIPROCAL_PI;
#ifdef REFLECTION
		finalIrradiance = vec3(0.0);
		finalRadianceScaled = vec3(0.0);
#endif
#ifdef SPECULARTERM
		finalSpecularScaled = vec3(0.0);
#endif
	}
#endif
`;

class CraftCelDefines extends MaterialDefines {
	CRAFTCEL = false;
}

class CraftCelPlugin extends MaterialPluginBase {
	constructor(material: Material) {
		super(material, NAME, 310, { CRAFTCEL: false });
		this._enable(true);
	}

	override isCompatible(language: ShaderLanguage): boolean {
		return language === ShaderLanguage.GLSL;
	}

	override prepareDefines(defines: CraftCelDefines): void {
		defines.CRAFTCEL = true;
	}

	override getClassName(): string {
		return 'CraftCelPlugin';
	}

	override getUniforms() {
		return {
			ubo: [
				{ name: 'celToKey', size: 3, type: 'vec3' },
				{ name: 'celKey', size: 4, type: 'vec4' },
				{ name: 'celToRim', size: 3, type: 'vec3' },
				{ name: 'celRim', size: 3, type: 'vec3' },
				{ name: 'celAmbient', size: 3, type: 'vec3' }
			],
			fragment: `#ifdef CRAFTCEL
uniform vec3 celToKey;
uniform vec4 celKey;
uniform vec3 celToRim;
uniform vec3 celRim;
uniform vec3 celAmbient;
#endif`
		};
	}

	override bindForSubMesh(uniformBuffer: UniformBuffer, scene: Scene): void {
		const light = craftLight(scene);
		if (!light) {
			uniformBuffer.updateFloat4('celKey', 0, 0, 0, 0);
			return;
		}
		uniformBuffer.updateVector3('celToKey', light.toKey);
		uniformBuffer.updateFloat4('celKey', light.key.x, light.key.y, light.key.z, light.shade);
		uniformBuffer.updateVector3('celToRim', light.toRim);
		uniformBuffer.updateVector3('celRim', light.rim);
		uniformBuffer.updateVector3('celAmbient', light.ambient);
	}

	override getCustomCode(shaderType: string): { [point: string]: string } | null {
		return shaderType === 'fragment'
			? { CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: FRAGMENT }
			: null;
	}
}

/** Whether a paint is in cel bands. */
export function isCraftCel(material: Material | null | undefined): boolean {
	return !!material?.pluginManager?.getPlugin(NAME);
}

/** Puts a Veritech's opaque paints in cel bands, each once: the one call for yours and every other seat's. */
export function celCraft(meshes: readonly AbstractMesh[]): void {
	for (const mesh of meshes) {
		const paint = mesh.material;
		if (!(paint instanceof PBRMaterial) || isCraftCel(paint) || smooth.has(paint.getScene()))
			continue;
		if (paint.needAlphaBlending() || paint.subSurface.isRefractionEnabled) continue;
		new CraftCelPlugin(paint);
	}
}
