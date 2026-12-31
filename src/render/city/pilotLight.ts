// The light on the pilot on foot (#3016), the local one and every other
// player's: the city's cast shadows, read as the props read them
// (shadowShader.ts, wired by the rig's `receive`), and the street lamps' warm
// light, the pavement's own pools (lampPools.ts) stood up into cones.
//
// Four things differ from a prop. The maps are asked a little way toward the
// sun, so no pilot shades their own legs. They are asked where a point is, not
// which way it faces: in the sun the suit keeps the cel bands it always had,
// its far side never taking a shadow's blue. Indoors they are not asked at all
// (`openAir`): a building's shadow hull is solid, and its inside is drawn with
// no sun and no shadow (#217). And the contact band at a prop's foot is left
// out: the pilot has a contact shadow on the ground.
import type { Scene } from '@babylonjs/core/scene';
import { POOL_WARM } from './cityLights';
import { CYCLONE_PAINT_GLSL } from './cyclonePaint';
import { propFragment, PROP_LIT_CAP } from './propShader';
import { SMUDGE_ALBEDO, SMUDGE_DECL } from './riderSmudges';
import type { ShadeMode } from './shadowShader';

/** The most lamps that light one pilot: the pools of a corner's two overlap. */
export const PILOT_LAMPS = 2;

/** Metres toward the sun the maps are asked from: past the pilot's own body, short of a wall or a tree they stand under. */
const SELF_CLEAR = 1.5;

/** How far a face turned to the lamp goes to its colour, 0-1. Taste call (colour-lighting): a guess, a little over the pavement's (cityLights.ts). */
const LAMP_ON_PILOT = 0.62;

/** A lamp over the pilot: its head, and how wide its cone is a metre down (m). */
export interface LampOver {
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly slope: number;
}

/** The lit lamps whose light reaches a body whose feet are at (x, y, z), nearest first. */
export type LampsOver = (x: number, y: number, z: number) => readonly LampOver[];

const lamps = new WeakMap<Scene, LampsOver>();

/** The city's street lamps, handed over by what draws their pools; the return takes them back. */
export function setLampsOver(scene: Scene, over: LampsOver): () => void {
	lamps.set(scene, over);
	return () => {
		if (lamps.get(scene) === over) lamps.delete(scene);
	};
}

/** The `lampAt` uniform for a pilot standing at `feet`: a slope of 0 is no lamp. */
export function lampUniform(
	scene: Scene,
	feet: { readonly x: number; readonly y: number; readonly z: number } | null
): number[] {
	const out = new Array<number>(PILOT_LAMPS * 4).fill(0);
	const over = feet ? (lamps.get(scene)?.(feet.x, feet.y, feet.z) ?? []) : [];
	over.slice(0, PILOT_LAMPS).forEach((l, i) => out.splice(i * 4, 4, l.x, l.y, l.z, l.slope));
	return out;
}

export const PILOT_LIGHT_UNIFORMS: readonly string[] = ['openAir', 'lampAt', 'roomTone'];

const vec3 = (c: readonly number[]) => `vec3(${c.map((v) => v.toFixed(3)).join(', ')})`;

const LAMP_DECL = /* glsl */ `
// 1 in the open, 0 indoors, where the sun's shadows are not drawn.
uniform float openAir;
// What the room round them leaves of their colour: all of it, but in a house with no power (#2892, daylightView).
uniform vec3 roomTone;
// Each lamp over the pilot: its head, and its cone's radius a metre down.
uniform vec4 lampAt[${PILOT_LAMPS}];
// How much of the lamps' light a face takes: the pool's three cel steps out
// from the middle of the cone, by how far the face is turned to the head. One
// a little past side-on still takes some: the lit pavement's, thrown back up.
float lampLight(vec3 pos, vec3 n) {
	float most = 0.0;
	for (int i = 0; i < ${PILOT_LAMPS}; i++) {
		vec3 to = lampAt[i].xyz - pos;
		float wide = lampAt[i].w * to.y;
		if (wide <= 0.0) continue;
		float r = length(to.xz) / wide;
		float a = 0.34 * step(r, 1.0) + 0.33 * step(r, 0.7) + 0.33 * step(r, 0.4);
		float face = dot(n, normalize(to));
		most = max(most, a * (0.3 * step(-0.3, face) + 0.35 * step(0.1, face) + 0.35 * step(0.45, face)));
	}
	return most;
}
void main() {`;

const LAMP_ADD = /* glsl */ `
		color *= lit;
		// A street lamp's light, over the sun's or the shade's: its own warm on the suit's own colour.
		color = mix(color, min(${vec3(POOL_WARM)} * (0.35 + 0.75 * albedo), vec3(${PROP_LIT_CAP.toFixed(2)})), ${LAMP_ON_PILOT.toFixed(2)} * lampLight(vPos, n));
		color *= roomTone;`;

/** The big boots on foot (#4277, ./footBoots): the armour's own picture in its paint (4, its plates), as it is in the armour. */
const BOOTS_DECL = /* glsl */ `#ifdef ARMOUR_BOOTS
${CYCLONE_PAINT_GLSL}
vec3 bootPaint(vec3 c) {
#ifdef BOOTS_LINEAR
	c = mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
#endif
	return cyclonePaintColor(c, 4.0);
}
#endif
`;
const BOOTS_ALBEDO = /* glsl */ `#ifdef ARMOUR_BOOTS
	albedo = bootPaint(albedo);
#endif
`;

/** `source` with its one `from` replaced; throws if the prop shader no longer has it. */
function splice(source: string, from: string, to: string): string {
	if (source.split(from).length !== 2)
		throw new Error(`pilotLight: the prop shader lost "${from}"`);
	return source.replace(from, () => to);
}

/** The prop fragment with the pilot's light in it; `mode` is the rig's: the maps are read in 'full' only. */
export function pilotFragment(mode: ShadeMode): string {
	let source = propFragment(mode === 'full' ? 'full' : 'off');
	source = splice(source, '\talbedo *= vColor.rgb;', `${BOOTS_ALBEDO}${SMUDGE_ALBEDO}`);
	source = splice(source, 'void main() {', `${SMUDGE_DECL}${BOOTS_DECL}${LAMP_DECL.trimStart()}`);
	source = splice(source, '\n\t\tcolor *= lit;', LAMP_ADD);
	if (mode !== 'full') return source;
	return splice(
		source,
		'cityShadow(vPos, n)',
		`openAir * cityShadow(vPos + key * ${SELF_CLEAR.toFixed(2)}, key)`
	);
}
