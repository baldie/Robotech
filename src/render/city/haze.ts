// The city's distance haze (#335), in one place (#1134): how much of
// CITY_LOOK.haze a thing at a distance takes, as TypeScript (for the tests),
// and as GLSL for any shader drawn in the hold. The city's own shaders
// (shader.ts and friends) carry the same smoothstep; the arrival's walls,
// doors, raid holes and the space through them take it from here, through
// hazePlugin.ts (StandardMaterial) or HAZE_GLSL (a ShaderMaterial).
import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Scene } from '@babylonjs/core/scene';
import type { CityAir } from './cityAir';
import type { CityLights } from './cityLights';
import { TODAYS_SUN, type CitySun } from './citySun';
import { CITY_LOOK, type CityLook } from './looks';

type HazeLook = Pick<CityLook, 'haze' | 'hazeRange'>;

const looks = new WeakMap<Scene, CityLook>();

/**
 * Sets where this scene's haze starts (#2441, cityAir.ts), where its light
 * comes from (#2442, citySun.ts) and its own warm lights (#2443,
 * cityLights.ts): before anything in the hold is made.
 */
export function setCityAir(
	scene: Scene,
	air: CityAir,
	sun: CitySun = TODAYS_SUN,
	lights: CityLights | null = null
): void {
	if (air.hazeNear === null && !sun.key && !lights) {
		looks.delete(scene);
		return;
	}
	const [near, far, most] = CITY_LOOK.hazeRange;
	looks.set(scene, {
		...CITY_LOOK,
		hazeRange: [air.hazeNear ?? near, far, most],
		...(sun.key ? { key: sun.key, farShadows: { keep: sun.keep } } : {}),
		...(lights ? { lights } : {})
	});
}

/** CITY_LOOK with this scene's haze and light: what everything drawn in the hold takes. */
export function cityLookOf(scene: Scene): CityLook {
	return looks.get(scene) ?? CITY_LOOK;
}

/** 0..hazeRange.z: how far toward the haze a thing `distance` metres off the eye is drawn. */
export function hazeAmount(distance: number, look: HazeLook = CITY_LOOK): number {
	const [near, far, most] = look.hazeRange;
	const t = Math.min(1, Math.max(0, (distance - near) / (far - near)));
	return t * t * (3 - 2 * t) * most;
}

/** A colour seen `distance` metres off, hazed as the city hazes it. */
export function hazed(
	colour: readonly [number, number, number],
	distance: number,
	look: HazeLook = CITY_LOOK
): [number, number, number] {
	const h = hazeAmount(distance, look);
	return [0, 1, 2].map((i) => colour[i]! + (look.haze[i]! - colour[i]!) * h) as [
		number,
		number,
		number
	];
}

/** The uniforms HAZE_GLSL reads: a ShaderMaterial lists these with its own. */
export const HAZE_UNIFORMS = ['haze', 'hazeRange'] as const;

/** Declarations and `cityHaze(colour, distance)`, for a fragment shader's head. */
export const HAZE_GLSL = /* glsl */ `
uniform vec3 haze;
// x near, y far (metres), z how much haze at the far end.
uniform vec3 hazeRange;
vec3 cityHaze(vec3 c, float d) {
	return mix(c, haze, smoothstep(hazeRange.x, hazeRange.y, d) * hazeRange.z);
}
`;

/** Sets HAZE_GLSL's uniforms on `material` from its scene's city look. */
export function setHaze(
	material: ShaderMaterial,
	look: HazeLook = cityLookOf(material.getScene())
): void {
	material.setVector3('haze', new Vector3(...look.haze));
	material.setVector3('hazeRange', new Vector3(...look.hazeRange));
}
