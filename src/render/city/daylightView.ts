// The daylight in an abandoned house, drawn (#2892): core/city/daylight's grid
// as one small texture a house, read by its room's shader and its furniture's
// (`DAYLIGHT`, a variant of each: no other place's shader changes), and by the
// pilot in it as one tone. The light lies on a floor in pools with an edge,
// as the cel bands do, and falls off plainly up a wall.
//
// Never black: the darkest tone still tells a table from the floor, on a
// phone in the sun too.
import { Constants } from '@babylonjs/core/Engines/constants';
import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Vector3, Vector4 } from '@babylonjs/core/Maths/math';
import type { Scene } from '@babylonjs/core/scene';
import { DAYLIGHT, daylightAt, daylightSteps, type Daylight } from '../../core/city/daylight';
import { LIFT, STOREY, type Interior } from '../../core/city/interior';
import { PEEK } from '../../core/earth/peek';
import {
	SEARCH_APPLY,
	SEARCH_DECL,
	SEARCH_DEFINE,
	SEARCH_LOOK,
	SEARCH_SAMPLERS,
	SEARCH_UNIFORMS,
	searchLightOf
} from './searchLight';

/** Taste call (colour-lighting): every number a guess, not yet seen by David (Taste.md). */
export const DAY_LOOK = {
	/** What a surface keeps of its colour where no daylight comes, a cool dusk; and by the glass. */
	dark: [0.31, 0.34, 0.42],
	lit: [1, 0.97, 0.9],
	/** Steps from one to the other, and how soft each one's edge is (0 hard, 1 none). */
	steps: 5,
	soft: 0.25
} as const;

const vec3 = (c: readonly number[]) => `vec3(${c.map((v) => v.toFixed(3)).join(', ')})`;

const DAYLIGHT_DEFINE = '#define DAYLIGHT';
const DAYLIGHT_UNIFORMS = ['dayRect', 'dayGrid'];
const DAYLIGHT_SAMPLERS = ['dayMap'];

/** Declares `dayTone(pos, n)`: what a point keeps of its colour in this house's daylight. */
export const DAYLIGHT_DECL = /* glsl */ `
#ifdef DAYLIGHT
uniform sampler2D dayMap;
// The grid's corner (x, z) and 1 / its size in metres; then its cells each way and its storeys.
uniform vec4 dayRect;
uniform vec3 dayGrid;
vec3 dayTone(vec3 pos, vec3 n) {
	// A little off the surface: a wall's face takes its own room's light.
	vec3 p = pos + n * 0.3;
	vec2 q = clamp((p.xz - dayRect.xy) * dayRect.zw, 0.5 / dayGrid.xy, 1.0 - 0.5 / dayGrid.xy);
	float k = clamp(floor((p.y - ${LIFT.toFixed(2)}) / ${STOREY.toFixed(1)}), 0.0, dayGrid.z - 1.0);
	float l = texture2D(dayMap, vec2(q.x, (k + q.y) / dayGrid.z)).r;
	// On the floor and what lies flat, pools with an edge to them; up a wall, a plain falling off.
	float s = l * ${DAY_LOOK.steps.toFixed(1)};
	s = (floor(s) + smoothstep(${(0.5 - DAY_LOOK.soft / 2).toFixed(3)}, ${(0.5 + DAY_LOOK.soft / 2).toFixed(3)}, fract(s))) / ${DAY_LOOK.steps.toFixed(1)};
	l = mix(l, s, step(0.5, n.y));
	// What little reaches a ceiling comes up off the floor.
	l *= 1.0 - 0.45 * step(0.5, -n.y);
	return mix(${vec3(DAY_LOOK.dark)}, ${vec3(DAY_LOOK.lit)}, l);
}
#endif${SEARCH_DECL}`;
/** Applied to `color`, unlit parts too: nothing in a dead house gives light. */
export const DAYLIGHT_APPLY = /* glsl */ `
#ifdef DAYLIGHT
	color *= dayTone(vPos, n);
#endif${SEARCH_APPLY}`;

/** One house's light, on the GPU. */
export interface DayMap {
	readonly id: number;
	/** What a material seen by it is made with: `DAYLIGHT`, and the searching eye's (#3237) where there is one. */
	readonly defines: readonly string[];
	readonly uniforms: readonly string[];
	readonly samplers: readonly string[];
	/** Hands it to a material made with those. */
	bind(m: ShaderMaterial): void;
	dispose(): void;
}

const lit = new WeakMap<Scene, Set<Daylight>>();

function onGpu(scene: Scene, d: Daylight): DayMap {
	const eye = searchLightOf(scene);
	const texture = new RawTexture(
		d.data,
		d.w,
		d.h * d.floors,
		Constants.TEXTUREFORMAT_LUMINANCE,
		scene,
		false,
		false,
		Texture.BILINEAR_SAMPLINGMODE
	);
	texture.wrapU = texture.wrapV = Texture.CLAMP_ADDRESSMODE;
	const { cell } = DAYLIGHT;
	const rect = new Vector4(d.x0, d.z0, 1 / (d.w * cell), 1 / (d.h * cell));
	const grid = new Vector3(d.w, d.h, d.floors);
	return {
		// Unique per GPU texture (#3686): a rebuilt map for the same house never collides with a disposed one.
		id: texture.uniqueId,
		defines: [DAYLIGHT_DEFINE, ...(eye ? [SEARCH_DEFINE] : [])],
		uniforms: [...DAYLIGHT_UNIFORMS, ...(eye ? SEARCH_UNIFORMS : [])],
		samplers: [...DAYLIGHT_SAMPLERS, ...(eye ? SEARCH_SAMPLERS : [])],
		bind(m) {
			eye?.join(m);
			m.setTexture('dayMap', texture);
			m.setVector4('dayRect', rect);
			m.setVector3('dayGrid', grid);
		},
		dispose: () => texture.dispose()
	};
}

/** A map of no house: what the shader is compiled ahead with (interiorView warmInteriorShaders). */
export const unlitDay = (scene: Scene): DayMap =>
	onGpu(scene, { x0: 0, z0: 0, w: 1, h: 1, floors: 1, data: new Uint8Array(1) });

/** An abandoned house's light, worked out a slice a `next()`; null for any other building. */
export function* dayMapSteps(scene: Scene, inside: Interior): Generator<void, DayMap | null, void> {
	if (!inside.abandoned) return null;
	const d = yield* daylightSteps(inside);
	if (!d) return null;
	const { dispose, ...map } = onGpu(scene, d);
	let here = lit.get(scene);
	if (!here) lit.set(scene, (here = new Set()));
	const houses = here;
	houses.add(d);
	return {
		...map,
		dispose() {
			houses.delete(d);
			dispose();
		}
	};
}

const OUTSIDE = [1, 1, 1] as const;

/** What a body whose feet are at (x, y, z) keeps of its colour: all of it, but in a drawn abandoned house. */
export function dayToneAt(
	scene: Scene,
	x: number,
	y: number,
	z: number
): readonly [number, number, number] {
	for (const d of lit.get(scene) ?? []) {
		const { cell } = DAYLIGHT;
		if (x < d.x0 || x > d.x0 + d.w * cell || z < d.z0 || z > d.z0 + d.h * cell) continue;
		const k = Math.floor((y + 0.5 - LIFT) / STOREY);
		// Up on its roof: the open.
		if (k < 0 || k >= d.floors) continue;
		// In the searching eye's light (#3237): red, as the wall behind them is.
		const eye = searchLightOf(scene);
		if (eye && PEEK.body.some((up) => eye.at(x, y + up, z))) return SEARCH_LOOK.pilot;
		const l = daylightAt(d, x, z, k);
		return [0, 1, 2].map(
			(i) => DAY_LOOK.dark[i]! + (DAY_LOOK.lit[i]! - DAY_LOOK.dark[i]!) * l
		) as unknown as [number, number, number];
	}
	return OUTSIDE;
}
