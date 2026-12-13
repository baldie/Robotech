// Out of the sun under a roof (#1085, core/city/covered). The city's sun is
// the cel shaders' fixed key and the shadow rig's maps (shadowRig.ts), and the
// street's slab over the tunnel is in neither: the tunnel's road took the full
// top band, the shadows of the boulevard's trees and the street's contact
// bands, as though the roof were not there. So the shaders ask where a
// fragment is instead: under a roof it skips the key, the maps and the contact
// field, and takes the roof's own light, its lamps and a dim ambient.
//
// Chosen over making the roof a caster: a box test is exact at every range and
// on every device (WebGL 1 and touch draw no cast shadows at all, and the wide
// cascade's metre texels would leak sun round a mouth), costs nothing in the
// maps, and darkens the space, which a shadow alone would not.
//
// The PBR craft and foes are lit by Babylon's lights, not the key: those fade
// toward the roof's light while the eye is under it (`dimUnderCover`).
import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import type { Light } from '@babylonjs/core/Lights/light';
import { Vector4 } from '@babylonjs/core/Maths/math';
import type { Observer } from '@babylonjs/core/Misc/observable';
import type { Scene } from '@babylonjs/core/scene';
import { coverDepth, MAX_COVERED, type Covered } from '../../core/city/covered';

/**
 * The light under a roof (taste: colour-lighting, a guess not yet seen by
 * David, Taste.md). The cel band a face takes there: `ambient`, and the lamps'
 * `lamps` on top in proportion to how much the face looks up at them (the road
 * all of it, a wall 0.4, the ceiling none). `haze`: the share of the hold's
 * pale daylight haze left down there. `pbr`: the share of Babylon's lights the
 * fighter and the foes keep, under it.
 */
export const COVER_LIGHT = { ambient: 0.4, lamps: 0.24, haze: 0.4, pbr: 0.45 } as const;

/** Metres in from a mouth over which the PBR lights fade down. */
export const COVER_RAMP = 30;

/** The GLSL, behind `#define COVER`: a material with no covered spaces compiles as before. */
export const COVER_DECL = /* glsl */ `
#ifdef COVER
uniform vec4 coverMin[COVERS];
uniform vec4 coverMax[COVERS];
// x ambient, y lamps, z the haze kept.
uniform vec4 coverLight;
// 1 under a roof (core/city/covered isCovered).
float covered(vec3 p) {
	for (int i = 0; i < COVERS; i++)
		if (all(greaterThan(p, coverMin[i].xyz)) && all(lessThan(p, coverMax[i].xyz))) return 1.0;
	return 0.0;
}
// The band a face takes there: the ambient, and the lamps overhead by how much it looks up.
float coverLit(vec3 n) {
	return coverLight.x + coverLight.y * clamp(0.6 * n.y + 0.4, 0.0, 1.0);
}
#endif`;

/** `float cov`, 1 under a roof: declare it where the light is worked out. */
export const COVER_AT = /* glsl */ `
#ifdef COVER
	float cov = covered(vPos);
#else
	float cov = 0.0;
#endif`;

/** The hold's haze, darkened under a roof. Needs `cov`. */
export const COVER_HAZE = /* glsl */ `
	vec3 hz = haze;
#ifdef COVER
	hz *= mix(1.0, coverLight.z, cov);
#endif`;

export const COVER_UNIFORMS: readonly string[] = ['coverMin', 'coverMax', 'coverLight'];

const covers = new WeakMap<Scene, readonly Covered[]>();

/** The city's covered spaces, for the materials made after it (biome.ts, before the city's). */
export function setCover(scene: Scene, spaces: readonly Covered[]): void {
	covers.set(scene, spaces.slice(0, MAX_COVERED));
}

export function coverOf(scene: Scene): readonly Covered[] {
	return covers.get(scene) ?? [];
}

/** What a material adds to take the cover: its defines and uniforms, none without spaces. */
export function coverOptions(scene: Scene): { defines: string[]; uniforms: string[] } {
	return coverOf(scene).length
		? { defines: ['#define COVER', `#define COVERS ${MAX_COVERED}`], uniforms: [...COVER_UNIFORMS] }
		: { defines: [], uniforms: [] };
}

/** The boxes, packed as the shader reads them: unused slots are empty (min over max). */
export function coverArrays(spaces: readonly Covered[]): { min: number[]; max: number[] } {
	const min: number[] = [];
	const max: number[] = [];
	for (let i = 0; i < MAX_COVERED; i++) {
		const c = spaces[i];
		min.push(...(c ? c.min : [1, 1, 1]), 0);
		max.push(...(c ? c.max : [0, 0, 0]), 0);
	}
	return { min, max };
}

/**
 * Hands a material made with `coverOptions` its spaces and light; `gain` lifts
 * the light for a shader whose bands sit higher (the props', kitView PROP_BANDS).
 */
export function coverMaterial(scene: Scene, m: ShaderMaterial, gain = 1): void {
	const spaces = coverOf(scene);
	if (!spaces.length) return;
	const { min, max } = coverArrays(spaces);
	m.setArray4('coverMin', min);
	m.setArray4('coverMax', max);
	m.setVector4(
		'coverLight',
		new Vector4(COVER_LIGHT.ambient * gain, COVER_LIGHT.lamps * gain, COVER_LIGHT.haze, 0)
	);
}

/**
 * Fades Babylon's lights and environment (the PBR fighter's and foes') toward
 * `COVER_LIGHT.pbr` while the eye is under a roof, over `COVER_RAMP` metres
 * in from a mouth. Outside, every light is exactly as it was made.
 */
export function dimUnderCover(scene: Scene, spaces: readonly Covered[]): () => void {
	if (!spaces.length) return () => undefined;
	const base = new Map<Light, number>();
	let environment: number | null = null;
	let last = 0;
	const observer: Observer<Scene> | null = scene.onBeforeRenderObservable.add(() => {
		const camera = scene.activeCamera;
		if (!camera) return;
		const p = camera.globalPosition;
		const depth = coverDepth(spaces, p.x, p.y, p.z, COVER_RAMP);
		if (depth === 0 && last === 0) return;
		last = depth;
		const k = 1 + (COVER_LIGHT.pbr - 1) * depth;
		for (const light of scene.lights) {
			if (!base.has(light)) base.set(light, light.intensity);
			light.intensity = base.get(light)! * k;
		}
		environment ??= scene.environmentIntensity;
		scene.environmentIntensity = environment * k;
	});
	return () => {
		scene.onBeforeRenderObservable.remove(observer);
		for (const [light, intensity] of base) light.intensity = intensity;
		if (environment !== null) scene.environmentIntensity = environment;
	};
}
