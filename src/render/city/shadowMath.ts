// The numbers behind the city's shadow maps (#334): what each cascade covers,
// the matrix that lands a world point in it, and the cull of a box against it.
// Engine-free, so shadowMath.test.ts checks them in node; shadowRig.ts draws
// with them.
import { builtOf, type Locale } from '../../core/world/locale';

/** One shadow map: its size in texels and the square of metres it covers. */
export interface Cascade {
	readonly size: number;
	/** Half the square's side, metres. */
	readonly half: number;
	/** How far toward where the camera looks the square is slid, as a share of `half`. */
	readonly ahead: number;
	/** Depth bias, metres. */
	readonly bias: number;
	/** Whether the player's craft is drawn into it. */
	readonly craft: boolean;
	/** Metres of light it spans. */
	readonly range: number;
}

/** Metres of light-space depth a map spans unless it says: the hold is 440 m high. */
export const DEPTH_RANGE = 1000;

/**
 * Metres of light the cascades span (#2442). From a craft high
 * in the hold, the street down-light at the wide square's edge is past
 * DEPTH_RANGE's 500 m, and would read as a shadow nothing casts.
 */
export const DEEP_RANGE = 2000;

/** The cascades a device gets; none for WebGL 1. */
export function cascadesFor(lowPower: boolean, webgl2: boolean): readonly Cascade[] {
	if (!webgl2) return [];
	const range = DEEP_RANGE;
	if (lowPower) return [{ size: 1024, half: 230, ahead: 0.3, bias: 0.45, craft: true, range }];
	return [
		{ size: 2048, half: 70, ahead: 0, bias: 0.25, craft: true, range },
		{ size: 2048, half: 380, ahead: 0.35, bias: 0.5, craft: false, range }
	];
}

/** The far map (#2442): one square over the whole place, and the metres of light it spans. */
export interface FarMap {
	readonly size: number;
	readonly half: number;
	readonly bias: number;
	readonly range: number;
	readonly center: readonly [number, number, number];
}

/**
 * The far map of a device (#2442): the smallest square on the light that holds
 * all that is built in the place, its ground to its `castTop`. It never moves, so its texels never swim
 * and it is drawn again only when a building falls. Null for WebGL 1.
 */
export function farMapFor(
	place: Pick<Locale, 'ground' | 'built' | 'castTop'>,
	key: readonly [number, number, number],
	lowPower: boolean,
	webgl2: boolean,
	maxSize = Infinity
): FarMap | null {
	if (!webgl2) return null;
	const size = Math.min(lowPower ? 2048 : 4096, maxSize);
	const { castTop } = place;
	const { x0, x1, z0, z1 } = builtOf(place);
	const center = [(x0 + x1) / 2, castTop / 2, (z0 + z1) / 2] as const;
	const reach = [(x1 - x0) / 2, castTop / 2, (z1 - z0) / 2] as const;
	// The box's reach along each axis of the light, read off a unit matrix.
	const m = lightMatrix(new Float32Array(16), key, center, { size, half: 0.5, range: 1 });
	const along = (k: number) =>
		reach[0] * Math.abs(m[k]!) + reach[1] * Math.abs(m[4 + k]!) + reach[2] * Math.abs(m[8 + k]!);
	// The receivers read the inner 98%.
	const half = Math.ceil(Math.max(along(0), along(1)) * 1.03);
	// Two texels of bias: the nearest-texel compare stays clear of a street on the light's slant.
	return { size, half, bias: (4 * half) / size, range: Math.ceil(along(2) * 2 + 20), center };
}

/**
 * The pilot's own map (#935): square on the light round the pilot's middle,
 * `middle` metres over the feet, `half` metres each way, which holds a 1.8 m
 * pilot whole however the sun stands (the pilot seen down the light is never
 * wider than they are tall). A texel is about 1.3 cm on a
 * desktop: the fingers show.
 */
export const PILOT_MAP = {
	middle: 0.95,
	half: 1.7,
	size: 256,
	sizeLowPower: 128,
	/** Metres of depth bias: well under a boot's thickness. */
	bias: 0.03
} as const;

/** `lowSun` (#2890): a shadow several times the pilot's length draws each texel out as long, so four times as many. */
export function pilotMapFor(
	lowPower: boolean,
	lowSun = false
): Pick<Cascade, 'size' | 'half' | 'bias'> {
	return {
		size: (lowPower ? PILOT_MAP.sizeLowPower : PILOT_MAP.size) * (lowSun ? 4 : 1),
		half: PILOT_MAP.half,
		bias: PILOT_MAP.bias
	};
}

/**
 * The driven car's own map (#2766): square on the light round the car, in the
 * pilot's slot, which is free while the pilot sits in it. In the cascades a
 * phone's texel is 45 cm and the car's outline came out as blocks; here it is
 * about 1.2 cm on a phone, half that on a desktop. The square is the car's own
 * size (carSquare.ts).
 */
export const CAR_MAP = {
	size: 1024,
	sizeLowPower: 512,
	/** Metres of depth bias: under a car's ride height, so the shadow meets the tyres. */
	bias: 0.03
} as const;

/** Triangles of the craft a shadow pass draws, and the most any one part may have. */
export const CRAFT_BUDGET = 45_000;
export const CRAFT_BUDGET_LOW_POWER = 18_000;
export const CRAFT_PART_MAX = 9_000;
/**
 * Where a cascade's square centres: on `focus`, slid `ahead` of its half
 * toward where the camera looks on plan (`forward`, level and of unit
 * length). The focus is what a cutscene frames, else the craft (#1244).
 */
export function cascadeCenter(
	out: [number, number, number],
	focus: { readonly x: number; readonly y: number; readonly z: number },
	forward: { readonly x: number; readonly z: number },
	cascade: Pick<Cascade, 'half' | 'ahead'>
): [number, number, number] {
	const off = cascade.half * cascade.ahead;
	out[0] = focus.x + forward.x * off;
	out[1] = focus.y;
	out[2] = focus.z + forward.z * off;
	return out;
}

/**
 * The light-space matrix of one cascade, row-vector as Babylon's: a world point
 * lands at x, y in 0-1 across the square and z in 0-1 along the light, 0
 * nearest the sun. `center` is snapped to whole texels across the light, so a
 * thing standing still keeps its edge as the square moves; with `snap` false
 * the square rides exactly on `center`, so the thing it follows keeps its own.
 */
export function lightMatrix(
	out: Float32Array,
	key: readonly [number, number, number],
	center: readonly [number, number, number],
	cascade: Pick<Cascade, 'size' | 'half'> & { readonly range?: number },
	snap = true
): Float32Array {
	const l = Math.hypot(...key);
	const L = [key[0] / l, key[1] / l, key[2] / l] as const;
	// Across the light: horizontal, so a map's rows never tilt.
	const rl = Math.hypot(L[2], L[0]);
	const R = [L[2] / rl, 0, -L[0] / rl] as const;
	const U = [
		L[1] * R[2] - L[2] * R[1],
		L[2] * R[0] - L[0] * R[2],
		L[0] * R[1] - L[1] * R[0]
	] as const;
	const dot = (a: readonly number[], b: readonly number[]) =>
		a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
	const texel = (2 * cascade.half) / cascade.size;
	const onGrid = (v: number) => (snap ? Math.round(v / texel) * texel : v);
	const cr = onGrid(dot(R, center));
	const cu = onGrid(dot(U, center));
	// The depth origin only has to hold still; a metre grid keeps its bits steady.
	const cl = Math.round(dot(L, center));
	const w = 1 / (2 * cascade.half);
	out[0] = R[0] * w;
	out[4] = R[1] * w;
	out[8] = R[2] * w;
	out[12] = 0.5 - cr * w;
	out[1] = U[0] * w;
	out[5] = U[1] * w;
	out[9] = U[2] * w;
	out[13] = 0.5 - cu * w;
	const range = cascade.range ?? DEPTH_RANGE;
	out[2] = -L[0] / range;
	out[6] = -L[1] / range;
	out[10] = -L[2] / range;
	out[14] = 0.5 + cl / range;
	out[3] = out[7] = out[11] = 0;
	out[15] = 1;
	return out;
}

/** Does a box touch the unit square of a light matrix? Conservative: its corners' bounds. */
export function boxInSquare(
	m: Float32Array,
	b: readonly [number, number, number, number, number, number]
): boolean {
	let x0 = Infinity,
		x1 = -Infinity,
		y0 = Infinity,
		y1 = -Infinity;
	for (let i = 0; i < 8; i++) {
		const x = i & 1 ? b[3] : b[0];
		const y = i & 2 ? b[4] : b[1];
		const z = i & 4 ? b[5] : b[2];
		const qx = x * m[0]! + y * m[4]! + z * m[8]! + m[12]!;
		const qy = x * m[1]! + y * m[5]! + z * m[9]! + m[13]!;
		if (qx < x0) x0 = qx;
		if (qx > x1) x1 = qx;
		if (qy < y0) y0 = qy;
		if (qy > y1) y1 = qy;
	}
	return x1 >= 0 && x0 <= 1 && y1 >= 0 && y0 <= 1;
}

/**
 * Triangles of the enemies a shadow pass draws (#1131): the nearest first,
 * whole, until it is spent. A pod is about 7k, the power armour 40k in parts
 * of up to 10k; a part over the cap is left out.
 */
export const FOE_BUDGET = 60_000;
export const FOE_BUDGET_LOW_POWER = 24_000;
export const FOE_PART_MAX = 12_000;
/**
 * Triangles of one other player's body a shadow pass draws (#2237): a remote
 * Veritech's biggest parts, as the low-power player's own craft is cut down
 * (CRAFT_BUDGET_LOW_POWER). The remote bodies share a pool the size of the
 * foes' budget, apart from it.
 */
export const REMOTE_BODY_BUDGET = 18_000;
