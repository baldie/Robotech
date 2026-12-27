// The searching eye's light on the walls (#3237, core/earth/peek): the red cone
// an Invid Scout peeks in with, drawn inside the rooms' own shader. No light of
// Babylon's and no shadow map: core hands over the rays that get in at the
// windows (`peekFan`), they go up as one small texture when the Scout stops at a
// house, and each pixel in the cone reads two of them. What core says is lit is
// what is red, so the light on the wall is where the Scout is looking.
//
// Made with the town, before its rooms, only with the toggle on: every abandoned
// house's shader has it from the start at no strength (compiled behind the biome
// card with the rest), and nobody else's shader changes.
import { Constants } from '@babylonjs/core/Engines/constants';
import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Vector2, Vector3, Vector4 } from '@babylonjs/core/Maths/math';
import { ToHalfFloat } from '@babylonjs/core/Misc/textureTools';
import type { Scene } from '@babylonjs/core/scene';
import { inCone, PEEK, peekFan, peekHeights, peekLit, type PeekLight } from '../../core/earth/peek';
import { peekLight, type Scout, type ScoutWorld } from '../../core/earth/scout';

/** Taste call (colour-lighting): every number a guess, not yet seen by David (Taste.md). */
export const SEARCH_LOOK = {
	/** The light on a white wall, and how much of a surface's own look it covers. */
	red: [0.95, 0.17, 0.11],
	cover: 0.62,
	/** The cone's rim: this share of the way in from its edge it is at full strength, in one step between. */
	rim: 0.3,
	step: 0.55,
	/** What a pilot in it keeps of their colour. */
	pilot: [1.5, 0.34, 0.28]
} as const;

const vec3 = (c: readonly number[]) => `vec3(${c.map((v) => v.toFixed(3)).join(', ')})`;
const COS = Math.cos((PEEK.half * Math.PI) / 180);
const FULL = Math.cos((PEEK.half * (1 - SEARCH_LOOK.rim) * Math.PI) / 180);

export const SEARCH_DEFINE = '#define SEARCH_EYE';
export const SEARCH_UNIFORMS = ['eyeAt', 'eyeAim', 'eyeRoom'];
export const SEARCH_SAMPLERS = ['eyeFan'];

/** Declares `searchEye(pos, n)`: how much of the searching eye's light falls on a point. */
export const SEARCH_DECL = /* glsl */ `
#ifdef SEARCH_EYE
uniform sampler2D eyeFan;
// Where the eye is, and how strong; then the way it points on plan (x, z), and the fan's middle.
uniform vec4 eyeAt;
uniform vec4 eyeAim;
// The floor and the ceiling it keeps between: never up into the storey above.
uniform vec2 eyeRoom;
float searchEye(vec3 pos, vec3 n) {
	if (eyeAt.w <= 0.0 || pos.y < eyeRoom.x || pos.y > eyeRoom.y) return 0.0;
	vec3 v = pos - eyeAt.xyz;
	float r = max(length(v), 1e-3);
	float c = dot(v.xz, eyeAim.xy) / r;
	if (c <= ${COS.toFixed(5)}) return 0.0;
	float d = max(length(v.xz), 1e-3);
	float slope = v.y / d;
	float across = atan(v.x * eyeAim.w - v.z * eyeAim.z, dot(v.xz, eyeAim.zw)) / ${(2 * PEEK.fan.wide).toFixed(4)} + 0.5;
	vec4 a = texture2D(eyeFan, vec2(across, 0.25));
	vec4 b = texture2D(eyeFan, vec2(across, 0.75));
	// In at a window, over its sill and under its head: a hair soft, as wide as a ray is.
	float lit = smoothstep(0.3, 0.7, a.w) * smoothstep(-0.004, 0.004, slope - a.y);
	// Up to the first inside wall; past it, through a doorway, under its lintel, as far as the next.
	float past = step(a.x + 0.02, d);
	lit *= smoothstep(-0.004, 0.004, mix(a.z, b.y, past) - slope) * step(d, b.x + 0.02);
	// What faces away from it has none.
	lit *= smoothstep(0.0, 0.04, -dot(v, n) / r);
	return lit * (${SEARCH_LOOK.step.toFixed(2)} + ${(1 - SEARCH_LOOK.step).toFixed(2)} * smoothstep(${((COS + FULL) / 2 - 0.0015).toFixed(5)}, ${((COS + FULL) / 2 + 0.0015).toFixed(5)}, c)) * eyeAt.w;
}
#endif`;
/** Applied to `color` after the daylight, over a surface of `albedo`. */
export const SEARCH_APPLY = /* glsl */ `
#ifdef SEARCH_EYE
	{
		float red = searchEye(vPos, n);
		if (red > 0.0) color = mix(color, ${vec3(SEARCH_LOOK.red)} * (0.3 + 0.7 * dot(albedo, vec3(0.3, 0.55, 0.15))), ${SEARCH_LOOK.cover.toFixed(2)} * red);
	}
#endif`;

export interface SearchLight {
	/** This frame: the Scouts `alpha` through the step, the world they see by, and the house the pilot is in (-1: none). */
	frame(
		scouts: readonly Scout[],
		world: ScoutWorld | null | undefined,
		house: number,
		alpha: number
	): void;
	/** Hands it to a material made with `SEARCH_DEFINE`. */
	join(m: ShaderMaterial): void;
	/** How strong it is now, 0 with none out. */
	readonly strength: number;
	/** The rays it draws by (core/earth/peek `peekFan`) and which way their middle points. */
	readonly fan: { readonly data: Float32Array; readonly middle: number } | null;
	/** How much of it falls on (x, y, z), 0 or 1. */
	at(x: number, y: number, z: number): number;
	dispose(): void;
}

const made = new WeakMap<Scene, SearchLight>();
/** The one made for `scene`; null with the toggle off. */
export const searchLightOf = (scene: Scene): SearchLight | null => made.get(scene) ?? null;

/** The eye moved this far (m) has other rays to draw by. */
const MOVED = 0.02;

export function createSearchLight(scene: Scene): SearchLight {
	const { rays, wide } = PEEK.fan;
	const texels = new Uint16Array(rays * 8);
	const texture = new RawTexture(
		texels,
		rays,
		2,
		Constants.TEXTUREFORMAT_RGBA,
		scene,
		false,
		false,
		Texture.BILINEAR_SAMPLINGMODE,
		Constants.TEXTURETYPE_HALF_FLOAT
	);
	texture.wrapU = texture.wrapV = Texture.CLAMP_ADDRESSMODE;
	const materials = new Set<ShaderMaterial>();
	const eyeAt = new Vector4(0, 0, 0, 0);
	const eyeAim = new Vector4(0, 1, 0, 1);
	const eyeRoom = new Vector2();
	const eye = new Vector3();
	let now: PeekLight | null = null;
	let fan: SearchLight['fan'] = null;
	let of = -1;
	const tell = (m: ShaderMaterial) => {
		m.setVector4('eyeAt', eyeAt);
		m.setVector4('eyeAim', eyeAim);
		m.setVector2('eyeRoom', eyeRoom);
	};
	/** The rays from where `l`'s eye is, worked out once it has moved or turned to another house. */
	const aim = (l: PeekLight): NonNullable<SearchLight['fan']> => {
		const moved = Math.hypot(l.eye.x - eye.x, l.eye.y - eye.y, l.eye.z - eye.z) > MOVED;
		const off = fan
			? Math.abs(Math.atan2(Math.sin(l.yaw - fan.middle), Math.cos(l.yaw - fan.middle)))
			: 0;
		// The cone always lies inside the fan: one turned past its edge takes a new middle.
		const over = off > wide - (PEEK.half * Math.PI) / 180;
		if (fan && of === l.building && !moved && !over) return fan;
		of = l.building;
		eye.set(l.eye.x, l.eye.y, l.eye.z);
		fan = { data: peekFan(l, l.yaw), middle: l.yaw };
		for (let i = 0; i < texels.length; i++) texels[i] = ToHalfFloat(fan.data[i]!);
		texture.update(texels);
		return fan;
	};
	const light: SearchLight = {
		frame(scouts, world, house, alpha) {
			// One at most has its eye in any house (core/run `scouted`), so one light is all there is.
			const s =
				world && house >= 0
					? scouts.find((x) => peekLight(x, world)?.building === house)
					: undefined;
			const l = s && world ? peekLight(s, world) : null;
			if (!l && !now) return;
			now = l;
			if (l && s) {
				const turn = s.heading - s.before.heading;
				const yaw = s.before.heading + Math.atan2(Math.sin(turn), Math.cos(turn)) * alpha;
				now = { ...l, yaw };
				const { middle } = aim(now);
				eyeRoom.set(...peekHeights(l));
				eyeAt.set(l.eye.x, l.eye.y, l.eye.z, 1);
				eyeAim.set(Math.sin(yaw), Math.cos(yaw), Math.sin(middle), Math.cos(middle));
			} else eyeAt.w = 0;
			for (const m of materials) tell(m);
		},
		join(m) {
			materials.add(m);
			m.onDisposeObservable.addOnce(() => materials.delete(m));
			m.setTexture('eyeFan', texture);
			tell(m);
		},
		get strength() {
			return eyeAt.w;
		},
		get fan() {
			return fan;
		},
		at: (x, y, z) => (now && inCone(now, { x, y, z }) && peekLit(now, { x, y, z }) ? 1 : 0),
		dispose() {
			made.delete(scene);
			materials.clear();
			texture.dispose();
		}
	};
	made.set(scene, light);
	return light;
}
