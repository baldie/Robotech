/**
 * The city's own warm light (#2443, Options > Experimental): a seeded scatter
 * of lit windows, the street lamps with a pool of light under each
 * (lampPools.ts), and amber lights on the lower roofs (beacons.ts), against the
 * cold ceiling. Kept free of Babylon so it can be tested in node.
 *
 * Which window is lit is one rule, written twice: `litPane` here, for the panes
 * of the insides drawn near the player (interior.ts), and WARM_GLSL in the
 * city's shader, for every window painted on a facade. They must agree, or a
 * window would change as its inside is brought in. So the hash uses no sine,
 * whose last digits differ from one GPU to the next.
 *
 * Bloom (bloom/looks.ts) takes what is brighter than its threshold: only the
 * lamps, the roof lights and the few hot windows far off are, so the rest glow
 * by colour alone and no sign near them smears (#1248).
 *
 * Taste call (colour-lighting): every number is a guess, not yet seen by David
 * (Taste.md).
 */
import type { Building } from '../../core/city/layout';
import { hasTallLobby } from '../../core/city/tallLobby';
import { LOBBY_TOP, paneCell, SHOP_BAY, SHOP_TOP, shopGate } from '../../core/city/facade';
import { PARAPET } from '../../core/city/roofs';
import { steadySeed } from '../steadySeed';

type V3 = readonly [number, number, number];

export interface CityLights {
	/** Share of a building's windows lit, in the quietest building and in the busiest. */
	readonly windows: readonly [number, number];
	/** Share of shopfront bays lit, and of double-height lobbies. */
	readonly shops: number;
	/** Share of the roofs without a red warning light that carry an amber one. */
	readonly roofs: number;
	/** The light under a street lamp: its radius (m) and how far it takes the ground to its colour, 0-1. Null: none drawn. */
	readonly pool: { readonly radius: number; readonly strength: number } | null;
}

export const CITY_LIGHTS = {
	lived: { windows: [0.05, 0.4], shops: 0.6, roofs: 0.4, pool: { radius: 6.5, strength: 0.42 } },
	evening: { windows: [0.2, 0.7], shops: 0.85, roofs: 0.6, pool: { radius: 8, strength: 0.6 } }
} as const satisfies Record<string, CityLights>;

/**
 * `?citylights=lived|evening`: `view`. Anything else is today's, null. A
 * low-power device draws no pools: they are blended over the street, and fill
 * is what a phone is short of.
 */
export function pickCityLights(search: string, lowPower: boolean): CityLights | null {
	const raw = new URLSearchParams(search).get('citylights')?.trim().toLowerCase();
	if (raw !== 'lived' && raw !== 'evening') return null;
	return lowPower ? { ...CITY_LIGHTS[raw], pool: null } : CITY_LIGHTS[raw];
}

/** A lit window's colour, by tone: amber, gold, pale gold. None blooms: up close a pane that did would burn out white. */
export const WINDOW_TONES: readonly V3[] = [
	[1, 0.71, 0.34],
	[1, 0.82, 0.48],
	[1, 0.89, 0.62]
];
/** What a pale gold window turns to with distance, where it is a few pixels: hot enough to bloom. */
export const WINDOW_HOT: V3 = [1, 0.97, 0.8];
/** Metres from the eye a pale gold window starts to burn, and is hot: past every inside drawn (core/city/stream, 180 m), whose panes stay gold. */
export const HOT_FROM = [190, 320] as const;
/** The lower part of a lit pane, a step darker: the room's light hangs from its ceiling. */
const PANE_FOOT = { share: 0.42, keep: 0.88 } as const;
/** A street lamp's lit head: it blooms. */
export const LAMP_WARM: V3 = [1, 0.95, 0.76];
/** The light it lays on the ground. */
export const POOL_WARM: V3 = [1, 0.75, 0.4];
/** How much of the haze a warm light cuts through, so it reads at range (#2248's lamps cut all of it). */
export const WARM_THROUGH = 0.5;

/** Up to these shares of the lit windows are amber, then gold; the rest pale gold. */
const TONES = [0.6, 0.92] as const;
/** Storeys kept mostly lit (someone working late), and mostly dark, as shares of all storeys. */
const LATE = { share: 0.1, lit: 0.85 } as const;
const EMPTY = { share: 0.25, keep: 0.3 } as const;
/** About how wide a room is (m): the narrow panes of one room light together. */
const ROOM = 6;

const fract = (v: number) => v - Math.floor(v);
/** 0-1 from three small numbers (Hoskins' sine-free hash): WARM_GLSL's warmHash. */
function hash(a: number, b: number, c: number): number {
	let x = fract(a * 0.1031),
		y = fract(b * 0.1031),
		z = fract(c * 0.1031);
	const d = x * (z + 31.32) + y * (y + 31.32) + z * (x + 31.32);
	x += d;
	y += d;
	z += d;
	return fract((x + y) * z);
}

/** Whether a window, by its room and storey, is lit: 0 dark, or 1 + its tone. `seed` 0-1, its building's. */
export function litWindow(lights: CityLights, seed: number, room: number, storey: number): number {
	const s = seed * 97;
	const busy = hash(s, 3.7, 11.3);
	const floor = hash(storey + 1, s, 5.1);
	let share = lights.windows[0] + (lights.windows[1] - lights.windows[0]) * busy * busy;
	if (floor < LATE.share) share = LATE.lit;
	else if (floor > 1 - EMPTY.share) share *= EMPTY.keep;
	return hash(room + 1, storey + 1, s) < share ? 1 + toneOf(s, room, storey) : 0;
}

/** Whether shopfront bay `bay` is lit (-1: a double-height lobby, all of it), as litWindow says. */
export function litShop(lights: CityLights, seed: number, bay: number): number {
	const s = seed * 97;
	return hash(bay + 2, 61.7, s) < lights.shops ? 1 + toneOf(s, bay, 61) : 0;
}

function toneOf(s: number, room: number, storey: number): number {
	const t = hash(storey + 7, s, room + 3);
	return t < TONES[0] ? 0 : t < TONES[1] ? 1 : 2;
}

/** A building's seed on its facades (render/city/build `building`), as the shader reads it. */
export const facadeSeed = (index: number): number => steadySeed(index * 0.61803398875);

/**
 * The pane at (u, y) of building `index`'s part `part`, as litWindow says:
 * `u` the facade's own, `y` the world's height, both at the pane's middle.
 */
export function litPane(
	lights: CityLights,
	building: Building,
	index: number,
	part: number,
	u: number,
	y: number
): number {
	const p = building.parts[part];
	if (!p) return 0;
	const seed = facadeSeed(index);
	const up = y - building.parts[0]!.y0;
	if (p.shops && up < SHOP_TOP) return litShop(lights, seed, Math.floor(u / SHOP_BAY));
	if (part === 0 && !p.shops && up < LOBBY_TOP && hasTallLobby(building))
		return litShop(lights, seed, -1);
	if (p.facade === 'plain') return 0;
	const cell = paneCell(p.facade, u, up);
	return litWindow(lights, seed, Math.floor(cell.across / roomPanes(cell.period)), cell.up);
}

/** How many panes of a period (m) make a room. */
const roomPanes = (period: number) => Math.max(1, Math.floor(ROOM / period + 0.01));

const f = (n: number) => (Number.isInteger(n) ? `${n}.0` : `${n}`);
const vec3 = (c: V3) => `vec3(${c.map(f).join(', ')})`;

/** The define a material takes when its look has the lights. */
export const WARM_DEFINE = '#define WARM';
/** The `warmth` uniform: x, y the windows' shares, z the shops'. */
export const warmthOf = (lights: CityLights): V3 => [...lights.windows, lights.shops];

/** A tone's colour, 0-2: the city's shader and the panes'. */
export const WARM_TONE_GLSL = /* glsl */ `
vec3 warmTone(float tone) {
	return tone < 0.5 ? ${vec3(WINDOW_TONES[0]!)} : tone < 1.5 ? ${vec3(WINDOW_TONES[1]!)} : ${vec3(WINDOW_TONES[2]!)};
}`;

/** The rule above, in the city's shader: x the share of the glass lit here, y its tone. */
export const WARM_GLSL = /* glsl */ `
#ifdef WARM
uniform vec3 warmth;
float warmHash(vec3 p) {
	p = fract(p * 0.1031);
	p += dot(p, p.zyx + 31.32);
	return fract((p.x + p.y) * p.z);
}
float warmToneOf(float s, float room, float storey) {
	float t = warmHash(vec3(storey + 7.0, s, room + 3.0));
	return t < ${f(TONES[0])} ? 0.0 : t < ${f(TONES[1])} ? 1.0 : 2.0;
}
vec2 warmShop(float seed, float bay) {
	float s = seed * 97.0;
	return vec2(step(warmHash(vec3(bay + 2.0, 61.7, s)), warmth.z), warmToneOf(s, bay, 61.0));
}
// paneU, paneY: the facade's bands (core/city/facade paneBands). Once a room nears a pixel, the building's average.
vec2 warmWindow(float seed, float u, float y, vec4 paneU, vec3 paneY, vec2 fw) {
	float s = seed * 97.0;
	float ku = floor((u - paneU.y - paneU.z * 0.5) / paneU.w + 0.5);
	float storey = floor((y - paneY.x - paneY.y * 0.5) / paneY.z + 0.5);
	float panes = max(1.0, floor(${f(ROOM)} / paneU.w + 0.01));
	float room = floor(ku / panes);
	float busy = warmHash(vec3(s, 3.7, 11.3));
	float share = mix(warmth.x, warmth.y, busy * busy);
	float far = smoothstep(0.25, 0.6, max(fw.x / (paneU.w * panes), fw.y / paneY.z));
	float late = warmHash(vec3(storey + 1.0, s, 5.1));
	float here = late < ${f(LATE.share)} ? ${f(LATE.lit)} : late > ${f(1 - EMPTY.share)} ? share * ${f(EMPTY.keep)} : share;
	float lit = step(warmHash(vec3(room + 1.0, storey + 1.0, s)), here);
	return vec2(mix(lit, share, far), far > 0.5 ? 0.0 : warmToneOf(s, room, storey));
}
${WARM_TONE_GLSL}
#endif
`;

/** In the city's main(), once the glass is shaded: a lit window's light over it. Leaves `warm` for the haze. */
export const WARM_WINDOWS = /* glsl */ `
#ifdef WARM
	float warm = 0.0;
	if (wall && glass > 0.0 && pattern < 6.5) {
		// How far up its pane this is, 0-1: a shopfront's and a lobby's from the pavement.
		float up = shops && ${shopGate()} ? y / ${f(SHOP_TOP)} : lobbyGlass ? y / ${f(LOBBY_TOP)} : fract((y - paneY.x) / paneY.z) * paneY.z / paneY.y;
		vec2 on = shops && ${shopGate()} ? warmShop(faceSeed, floor(uv.x / ${f(SHOP_BAY)}))
			: lobbyGlass ? warmShop(faceSeed, -1.0)
			: warmWindow(faceSeed, uv.x, y, paneU, paneY, vec2(fw.x, fy));
		warm = on.x * glass;
		vec3 light = warmTone(on.y);
		if (on.y > 1.5) light = mix(light, ${vec3(WINDOW_HOT)}, smoothstep(${f(HOT_FROM[0])}, ${f(HOT_FROM[1])}, length(vRel)));
		light *= mix(1.0, ${f(PANE_FOOT.keep)}, step(up, ${f(PANE_FOOT.share)}) * (1.0 - smoothstep(0.1, 0.4, fy)));
		color = mix(color, light, warm);
	}
#endif`;
export const WARM_HAZE = /* glsl */ `
#ifdef WARM
	h *= 1.0 - ${f(WARM_THROUGH)} * warm;
#endif`;

/** An amber light on a roof's corner: where, and whose roof. */
export interface RoofLight {
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly owner: number;
}
/** Metres a roof light stands over the parapet or the roof's edge, and in from the corner. */
const ROOF_LIGHT = { up: 0.3, inset: 0.3 } as const;

/** The amber lights: on square-topped roofs, never one with a red warning light (`marked`) nor a depot's. */
export function roofLights(
	buildings: readonly Building[],
	lights: CityLights,
	marked: ReadonlySet<number>
): RoofLight[] {
	const out: RoofLight[] = [];
	buildings.forEach((b, owner) => {
		const top = b.parts.at(-1);
		if (!top || top.shape !== 'box' || b.depot || b.prefab || marked.has(owner)) return;
		const s = facadeSeed(owner) * 97;
		if (hash(s, 23.9, 71.3) >= lights.roofs) return;
		const corner = Math.floor(hash(s, 41.1, 17.7) * 4);
		out.push({
			x: corner % 2 ? top.x1 - ROOF_LIGHT.inset : top.x0 + ROOF_LIGHT.inset,
			y: top.y1 + (b.parapet ? PARAPET.height : 0) + ROOF_LIGHT.up,
			z: corner > 1 ? top.z1 - ROOF_LIGHT.inset : top.z0 + ROOF_LIGHT.inset,
			owner
		});
	});
	return out;
}
