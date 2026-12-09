// The road's asphalt (#331): a small tiling texture made in code at load, so
// it costs no download. Every road face (pattern P.road: the street plate, the
// elevated highway's deck, the ramps and the road bridges) samples it from
// its world x/z, so they all read as the one road.
//
// Plain asphalt, no squares (David, on #331's first pass): nothing in it has a
// straight edge. Three layers in one 256-pixel square, each read at its own
// scale so no two repeats line up: red, the fine aggregate grain every FINE
// metres; green, soft wear, a few soft oil stains and one wandering hairline
// crack every WEAR metres; blue, broad tonal drift every BROAD metres, far
// longer than a block, so no repeat shows from a fighter's height. All three
// centre on 0.5, the flat grey the road had; the shader turns them into a few
// percent either side of it, so the lane paint stays the loudest thing on the
// road. Mipmapped and anisotropic: far off it settles to the flat grey, with
// no shimmer and no moire.
import { seeded } from '../../core/breach/random';

/** Texels a side: a power of two, so it mipmaps on WebGL1 too. */
export const ASPHALT_SIZE = 256;
/** Metres a side the fine grain repeats over. */
export const ASPHALT_FINE = 6;
/** Metres a side the wear, stains and crack repeat over. */
export const ASPHALT_WEAR = 53;
/** Metres a side the broad tonal drift repeats over. */
export const ASPHALT_BROAD = 197;

/** Tileable value noise: `cells` cells a side, smoothly interpolated, wrapping at the edges. */
function noise(rnd: () => number, size: number, cells: number): Float32Array {
	const grid = Float32Array.from({ length: cells * cells }, () => rnd());
	const out = new Float32Array(size * size);
	const at = (i: number, k: number) => grid[((k + cells) % cells) * cells + ((i + cells) % cells)]!;
	const ease = (t: number) => t * t * (3 - 2 * t);
	for (let y = 0; y < size; y++)
		for (let x = 0; x < size; x++) {
			const gx = (x / size) * cells,
				gy = (y / size) * cells;
			const i = Math.floor(gx),
				k = Math.floor(gy);
			const fx = ease(gx - i),
				fy = ease(gy - k);
			const top = at(i, k) + (at(i + 1, k) - at(i, k)) * fx;
			const bottom = at(i, k + 1) + (at(i + 1, k + 1) - at(i, k + 1)) * fx;
			out[y * size + x] = top + (bottom - top) * fy;
		}
	return out;
}

/** Several octaves of noise, weighted, centred on 0. */
function octaves(rnd: () => number, size: number, layers: readonly (readonly [number, number])[]) {
	const out = new Float32Array(size * size);
	for (const [cells, weight] of layers) {
		const layer = noise(rnd, size, cells);
		for (let i = 0; i < out.length; i++) out[i]! += (layer[i]! - 0.5) * weight;
	}
	return out;
}

/**
 * The texture's texels, RGBA, row by row: red the grain, green the wear,
 * blue the broad drift, alpha opaque. Seeded: the same road every visit.
 */
export function asphaltTexels(size = ASPHALT_SIZE): Uint8Array {
	const rnd = seeded(331);
	const n = size * size;
	const wrap = (v: number) => ((Math.round(v) % size) + size) % size;
	// Wrapped distance along one axis, for shapes that cross the tile's edge.
	const gap = (a: number, b: number) => {
		const d = Math.abs(a - b) % size;
		return Math.min(d, size - d);
	};

	// Grain: aggregate mottle at three scales, then light chips and dark specks.
	const grain = octaves(rnd, size, [
		[8, 0.5],
		[32, 0.3],
		[128, 0.2]
	]);
	for (let k = 0; k < n * 0.012; k++) {
		const i = Math.floor(rnd() * n);
		grain[i] = rnd() < 0.6 ? 0.35 : -0.35;
	}

	// Wear: a soft mottle where traffic has worn it lighter or darker...
	const wear = octaves(rnd, size, [
		[3, 0.12],
		[7, 0.07],
		[16, 0.03]
	]);
	// ...a few oil stains, soft round blots with no edge...
	for (let s = 0; s < 3; s++) {
		const cx = rnd() * size,
			cy = rnd() * size;
		const r = size * (0.02 + rnd() * 0.03);
		const depth = 0.05 + rnd() * 0.04;
		for (let y = 0; y < size; y++)
			for (let x = 0; x < size; x++) {
				const d2 = (gap(x, cx) ** 2 + gap(y, cy) ** 2) / (r * r);
				if (d2 < 9) wear[y * size + x]! -= depth * Math.exp(-d2);
			}
	}
	// ...and one hairline crack, wandering, fading out at both ends.
	let x = rnd() * size,
		y = rnd() * size,
		a = rnd() * Math.PI * 2,
		turn = 0;
	const steps = Math.round(size * 0.3);
	for (let s = 0; s < steps; s++) {
		const i = wrap(y) * size + wrap(x);
		wear[i] = Math.min(wear[i]!, -0.12 * Math.sin((s / steps) * Math.PI));
		turn = turn * 0.8 + (rnd() - 0.5) * 0.25;
		a += turn;
		x += Math.cos(a);
		y += Math.sin(a);
	}

	// Broad: slow drift, a tone over whole blocks.
	const broad = octaves(rnd, size, [
		[2, 0.14],
		[5, 0.06]
	]);

	const out = new Uint8Array(n * 4);
	const byte = (v: number) => Math.max(0, Math.min(255, Math.round((0.5 + v) * 255)));
	for (let i = 0; i < n; i++) {
		out[i * 4] = byte(grain[i]!);
		out[i * 4 + 1] = byte(wear[i]!);
		out[i * 4 + 2] = byte(broad[i]!);
		out[i * 4 + 3] = 255;
	}
	return out;
}
